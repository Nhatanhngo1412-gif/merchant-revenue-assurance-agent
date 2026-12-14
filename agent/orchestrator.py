"""US-06 — Investigation orchestrator: EvidenceGraph -> ContractForecast -> EvaluationResult -> AgentProposal.

Key invariants:
- 0% LLM math: all VND figures and settlement dates come from deterministic Python.
- Mandatory pre-LLM PII leak guard (`assert_no_raw_pii` via `ensure_no_raw_pii_in_payload`).
- OpenAI `gpt-4o-mini` integration (reads `OPENAI_API_KEY` from `.env`), with deterministic
  fallback (`deterministic_draft`) whenever `OPENAI_API_KEY` is absent (so CI pytest always passes).
- Output always validated via `AgentProposal` (missing `source_record_ids` or `confidence < 0.5`
  forces `ExceptionCode.ABSTAIN_MISSING_EVIDENCE`).
"""

from __future__ import annotations

from datetime import date, timedelta
import importlib
import json
import os
from typing import Any, Callable, Optional

from dotenv import load_dotenv

from agent.validator import (
    MIN_CONFIDENCE_THRESHOLD,
    ensure_no_raw_pii_in_payload,
    validate_and_finalize_proposal,
)
from analyze.identity_graph import build_evidence_graph, normalize_reference
from analyze.pii_masker import mask_order_record, scrub_free_text
from analyze.tenant_guard import ScopedRepository
from data.schemas import (
    AgentProposal,
    BankTxnRecord,
    CarrierCODRecord,
    ContractForecast,
    ContractRule,
    EvaluationResult,
    EvidenceEdge,
    EvidenceGraph,
    ExceptionCode,
    GLEntryRecord,
    MAKER_CHECKER_THRESHOLD_VND,
    OrderRecord,
    PaymentChannel,
    PaymentRecord,
    Priority,
    SettlementRecord,
)
from data.seed import SANDBOX_AS_OF_DATE
from prompt.templates import (
    PROMPT_VERSION,
    SYSTEM_PROMPT_INVESTIGATION,
    build_investigation_user_prompt,
)

# Vietnam national public holidays in 2026 (used by VN business-day calendar fallback)
_VN_HOLIDAYS_2026: frozenset[date] = frozenset(
    {
        date(2026, 1, 1),   # New Year
        date(2026, 2, 16),  # Tet Holiday
        date(2026, 2, 17),
        date(2026, 2, 18),
        date(2026, 2, 19),
        date(2026, 2, 20),
        date(2026, 4, 26),  # Hung Kings
        date(2026, 4, 27),  # Observed
        date(2026, 4, 30),  # Reunification Day
        date(2026, 5, 1),   # Labor Day
        date(2026, 9, 2),   # National Day
        date(2026, 9, 3),
    }
)

PRIORITY_DEADLINE_HOURS: dict[Priority, int] = {
    Priority.P0: 24,
    Priority.P1: 48,
    Priority.P2: 72,
    Priority.P3: 96,
    Priority.P4: 120,
}

OWNER_BY_EXCEPTION: dict[ExceptionCode, str] = {
    ExceptionCode.REFUND_NOT_SYNCED: "ops-refund-desk",
    ExceptionCode.COD_NOT_REMITTED: "ops-carrier-desk",
    ExceptionCode.FEE_ABOVE_CONTRACT: "ops-provider-settlement",
    ExceptionCode.SHORT_PAYOUT: "ops-provider-settlement",
    ExceptionCode.BOOK_VS_PAYOUT: "finance-bookkeeping",
    ExceptionCode.NO_ACTION_WAIT: "ops-monitoring",
    ExceptionCode.ABSTAIN_MISSING_EVIDENCE: "ops-case-owner",
}

