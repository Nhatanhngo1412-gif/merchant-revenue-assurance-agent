"""Deterministic exception classifier & maker-checker flag evaluator (US-05)."""

from __future__ import annotations

from datetime import date
from typing import Optional

from data.schemas import (
    ContractForecast,
    EvaluationResult,
    EvidenceGraph,
    ExceptionCode,
    MAKER_CHECKER_THRESHOLD_VND,
    PaymentChannel,
    Priority,
)
from data.seed import SANDBOX_AS_OF_DATE
from evaluate.reconciler import compute_overdue_days, reconcile_amounts


def _requires_two_approvers(
    open_exposure_vnd: int,
    is_book_change: bool,
    is_customer_money: bool,
    priority: Priority,
) -> bool:
    return (
        abs(open_exposure_vnd) > MAKER_CHECKER_THRESHOLD_VND
        or is_book_change
        or is_customer_money
        or priority == Priority.P0
    )


def _build_result(
    *,
    graph: EvidenceGraph,
    forecast: ContractForecast,
    as_of_date: date,
    expected_net_vnd: int,
    actual_received_vnd: int,
    gap_vnd: int,
    open_exposure_vnd: int,
    overdue_days: int,
    exception_code: ExceptionCode,
    priority: Priority,
    is_customer_money: bool = False,
    is_book_change: bool = False,
) -> EvaluationResult:
    return EvaluationResult(
        merchant_id=graph.merchant_id,
        order_id=graph.order_id,
        as_of_date=as_of_date,
        expected_net_vnd=expected_net_vnd,
        actual_received_vnd=actual_received_vnd,
        gap_vnd=gap_vnd,
        open_exposure_vnd=open_exposure_vnd,
        is_customer_money=is_customer_money,
        is_book_change=is_book_change,
        overdue_days=overdue_days,
        exception_code=exception_code,
        priority=priority,
        requires_two_approvers=_requires_two_approvers(
            open_exposure_vnd=open_exposure_vnd,
            is_book_change=is_book_change,
            is_customer_money=is_customer_money,
            priority=priority,
        ),
        rule_version=forecast.rule_version,
    )


