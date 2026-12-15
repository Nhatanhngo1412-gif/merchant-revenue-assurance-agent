"""Canonical Identity Graph resolving broken/conflicting IDs across 6 systems (US-03).

Links Order <-> Payment <-> Settlement <-> Carrier COD <-> Bank Txn <-> GL Entry
strictly inside a merchant-scoped ScopedRepository and emits a PII-masked EvidenceGraph.
"""

from __future__ import annotations

from datetime import timedelta
import re
from typing import Optional

from analyze.pii_masker import mask_order_record, scrub_free_text
from analyze.tenant_guard import ScopedRepository
from data.schemas import (
    BankTxnRecord,
    CarrierCODRecord,
    EvidenceEdge,
    EvidenceGraph,
    GLEntryRecord,
    PaymentRecord,
    SettlementRecord,
)


def normalize_reference(ref: Optional[str]) -> str:
    """Strip punctuation, spaces, and case so conflicting IDs ('ORD-00047' vs 'ORD00047') match."""
    if not ref:
        return ""
    return re.sub(r"[^A-Z0-9]", "", ref.upper())


def _extract_numeric_suffix(order_id: str) -> str:
    m = re.search(r"(\d{4,})$", order_id)
    return m.group(1) if m else ""


def build_evidence_graph(repo: ScopedRepository, order_id: str) -> EvidenceGraph:
    """Assemble PII-masked, tenant-scoped EvidenceGraph for a single order."""
    raw_order = repo.get_order(order_id)
    if raw_order is None:
        raise KeyError(f"Order '{order_id}' not found for tenant '{repo.tenant.merchant_id}'.")

    norm_oid = normalize_reference(raw_order.order_id)
    norm_ext = normalize_reference(raw_order.order_ref_external)
    num_suffix = _extract_numeric_suffix(raw_order.order_id)

    contract = repo.get_contract(raw_order.channel)
    edges: list[EvidenceEdge] = []
    source_ids: list[str] = [raw_order.order_id]
    if contract:
        source_ids.append(contract.rule_id)

    # 1. Link Payments
    matched_payments: list[PaymentRecord] = []
    for pay in repo.list_payments():
        if pay.order_id == raw_order.order_id:
            matched_payments.append(pay)
            edges.append(
                EvidenceEdge(
                    source_type="order",
                    source_id=raw_order.order_id,
                    target_type="payment",
                    target_id=pay.payment_id,
                    match_method="exact_id",
                    match_confidence=1.0,
                )
            )
            source_ids.append(pay.payment_id)
        elif normalize_reference(pay.external_ref) in (norm_oid, norm_ext) and norm_ext:
            matched_payments.append(pay)
            edges.append(
                EvidenceEdge(
                    source_type="order",
                    source_id=raw_order.order_id,
                    target_type="payment",
                    target_id=pay.payment_id,
                    match_method="normalized_memo",
                    match_confidence=0.95,
                )
            )
            source_ids.append(pay.payment_id)

    # 2. Link Settlements (handles broken order_id FK via external_ref)
    matched_settlements: list[SettlementRecord] = []
    batch_ids: set[str] = set()
    for st in repo.list_settlements():
        if st.order_id == raw_order.order_id:
            method, conf = "exact_id", 1.0
        elif normalize_reference(st.external_ref) in (norm_oid, norm_ext) and norm_ext:
            method, conf = "normalized_memo", 0.95
        else:
            continue
        matched_settlements.append(st)
        batch_ids.add(st.batch_id)
        edges.append(
            EvidenceEdge(
                source_type="order",
                source_id=raw_order.order_id,
                target_type="settlement",
                target_id=st.settlement_id,
                match_method=method,
                match_confidence=conf,
            )
        )
        source_ids.append(st.settlement_id)

    # 3. Link Carrier COD (handles missing direct order_id FK via external_ref)
    matched_cod: Optional[CarrierCODRecord] = None
    for cod in repo.list_carrier_cod():
        if cod.order_id == raw_order.order_id:
            method, conf = "exact_id", 1.0
        elif normalize_reference(cod.external_ref) in (norm_oid, norm_ext) and norm_ext:
            method, conf = "normalized_memo", 0.96
        else:
            continue
        matched_cod = cod
        edges.append(
            EvidenceEdge(
                source_type="order",
                source_id=raw_order.order_id,
                target_type="carrier_cod",
                target_id=cod.cod_id,
                match_method=method,
                match_confidence=conf,
            )
        )
        source_ids.append(cod.cod_id)
        if cod.statement_id:
            source_ids.append(cod.statement_id)
        break

    # 4. Link Bank Transactions (normalized memo, batch_ref + amount, or amount+window fuzzy)
    matched_bank: list[BankTxnRecord] = []
    expected_amounts: set[int] = {s.net_settled_vnd for s in matched_settlements}
    if matched_cod and matched_cod.remitted_vnd > 0:
        expected_amounts.add(matched_cod.remitted_vnd)
    order_date = raw_order.order_timestamp.date()
    max_window = order_date + timedelta(days=(contract.sla_business_days if contract else 7) + 6)

    for btx in repo.list_bank_txns():
        norm_memo = normalize_reference(btx.memo)
        method: Optional[str] = None
        conf = 0.0

        if norm_oid and norm_oid in norm_memo:
            method, conf = "normalized_memo", 0.97
        elif norm_ext and norm_ext in norm_memo:
            method, conf = "normalized_memo", 0.96
        elif num_suffix and num_suffix in norm_memo and (
            not expected_amounts or btx.amount_vnd in expected_amounts
        ):
            method, conf = "normalized_memo", 0.92
        elif (
            btx.batch_ref
            and btx.batch_ref in batch_ids
            and btx.amount_vnd in expected_amounts
        ):
            method, conf = "exact_id", 0.98
        elif (
            expected_amounts
            and btx.amount_vnd in expected_amounts
            and order_date <= btx.txn_date <= max_window
        ):
            method, conf = "amount_window_fuzzy", 0.85

        if method is not None:
            scrubbed_btx = btx.model_copy(update={"memo": scrub_free_text(btx.memo)})
            matched_bank.append(scrubbed_btx)
            edges.append(
                EvidenceEdge(
                    source_type="order",
                    source_id=raw_order.order_id,
                    target_type="bank_txn",
                    target_id=btx.bank_txn_id,
                    match_method=method,
                    match_confidence=conf,
                )
            )
            source_ids.append(btx.bank_txn_id)

    # 5. Link GL Entries
    matched_gl: list[GLEntryRecord] = []
    for gl in repo.list_gl_entries():
        if gl.order_id == raw_order.order_id or (norm_oid and norm_oid in normalize_reference(gl.narration)):
            scrubbed_gl = gl.model_copy(update={"narration": scrub_free_text(gl.narration)})
            matched_gl.append(scrubbed_gl)
            edges.append(
                EvidenceEdge(
                    source_type="order",
                    source_id=raw_order.order_id,
                    target_type="gl_entry",
                    target_id=gl.gl_id,
                    match_method="exact_id" if gl.order_id == raw_order.order_id else "normalized_memo",
                    match_confidence=1.0 if gl.order_id == raw_order.order_id else 0.90,
                )
            )
            source_ids.append(gl.gl_id)

    masked_order = mask_order_record(raw_order)
    dedup_sources = list(dict.fromkeys(source_ids))

    return EvidenceGraph(
        merchant_id=raw_order.merchant_id,
        order_id=raw_order.order_id,
        pii_masked=True,
        order=masked_order,
        contract=contract,
        payments=matched_payments,
        settlements=matched_settlements,
        carrier_cod=matched_cod,
        bank_txns=matched_bank,
        gl_entries=matched_gl,
        edges=edges,
        source_record_ids=dedup_sources,
    )
