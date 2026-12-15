"""US-09 — Merchant Health Overview & VPBank Channel Advisory engine (FR-08, TC-08a).

Builds a deterministic, tenant-scoped health report for one merchant:
- Revenue / expected net / actual received / open exposure aggregated by `channel_code`
  and by `provider_code` (provider name + channel).
- Exception rate and open exposure leaders per channel and provider.
- VPBank channel recommendations mapped to MerchantQR, POS / SmartPOS, SoftPOS, EcomPay,
  reusing `recommend.vpbank_fit.recommend_vpbank_products` (fee schedule effective 01/08/2026).
- Explicit split between published fee-schedule facts and illustrative assumptions
  (settlement SLA, savings estimates, international QR fee after the 26/11/2026 promo).
- Consent Gate status for VPBANK_PRODUCT_FIT and SME_LENDING_VERIFIED_REVENUE
  (verified revenue is only exposed when SME Lending consent is granted).
"""

from __future__ import annotations

from datetime import date
import re
from typing import Any, Optional

from agent.orchestrator import evaluate_merchant_orders
from analyze.tenant_guard import ScopedRepository
from data.database import get_connection
from data.schemas import ConsentScope, ExceptionCode, PaymentChannel
from data.seed import SANDBOX_AS_OF_DATE
from recommend.vpbank_fit import (
    VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
    VPBANK_PRODUCT_CATALOG,
    recommend_vpbank_products,
)

CHANNEL_LABELS: dict[str, str] = {
    PaymentChannel.CASH.value: "Tiền mặt",
    PaymentChannel.VIETQR.value: "VietQR",
    PaymentChannel.CARD.value: "Thẻ",
    PaymentChannel.EWALLET.value: "Ví điện tử",
    PaymentChannel.COD.value: "COD (thu hộ khi giao hàng)",
    PaymentChannel.MARKETPLACE.value: "Sàn thương mại điện tử",
}

RISK_LEVEL_LABELS: dict[str, str] = {
    "high": "Rủi ro cao",
    "medium": "Cần lưu ý",
    "low": "Ổn định",
}

VPBANK_PUBLISHED_FEE_SCHEDULE = (
    "Biểu phí VPBank công bố hiệu lực từ 01/08/2026: MerchantQR 0% phí nội địa "
    "(ưu đãi QR quốc tế 0,3% kết thúc 26/11/2026); POS/SmartPOS, SoftPOS và EcomPay "
    "0,7% domestic debit."
)

ASSUMPTION_NOTES: list[str] = [
    (
        "SLA quyết toán (T+0/T+1) và mọi ước tính tiết kiệm chi phí trong báo cáo là giả định "
        "minh họa, cần xác nhận biểu phí/SLA chính thức từ VPBank theo hợp đồng merchant."
    ),
    (
        "Phí quốc tế sau ưu đãi 26/11/2026 và các loại phí khác (hoàn tiền, phí cố định, phí "
        "rút tiền) chưa có trong biểu phí tham chiếu — không dùng để tính toán, cần VPBank xác nhận."
    ),
    (
        "Với sản phẩm/kênh mà VPBank chưa công bố biểu phí hoặc SLA cụ thể, mọi chỉ số chi phí/SLA "
        "hiển thị mang tính giả định minh họa theo tài liệu snapshot dịch vụ VPBank, không phải cam kết."
    ),
]

CHANNEL_ASSUMPTION_NOTE = (
    "Phí nội địa tham chiếu biểu phí VPBank công bố hiệu lực 01/08/2026; SLA quyết toán và ước tính "
    "tiết kiệm là giả định minh họa, cần VPBank xác nhận chính thức."
)

PRODUCT_ASSUMPTION_NOTE = (
    "SLA quyết toán và ước tính tiết kiệm chi phí là giả định minh họa, cần xác nhận biểu phí/SLA "
    "chính thức từ VPBank. Phí quốc tế sau 26/11/2026 chưa có trong biểu phí tham chiếu."
)


def _fmt_vnd(amount: int) -> str:
    return f"{int(amount):,}".replace(",", ".") + "đ"


def _fmt_date_vn(iso_date: str) -> str:
    parts = str(iso_date).split("-")
    if len(parts) != 3:
        return str(iso_date)
    return f"{parts[2]}/{parts[1]}/{parts[0]}"