ACTION_BY_EXCEPTION: dict[ExceptionCode, str] = {
    ExceptionCode.REFUND_NOT_SYNCED: (
        "Khởi tạo lệnh hoàn tiền khách hàng P0 (SLA 24h), đối chiếu gateway và trình 2 người duyệt Maker-Checker."
    ),
    ExceptionCode.COD_NOT_REMITTED: (
        "Gửi thư khiếu nại COD quá hạn kèm vận đơn/POD và điều khoản SLA cho nhà vận chuyển, yêu cầu đối soát hoàn tiền."
    ),
    ExceptionCode.FEE_ABOVE_CONTRACT: (
        "Gửi thư khiếu nại sai rail thẻ / thu dư phí kèm đối chiếu barem hợp đồng, yêu cầu hoàn phần phí chênh lệch."
    ),
    ExceptionCode.SHORT_PAYOUT: (
        "Khiếu nại thiếu tiền quyết toán (short payout) theo batch settlement và yêu cầu bù đủ net VND."
    ),
    ExceptionCode.BOOK_VS_PAYOUT: (
        "Lập bút toán điều chỉnh sổ phụ phải thu (131_AR) cho khớp tiền thực nhận tại ngân hàng — không dịch chuyển tiền."
    ),
    ExceptionCode.NO_ACTION_WAIT: (
        "Lập biên bản NO ACTION / WAIT — giao dịch hợp lệ trong hạn SLA / sau giờ cut-off, tiếp tục theo dõi."
    ),
    ExceptionCode.ABSTAIN_MISSING_EVIDENCE: (
        "Tạm dừng kết luận (ABSTAIN) — yêu cầu bổ sung chứng từ gốc trước khi ra quyết định."
    ),
}


def _is_vn_business_day(d: date) -> bool:
    return d.weekday() < 5 and d not in _VN_HOLIDAYS_2026


def _add_vn_business_days(start: date, business_days: int) -> date:
    current = start
    added = 0
    while added < business_days:
        current += timedelta(days=1)
        if _is_vn_business_day(current):
            added += 1
    return current


def _next_vn_business_day(d: date) -> date:
    nxt = d + timedelta(days=1)
    while not _is_vn_business_day(nxt):
        nxt += timedelta(days=1)
    return nxt


def _load_external_callable(module_candidates: tuple[str, ...], func_name: str) -> Optional[Callable[..., Any]]:
    for mod_name in module_candidates:
        try:
            mod = importlib.import_module(mod_name)
        except ImportError:
            continue
        fn = getattr(mod, func_name, None)
        if callable(fn):
            return fn
    return None


def compute_forecast(graph: EvidenceGraph) -> ContractForecast:
    """Deterministic integer-VND contractual forecast (delegates to forecast/ when merged)."""
    external_fn = _load_external_callable(
        ("forecast.contract_math", "forecast.engine", "forecast"),
        "compute_forecast",
    )
    if external_fn is not None:
        try:
            result = external_fn(graph)
            if isinstance(result, ContractForecast):
                return result
        except TypeError:
            pass

    order = graph.order
    contract = graph.contract
    order_dt = order.order_timestamp
    order_date = order_dt.date()

    if contract is None:
        return ContractForecast(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            rule_id="RULE-MISSING",
            rule_version="missing",
            gross_vnd=order.order_value_vnd + order.buyer_shipping_vnd + order.platform_subsidy_vnd,
            expected_fees_vnd=0,
            expected_net_vnd=order.order_value_vnd + order.buyer_shipping_vnd + order.platform_subsidy_vnd,
            expected_payout_date=order_date,
            grace_until_date=order_date,
            after_cutoff=False,
        )

    after_cutoff = (order_dt.hour, order_dt.minute) > (contract.cutoff_hour, contract.cutoff_minute)
    effective_date = _next_vn_business_day(order_date) if after_cutoff else order_date
    expected_payout_date = _add_vn_business_days(effective_date, contract.sla_business_days)
    grace_until_date = expected_payout_date + timedelta(days=contract.grace_days)

    gross_vnd = order.order_value_vnd + order.buyer_shipping_vnd + order.platform_subsidy_vnd
    base_fee = (order.order_value_vnd * contract.fee_bps) // 10_000 + contract.fixed_fee_vnd
    vat_fee = (base_fee * contract.vat_on_fee_bps) // 10_000

    shipping_deduction = 0
    if order.channel == PaymentChannel.COD:
        if graph.carrier_cod is not None:
            shipping_deduction = graph.carrier_cod.shipping_cost_vnd
        else:
            shipping_deduction = order.buyer_shipping_vnd

    expected_fees_vnd = base_fee + vat_fee + shipping_deduction
    expected_net_vnd = gross_vnd - expected_fees_vnd

    return ContractForecast(
        merchant_id=graph.merchant_id,
        order_id=graph.order_id,
        rule_id=contract.rule_id,
        rule_version=contract.rule_version,
        gross_vnd=int(gross_vnd),
        expected_fees_vnd=int(expected_fees_vnd),
        expected_net_vnd=int(expected_net_vnd),
        expected_payout_date=expected_payout_date,
        grace_until_date=grace_until_date,
        after_cutoff=after_cutoff,
    )


