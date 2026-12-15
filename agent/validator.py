"""US-06 — Pre-LLM PII leak guard and Evidence-or-Abstain AgentProposal validator."""

from __future__ import annotations

import json
import re
from typing import Any, Iterable, Optional

from analyze.pii_masker import assert_no_raw_pii
from data.schemas import (
    AgentProposal,
    ExceptionCode,
    MAKER_CHECKER_THRESHOLD_VND,
    OrderRecord,
    Priority,
)

MIN_CONFIDENCE_THRESHOLD = 0.5

_RAW_VN_PHONE_RE = re.compile(r"(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)")
_RAW_ACCOUNT_RE = re.compile(r"(?<!\d)\d{10,19}(?!\d)")


def collect_raw_pii_values(raw_order: Optional[OrderRecord]) -> list[Optional[str]]:
    """Extract raw buyer PII fields from a DB order record strictly for local leak checks."""
    if raw_order is None:
        return []
    return [
        raw_order.buyer_name,
        raw_order.buyer_phone,
        raw_order.buyer_address,
        raw_order.buyer_account,
    ]


def ensure_no_raw_pii_in_payload(
    payload: Any,
    raw_order: Optional[OrderRecord] = None,
    extra_raw_pii: Optional[Iterable[Optional[str]]] = None,
) -> str:
    """Serialize payload and assert zero raw PII before it can ever leave to an LLM."""
    serialized = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False, default=str)
    raw_values = collect_raw_pii_values(raw_order)
    if extra_raw_pii:
        raw_values.extend(extra_raw_pii)

    assert_no_raw_pii(serialized, raw_values)

    if _RAW_VN_PHONE_RE.search(serialized):
        raise AssertionError("PII leak detected: unmasked Vietnamese phone number in LLM payload.")
    if _RAW_ACCOUNT_RE.search(serialized):
        raise AssertionError("PII leak detected: unmasked 10-19 digit account number in LLM payload.")
    return serialized


def validate_and_finalize_proposal(
    candidate: dict[str, Any],
    *,
    allowed_source_ids: Iterable[str],
    min_confidence: float = MIN_CONFIDENCE_THRESHOLD,
) -> AgentProposal:
    """Validate candidate proposal against AgentProposal schema and Evidence-or-Abstain rules.

    Rules enforced:
    - Filter cited `source_record_ids` strictly to IDs present in `allowed_source_ids`.
    - If `source_record_ids` is empty OR `confidence < 0.5`, force
      `ExceptionCode.ABSTAIN_MISSING_EVIDENCE` so the agent never fabricates conclusions.
    - Preserve strict integer VND and Maker-Checker 2-approver thresholds.
    """
    data = dict(candidate)
    allowed = set(allowed_source_ids)
    raw_cited = data.get("source_record_ids") or []
    valid_sources = list(dict.fromkeys(str(sid) for sid in raw_cited if str(sid) in allowed))

    confidence = float(data.get("confidence", 0.0))
    confidence = round(max(0.0, min(1.0, confidence)), 2)
    missing = list(data.get("missing_evidence") or [])

    should_abstain = False
    if len(valid_sources) == 0:
        should_abstain = True
        if "missing_source_record_ids" not in missing:
            missing.append("missing_source_record_ids")
    if confidence < min_confidence:
        should_abstain = True
        if f"confidence_below_{min_confidence}" not in missing:
            missing.append(f"confidence_below_{min_confidence}")

    if should_abstain:
        data["exception_code"] = ExceptionCode.ABSTAIN_MISSING_EVIDENCE
        if not data.get("root_cause_summary"):
            data["root_cause_summary"] = (
                "Không đủ bằng chứng đối soát hoặc độ tin cậy < 0.5 — hệ thống chủ động ABSTAIN."
            )
        if not data.get("recommended_action"):
            data["recommended_action"] = "Bổ sung chứng từ gốc (order/payment/settlement/COD/bank) trước khi xử lý."

    data["confidence"] = confidence
    data["source_record_ids"] = valid_sources
    data["missing_evidence"] = missing

    amount = int(data.get("amount_at_stake_vnd", 0))
    data["amount_at_stake_vnd"] = max(0, amount)
    priority = data.get("priority")
    if isinstance(priority, str):
        priority = Priority(priority)
        data["priority"] = priority

    required = int(data.get("required_approvers", 1))
    if (
        data["amount_at_stake_vnd"] > MAKER_CHECKER_THRESHOLD_VND
        or priority == Priority.P0
        or data.get("exception_code") in (ExceptionCode.BOOK_VS_PAYOUT, ExceptionCode.BOOK_VS_PAYOUT.value)
    ):
        required = 2
    data["required_approvers"] = max(1, min(2, required))

    return AgentProposal.model_validate(data)
