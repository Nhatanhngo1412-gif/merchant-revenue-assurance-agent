"""US-06 — Read-only AI Agent tool layer: exactly 8 read-only tools, 0 write tools.

Core invariants:
- Every tool accepts a tenant-scoped `ScopedRepository` (row-level tenant isolation).
- Exactly 8 read-only functions in `READONLY_TOOL_ALLOWLIST`:
  1. tool_get_order(repo, order_id)
  2. tool_get_contract(repo, channel)
  3. tool_get_payments(repo, order_id)
  4. tool_get_settlements(repo, order_id)
  5. tool_get_carrier_cod(repo, order_id)
  6. tool_get_bank_txns(repo, order_id)
  7. tool_get_gl_entries(repo, order_id)
  8. tool_get_evidence_graph(repo, order_id)
- Zero write tools (no payouts, refunds, claims, ledger writes, or DB mutations).
- Every returned payload is PII-masked and carries exact `source_record_ids`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from analyze.identity_graph import build_evidence_graph, normalize_reference
from analyze.pii_masker import mask_order_record, sanitize_payload, scrub_free_text
from analyze.tenant_guard import ScopedRepository
from data.schemas import PaymentChannel

TOOL_VERSION = "v1.0"

WRITE_VERBS: tuple[str, ...] = (
    "write",
    "update",
    "delete",
    "insert",
    "approve",
    "post",
    "patch",
    "set_",
    "create",
    "close",
    "refund",
    "payout",
    "claim",
    "remit",
    "transfer",
    "mutate",
)


class ToolNotAllowedError(PermissionError):
    """Raised when a caller requests any tool outside READONLY_TOOL_ALLOWLIST."""


def _dump(record: Any) -> dict[str, Any]:
    return sanitize_payload(record.model_dump(mode="json"))


def tool_get_order(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read a single order (PII-masked) strictly within the tenant scope."""
    order = repo.get_order(order_id)
    if order is None:
        return {"found": False, "order": None, "source_record_ids": []}
    masked = mask_order_record(order)
    return {
        "found": True,
        "order": _dump(masked),
        "source_record_ids": [order.order_id],
    }


def tool_get_contract(repo: ScopedRepository, channel: str | PaymentChannel) -> dict[str, Any]:
    """Read the active versioned contract fee & SLA rule for a payment channel."""
    ch = channel if isinstance(channel, PaymentChannel) else PaymentChannel(str(channel))
    rule = repo.get_contract(ch)
    if rule is None:
        return {"found": False, "contract": None, "source_record_ids": []}
    return {
        "found": True,
        "contract": _dump(rule),
        "source_record_ids": [rule.rule_id],
    }