def evaluate_order(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    as_of_date: Optional[date] = None,
) -> EvaluationResult:
    """Deterministic reconciliation evaluator (delegates to evaluate/ when merged)."""
    today = as_of_date or SANDBOX_AS_OF_DATE
    external_fn = _load_external_callable(
        ("evaluate.reconciler", "evaluate.engine", "evaluate"),
        "evaluate_order",
    )
    if external_fn is not None:
        try:
            result = external_fn(graph, forecast, today)
            if isinstance(result, EvaluationResult):
                return result
        except TypeError:
            pass

    order = graph.order
    bank_received = sum(t.amount_vnd for t in graph.bank_txns)
    settled_net = sum(s.net_settled_vnd for s in graph.settlements)
    fees_charged = sum(s.fee_charged_vnd for s in graph.settlements)
    gl_open_ar = sum(g.receivable_open_vnd for g in graph.gl_entries)
    cod = graph.carrier_cod

    # 1. Missing contract -> abstain
    if graph.contract is None:
        return EvaluationResult(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            as_of_date=today,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=int(bank_received),
            gap_vnd=int(forecast.expected_net_vnd - bank_received),
            open_exposure_vnd=0,
            is_customer_money=False,
            is_book_change=False,
            overdue_days=0,
            exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
            priority=Priority.P2,
            requires_two_approvers=False,
            rule_version=forecast.rule_version,
        )

    # 2. P0 Customer money: refund failed at gateway or refund not synced while merchant holds funds
    failed_refund = sum(
        p.refund_requested_vnd
        for p in graph.payments
        if p.refund_requested_vnd > 0 and p.refund_status == "FAILED"
    )
    succeeded_refund = sum(
        p.refund_requested_vnd
        for p in graph.payments
        if p.refund_requested_vnd > 0 and p.refund_status == "SUCCEEDED"
    )
    held_cash = bank_received if bank_received > 0 else settled_net
    if (failed_refund > 0 and held_cash > 0) or (succeeded_refund > 0 and not graph.settlements):
        exposure = held_cash if failed_refund > 0 else succeeded_refund
        overdue_days = max(0, (today - order.order_timestamp.date()).days)
        return EvaluationResult(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            as_of_date=today,
            expected_net_vnd=0,
            actual_received_vnd=int(held_cash),
            gap_vnd=int(0 - held_cash),
            open_exposure_vnd=int(exposure),
            is_customer_money=True,
            is_book_change=False,
            overdue_days=overdue_days,
            exception_code=ExceptionCode.REFUND_NOT_SYNCED,
            priority=Priority.P0,
            requires_two_approvers=True,
            rule_version=forecast.rule_version,
        )

    # 3. P1 COD not remitted past grace period
    if order.channel == PaymentChannel.COD and cod is not None:
        actual_cod_in = bank_received if bank_received > 0 else cod.remitted_vnd
        if cod.pod_signed and actual_cod_in < forecast.expected_net_vnd:
            if today > forecast.grace_until_date:
                gap = forecast.expected_net_vnd - actual_cod_in
                overdue_days = max(0, (today - forecast.expected_payout_date).days)
                return EvaluationResult(
                    merchant_id=graph.merchant_id,
                    order_id=graph.order_id,
                    as_of_date=today,
                    expected_net_vnd=forecast.expected_net_vnd,
                    actual_received_vnd=int(actual_cod_in),
                    gap_vnd=int(gap),
                    open_exposure_vnd=int(gap),
                    is_customer_money=False,
                    is_book_change=False,
                    overdue_days=overdue_days,
                    exception_code=ExceptionCode.COD_NOT_REMITTED,
                    priority=Priority.P1,
                    requires_two_approvers=abs(gap) > MAKER_CHECKER_THRESHOLD_VND,
                    rule_version=forecast.rule_version,
                )

    # 4. P2 Fee above contract (e.g., wrong card rail domestic -> international)
    if (
        graph.settlements
        and fees_charged > forecast.expected_fees_vnd
        and bank_received > 0
        and bank_received < forecast.expected_net_vnd
    ):
        gap = forecast.expected_net_vnd - bank_received
        overdue_days = max(0, (today - forecast.expected_payout_date).days)
        return EvaluationResult(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            as_of_date=today,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=int(bank_received),
            gap_vnd=int(gap),
            open_exposure_vnd=int(gap),
            is_customer_money=False,
            is_book_change=False,
            overdue_days=overdue_days,
            exception_code=ExceptionCode.FEE_ABOVE_CONTRACT,
            priority=Priority.P2,
            requires_two_approvers=abs(gap) > MAKER_CHECKER_THRESHOLD_VND,
            rule_version=forecast.rule_version,
        )

    # 5. P2 Short payout / missing bank settlement after grace period
    if bank_received < forecast.expected_net_vnd and today > forecast.grace_until_date:
        if not graph.payments and cod is None and not graph.settlements:
            return EvaluationResult(
                merchant_id=graph.merchant_id,
                order_id=graph.order_id,
                as_of_date=today,
                expected_net_vnd=forecast.expected_net_vnd,
                actual_received_vnd=int(bank_received),
                gap_vnd=int(forecast.expected_net_vnd - bank_received),
                open_exposure_vnd=0,
                is_customer_money=False,
                is_book_change=False,
                overdue_days=0,
                exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
                priority=Priority.P2,
                requires_two_approvers=False,
                rule_version=forecast.rule_version,
            )
        gap = forecast.expected_net_vnd - bank_received
        overdue_days = max(0, (today - forecast.expected_payout_date).days)
        return EvaluationResult(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            as_of_date=today,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=int(bank_received),
            gap_vnd=int(gap),
            open_exposure_vnd=int(gap),
            is_customer_money=False,
            is_book_change=False,
            overdue_days=overdue_days,
            exception_code=ExceptionCode.SHORT_PAYOUT,
            priority=Priority.P2,
            requires_two_approvers=abs(gap) > MAKER_CHECKER_THRESHOLD_VND,
            rule_version=forecast.rule_version,
        )

    # 6. P3 Book vs Payout: bank received matches expected, but AR sub-ledger still open
    if bank_received >= forecast.expected_net_vnd and gl_open_ar > 0:
        overdue_days = max(0, (today - forecast.expected_payout_date).days)
        return EvaluationResult(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            as_of_date=today,
            expected_net_vnd=forecast.expected_net_vnd,
            actual_received_vnd=int(bank_received),
            gap_vnd=int(forecast.expected_net_vnd - bank_received),
            open_exposure_vnd=0,
            is_customer_money=False,
            is_book_change=True,
            overdue_days=overdue_days,
            exception_code=ExceptionCode.BOOK_VS_PAYOUT,
            priority=Priority.P3,
            requires_two_approvers=True,
            rule_version=forecast.rule_version,
        )

    # 7. P4 Within SLA / cut-off or cleanly settled
    return EvaluationResult(
        merchant_id=graph.merchant_id,
        order_id=graph.order_id,
        as_of_date=today,
        expected_net_vnd=forecast.expected_net_vnd,
        actual_received_vnd=int(bank_received),
        gap_vnd=int(forecast.expected_net_vnd - bank_received) if bank_received > 0 else 0,
        open_exposure_vnd=0,
        is_customer_money=False,
        is_book_change=False,
        overdue_days=0,
        exception_code=ExceptionCode.NO_ACTION_WAIT,
        priority=Priority.P4,
        requires_two_approvers=False,
        rule_version=forecast.rule_version,
    )