def evaluate_order(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    as_of_date: Optional[date] = None,
) -> EvaluationResult:
    """Classify an order deterministically into an exception code, priority, and exposure."""
    effective_as_of = as_of_date or SANDBOX_AS_OF_DATE
    metrics = reconcile_amounts(graph, forecast, as_of_date=effective_as_of)
    order = graph.order

    if graph.contract is None:
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=metrics.actual_received_vnd,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=0,
            overdue_days=0,
            exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
            priority=Priority.P2,
        )

    # Rule 1 (P0): Customer money — gateway refund failed (or succeeded while merchant still holds funds)
    failed_refund_req = 0
    failed_captured = 0
    unsynced_refund_req = 0
    unsynced_captured = 0
    for p in graph.payments:
        req = p.refund_requested_vnd
        if req > 0:
            if p.refund_status == "FAILED":
                failed_refund_req += req
                failed_captured += p.captured_vnd
            elif p.refund_status == "SUCCEEDED" and metrics.actual_received_vnd >= req:
                unsynced_refund_req += req
                unsynced_captured += p.captured_vnd

    if failed_refund_req > 0 or unsynced_refund_req > 0:
        if failed_refund_req > 0:
            refund_requested_vnd = failed_refund_req
            captured_total = failed_captured
        else:
            refund_requested_vnd = unsynced_refund_req
            captured_total = unsynced_captured
        held_cash = metrics.actual_received_vnd if metrics.actual_received_vnd > 0 else captured_total
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=0,
            actual_received_vnd=held_cash,
            gap_vnd=held_cash,
            open_exposure_vnd=refund_requested_vnd,
            overdue_days=compute_overdue_days(effective_as_of, order.order_timestamp.date()),
            exception_code=ExceptionCode.REFUND_NOT_SYNCED,
            priority=Priority.P0,
            is_customer_money=True,
        )

    # Rule 2 (P4): No cash received yet, but still within SLA + grace period
    if metrics.actual_received_vnd == 0 and effective_as_of <= forecast.grace_until_date:
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=0,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=0,
            overdue_days=0,
            exception_code=ExceptionCode.NO_ACTION_WAIT,
            priority=Priority.P4,
        )

    # Rule 3 (P1): COD delivered with signed POD, unremitted/under-remitted past grace period
    cod = graph.carrier_cod
    if (
        order.channel == PaymentChannel.COD
        and cod is not None
        and cod.pod_signed
        and metrics.actual_received_vnd < forecast.expected_net_vnd
        and effective_as_of > forecast.grace_until_date
    ):
        exposure = forecast.expected_net_vnd - metrics.actual_received_vnd
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=metrics.actual_received_vnd,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=exposure,
            overdue_days=metrics.overdue_days,
            exception_code=ExceptionCode.COD_NOT_REMITTED,
            priority=Priority.P1,
        )

    # Rule 3b: COD past grace without signed POD cannot be claimed -> ABSTAIN_MISSING_EVIDENCE
    if (
        order.channel == PaymentChannel.COD
        and cod is not None
        and not cod.pod_signed
        and metrics.actual_received_vnd == 0
        and effective_as_of > forecast.grace_until_date
    ):
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=0,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=0,
            overdue_days=0,
            exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
            priority=Priority.P2,
        )

    # Rule 4 (P2): Provider charged fee above contractual fee
    if graph.settlements and metrics.fee_charged_vnd > forecast.expected_fees_vnd:
        fee_overcharge = metrics.fee_charged_vnd - forecast.expected_fees_vnd
        shortfall = (
            forecast.expected_net_vnd - metrics.actual_received_vnd
            if metrics.actual_received_vnd > 0
            else fee_overcharge
        )
        exposure = max(fee_overcharge, shortfall)
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=metrics.actual_received_vnd,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=exposure,
            overdue_days=metrics.overdue_days,
            exception_code=ExceptionCode.FEE_ABOVE_CONTRACT,
            priority=Priority.P2,
        )

    # Rule 5 (P2): Short payout, chargeback debit (< 0), or missing bank settlement past grace period
    if metrics.actual_received_vnd < forecast.expected_net_vnd and (
        metrics.actual_received_vnd != 0 or effective_as_of > forecast.grace_until_date
    ):
        if not graph.payments and cod is None and not graph.settlements:
            return _build_result(
                graph=graph,
                forecast=forecast,
                as_of_date=effective_as_of,
                expected_net_vnd=forecast.expected_net_vnd,
                actual_received_vnd=metrics.actual_received_vnd,
                gap_vnd=metrics.gap_vnd,
                open_exposure_vnd=0,
                overdue_days=0,
                exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
                priority=Priority.P2,
            )
        shortfall = forecast.expected_net_vnd - metrics.actual_received_vnd
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=metrics.actual_received_vnd,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=shortfall,
            overdue_days=metrics.overdue_days,
            exception_code=ExceptionCode.SHORT_PAYOUT,
            priority=Priority.P2,
        )

    # Rule 6 (P3): Cash matches expected net, but AR sub-ledger still open
    if metrics.actual_received_vnd >= forecast.expected_net_vnd and metrics.gl_open_ar_vnd > 0:
        return _build_result(
            graph=graph,
            forecast=forecast,
            as_of_date=effective_as_of,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=metrics.actual_received_vnd,
            gap_vnd=metrics.gap_vnd,
            open_exposure_vnd=0,
            overdue_days=metrics.overdue_days,
            exception_code=ExceptionCode.BOOK_VS_PAYOUT,
            priority=Priority.P3,
            is_book_change=True,
        )

    # Cleanly settled / no action needed
    return _build_result(
        graph=graph,
        forecast=forecast,
        as_of_date=effective_as_of,
        expected_net_vnd=forecast.expected_net_vnd,
        actual_received_vnd=metrics.actual_received_vnd,
        gap_vnd=metrics.gap_vnd,
        open_exposure_vnd=0,
        overdue_days=0,
        exception_code=ExceptionCode.NO_ACTION_WAIT,
        priority=Priority.P4,
    )