def normalize_provider_code(provider_name: str) -> str:
    """Normalize provider name into a stable `provider_code` (GHN-Mock -> GHN, EcomPay-Mock -> ECOMPAY)."""
    base = re.sub(r"-(mock|legacy)$", "", (provider_name or "").strip(), flags=re.IGNORECASE)
    code = re.sub(r"[^A-Za-z0-9]+", "_", base).strip("_").upper()
    return code or "UNKNOWN"


def _load_merchant_meta(repo: ScopedRepository) -> dict[str, Any]:
    conn = get_connection(repo.db_path)
    try:
        row = conn.execute(
            "SELECT merchant_id, merchant_name, business_type, archetype, staff_count, "
            "monthly_gmv_vnd, vpbank_account_masked FROM merchants WHERE merchant_id = ?",
            (repo.tenant.merchant_id,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        raise KeyError(f"Merchant '{repo.tenant.merchant_id}' not found.")
    return {
        "merchant_id": row["merchant_id"],
        "merchant_name": row["merchant_name"],
        "business_type": row["business_type"],
        "archetype": row["archetype"],
        "staff_count": int(row["staff_count"]),
        "monthly_gmv_vnd": int(row["monthly_gmv_vnd"]),
        "vpbank_account_masked": row["vpbank_account_masked"],
    }


def _is_consent_granted(merchant_id: str, scope: ConsentScope, db_path: Any) -> bool:
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT granted, revoked_at FROM consents WHERE merchant_id = ? AND scope = ?",
            (merchant_id, scope.value),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return False
    return bool(row["granted"]) and row["revoked_at"] is None


def _new_bucket() -> dict[str, Any]:
    return {
        "order_count": 0,
        "gmv_vnd": 0,
        "expected_net_vnd": 0,
        "actual_received_vnd": 0,
        "net_gap_vnd": 0,
        "contract_fee_vnd": 0,
        "open_exposure_vnd": 0,
        "shortfall_vnd": 0,
        "overage_vnd": 0,
        "exception_count": 0,
        "in_transit_count": 0,
        "by_reason": {},
    }


def _accumulate(bucket: dict[str, Any], order: Any, forecast: Any, evaluation: Any) -> None:
    bucket["order_count"] += 1
    bucket["gmv_vnd"] += int(order.order_value_vnd)
    expected = int(evaluation.expected_net_vnd)
    actual = int(evaluation.actual_received_vnd)
    bucket["expected_net_vnd"] += expected
    bucket["actual_received_vnd"] += actual
    bucket["net_gap_vnd"] += expected - actual
    bucket["contract_fee_vnd"] += int(forecast.expected_fees_vnd)

    if evaluation.exception_code == ExceptionCode.NO_ACTION_WAIT:
        bucket["in_transit_count"] += 1
        return

    exposure = int(evaluation.open_exposure_vnd)
    bucket["exception_count"] += 1
    bucket["open_exposure_vnd"] += exposure
    if exposure > 0:
        bucket["shortfall_vnd"] += exposure
    elif exposure < 0:
        bucket["overage_vnd"] += -exposure

    code = evaluation.exception_code.value
    reason = bucket["by_reason"].setdefault(code, {"count": 0, "open_exposure_vnd": 0})
    reason["count"] += 1
    reason["open_exposure_vnd"] += exposure


def _finalize_bucket(bucket: dict[str, Any], total_gmv: int) -> dict[str, Any]:
    row = dict(bucket)
    orders = row["order_count"]
    exceptions = row["exception_count"]
    row["by_reason"] = {k: dict(v) for k, v in bucket["by_reason"].items()}
    row["share_pct"] = round(row["gmv_vnd"] * 100.0 / total_gmv, 2) if total_gmv > 0 else 0.0
    row["exception_rate_pct"] = round(exceptions * 100.0 / orders, 2) if orders > 0 else 0.0
    row["match_rate_pct"] = round(row["in_transit_count"] * 100.0 / orders, 2) if orders > 0 else 0.0
    row["fee_rate_pct"] = round(row["contract_fee_vnd"] * 100.0 / row["gmv_vnd"], 2) if row["gmv_vnd"] > 0 else 0.0
    row["risk_exposure_vnd"] = row["shortfall_vnd"] + row["overage_vnd"]
    return row


def _risk_level(row: dict[str, Any]) -> str:
    gross = row["shortfall_vnd"] + row["overage_vnd"]
    if row["exception_count"] == 0 and gross == 0:
        return "low"
    if gross >= 1_000_000 or row["exception_rate_pct"] >= 10.0:
        return "high"
    return "medium"


def _risk_leader(rows: list[dict[str, Any]]) -> Optional[dict[str, Any]]:
    candidates = [r for r in rows if r["exception_count"] > 0]
    if not candidates:
        return None
    return max(
        candidates,
        key=lambda r: (
            r["shortfall_vnd"] + r["overage_vnd"],
            r["exception_rate_pct"],
            r["gmv_vnd"],
        ),
    )


def _enrich_product(product: dict[str, Any]) -> dict[str, Any]:
    enriched = dict(product)
    code = product["product_code"]
    if code == "MerchantQR":
        published = (
            "MerchantQR: 0% phí nội địa; ưu đãi QR quốc tế 0,3% kết thúc 26/11/2026 "
            "(biểu phí hiệu lực 01/08/2026)."
        )
    else:
        published = f"{code}: 0,7% domestic debit (biểu phí hiệu lực 01/08/2026)."
    enriched["fee_basis"] = "published_fee_schedule"
    enriched["fee_basis_label"] = "Biểu phí công bố · hiệu lực 01/08/2026"
    enriched["published_fee_detail"] = published
    enriched["assumption_note"] = PRODUCT_ASSUMPTION_NOTE
    return enriched


def _channel_play(
    channel_code: str,
    *,
    archetype: str,
    staff_count: int,
    channel_share_pct: float,
) -> tuple[str, list[str], str, str]:
    """Return (primary_product_code, alternative_product_codes, target_flow, playbook_rationale)."""
    is_online = archetype == "online_ecommerce"

    if channel_code == PaymentChannel.CASH.value:
        primary = "MerchantQR"
        alternatives = ["SoftPOS"] if not is_online else ["EcomPay"]
        flow = "Chuyển thu tiền mặt tại quầy sang quét QR không tiền mặt"
        why = (
            "Tiền mặt không có sao kê tự động, dễ thất thoát và tốn công đối soát thủ công — "
            "MerchantQR giúp tiền vào tài khoản VPBank ngay (T+0) kèm sao kê điện tử."
        )
    elif channel_code == PaymentChannel.VIETQR.value:
        primary = "MerchantQR"
        alternatives = ["EcomPay"]
        flow = "Chuẩn hóa dòng VietQR về VPBank MerchantQR"
        why = (
            "Gom dòng VietQR về MerchantQR (0% phí nội địa) để đối soát tập trung, "
            "giảm phụ thuộc cổng/ví trung gian và hưởng ưu đãi QR quốc tế đến 26/11/2026."
        )
    elif channel_code == PaymentChannel.CARD.value:
        if staff_count >= 12 and channel_share_pct >= 25.0:
            primary = "POS / SmartPOS"
            alternatives = ["SoftPOS", "EcomPay"]
            flow = "Chuẩn hóa chấp nhận thẻ tại quầy bằng POS/SmartPOS"
        else:
            primary = "SoftPOS"
            alternatives = ["POS / SmartPOS", "EcomPay"]
            flow = "Chuẩn hóa chấp nhận thẻ đúng rail nội địa bằng SoftPOS"
        why = (
            "Thẻ là kênh dễ phát sinh sai rail/thu dư phí và hoàn tiền chậm; "
            "thiết bị/SoftPOS chuẩn hóa biểu phí 0,7% domestic debit và đối soát tự động."
        )
    elif channel_code == PaymentChannel.EWALLET.value:
        if is_online:
            primary = "EcomPay"
            alternatives = ["MerchantQR"]
            flow = "Gom thanh toán ví/online về cổng VPBank EcomPay"
        else:
            primary = "MerchantQR"
            alternatives = ["EcomPay"]
            flow = "Giảm phụ thuộc ví điện tử trung gian, ưu tiên QR ngân hàng"
        why = (
            "Ví điện tử có phí và chu kỳ quyết toán riêng, dễ lệch sổ khi hoàn tiền — "
            "gom về kênh VPBank giúp giảm đầu mối đối soát."
        )
    elif channel_code == PaymentChannel.COD.value:
        if is_online:
            primary = "EcomPay"
            alternatives = ["MerchantQR"]
            flow = "Giảm tỷ trọng COD, ưu tiên thu trước qua cổng online EcomPay"
        else:
            primary = "MerchantQR"
            alternatives = ["EcomPay"]
            flow = "Giảm tỷ trọng COD, ưu tiên thu trước bằng quét QR MerchantQR"
        why = (
            "COD có chu kỳ đối soát dài, phụ thuộc hãng vận chuyển và dễ phát sinh "
            "COD_NOT_REMITTED — thu trước qua kênh VPBank rút ngắn vòng quay tiền."
        )
    elif channel_code == PaymentChannel.MARKETPLACE.value:
        primary = "EcomPay"
        alternatives = ["MerchantQR"]
        flow = "Chuẩn hóa thanh toán và hoàn tiền đơn sàn qua cổng online EcomPay"
        why = (
            "Đơn sàn có nhiều batch đối soát và hoàn tiền; EcomPay là cổng online chuẩn hóa "
            "đối soát & hoàn tiền, giảm phụ thuộc nhiều đầu mối."
        )
    else:
        primary = "MerchantQR"
        alternatives = ["EcomPay"]
        flow = "Chuẩn hóa kênh thu tiền về giải pháp VPBank"
        why = "Chuẩn hóa dòng tiền về VPBank để đối soát tự động và giảm thất thoát."

    cleaned_alternatives: list[str] = []
    for code in alternatives:
        if code != primary and code in VPBANK_PRODUCT_CATALOG and code not in cleaned_alternatives:
            cleaned_alternatives.append(code)
    if primary not in VPBANK_PRODUCT_CATALOG:
        primary = "MerchantQR"
    return primary, cleaned_alternatives, flow, why


def _build_channel_recommendations(
    channel_rows: list[dict[str, Any]],
    *,
    archetype: str,
    staff_count: int,
    recommended_product_names: list[str],
) -> list[dict[str, Any]]:
    recommendations: list[dict[str, Any]] = []
    risk_order = {"high": 0, "medium": 1, "low": 2}
    for row in channel_rows:
        if row["order_count"] == 0:
            continue
        code = row["channel_code"]
        primary, alternatives, flow, why = _channel_play(
            code,
            archetype=archetype,
            staff_count=staff_count,
            channel_share_pct=row["share_pct"],
        )
        product_codes = [primary] + alternatives
        plan_match = next((c for c in product_codes if c in recommended_product_names), None)
        risk_level = _risk_level(row)
        product_meta = VPBANK_PRODUCT_CATALOG[primary]
        exposure = int(row["open_exposure_vnd"])
        if row["exception_count"] > 0:
            status_text = (
                f"{row['exception_count']} ca ngoại lệ ({row['exception_rate_pct']:.1f}%), "
                f"exposure mở {_fmt_vnd(exposure)}"
            )
        else:
            status_text = "Chưa ghi nhận ngoại lệ trong kỳ"
        rationale = (
            f"{CHANNEL_LABELS.get(code, code)} chiếm {row['share_pct']:.1f}% doanh thu; {status_text}. {why}"
        )
        recommendations.append(
            {
                "channel_code": code,
                "channel_label": CHANNEL_LABELS.get(code, code),
                "order_count": row["order_count"],
                "gmv_vnd": row["gmv_vnd"],
                "share_pct": row["share_pct"],
                "exception_count": row["exception_count"],
                "exception_rate_pct": row["exception_rate_pct"],
                "open_exposure_vnd": exposure,
                "shortfall_vnd": row["shortfall_vnd"],
                "overage_vnd": row["overage_vnd"],
                "risk_level": risk_level,
                "risk_label": RISK_LEVEL_LABELS[risk_level],
                "recommended_flow": flow,
                "primary_product_code": primary,
                "primary_product_name": product_meta["product_name"],
                "primary_fee_display": product_meta["fee_display"],
                "recommended_product_codes": product_codes,
                "in_merchant_plan": primary in recommended_product_names,
                "plan_match_product_code": plan_match,
                "rationale": rationale,
                "assumption_note": CHANNEL_ASSUMPTION_NOTE,
            }
        )
    recommendations.sort(key=lambda r: (risk_order[r["risk_level"]], -r["gmv_vnd"], r["channel_code"]))
    return recommendations


def build_merchant_health_report(
    repo: ScopedRepository,
    *,
    as_of_date: Optional[date] = None,
) -> dict[str, Any]:
    """Build the complete US-09 merchant health & VPBank advisory report for one tenant."""
    meta = _load_merchant_meta(repo)
    effective_as_of = as_of_date or SANDBOX_AS_OF_DATE
    evaluated = evaluate_merchant_orders(repo, as_of_date=effective_as_of)

    totals_bucket = _new_bucket()
    channel_buckets: dict[str, dict[str, Any]] = {ch.value: _new_bucket() for ch in PaymentChannel}
    provider_buckets: dict[tuple[str, str, str], dict[str, Any]] = {}

    for order, forecast, evaluation in evaluated:
        _accumulate(totals_bucket, order, forecast, evaluation)
        _accumulate(channel_buckets[order.channel.value], order, forecast, evaluation)
        provider_code = normalize_provider_code(order.provider_name)
        key = (provider_code, order.provider_name, order.channel.value)
        if key not in provider_buckets:
            provider_buckets[key] = _new_bucket()
        _accumulate(provider_buckets[key], order, forecast, evaluation)

    total_gmv = int(totals_bucket["gmv_vnd"])
    totals = _finalize_bucket(totals_bucket, total_gmv)
    totals["total_orders"] = totals["order_count"]

    channel_rows: list[dict[str, Any]] = []
    for channel in PaymentChannel:
        bucket = channel_buckets[channel.value]
        row = _finalize_bucket(bucket, total_gmv)
        row["channel_code"] = channel.value
        row["channel_label"] = CHANNEL_LABELS.get(channel.value, channel.value)
        row["risk_level"] = _risk_level(row)
        row["risk_label"] = RISK_LEVEL_LABELS[row["risk_level"]]
        channel_rows.append(row)

    provider_rows: list[dict[str, Any]] = []
    for (provider_code, provider_name, channel_code), bucket in provider_buckets.items():
        row = _finalize_bucket(bucket, total_gmv)
        row["provider_code"] = provider_code
        row["provider_name"] = provider_name
        row["channel_code"] = channel_code
        row["channel_label"] = CHANNEL_LABELS.get(channel_code, channel_code)
        row["risk_level"] = _risk_level(row)
        row["risk_label"] = RISK_LEVEL_LABELS[row["risk_level"]]
        provider_rows.append(row)
    provider_rows.sort(key=lambda r: (-r["gmv_vnd"], r["provider_code"], r["channel_code"]))

    highest_risk_channel = _risk_leader(channel_rows)
    highest_risk_provider = _risk_leader(provider_rows)

    def _leader_summary(row: Optional[dict[str, Any]], keys: tuple[str, ...]) -> Optional[dict[str, Any]]:
        if row is None:
            return None
        summary: dict[str, Any] = {key: row[key] for key in keys}
        for metric in (
            "order_count",
            "gmv_vnd",
            "share_pct",
            "exception_count",
            "exception_rate_pct",
            "open_exposure_vnd",
            "shortfall_vnd",
            "overage_vnd",
            "risk_level",
            "risk_label",
        ):
            summary[metric] = row[metric]
        return summary

    risk_summary = {
        "highest_risk_channel": _leader_summary(
            highest_risk_channel, ("channel_code", "channel_label")
        ),
        "highest_risk_provider": _leader_summary(
            highest_risk_provider, ("provider_code", "provider_name", "channel_code", "channel_label")
        ),
    }

    vpbank_fit = recommend_vpbank_products(repo, as_of_date=effective_as_of)
    recommended_names = list(vpbank_fit.get("recommended_product_names") or [])
    enriched_products = [_enrich_product(p) for p in vpbank_fit.get("recommended_products") or []]
    channel_recommendations = _build_channel_recommendations(
        channel_rows,
        archetype=meta["archetype"],
        staff_count=meta["staff_count"],
        recommended_product_names=recommended_names,
    )

    if vpbank_fit.get("status") == "OK" and enriched_products:
        product_phrase = " + ".join(
            f"{p['product_name']} ({p['fee_display']})" for p in enriched_products[:2]
        )
        if highest_risk_channel is not None:
            risk_phrase = (
                f"Tập trung xử lý kênh {highest_risk_channel['channel_label']} "
                f"({highest_risk_channel['channel_code']}) đang có exposure mở lớn nhất "
                f"({_fmt_vnd(highest_risk_channel['open_exposure_vnd'])})."
            )
        else:
            risk_phrase = "Chưa phát hiện ngoại lệ exposure — duy trì theo dõi định kỳ."
        primary_summary = (
            f"Đề xuất ưu tiên {product_phrase} theo biểu phí VPBank công bố hiệu lực "
            f"{_fmt_date_vn(VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM)}. {risk_phrase}"
        )
        key_reasons: list[str] = [
            (
                f"Tổng exposure mở {_fmt_vnd(totals['open_exposure_vnd'])} "
                f"(thiếu {_fmt_vnd(totals['shortfall_vnd'])} · giữ thừa {_fmt_vnd(totals['overage_vnd'])}) "
                f"trên {totals['exception_count']}/{totals['order_count']} ca ngoại lệ "
                f"({totals['exception_rate_pct']:.1f}%)."
            )
        ]
        if highest_risk_channel is not None:
            key_reasons.append(
                f"Kênh rủi ro nhất: {highest_risk_channel['channel_label']} "
                f"({highest_risk_channel['channel_code']}) — exposure mở "
                f"{_fmt_vnd(highest_risk_channel['open_exposure_vnd'])}."
            )
        if highest_risk_provider is not None:
            key_reasons.append(
                f"Cổng rủi ro nhất: {highest_risk_provider['provider_name']} "
                f"({highest_risk_provider['provider_code']}) trên kênh "
                f"{highest_risk_provider['channel_label']} — exposure mở "
                f"{_fmt_vnd(highest_risk_provider['open_exposure_vnd'])}."
            )
        for product in enriched_products[:2]:
            key_reasons.append(product["fit_reason"])
    else:
        primary_summary = str(
            vpbank_fit.get(
                "note",
                "Merchant chưa bật consent VPBANK_PRODUCT_FIT — không sử dụng dữ liệu để gợi ý sản phẩm.",
            )
        )
        key_reasons = [
            "Chưa có khuyến nghị sản phẩm VPBank cho tới khi merchant bật consent VPBANK_PRODUCT_FIT.",
            (
                f"Dữ liệu sức khỏe cửa hàng vẫn được tổng hợp trong phạm vi consent RECONCILIATION: "
                f"{totals['order_count']} đơn, {totals['exception_count']} ca ngoại lệ."
            ),
        ]

    advisory = {
        "status": vpbank_fit.get("status", "OK"),
        "consent_granted": bool(vpbank_fit.get("consent_granted", False)),
        "fee_schedule_effective_from": vpbank_fit.get(
            "fee_schedule_effective_from", VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM
        ),
        "published_fee_schedule": VPBANK_PUBLISHED_FEE_SCHEDULE,
        "assumption_notes": list(ASSUMPTION_NOTES),
        "source_documents": [
            "vpbank-merchant-services-snapshot.md (snapshot dịch vụ VPBank 07/12/2026)",
            "Biểu phí VPBank công bố hiệu lực 01/08/2026 (recommend/vpbank_fit.py)",
            "Engine đối soát xác định RevGuard (agent/orchestrator.py, forecast, evaluate)",
        ],
        "recommended_product_names": recommended_names,
        "recommended_products": enriched_products,
        "primary_recommendation": {
            "summary": primary_summary,
            "key_reasons": key_reasons,
        },
        "channel_recommendations": channel_recommendations,
        "non_vpbank_alternative_note": (
            "Nếu phương án tối ưu theo mùa vụ/chi phí của merchant không phải VPBank, phương án VPBank "
            "gần nhất vẫn là MerchantQR (0% nội địa) cho thu tại quầy hoặc EcomPay (0,7% domestic debit) "
            "cho kênh trực tuyến; phần SLA/tiết kiệm chi phí là giả định minh họa cần VPBank xác nhận."
        ),
        "leakage_summary": vpbank_fit.get("leakage_summary", {}),
    }

    sme_granted = _is_consent_granted(
        meta["merchant_id"], ConsentScope.SME_LENDING_VERIFIED_REVENUE, repo.db_path
    )
    lending_consent: dict[str, Any] = {
        "scope": ConsentScope.SME_LENDING_VERIFIED_REVENUE.value,
        "granted": sme_granted,
        "locked": not sme_granted,
        "policy": (
            "Mặc định khóa — chỉ chia sẻ doanh thu xác thực sang SME Lending khi merchant opt-in "
            "tường minh (Consent Gate)."
        ),
    }
    if sme_granted:
        verified_revenue = meta["monthly_gmv_vnd"]
        if vpbank_fit.get("leakage_summary"):
            verified_revenue = max(
                0,
                meta["monthly_gmv_vnd"] - int(vpbank_fit["leakage_summary"].get("leakage_vnd", 0)),
            )
        lending_consent["verified_revenue_for_lending"] = verified_revenue

    return {
        "merchant": {
            **meta,
            "currency": "VND",
            "as_of_date": effective_as_of.isoformat(),
        },
        "totals": totals,
        "by_channel": channel_rows,
        "by_provider": provider_rows,
        "risk_summary": risk_summary,
        "advisory": advisory,
        "lending_consent": lending_consent,
    }