def analyze_order_pipeline(
    repo: ScopedRepository,
    order_id: str,
    as_of_date: Optional[date] = None,
) -> tuple[EvidenceGraph, ContractForecast, EvaluationResult]:
    """Run build_evidence_graph -> compute_forecast -> evaluate_order for one order."""
    graph = build_evidence_graph(repo, order_id)
    forecast = compute_forecast(graph)
    evaluation = evaluate_order(graph, forecast, as_of_date=as_of_date)
    return graph, forecast, evaluation


def _compute_missing_evidence(graph: EvidenceGraph, evaluation: EvaluationResult) -> list[str]:
    missing: list[str] = []
    if graph.contract is None:
        missing.append("missing_contract_rule")
    if graph.order.channel == PaymentChannel.COD:
        if graph.carrier_cod is None:
            missing.append("missing_carrier_cod_waybill")
        elif not graph.carrier_cod.pod_signed:
            missing.append("missing_signed_pod")
    else:
        if not graph.payments:
            missing.append("missing_payment_record")
    if evaluation.exception_code not in (ExceptionCode.NO_ACTION_WAIT,) and not graph.bank_txns:
        missing.append("missing_bank_credit_txn")
    fuzzy_edges = [e for e in graph.edges if e.match_method != "exact_id"]
    if fuzzy_edges:
        missing.append(f"non_exact_identity_links:{len(fuzzy_edges)}")
    return missing


