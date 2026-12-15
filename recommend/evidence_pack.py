"""US-07 — Evidence Pack packager (JSON + Markdown) and tailored operational action drafts.

Bundles original supporting documents for human Maker-Checker review and UI download:
- Order (PII-masked)
- Waybill / POD
- Contract SLA clause
- Bank / Carrier statements (+ settlements, payments, GL entries)

Generates tailored bilingual Vietnamese/English action drafts for every exception class:
- COD_NOT_REMITTED (e.g. ORD-00047): Thư khiếu nại COD quá hạn
- REFUND_NOT_SYNCED (e.g. ORD-00373): Lệnh hoàn tiền khách hàng P0 (SLA 24h)
- FEE_ABOVE_CONTRACT (e.g. ORD-00412): Thư khiếu nại sai rail thẻ / thu dư phí
- BOOK_VS_PAYOUT (e.g. ORD-00509): Bút toán điều chỉnh sổ phụ phải thu (không dịch chuyển tiền)
- NO_ACTION_WAIT (e.g. ORD-02186): Biên bản xác nhận NO ACTION / WAIT
"""

from __future__ import annotations

from datetime import date, datetime, timezone
import json
from typing import Any, Optional

from agent.orchestrator import analyze_order_pipeline
from analyze.pii_masker import sanitize_payload, scrub_free_text
from analyze.tenant_guard import ScopedRepository
from data.schemas import (
    ContractForecast,
    EvaluationResult,
    EvidenceGraph,
    ExceptionCode,
)

PACK_VERSION = "v1.0"


def _fmt_vnd(amount: int) -> str:
    return f"{int(amount):,}đ"