def tool_get_payments(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read provider payment records linked to an order within the tenant scope."""
    order = repo.get_order(order_id)
    if order is None:
        return {"order_id": order_id, "count": 0, "payments": [], "source_record_ids": []}
    norm_oid = normalize_reference(order.order_id)
    norm_ext = normalize_reference(order.order_ref_external)
    matched = [
        pay
        for pay in repo.list_payments()
        if pay.order_id == order.order_id
        or (norm_ext and normalize_reference(pay.external_ref) in (norm_oid, norm_ext))
    ]
    return {
        "order_id": order.order_id,
        "count": len(matched),
        "payments": [_dump(p) for p in matched],
        "source_record_ids": [p.payment_id for p in matched],
    }


def tool_get_settlements(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read provider settlement records linked to an order (handles broken FK via external_ref)."""
    order = repo.get_order(order_id)
    if order is None:
        return {"order_id": order_id, "count": 0, "settlements": [], "source_record_ids": []}
    norm_oid = normalize_reference(order.order_id)
    norm_ext = normalize_reference(order.order_ref_external)
    matched = [
        st
        for st in repo.list_settlements()
        if st.order_id == order.order_id
        or (norm_ext and normalize_reference(st.external_ref) in (norm_oid, norm_ext))
    ]
    return {
        "order_id": order.order_id,
        "count": len(matched),
        "settlements": [_dump(s) for s in matched],
        "source_record_ids": [s.settlement_id for s in matched],
    }


def tool_get_carrier_cod(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read carrier COD waybill & POD remittance record linked to an order."""
    order = repo.get_order(order_id)
    if order is None:
        return {"order_id": order_id, "found": False, "carrier_cod": None, "source_record_ids": []}
    norm_oid = normalize_reference(order.order_id)
    norm_ext = normalize_reference(order.order_ref_external)
    for cod in repo.list_carrier_cod():
        if cod.order_id == order.order_id or (
            norm_ext and normalize_reference(cod.external_ref) in (norm_oid, norm_ext)
        ):
            ids = [cod.cod_id]
            if cod.statement_id:
                ids.append(cod.statement_id)
            return {
                "order_id": order.order_id,
                "found": True,
                "carrier_cod": _dump(cod),
                "source_record_ids": ids,
            }
    return {"order_id": order.order_id, "found": False, "carrier_cod": None, "source_record_ids": []}


def tool_get_bank_txns(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read bank transactions linked to an order with free-text memos PII-scrubbed."""
    order = repo.get_order(order_id)
    if order is None:
        return {"order_id": order_id, "count": 0, "bank_txns": [], "source_record_ids": []}
    graph = build_evidence_graph(repo, order_id)
    items = []
    for txn in graph.bank_txns:
        item = _dump(txn)
        item["memo"] = scrub_free_text(txn.memo)
        items.append(item)
    return {
        "order_id": graph.order_id,
        "count": len(items),
        "bank_txns": items,
        "source_record_ids": [t.bank_txn_id for t in graph.bank_txns],
    }


def tool_get_gl_entries(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read GL / sub-ledger accounting entries linked to an order (PII-scrubbed)."""
    order = repo.get_order(order_id)
    if order is None:
        return {"order_id": order_id, "count": 0, "gl_entries": [], "source_record_ids": []}
    graph = build_evidence_graph(repo, order_id)
    items = []
    for gl in graph.gl_entries:
        item = _dump(gl)
        item["narration"] = scrub_free_text(gl.narration)
        items.append(item)
    return {
        "order_id": graph.order_id,
        "count": len(items),
        "gl_entries": items,
        "source_record_ids": [g.gl_id for g in graph.gl_entries],
    }


def tool_get_evidence_graph(repo: ScopedRepository, order_id: str) -> dict[str, Any]:
    """Read the complete PII-masked EvidenceGraph across all 6 order-to-cash systems."""
    graph = build_evidence_graph(repo, order_id)
    if not graph.pii_masked:
        raise ValueError("EvidenceGraph returned without pii_masked=True.")
    return {
        "order_id": graph.order_id,
        "pii_masked": graph.pii_masked,
        "evidence_graph": sanitize_payload(graph.model_dump(mode="json")),
        "source_record_ids": list(graph.source_record_ids),
    }


READONLY_TOOL_ALLOWLIST: dict[str, Callable[..., dict[str, Any]]] = {
    "tool_get_order": tool_get_order,
    "tool_get_contract": tool_get_contract,
    "tool_get_payments": tool_get_payments,
    "tool_get_settlements": tool_get_settlements,
    "tool_get_carrier_cod": tool_get_carrier_cod,
    "tool_get_bank_txns": tool_get_bank_txns,
    "tool_get_gl_entries": tool_get_gl_entries,
    "tool_get_evidence_graph": tool_get_evidence_graph,
}

assert len(READONLY_TOOL_ALLOWLIST) == 8, "US-06 requires exactly 8 read-only tools."


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]
    arg_order: tuple[str, ...]
    handler: Callable[..., dict[str, Any]]


TOOL_SPECS: tuple[ToolSpec, ...] = (
    ToolSpec(
        name="tool_get_order",
        description="Read one PII-masked order belonging to the scoped merchant tenant.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string", "description": "Canonical order ID, e.g. ORD-00047"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_order,
    ),
    ToolSpec(
        name="tool_get_contract",
        description="Read the active contract fee and SLA rule for a payment channel.",
        parameters={
            "type": "object",
            "properties": {"channel": {"type": "string", "enum": [c.value for c in PaymentChannel]}},
            "required": ["channel"],
            "additionalProperties": False,
        },
        arg_order=("channel",),
        handler=tool_get_contract,
    ),
    ToolSpec(
        name="tool_get_payments",
        description="Read provider payment & refund records linked to an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_payments,
    ),
    ToolSpec(
        name="tool_get_settlements",
        description="Read provider settlement batches linked to an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_settlements,
    ),
    ToolSpec(
        name="tool_get_carrier_cod",
        description="Read carrier COD waybill, POD status, and remittance details for an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_carrier_cod,
    ),
    ToolSpec(
        name="tool_get_bank_txns",
        description="Read PII-scrubbed bank transactions linked to an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_bank_txns,
    ),
    ToolSpec(
        name="tool_get_gl_entries",
        description="Read GL / sub-ledger accounting entries linked to an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_gl_entries,
    ),
    ToolSpec(
        name="tool_get_evidence_graph",
        description="Build the full PII-masked EvidenceGraph connecting all 6 systems for an order.",
        parameters={
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        arg_order=("order_id",),
        handler=tool_get_evidence_graph,
    ),
)

assert tuple(s.name for s in TOOL_SPECS) == tuple(READONLY_TOOL_ALLOWLIST.keys())


def openai_tool_schemas() -> list[dict[str, Any]]:
    """Return OpenAI function-calling tool definitions strictly for the 8 read-only tools."""
    return [
        {
            "type": "function",
            "function": {
                "name": spec.name,
                "description": spec.description,
                "parameters": spec.parameters,
            },
        }
        for spec in TOOL_SPECS
    ]


class ReadOnlyToolRegistry:
    """Strict allow-list dispatcher guaranteeing zero write tools can ever be executed."""

    def __init__(self, repo: ScopedRepository) -> None:
        self.repo = repo
        self._specs = {spec.name: spec for spec in TOOL_SPECS}

    @property
    def tool_names(self) -> tuple[str, ...]:
        return tuple(READONLY_TOOL_ALLOWLIST.keys())

    def call(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        args = arguments or {}
        if name not in READONLY_TOOL_ALLOWLIST:
            raise ToolNotAllowedError(f"Tool '{name}' is not in READONLY_TOOL_ALLOWLIST.")
        lowered = name.lower()
        if any(verb in lowered for verb in WRITE_VERBS):
            raise ToolNotAllowedError(f"Tool '{name}' matches blocked write verb; refused.")

        spec = self._specs[name]
        missing = [k for k in spec.parameters.get("required", []) if k not in args]
        if missing:
            raise ValueError(f"Tool '{name}' missing required argument(s): {', '.join(missing)}")
        extra = set(args) - set(spec.parameters.get("properties", {}))
        if extra:
            raise ValueError(f"Tool '{name}' received undeclared argument(s): {', '.join(sorted(extra))}")

        positional = [args[k] for k in spec.arg_order]
        payload = spec.handler(self.repo, *positional)
        return {
            "tool": name,
            "tool_version": TOOL_VERSION,
            "merchant_id": self.repo.tenant.merchant_id,
            "result": payload,
        }