def _compute_confidence(graph: EvidenceGraph, evaluation: EvaluationResult, missing: list[str]) -> float:
    if evaluation.exception_code == ExceptionCode.ABSTAIN_MISSING_EVIDENCE:
        return 0.35
    score = 0.72
    if graph.contract is not None:
        score += 0.08
    if graph.payments or graph.carrier_cod is not None:
        score += 0.08
    if graph.settlements or graph.bank_txns:
        score += 0.07
    if graph.gl_entries:
        score += 0.03
    hard_missing = [m for m in missing if not m.startswith("non_exact") and m != "missing_bank_credit_txn"]
    score -= 0.08 * len(hard_missing)
    fuzzy_count = sum(1 for e in graph.edges if e.match_method == "amount_window_fuzzy")
    score -= 0.04 * fuzzy_count
    return round(max(0.55, min(0.98, score)), 2)


def _summarize_case(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    evaluation: EvaluationResult,
) -> tuple[str, str]:
    code = evaluation.exception_code
    order = graph.order
    if code == ExceptionCode.COD_NOT_REMITTED:
        cod = graph.carrier_cod
        wb = cod.waybill_id if cod else "N/A"
        delivered = cod.delivered_date.isoformat() if (cod and cod.delivered_date) else "N/A"
        root = (
            f"Đơn COD {order.order_id} (vận đơn {wb}, đã giao POD ngày {delivered}) quá hạn {evaluation.overdue_days} ngày "
            f"so với hạn thanh toán {forecast.expected_payout_date.isoformat()}; dự kiến nhận {forecast.expected_net_vnd:,}đ "
            f"nhưng thực nhận {evaluation.actual_received_vnd:,}đ (chênh lệch {evaluation.open_exposure_vnd:,}đ)."
        )
        alt = "Nhà vận chuyển có thể giữ tạm tiền COD để cấn trừ công nợ kỳ sau hoặc gộp vào bảng kê muộn."
        return root, alt
    if code == ExceptionCode.REFUND_NOT_SYNCED:
        root = (
            f"Đơn {order.order_id} phát sinh hoàn tiền lỗi (FAILED) ở cổng thanh toán trong khi tiền {evaluation.actual_received_vnd:,}đ "
            f"đã về merchant — merchant đang giữ thừa tiền khách hàng {evaluation.open_exposure_vnd:,}đ (P0, SLA 24h)."
        )
        alt = "Khách hàng có thể đã được ngân hàng phát hành hoàn tiền tự động (chargeback/reversal) chưa đồng bộ về bảng kê."
        return root, alt
    if code == ExceptionCode.FEE_ABOVE_CONTRACT:
        charged = sum(s.fee_charged_vnd for s in graph.settlements)
        rails = sorted({p.card_rail for p in graph.payments if p.card_rail})
        rail_txt = f" (rail ghi nhận: {', '.join(rails)})" if rails else ""
        root = (
            f"Đơn thẻ {order.order_id}{rail_txt} bị thu phí {charged:,}đ vượt mức hợp đồng {forecast.expected_fees_vnd:,}đ "
            f"(dư {evaluation.open_exposure_vnd:,}đ; thực nhận {evaluation.actual_received_vnd:,}đ vs dự kiến {forecast.expected_net_vnd:,}đ)."
        )
        alt = "Thẻ khách hàng có thể là thẻ đồng thương hiệu/quốc tế hoặc bảng phí mới chưa được cập nhật vào hợp đồng."
        return root, alt
    if code == ExceptionCode.SHORT_PAYOUT:
        root = (
            f"Đơn {order.order_id} quá hạn {evaluation.overdue_days} ngày, thực nhận {evaluation.actual_received_vnd:,}đ "
            f"thiếu {evaluation.open_exposure_vnd:,}đ so với net hợp đồng {forecast.expected_net_vnd:,}đ."
        )
        alt = "Giao dịch có thể bị tách sang batch quyết toán kế tiếp hoặc bị đối tác tạm giữ kiểm tra rủi ro."
        return root, alt
    if code == ExceptionCode.BOOK_VS_PAYOUT:
        open_ar = sum(g.receivable_open_vnd for g in graph.gl_entries)
        root = (
            f"Đơn {order.order_id} đã nhận đủ {evaluation.actual_received_vnd:,}đ về ngân hàng khớp hợp đồng "
            f"({forecast.expected_net_vnd:,}đ), nhưng sổ phụ phải thu vẫn treo {open_ar:,}đ — lỗi đồng bộ sổ sách, không thiếu tiền."
        )
        alt = "Bút toán cấn trừ công nợ tự động không khớp mã giao dịch do nội dung chuyển khoản rút gọn."
        return root, alt
    if code == ExceptionCode.NO_ACTION_WAIT:
        if forecast.after_cutoff and evaluation.actual_received_vnd == 0:
            root = (
                f"Đơn {order.order_id} phát sinh lúc {order.order_timestamp.strftime('%H:%M %d/%m/%Y')} "
                f"(sau giờ cut-off), vẫn trong hạn thanh toán dự kiến {forecast.expected_payout_date.isoformat()} — 0đ exposure."
            )
            alt = "Nếu sau ngày grace tiền vẫn chưa về ngân hàng, hệ thống sẽ tự động chuyển sang cảnh báo quá hạn."
        else:
            root = (
                f"Đơn {order.order_id} đã khớp dòng tiền trong hạn SLA "
                f"(dự kiến {forecast.expected_net_vnd:,}đ, thực nhận {evaluation.actual_received_vnd:,}đ) — không cần xử lý."
            )
            alt = "Không có dấu hiệu bất thường tại ngày đối soát hiện tại."
        return root, alt
    return (
        f"Đơn {order.order_id} thiếu chứng từ đối soát cần thiết — chủ động ABSTAIN.",
        "Cần bổ sung hợp đồng hoặc sao kê đối tác/ngân hàng để đánh giá lại.",
    )


