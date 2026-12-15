"""US-07 — VPBank Product Fit engine using official VPBank fee schedule effective 01/08/2026.

Official VPBank fee schedule (effective 01/08/2026 — NEVER use sandbox mock fees):
- MerchantQR:     0% domestic; international QR 0.3% promo ends 26/11/2026.
- POS / SmartPOS: 0.7% domestic debit · T+1.
- SoftPOS:        0.7% domestic debit.
- EcomPay:        0.7% domestic debit · online gateway.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Optional

from agent.orchestrator import evaluate_merchant_orders
from analyze.tenant_guard import ScopedRepository
from data.database import get_connection
from data.schemas import ConsentScope, ExceptionCode, PaymentChannel

VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM = "2026-08-01"

VPBANK_PRODUCT_CATALOG: dict[str, dict[str, Any]] = {
    "MerchantQR": {
        "product_code": "MerchantQR",
        "product_name": "VPBank MerchantQR",
        "effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "domestic_fee_pct": 0.0,
        "domestic_fee_bps": 0,
        "fee_display": "0% nội địa",
        "promo_note": "Ưu đãi QR quốc tế 0.3% kết thúc 26/11/2026",
        "international_promo_fee_pct": 0.3,
        "international_promo_end_date": "2026-11-26",
        "settlement_sla": "T+0 (real-time)",
    },
    "POS / SmartPOS": {
        "product_code": "POS / SmartPOS",
        "product_name": "VPBank POS / SmartPOS",
        "effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "domestic_debit_fee_pct": 0.7,
        "domestic_debit_fee_bps": 70,
        "fee_display": "0.7% domestic debit · T+1",
        "promo_note": "Biểu phí VPBank hiệu lực 01/08/2026",
        "settlement_sla": "T+1",
    },
    "SoftPOS": {
        "product_code": "SoftPOS",
        "product_name": "VPBank SoftPOS",
        "effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "domestic_debit_fee_pct": 0.7,
        "domestic_debit_fee_bps": 70,
        "fee_display": "0.7% domestic debit",
        "promo_note": "Chấp nhận thẻ contactless trực tiếp trên điện thoại NFC · biểu phí hiệu lực 01/08/2026",
        "settlement_sla": "T+1",
    },
    "EcomPay": {
        "product_code": "EcomPay",
        "product_name": "VPBank EcomPay",
        "effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "domestic_debit_fee_pct": 0.7,
        "domestic_debit_fee_bps": 70,
        "fee_display": "0.7% domestic debit · online gateway",
        "promo_note": "Cổng thanh toán trực tuyến chuẩn hóa đối soát & hoàn tiền · biểu phí hiệu lực 01/08/2026",
        "settlement_sla": "T+1",
    },
}


def _load_merchant_meta(repo: ScopedRepository) -> dict[str, Any]:
    conn = get_connection(repo.db_path)
    try:
        row = conn.execute(
            "SELECT merchant_id, merchant_name, business_type, archetype, staff_count, monthly_gmv_vnd "
            "FROM merchants WHERE merchant_id = ?",
            (repo.tenant.merchant_id,),
        ).fetchone()
        consent_row = conn.execute(
            "SELECT granted, revoked_at FROM consents WHERE merchant_id = ? AND scope = ?",
            (repo.tenant.merchant_id, ConsentScope.VPBANK_PRODUCT_FIT.value),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        raise KeyError(f"Merchant '{repo.tenant.merchant_id}' not found.")

    consent_granted = True
    if consent_row is not None:
        consent_granted = bool(consent_row["granted"]) and consent_row["revoked_at"] is None

    return {
        "merchant_id": row["merchant_id"],
        "merchant_name": row["merchant_name"],
        "business_type": row["business_type"],
        "archetype": row["archetype"],
        "staff_count": int(row["staff_count"]),
        "monthly_gmv_vnd": int(row["monthly_gmv_vnd"]),
        "consent_granted": consent_granted,
    }


def recommend_vpbank_products(
    repo: ScopedRepository,
    *,
    as_of_date: Optional[date] = None,
) -> dict[str, Any]:
    """Analyze merchant channel mix & leakage rate and recommend fitting VPBank products.

    Uses official VPBank fee schedule effective 01/08/2026 (never sandbox mock fees):
    - Offline retail + COD / card rail leakage (e.g. MCH-018) -> MerchantQR + SoftPOS
    - Online e-commerce / online gateway refund leakage (e.g. MCH-011) -> EcomPay
    """
    meta = _load_merchant_meta(repo)
    if not meta["consent_granted"]:
        return {
            "merchant_id": meta["merchant_id"],
            "merchant_name": meta["merchant_name"],
            "archetype": meta["archetype"],
            "status": "BLOCKED_CONSENT_MISSING",
            "consent_granted": False,
            "fee_schedule_effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
            "recommended_product_names": [],
            "recommended_products": [],
            "note": "Merchant chưa bật consent VPBANK_PRODUCT_FIT — không sử dụng dữ liệu để gợi ý sản phẩm.",
        }

    evaluated = evaluate_merchant_orders(repo, as_of_date=as_of_date)
    total_orders = len(evaluated)
    total_gmv_vnd = sum(o.order_value_vnd for o, _, _ in evaluated)

    channel_stats: dict[str, dict[str, Any]] = {
        ch.value: {"order_count": 0, "gmv_vnd": 0, "share_pct": 0.0}
        for ch in PaymentChannel
    }
    leakage_vnd = 0
    anomaly_count = 0
    reason_counts: dict[str, int] = {}
    has_cod_leakage = False
    has_card_overcharge = False
    has_online_refund_issue = False

    for order, _, ev in evaluated:
        ch_key = order.channel.value
        channel_stats[ch_key]["order_count"] += 1
        channel_stats[ch_key]["gmv_vnd"] += int(order.order_value_vnd)

        if ev.exception_code != ExceptionCode.NO_ACTION_WAIT:
            anomaly_count += 1
            leakage_vnd += int(ev.open_exposure_vnd)
            code_key = ev.exception_code.value
            reason_counts[code_key] = reason_counts.get(code_key, 0) + 1
            if ev.exception_code == ExceptionCode.COD_NOT_REMITTED:
                has_cod_leakage = True
            elif ev.exception_code == ExceptionCode.FEE_ABOVE_CONTRACT:
                has_card_overcharge = True
            elif ev.exception_code == ExceptionCode.REFUND_NOT_SYNCED:
                has_online_refund_issue = True

    for stats in channel_stats.values():
        stats["share_pct"] = round((stats["gmv_vnd"] * 100.0 / total_gmv_vnd), 2) if total_gmv_vnd > 0 else 0.0

    leakage_rate_pct = round((leakage_vnd * 100.0 / total_gmv_vnd), 2) if total_gmv_vnd > 0 else 0.0
    offline_share_pct = (
        channel_stats["cash"]["share_pct"]
        + channel_stats["vietqr"]["share_pct"]
        + channel_stats["card"]["share_pct"]
    )
    online_share_pct = channel_stats["cod"]["share_pct"] + channel_stats["marketplace"]["share_pct"]
    card_share_pct = channel_stats["card"]["share_pct"]
    vietqr_cash_cod_share_pct = (
        channel_stats["vietqr"]["share_pct"]
        + channel_stats["cash"]["share_pct"]
        + channel_stats["cod"]["share_pct"]
    )

    recommendations: list[dict[str, Any]] = []
    chosen_codes: set[str] = set()

    def _add_product(code: str, fit_reason: str, priority_rank: int) -> None:
        if code in chosen_codes:
            return
        chosen_codes.add(code)
        base = dict(VPBANK_PRODUCT_CATALOG[code])
        base["priority_rank"] = priority_rank
        base["fit_reason"] = fit_reason
        recommendations.append(base)

    is_online = meta["archetype"] == "online_ecommerce" or (
        online_share_pct >= 58.0 and has_online_refund_issue
    )

    if is_online:
        _add_product(
            "EcomPay",
            (
                f"Kênh trực tuyến & COD/sàn chiếm {online_share_pct:.1f}% doanh thu"
                + (
                    ", phát sinh lỗi hoàn tiền gateway P0 (REFUND_NOT_SYNCED)"
                    if has_online_refund_issue
                    else ""
                )
                + " — VPBank EcomPay (0.7% domestic debit · online gateway) giúp gom thanh toán online, "
                "giảm tỷ lệ COD rò rỉ và đồng bộ hoàn tiền tự động."
            ),
            priority_rank=1,
        )
        if channel_stats["vietqr"]["share_pct"] >= 18.0:
            _add_product(
                "MerchantQR",
                (
                    f"VietQR chiếm {channel_stats['vietqr']['share_pct']:.1f}% doanh thu — bổ sung "
                    "VPBank MerchantQR (0% nội địa; promo quốc tế 0.3% kết thúc 26/11/2026) nhận tiền tức thì."
                ),
                priority_rank=2,
            )
    else:
        # Offline retail / COD household merchant (including MCH-018)
        if vietqr_cash_cod_share_pct >= 25.0 or has_cod_leakage:
            _add_product(
                "MerchantQR",
                (
                    f"Tỷ trọng tiền mặt/VietQR/COD đạt {vietqr_cash_cod_share_pct:.1f}%"
                    + (" kèm rủi ro COD chậm đối soát" if has_cod_leakage else "")
                    + " — VPBank MerchantQR (0% nội địa; lưu ý promo quốc tế 0.3% kết thúc 26/11/2026) "
                    "giúp thu tiền không phí nội địa, đối soát tự động T+0."
                ),
                priority_rank=1,
            )

        if card_share_pct >= 10.0 or has_card_overcharge or offline_share_pct >= 40.0:
            if meta["staff_count"] >= 12 and card_share_pct >= 25.0:
                _add_product(
                    "POS / SmartPOS",
                    (
                        f"Quy mô cửa hàng lớn ({meta['staff_count']} nhân sự, thẻ chiếm {card_share_pct:.1f}%) — "
                        "VPBank POS / SmartPOS (0.7% domestic debit · T+1) chuẩn hóa thanh toán thẻ tại quầy."
                    ),
                    priority_rank=2,
                )
            else:
                _add_product(
                    "SoftPOS",
                    (
                        f"Kênh thẻ chiếm {card_share_pct:.1f}%"
                        + (" và phát hiện sai rail thu dư phí thẻ" if has_card_overcharge else "")
                        + " — VPBank SoftPOS (0.7% domestic debit) giúp nhận thẻ đúng chuẩn nội địa trên điện thoại NFC, "
                        "không tốn chi phí đầu tư thiết bị POS truyền thống."
                    ),
                    priority_rank=2,
                )

    if not recommendations:
        _add_product(
            "MerchantQR",
            "Gói khởi điểm 0% nội địa (promo quốc tế 0.3% kết thúc 26/11/2026) phù hợp chuẩn hóa dòng tiền merchant.",
            priority_rank=1,
        )

    recommendations.sort(key=lambda item: item["priority_rank"])

    return {
        "merchant_id": meta["merchant_id"],
        "merchant_name": meta["merchant_name"],
        "archetype": meta["archetype"],
        "status": "OK",
        "consent_granted": True,
        "fee_schedule_effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "channel_mix": channel_stats,
        "leakage_summary": {
            "total_orders": total_orders,
            "anomaly_orders": anomaly_count,
            "total_gmv_vnd": int(total_gmv_vnd),
            "leakage_vnd": int(leakage_vnd),
            "leakage_rate_pct": leakage_rate_pct,
            "by_reason": reason_counts,
        },
        "recommended_product_names": [p["product_code"] for p in recommendations],
        "recommended_products": recommendations,
    }
