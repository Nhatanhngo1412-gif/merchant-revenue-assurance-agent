"""Deterministic amount reconciliation and overdue calculation (US-05).

Uses strictly integer VND (`int`) — 0% float, 0% LLM math.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Optional

from data.schemas import ContractForecast, EvaluationResult, EvidenceGraph, PaymentChannel
from data.seed import SANDBOX_AS_OF_DATE


@dataclass(frozen=True)
class ReconciliationMetrics:
    """Intermediate deterministic reconciliation figures for one order."""

    actual_received_vnd: int
    gap_vnd: int
    overdue_days: int
    fee_charged_vnd: int
    gl_open_ar_vnd: int


def compute_actual_received_vnd(graph: EvidenceGraph) -> int:
    """Compute actual cash received in integer VND from bank txns or COD remittance.

    When multiple bank transactions are attached to an EvidenceGraph, exact/normalized-memo
    edges take precedence over speculative `amount_window_fuzzy` collisions from sibling orders.
    """
    bank_txns = graph.bank_txns
    if bank_txns:
        if len(bank_txns) == 1:
            return bank_txns[0].amount_vnd
        unique_txns = list({txn.bank_txn_id: txn for txn in bank_txns}.values())
        if len(unique_txns) > 1 and graph.edges:
            strong_ids = {
                edge.target_id
                for edge in graph.edges
                if edge.target_type == "bank_txn" and edge.match_method != "amount_window_fuzzy"
            }
            if strong_ids:
                strong_txns = [txn for txn in unique_txns if txn.bank_txn_id in strong_ids]
                if strong_txns:
                    unique_txns = strong_txns
        total = 0
        for txn in unique_txns:
            total += txn.amount_vnd
        return total
    if graph.order.channel == PaymentChannel.COD and graph.carrier_cod is not None:
        return graph.carrier_cod.remitted_vnd
    return 0


def compute_gap_vnd(actual_received_vnd: int, expected_net_vnd: int) -> int:
    """Compute signed VND variance: actual_received_vnd - expected_net_vnd."""
    return actual_received_vnd - expected_net_vnd


def compute_overdue_days(as_of_date: date, expected_payout_date: date) -> int:
    """Compute non-negative calendar days elapsed past expected_payout_date."""
    return max(0, (as_of_date - expected_payout_date).days)


def reconcile_amounts(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    as_of_date: Optional[date] = None,
) -> ReconciliationMetrics:
    """Compute all deterministic reconciliation figures for an order."""
    effective_as_of = as_of_date or SANDBOX_AS_OF_DATE
    actual_received_vnd = compute_actual_received_vnd(graph)
    gap_vnd = compute_gap_vnd(actual_received_vnd, forecast.expected_net_vnd)
    overdue_days = compute_overdue_days(effective_as_of, forecast.expected_payout_date)
    settlements = graph.settlements
    if not settlements:
        fee_charged_vnd = 0
    elif len(settlements) == 1:
        fee_charged_vnd = settlements[0].fee_charged_vnd
    else:
        fee_charged_vnd = 0
        for st in settlements:
            fee_charged_vnd += st.fee_charged_vnd

    gl_entries = graph.gl_entries
    if not gl_entries:
        gl_open_ar_vnd = 0
    elif len(gl_entries) == 1:
        gl_open_ar_vnd = gl_entries[0].receivable_open_vnd
    else:
        gl_open_ar_vnd = 0
        for gl in gl_entries:
            gl_open_ar_vnd += gl.receivable_open_vnd
    return ReconciliationMetrics(
        actual_received_vnd=actual_received_vnd,
        gap_vnd=gap_vnd,
        overdue_days=overdue_days,
        fee_charged_vnd=fee_charged_vnd,
        gl_open_ar_vnd=gl_open_ar_vnd,
    )


def evaluate_order(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    as_of_date: Optional[date] = None,
) -> EvaluationResult:
    """Re-export evaluate_order for callers importing from `evaluate.reconciler`."""
    from evaluate.classifier import evaluate_order as _evaluate_order

    return _evaluate_order(graph, forecast, as_of_date=as_of_date)