def _build_draft_text(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    evaluation: EvaluationResult,
    root_cause: str,
    action: str,
    required_approvers: int,
    deadline_hours: int,
) -> str:
    try:
        from recommend.evidence_pack import generate_action_draft

        draft = generate_action_draft(graph, forecast, evaluation)
        return draft["combined_text"]
    except Exception:
        return (
            f"[RevGuard Draft | {evaluation.exception_code.value} | {evaluation.priority.value}]\n"
            f"Đơn hàng: {graph.order_id} ({graph.merchant_id})\n"
            f"Nguyên nhân: {root_cause}\n"
            f"Hành động đề xuất: {action}\n"
            f"SLA: {deadline_hours}h · Yêu cầu duyệt Maker-Checker: {required_approvers} người.\n"
            f"Chứng từ trích dẫn: {', '.join(graph.source_record_ids)}"
        )


def deterministic_draft(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    evaluation: EvaluationResult,
) -> dict[str, Any]:
    """Deterministic fallback draft used whenever OPENAI_API_KEY is absent (CI-safe)."""
    missing = _compute_missing_evidence(graph, evaluation)
    confidence = _compute_confidence(graph, evaluation, missing)
    root_cause, alternative = _summarize_case(graph, forecast, evaluation)
    code = evaluation.exception_code
    action = ACTION_BY_EXCEPTION[code]
    deadline_hours = PRIORITY_DEADLINE_HOURS[evaluation.priority]

    if code == ExceptionCode.BOOK_VS_PAYOUT:
        amount_at_stake = sum(g.receivable_open_vnd for g in graph.gl_entries)
    else:
        amount_at_stake = abs(evaluation.open_exposure_vnd)

    required_approvers = 2 if (
        evaluation.requires_two_approvers
        or amount_at_stake > MAKER_CHECKER_THRESHOLD_VND
        or evaluation.priority == Priority.P0
        or code == ExceptionCode.BOOK_VS_PAYOUT
    ) else 1

    draft_text = _build_draft_text(
        graph,
        forecast,
        evaluation,
        root_cause,
        action,
        required_approvers,
        deadline_hours,
    )

    return {
        "proposal_id": f"PROP-{graph.merchant_id}-{graph.order_id}",
        "merchant_id": graph.merchant_id,
        "order_id": graph.order_id,
        "exception_code": code,
        "priority": evaluation.priority,
        "amount_at_stake_vnd": int(max(0, amount_at_stake)),
        "root_cause_summary": root_cause,
        "recommended_action": action,
        "accountable_owner": OWNER_BY_EXCEPTION[code],
        "required_approvers": required_approvers,
        "deadline_hours": deadline_hours,
        "confidence": confidence,
        "source_record_ids": list(graph.source_record_ids),
        "alternative_explanation": alternative,
        "missing_evidence": missing,
        "draft_text": draft_text,
        "rule_version": forecast.rule_version,
    }