def generate_action_draft(
    graph: EvidenceGraph,
    forecast: ContractForecast,
    evaluation: EvaluationResult,
) -> dict[str, str]:
    """Generate exception-specific Vietnamese/English operational draft text."""
    code = evaluation.exception_code
    oid = graph.order_id
    mid = graph.merchant_id
    clause = graph.contract.clause_ref if graph.contract else "N/A"
    rule_ref = f"{forecast.rule_id} ({forecast.rule_version} · {clause})"
    sources_str = ", ".join(graph.source_record_ids)

    if code == ExceptionCode.COD_NOT_REMITTED:
        cod = graph.carrier_cod
        carrier = cod.carrier_name if cod else graph.order.provider_name
        waybill = cod.waybill_id if cod else "N/A"
        delivered = cod.delivered_date.isoformat() if (cod and cod.delivered_date) else "N/A"
        pod_text = "Đã ký nhận (POD signed)" if (cod and cod.pod_signed) else "Chưa rõ POD"
        stmt = cod.statement_id if (cod and cod.statement_id) else "Chưa có sao kê đối soát"
        title = f"Thư khiếu nại COD quá hạn — {oid} ({waybill})"
        body_vi = (
            f"Kính gửi Bộ phận Đối soát {carrier},\n"
            f"Đề nghị đối soát và hoàn trả tiền thu hộ COD quá hạn {evaluation.overdue_days} ngày cho đơn hàng {oid} "
            f"(Merchant: {mid}, Mã vận đơn: {waybill}, Ngày giao: {delivered}, {pod_text}).\n"
            f"- Giá trị thu hộ theo hợp đồng ({rule_ref}): Gross {_fmt_vnd(forecast.gross_vnd)} − Phí & ship {_fmt_vnd(forecast.expected_fees_vnd)} = Net dự kiến {_fmt_vnd(forecast.expected_net_vnd)}.\n"
            f"- Hạn thanh toán SLA: {forecast.expected_payout_date.isoformat()} · Đã thực nhận: {_fmt_vnd(evaluation.actual_received_vnd)} · Còn thiếu: {_fmt_vnd(evaluation.open_exposure_vnd)}.\n"
            f"- Bảng kê tham chiếu: {stmt} · Chứng từ đính kèm: {sources_str}.\n"
            f"Đề nghị quý đối tác xác nhận và chuyển trả {_fmt_vnd(evaluation.open_exposure_vnd)} trong vòng 48 giờ làm việc."
        )
        body_en = (
            f"Subject: Overdue COD Remittance Claim — {oid} / Waybill {waybill}\n"
            f"Order {oid} ({mid}) was delivered on {delivered} ({pod_text}) and is {evaluation.overdue_days} days past "
            f"contractual payout date {forecast.expected_payout_date.isoformat()}. Expected net: {_fmt_vnd(forecast.expected_net_vnd)}; "
            f"received: {_fmt_vnd(evaluation.actual_received_vnd)}; open claim: {_fmt_vnd(evaluation.open_exposure_vnd)}. "
            f"Please remit within 48h. Citations: {sources_str}."
        )
        return {
            "draft_type": "COD_COMPLAINT_LETTER",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    if code == ExceptionCode.REFUND_NOT_SYNCED:
        pay = graph.payments[0] if graph.payments else None
        provider = pay.provider_name if pay else graph.order.provider_name
        pay_id = pay.payment_id if pay else "N/A"
        title = f"[P0 · SLA 24h] Lệnh hoàn tiền khách hàng chưa đồng bộ — {oid}"
        body_vi = (
            f"CẢNH BÁO ƯU TIÊN P0 (TIỀN KHÁCH HÀNG · HẠN XỬ LÝ 24H · YÊU CẦU 2 NGƯỜI DUYỆT MAKER-CHECKER)\n"
            f"Đơn hàng {oid} (Merchant: {mid}, Cổng thanh toán: {provider}, Mã giao dịch: {pay_id}) có yêu cầu hoàn tiền "
            f"bị lỗi (FAILED) ở gateway nhưng tiền {_fmt_vnd(evaluation.actual_received_vnd)} đã quyết toán về tài khoản merchant.\n"
            f"- Net hợp lệ merchant được giữ: {_fmt_vnd(evaluation.expected_net_vnd)}.\n"
            f"- Số tiền khách hàng merchant đang giữ thừa cần hoàn trả: {_fmt_vnd(evaluation.open_exposure_vnd)} (quá hạn {evaluation.overdue_days} ngày).\n"
            f"- Đề xuất: Khởi tạo lệnh hoàn tiền {_fmt_vnd(evaluation.open_exposure_vnd)} cho khách hàng ngay sau khi đủ 2 chữ ký duyệt Maker-Checker.\n"
            f"- Chứng từ trích dẫn: {sources_str}."
        )
        body_en = (
            f"[P0 Customer Money | 24h SLA | 2 Approvers Required] Refund Execution Order — {oid}\n"
            f"Gateway refund failed on {provider} ({pay_id}) while merchant retained {_fmt_vnd(evaluation.actual_received_vnd)}. "
            f"Initiate customer refund of {_fmt_vnd(evaluation.open_exposure_vnd)} after dual Maker-Checker approval. "
            f"Citations: {sources_str}."
        )
        return {
            "draft_type": "P0_CUSTOMER_REFUND_ORDER",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    if code == ExceptionCode.FEE_ABOVE_CONTRACT:
        charged_fee = sum(s.fee_charged_vnd for s in graph.settlements)
        rails = sorted({p.card_rail for p in graph.payments if p.card_rail})
        rail_info = ", ".join(rails) if rails else "unknown"
        provider = graph.order.provider_name
        title = f"Thư khiếu nại sai rail thẻ / thu dư phí hợp đồng — {oid}"
        body_vi = (
            f"Kính gửi Bộ phận Đối soát {provider},\n"
            f"Đề nghị kiểm tra và hoàn trả phần phí thu vượt hợp đồng cho giao dịch thẻ {oid} (Merchant: {mid}).\n"
            f"- Căn cứ hợp đồng ({rule_ref}): Phí chuẩn {_fmt_vnd(forecast.expected_fees_vnd)}, Net dự kiến {_fmt_vnd(forecast.expected_net_vnd)}.\n"
            f"- Thực tế quyết toán (rail ghi nhận: {rail_info}): Phí thực thu {_fmt_vnd(charged_fee)}, Net thực nhận {_fmt_vnd(evaluation.actual_received_vnd)}.\n"
            f"- Chênh lệch thu dư yêu cầu hoàn trả: {_fmt_vnd(evaluation.open_exposure_vnd)}.\n"
            f"- Chứng từ trích dẫn: {sources_str}."
        )
        body_en = (
            f"Subject: Card Rail Misrouting / Fee Overcharge Dispute — {oid}\n"
            f"Transaction {oid} ({mid}) on {provider} was routed as '{rail_info}' and charged {_fmt_vnd(charged_fee)} "
            f"instead of contractual fee {_fmt_vnd(forecast.expected_fees_vnd)} ({rule_ref}). "
            f"Request fee refund of {_fmt_vnd(evaluation.open_exposure_vnd)}. Citations: {sources_str}."
        )
        return {
            "draft_type": "CARD_RAIL_FEE_DISPUTE",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    if code == ExceptionCode.BOOK_VS_PAYOUT:
        open_ar = sum(g.receivable_open_vnd for g in graph.gl_entries)
        acct = graph.gl_entries[0].account_code if graph.gl_entries else "131_AR"
        bank_ids = ", ".join(t.bank_txn_id for t in graph.bank_txns) or "N/A"
        title = f"Bút toán điều chỉnh sổ phụ phải thu (Không dịch chuyển tiền) — {oid}"
        body_vi = (
            f"PHIẾU ĐỀ NGHỊ BÚT TOÁN SỔ PHỤ (BOOK ADJUSTMENT ONLY · YÊU CẦU 2 NGƯỜI DUYỆT MAKER-CHECKER)\n"
            f"Đơn hàng {oid} (Merchant: {mid}) đã nhận đủ tiền về ngân hàng {_fmt_vnd(evaluation.actual_received_vnd)} "
            f"(Bút toán ngân hàng: {bank_ids}, khớp net hợp đồng {_fmt_vnd(forecast.expected_net_vnd)}).\n"
            f"- Tình trạng sổ phụ: Tài khoản {acct} vẫn đang treo công nợ phải thu {_fmt_vnd(open_ar)}.\n"
            f"- Bút toán đề xuất: Ghi Nợ TK 112_BANK {_fmt_vnd(evaluation.actual_received_vnd)} & TK 641_FEE {_fmt_vnd(forecast.expected_fees_vnd)} / Ghi Có TK {acct} {_fmt_vnd(open_ar)} để tất toán công nợ treo.\n"
            f"- Lưu ý: Chỉ điều chỉnh sổ sách kế toán, KHÔNG chi/thu tiền thực tế. Chứng từ: {sources_str}."
        )
        body_en = (
            f"Sub-Ledger Adjusting Journal Entry Proposal (No Cash Movement | 2 Approvers) — {oid}\n"
            f"Bank payout {_fmt_vnd(evaluation.actual_received_vnd)} ({bank_ids}) matches expected net {_fmt_vnd(forecast.expected_net_vnd)}, "
            f"but sub-ledger account {acct} retains open receivable {_fmt_vnd(open_ar)}. "
            f"Post clearing journal entry after dual approval. Citations: {sources_str}."
        )
        return {
            "draft_type": "SUBLEDGER_ADJUSTING_ENTRY",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    if code == ExceptionCode.SHORT_PAYOUT:
        title = f"Thư khiếu nại thiếu tiền quyết toán (Short Payout) — {oid}"
        body_vi = (
            f"Kính gửi Bộ phận Đối soát {graph.order.provider_name},\n"
            f"Đơn hàng {oid} (Merchant: {mid}) đã quá hạn thanh toán {evaluation.overdue_days} ngày "
            f"(hạn {forecast.expected_payout_date.isoformat()}). Net dự kiến {_fmt_vnd(forecast.expected_net_vnd)}, "
            f"thực nhận {_fmt_vnd(evaluation.actual_received_vnd)}, thiếu {_fmt_vnd(evaluation.open_exposure_vnd)}.\n"
            f"Đề nghị đối soát batch quyết toán và bù đủ {_fmt_vnd(evaluation.open_exposure_vnd)}. Chứng từ: {sources_str}."
        )
        body_en = (
            f"Short Payout Claim — {oid}: expected {_fmt_vnd(forecast.expected_net_vnd)}, received "
            f"{_fmt_vnd(evaluation.actual_received_vnd)}, shortfall {_fmt_vnd(evaluation.open_exposure_vnd)} "
            f"({evaluation.overdue_days}d overdue). Citations: {sources_str}."
        )
        return {
            "draft_type": "SHORT_PAYOUT_CLAIM",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    if code == ExceptionCode.NO_ACTION_WAIT:
        cutoff_note = (
            f"Giao dịch phát sinh lúc {graph.order.order_timestamp.strftime('%H:%M ngày %d/%m/%Y')} (sau giờ cut-off), "
            f"ngày dự kiến tiền về {forecast.expected_payout_date.isoformat()} (hạn grace {forecast.grace_until_date.isoformat()})."
            if forecast.after_cutoff
            else f"Giao dịch hợp lệ trong hạn SLA ({forecast.expected_payout_date.isoformat()}), không phát sinh chênh lệch."
        )
        title = f"Biên bản NO ACTION / WAIT — {oid}"
        body_vi = (
            f"BIÊN BẢN XÁC NHẬN KHÔNG CẦN HÀNH ĐỘNG (NO ACTION / WAIT · 0đ EXPOSURE)\n"
            f"Đơn hàng {oid} (Merchant: {mid}, Kênh: {graph.order.channel.value}).\n"
            f"- {cutoff_note}\n"
            f"- Net hợp đồng dự kiến: {_fmt_vnd(forecast.expected_net_vnd)} · Thực nhận: {_fmt_vnd(evaluation.actual_received_vnd)} · Rủi ro mở: 0đ.\n"
            f"- Kết luận: Chờ đối soát tự động theo lịch thanh toán, không tạo khiếu nại. Chứng từ: {sources_str}."
        )
        body_en = (
            f"NO ACTION / WAIT Memo — {oid} ({mid}): within contractual SLA / cut-off window "
            f"(expected payout {forecast.expected_payout_date.isoformat()}, grace until {forecast.grace_until_date.isoformat()}), "
            f"0 VND open exposure. Citations: {sources_str}."
        )
        return {
            "draft_type": "NO_ACTION_WAIT_MEMO",
            "title": title,
            "body_vi": body_vi,
            "body_en": body_en,
            "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
        }

    title = f"Biên bản tạm dừng kết luận (ABSTAIN) — {oid}"
    body_vi = (
        f"Đơn hàng {oid} (Merchant: {mid}) chưa đủ chứng từ đối soát gốc nên hệ thống chủ động ABSTAIN.\n"
        f"Đề nghị bổ sung hợp đồng / sao kê đối tác / sao kê ngân hàng trước khi ra quyết định. Chứng từ hiện có: {sources_str}."
    )
    body_en = f"ABSTAIN Memo — {oid} ({mid}): insufficient source evidence. Request additional statements. Citations: {sources_str}."
    return {
        "draft_type": "ABSTAIN_EVIDENCE_REQUEST",
        "title": title,
        "body_vi": body_vi,
        "body_en": body_en,
        "combined_text": f"{title}\n\n{body_vi}\n\n---\n{body_en}",
    }


def _collect_citations(graph: EvidenceGraph) -> list[dict[str, Any]]:
    cites: list[dict[str, Any]] = [
        {
            "category": "Order",
            "source_type": "order",
            "source_id": graph.order.order_id,
            "summary": f"Order {graph.order.order_id} ({graph.order.channel.value}) · {_fmt_vnd(graph.order.order_value_vnd)}",
        }
    ]
    if graph.contract is not None:
        cites.append(
            {
                "category": "Contract SLA clause",
                "source_type": "contract",
                "source_id": graph.contract.rule_id,
                "summary": (
                    f"{graph.contract.rule_version} · {graph.contract.clause_ref} "
                    f"(fee {graph.contract.fee_bps} bps, SLA {graph.contract.sla_business_days} BD, "
                    f"cut-off {graph.contract.cutoff_hour:02d}:{graph.contract.cutoff_minute:02d})"
                ),
            }
        )
    if graph.carrier_cod is not None:
        cod = graph.carrier_cod
        cites.append(
            {
                "category": "Waybill/POD",
                "source_type": "carrier_cod",
                "source_id": cod.cod_id,
                "summary": (
                    f"Waybill {cod.waybill_id} ({cod.carrier_name}) · COD {_fmt_vnd(cod.cod_amount_vnd)}, "
                    f"remitted {_fmt_vnd(cod.remitted_vnd)}, POD={'YES' if cod.pod_signed else 'NO'}, "
                    f"statement={cod.statement_id or 'N/A'}"
                ),
            }
        )
    for pay in graph.payments:
        cites.append(
            {
                "category": "Bank/Carrier statement",
                "source_type": "payment",
                "source_id": pay.payment_id,
                "summary": (
                    f"{pay.provider_name} captured {_fmt_vnd(pay.captured_vnd)}, "
                    f"rail={pay.card_rail or 'N/A'}, refund={pay.refund_status or 'NONE'} ({_fmt_vnd(pay.refund_requested_vnd)})"
                ),
            }
        )
    for st in graph.settlements:
        cites.append(
            {
                "category": "Bank/Carrier statement",
                "source_type": "settlement",
                "source_id": st.settlement_id,
                "summary": (
                    f"Batch {st.batch_id} ({st.settlement_date.isoformat()}): "
                    f"gross {_fmt_vnd(st.gross_vnd)}, fee {_fmt_vnd(st.fee_charged_vnd)}, net {_fmt_vnd(st.net_settled_vnd)}"
                ),
            }
        )
    for txn in graph.bank_txns:
        cites.append(
            {
                "category": "Bank/Carrier statement",
                "source_type": "bank_txn",
                "source_id": txn.bank_txn_id,
                "summary": (
                    f"{txn.txn_date.isoformat()} · {_fmt_vnd(txn.amount_vnd)} · {txn.counterparty} · "
                    f"memo '{scrub_free_text(txn.memo)}'"
                ),
            }
        )
    for gl in graph.gl_entries:
        cites.append(
            {
                "category": "GL Sub-ledger",
                "source_type": "gl_entry",
                "source_id": gl.gl_id,
                "summary": (
                    f"Account {gl.account_code}: Dr {_fmt_vnd(gl.debit_vnd)} / Cr {_fmt_vnd(gl.credit_vnd)}, "
                    f"open AR {_fmt_vnd(gl.receivable_open_vnd)}"
                ),
            }
        )
    return cites


def _build_timeline(graph: EvidenceGraph, forecast: ContractForecast) -> list[dict[str, Any]]:
    events: list[tuple[date, str, str, int]] = [
        (graph.order.order_timestamp.date(), "order_created", graph.order.order_id, graph.order.order_value_vnd),
        (forecast.expected_payout_date, "contract_expected_payout", forecast.rule_id, forecast.expected_net_vnd),
    ]
    for pay in graph.payments:
        events.append((pay.payment_timestamp.date(), "payment_recorded", pay.payment_id, pay.captured_vnd))
    for st in graph.settlements:
        events.append((st.settlement_date, "provider_settlement", st.settlement_id, st.net_settled_vnd))
    if graph.carrier_cod is not None:
        cod = graph.carrier_cod
        if cod.pickup_date:
            events.append((cod.pickup_date, "cod_pickup", cod.cod_id, cod.cod_amount_vnd))
        if cod.delivered_date:
            events.append((cod.delivered_date, "cod_delivered_pod", cod.cod_id, cod.cod_amount_vnd))
        if cod.remittance_date:
            events.append((cod.remittance_date, "cod_remitted", cod.cod_id, cod.remitted_vnd))
    for txn in graph.bank_txns:
        events.append((txn.txn_date, "bank_credited", txn.bank_txn_id, txn.amount_vnd))
    events.sort(key=lambda e: (e[0], e[1]))
    return [
        {"date": d.isoformat(), "event": kind, "source_id": sid, "amount_vnd": int(amt)}
        for d, kind, sid, amt in events
    ]


def render_evidence_pack_markdown(pack: dict[str, Any]) -> str:
    """Render a complete downloadable Markdown Evidence Pack for UI preview and export."""
    summary = pack["reconciliation_summary"]
    draft = pack["action_draft"]
    docs = pack["documents"]
    lines: list[str] = [
        f"# RevGuard Evidence Pack — {pack['order_id']} ({pack['merchant_id']})",
        "",
        f"- **Pack ID:** `{pack['pack_id']}` (version `{pack['pack_version']}`)",
        f"- **Exception Code:** `{summary['exception_code']}` · **Priority:** `{summary['priority']}`",
        f"- **Expected Net VND:** {_fmt_vnd(summary['expected_net_vnd'])}",
        f"- **Actual Received VND:** {_fmt_vnd(summary['actual_received_vnd'])}",
        f"- **Open Exposure VND:** {_fmt_vnd(summary['open_exposure_vnd'])}",
        f"- **Overdue Days:** {summary['overdue_days']} · **Requires 2 Approvers:** `{summary['requires_two_approvers']}`",
        f"- **PII Masked:** `{pack['pii_masked']}`",
        "",
        "## 1. Chứng từ gốc (Original Supporting Documents)",
        "",
        "### Order",
        f"- Order ID: `{docs['order']['order_id']}` · Channel: `{docs['order']['channel']}` · Value: {_fmt_vnd(docs['order']['order_value_vnd'])}",
        "",
        "### Waybill / POD",
    ]
    if docs["waybill_pod"]:
        wp = docs["waybill_pod"]
        lines.append(
            f"- Waybill `{wp['waybill_id']}` ({wp['carrier_name']}) · Delivered: `{wp.get('delivered_date')}` · "
            f"POD signed: `{wp['pod_signed']}` · COD: {_fmt_vnd(wp['cod_amount_vnd'])} · Remitted: {_fmt_vnd(wp['remitted_vnd'])}"
        )
    else:
        lines.append("- _Không áp dụng / Không có vận đơn COD._")

    lines.append("")
    lines.append("### Contract SLA Clause")
    if docs["contract_sla_clause"]:
        ct = docs["contract_sla_clause"]
        lines.append(
            f"- Rule `{ct['rule_id']}` ({ct['rule_version']}) · Clause: {ct['clause_ref']} · "
            f"Fee: {ct['fee_bps']} bps · SLA: {ct['sla_business_days']} BD · Cut-off: {ct['cutoff_hour']:02d}:{ct['cutoff_minute']:02d}"
        )
    else:
        lines.append("- _Thiếu hợp đồng cho kênh thanh toán này._")

    lines.append("")
    lines.append("### Bank / Carrier Statements & Citations")
    for cite in pack["citations"]:
        lines.append(f"- **[{cite['category']}]** `{cite['source_id']}`: {cite['summary']}")

    lines.extend(["", "## 2. Dòng thời gian đối soát (Timeline)", ""])
    lines.append("| Date | Event | Source ID | Amount (VND) |")
    lines.append("|---|---|---|---|")
    for ev in pack["timeline"]:
        lines.append(f"| {ev['date']} | `{ev['event']}` | `{ev['source_id']}` | {_fmt_vnd(ev['amount_vnd'])} |")

    lines.extend(
        [
            "",
            f"## 3. Bản nháp hành động đề xuất ({draft['draft_type']})",
            "",
            f"**{draft['title']}**",
            "",
            "```text",
            draft["combined_text"],
            "```",
            "",
            f"**Source Record IDs:** `{', '.join(pack['source_record_ids'])}`",
        ]
    )
    return "\n".join(lines) + "\n"


def build_evidence_pack(
    repo: ScopedRepository,
    order_id: str,
    *,
    forecast: Optional[ContractForecast] = None,
    evaluation: Optional[EvaluationResult] = None,
    as_of_date: Optional[date] = None,
) -> dict[str, Any]:
    """Assemble PII-masked Evidence Pack (JSON + Markdown + action draft) for one order."""
    graph, computed_forecast, computed_eval = analyze_order_pipeline(repo, order_id, as_of_date=as_of_date)
    fc = forecast or computed_forecast
    ev = evaluation or computed_eval

    action_draft = generate_action_draft(graph, fc, ev)
    citations = _collect_citations(graph)
    timeline = _build_timeline(graph, fc)
    sanitized_graph = sanitize_payload(graph.model_dump(mode="json"))

    documents = {
        "order": sanitized_graph["order"],
        "waybill_pod": sanitized_graph.get("carrier_cod"),
        "contract_sla_clause": sanitized_graph.get("contract"),
        "bank_carrier_statements": {
            "carrier_statement_id": (
                sanitized_graph["carrier_cod"].get("statement_id")
                if sanitized_graph.get("carrier_cod")
                else None
            ),
            "payments": sanitized_graph.get("payments", []),
            "settlements": sanitized_graph.get("settlements", []),
            "bank_txns": sanitized_graph.get("bank_txns", []),
            "gl_entries": sanitized_graph.get("gl_entries", []),
        },
    }

    pack: dict[str, Any] = {
        "pack_version": PACK_VERSION,
        "pack_id": f"PACK-{graph.merchant_id}-{graph.order_id}",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "merchant_id": graph.merchant_id,
        "order_id": graph.order_id,
        "pii_masked": graph.pii_masked,
        "documents": documents,
        "citations": citations,
        "timeline": timeline,
        "amounts_vnd": {
            "gross": int(fc.gross_vnd),
            "expected_fees": int(fc.expected_fees_vnd),
            "expected_net": int(ev.expected_net_vnd),
            "actual_received": int(ev.actual_received_vnd),
            "gap": int(ev.gap_vnd),
            "open_exposure": int(ev.open_exposure_vnd),
            "gl_open_receivable": int(sum(g.receivable_open_vnd for g in graph.gl_entries)),
        },
        "reconciliation_summary": ev.model_dump(mode="json"),
        "contract_forecast": fc.model_dump(mode="json"),
        "action_draft": action_draft,
        "source_record_ids": list(graph.source_record_ids),
    }
    pack["markdown"] = render_evidence_pack_markdown(pack)
    return pack


def export_evidence_pack_json(pack: dict[str, Any]) -> str:
    """Serialize an Evidence Pack to formatted UTF-8 JSON string for download."""
    return json.dumps(pack, ensure_ascii=False, indent=2)


def export_evidence_pack_markdown(pack: dict[str, Any]) -> str:
    """Return Markdown representation of an Evidence Pack for download."""
    return str(pack.get("markdown") or render_evidence_pack_markdown(pack))