def _call_openai_narrative(
    api_key: str,
    user_prompt: str,
    model: str = "gpt-4o-mini",
) -> Optional[dict[str, Any]]:
    """Invoke OpenAI gpt-4o-mini strictly for narrative synthesis (never for math)."""
    try:
        from openai import OpenAI
    except ImportError:
        return None

    try:
        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model=model,
            temperature=0.0,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_INVESTIGATION},
                {"role": "user", "content": user_prompt},
            ],
        )
        content = response.choices[0].message.content or "{}"
        parsed = json.loads(content)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def investigate_order(
    repo: ScopedRepository,
    order_id: str,
    use_llm: bool = True,
    *,
    as_of_date: Optional[date] = None,
    llm_caller: Optional[Callable[[str, str], Optional[dict[str, Any]]]] = None,
) -> AgentProposal:
    """End-to-end read-only investigation producing a validated AgentProposal.

    Pipeline:
    1. Tenant-scoped raw order fetch (strictly for TenantIsolationError & raw PII assertion).
    2. `build_evidence_graph` -> `compute_forecast` -> `evaluate_order`.
    3. Build deterministic base draft (`deterministic_draft`).
    4. Run mandatory `assert_no_raw_pii` check before any prompt can reach OpenAI.
    5. Optionally synthesize narrative via OpenAI `gpt-4o-mini` if `use_llm=True` and
       `OPENAI_API_KEY` is configured in `.env`; otherwise cleanly use `deterministic_draft`.
    6. Validate through `AgentProposal` (empty `source_record_ids` or `confidence < 0.5`
       forces `ExceptionCode.ABSTAIN_MISSING_EVIDENCE`).
    """
    raw_order = repo.get_order(order_id)
    if raw_order is None:
        raise KeyError(f"Order '{order_id}' not found for tenant '{repo.tenant.merchant_id}'.")

    graph, forecast, evaluation = analyze_order_pipeline(repo, order_id, as_of_date=as_of_date)
    candidate = deterministic_draft(graph, forecast, evaluation)

    # Mandatory pre-LLM PII leak guard on the exact prompt payload
    user_prompt = build_investigation_user_prompt(graph, forecast, evaluation)
    ensure_no_raw_pii_in_payload(user_prompt, raw_order=raw_order)

    if use_llm:
        load_dotenv(override=False)
        api_key = os.getenv("OPENAI_API_KEY", "").strip()
        if api_key and not api_key.startswith("your_") and api_key != "sk-...":
            caller = llm_caller or (lambda _sys, usr: _call_openai_narrative(api_key, usr))
            llm_output = caller(SYSTEM_PROMPT_INVESTIGATION, user_prompt)
            if isinstance(llm_output, dict):
                # Merge ONLY narrative fields; deterministic money/priority/approver math stays untouched
                for field in ("root_cause_summary", "recommended_action", "alternative_explanation", "draft_text"):
                    val = llm_output.get(field)
                    if isinstance(val, str) and val.strip():
                        candidate[field] = val.strip()
                if isinstance(llm_output.get("missing_evidence"), list):
                    candidate["missing_evidence"] = [str(x) for x in llm_output["missing_evidence"]]
                if "confidence" in llm_output:
                    try:
                        candidate["confidence"] = float(llm_output["confidence"])
                    except (TypeError, ValueError):
                        pass
                if isinstance(llm_output.get("source_record_ids"), list):
                    candidate["source_record_ids"] = [str(x) for x in llm_output["source_record_ids"]]

    return validate_and_finalize_proposal(
        candidate,
        allowed_source_ids=graph.source_record_ids,
        min_confidence=MIN_CONFIDENCE_THRESHOLD,
    )


def evaluate_merchant_orders(
    repo: ScopedRepository,
    as_of_date: Optional[date] = None,
) -> list[tuple[OrderRecord, ContractForecast, EvaluationResult]]:
    """Fast tenant-scoped batch evaluation of all orders for one merchant (7 queries total)."""
    today = as_of_date or SANDBOX_AS_OF_DATE
    orders = repo.list_orders(limit=5000)
    contracts: dict[PaymentChannel, Optional[ContractRule]] = {
        ch: repo.get_contract(ch) for ch in PaymentChannel
    }
    all_payments = repo.list_payments()
    all_settlements = repo.list_settlements()
    all_cod = repo.list_carrier_cod()
    all_bank = repo.list_bank_txns()
    all_gl = repo.list_gl_entries()

    # Pre-index by exact order_id and normalized external_ref for O(1) lookup
    pay_by_oid: dict[str, list[PaymentRecord]] = {}
    pay_by_ext: dict[str, list[PaymentRecord]] = {}
    for p in all_payments:
        if p.order_id:
            pay_by_oid.setdefault(p.order_id, []).append(p)
        n_ext = normalize_reference(p.external_ref)
        if n_ext:
            pay_by_ext.setdefault(n_ext, []).append(p)

    set_by_oid: dict[str, list[SettlementRecord]] = {}
    set_by_ext: dict[str, list[SettlementRecord]] = {}
    for s in all_settlements:
        if s.order_id:
            set_by_oid.setdefault(s.order_id, []).append(s)
        n_ext = normalize_reference(s.external_ref)
        if n_ext:
            set_by_ext.setdefault(n_ext, []).append(s)

    cod_by_oid: dict[str, CarrierCODRecord] = {}
    cod_by_ext: dict[str, CarrierCODRecord] = {}
    for c in all_cod:
        if c.order_id:
            cod_by_oid[c.order_id] = c
        n_ext = normalize_reference(c.external_ref)
        if n_ext:
            cod_by_ext[n_ext] = c

    gl_by_oid: dict[str, list[GLEntryRecord]] = {}
    for g in all_gl:
        if g.order_id:
            gl_by_oid.setdefault(g.order_id, []).append(g)

    bank_prepped: list[tuple[BankTxnRecord, str]] = [
        (b, normalize_reference(b.memo)) for b in all_bank
    ]
    bank_by_batch: dict[str, list[BankTxnRecord]] = {}
    for b in all_bank:
        if b.batch_ref:
            bank_by_batch.setdefault(b.batch_ref, []).append(b)

    results: list[tuple[OrderRecord, ContractForecast, EvaluationResult]] = []
    for raw_order in orders:
        oid = raw_order.order_id
        norm_oid = normalize_reference(oid)
        norm_ext = normalize_reference(raw_order.order_ref_external)
        num_suffix = oid.rsplit("-", 1)[-1] if "-" in oid else ""
        contract = contracts.get(raw_order.channel)

        matched_payments = list(
            {p.payment_id: p for p in (pay_by_oid.get(oid, []) + pay_by_ext.get(norm_ext, []) + pay_by_ext.get(norm_oid, []))}.values()
        )
        matched_settlements = list(
            {s.settlement_id: s for s in (set_by_oid.get(oid, []) + set_by_ext.get(norm_ext, []) + set_by_ext.get(norm_oid, []))}.values()
        )
        matched_cod = cod_by_oid.get(oid) or cod_by_ext.get(norm_ext) or cod_by_ext.get(norm_oid)
        matched_gl = list(gl_by_oid.get(oid, []))

        batch_ids = {s.batch_id for s in matched_settlements}
        expected_amounts = {s.net_settled_vnd for s in matched_settlements}
        if matched_cod and matched_cod.remitted_vnd > 0:
            expected_amounts.add(matched_cod.remitted_vnd)

        matched_bank_map: dict[str, BankTxnRecord] = {}
        # Fast exact batch lookup first, then memo match
        for bid in batch_ids:
            for b in bank_by_batch.get(bid, []):
                if b.amount_vnd in expected_amounts:
                    matched_bank_map[b.bank_txn_id] = b
        for b, norm_memo in bank_prepped:
            if b.bank_txn_id in matched_bank_map:
                continue
            if (norm_oid and norm_oid in norm_memo) or (norm_ext and norm_ext in norm_memo):
                matched_bank_map[b.bank_txn_id] = b
            elif num_suffix and len(num_suffix) >= 4 and num_suffix in norm_memo and (
                not expected_amounts or b.amount_vnd in expected_amounts
            ):
                matched_bank_map[b.bank_txn_id] = b

        masked_order = mask_order_record(raw_order)
        scrubbed_bank = [
            b.model_copy(update={"memo": scrub_free_text(b.memo)})
            for b in matched_bank_map.values()
        ]
        scrubbed_gl = [
            g.model_copy(update={"narration": scrub_free_text(g.narration)})
            for g in matched_gl
        ]
        source_ids = [oid]
        if contract:
            source_ids.append(contract.rule_id)
        source_ids.extend(p.payment_id for p in matched_payments)
        source_ids.extend(s.settlement_id for s in matched_settlements)
        if matched_cod:
            source_ids.append(matched_cod.cod_id)
        source_ids.extend(b.bank_txn_id for b in scrubbed_bank)
        source_ids.extend(g.gl_id for g in scrubbed_gl)

        graph = EvidenceGraph(
            merchant_id=raw_order.merchant_id,
            order_id=oid,
            pii_masked=True,
            order=masked_order,
            contract=contract,
            payments=matched_payments,
            settlements=matched_settlements,
            carrier_cod=matched_cod,
            bank_txns=scrubbed_bank,
            gl_entries=scrubbed_gl,
            edges=[],
            source_record_ids=list(dict.fromkeys(source_ids)),
        )
        forecast = compute_forecast(graph)
        evaluation = evaluate_order(graph, forecast, as_of_date=today)
        results.append((masked_order, forecast, evaluation))
    return results
