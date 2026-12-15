"""Deterministic integer-VND contractual revenue and payout forecast engine (US-04).

Strictly uses Python `int` and `decimal.Decimal` (ROUND_HALF_UP) — 0% float, 0% LLM math.
"""

from __future__ import annotations

from data.schemas import ContractForecast, EvidenceGraph, PaymentChannel
from forecast.calendar_vn import add_business_days_vn, is_after_cutoff


_BPS_DENOMINATOR = 10_000
_BPS_HALF = 5_000


def _require_strict_int(value: int, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{name} must be strict int VND, got {type(value).__name__}")
    return value


def round_bps_vnd(amount_vnd: int, bps: int) -> int:
    """Compute integer VND fee from basis points using exact ROUND_HALF_UP integer math.

    Mathematically identical to `Decimal(amount_vnd * bps / 10_000).quantize(1, ROUND_HALF_UP)`
    for all arbitrary-precision integers, with 0% float and zero Decimal allocation overhead.
    """
    amt = _require_strict_int(amount_vnd, "amount_vnd")
    rate = _require_strict_int(bps, "bps")
    if amt == 0 or rate == 0:
        return 0
    prod = amt * rate
    if prod >= 0:
        return (prod + _BPS_HALF) // _BPS_DENOMINATOR
    return -((-prod + _BPS_HALF) // _BPS_DENOMINATOR)


def compute_forecast(graph: EvidenceGraph) -> ContractForecast:
    """Compute deterministic contractual net VND and expected payout/grace dates."""
    order = graph.order
    rule = graph.contract
    order_dt = order.order_timestamp
    base_date = order_dt.date()

    order_val = _require_strict_int(order.order_value_vnd, "order_value_vnd")
    buyer_ship = _require_strict_int(order.buyer_shipping_vnd, "buyer_shipping_vnd")
    subsidy = _require_strict_int(order.platform_subsidy_vnd, "platform_subsidy_vnd")
    gross_vnd = order_val + buyer_ship + subsidy

    if rule is None:
        return ContractForecast(
            merchant_id=graph.merchant_id,
            order_id=graph.order_id,
            rule_id="RULE-MISSING",
            rule_version="missing",
            gross_vnd=gross_vnd,
            expected_fees_vnd=0,
            expected_net_vnd=gross_vnd,
            expected_payout_date=base_date,
            grace_until_date=base_date,
            after_cutoff=False,
        )

    after_cutoff = is_after_cutoff(order_dt, rule.cutoff_hour, rule.cutoff_minute)
    expected_payout_date = add_business_days_vn(
        base_date,
        rule.sla_business_days,
        after_cutoff=after_cutoff,
    )
    grace_until_date = add_business_days_vn(expected_payout_date, rule.grace_days)

    percentage_fee = round_bps_vnd(order_val, rule.fee_bps)
    fixed_fee = _require_strict_int(rule.fixed_fee_vnd, "fixed_fee_vnd")
    base_fee = percentage_fee + fixed_fee
    vat_on_fee = round_bps_vnd(base_fee, rule.vat_on_fee_bps)

    shipping_deduction = 0
    if order.channel == PaymentChannel.COD:
        shipping_deduction = (
            _require_strict_int(graph.carrier_cod.shipping_cost_vnd, "shipping_cost_vnd")
            if graph.carrier_cod is not None
            else buyer_ship
        )

    expected_fees_vnd = base_fee + vat_on_fee + shipping_deduction
    expected_net_vnd = gross_vnd - expected_fees_vnd

    return ContractForecast(
        merchant_id=graph.merchant_id,
        order_id=graph.order_id,
        rule_id=rule.rule_id,
        rule_version=rule.rule_version,
        gross_vnd=gross_vnd,
        expected_fees_vnd=expected_fees_vnd,
        expected_net_vnd=expected_net_vnd,
        expected_payout_date=expected_payout_date,
        grace_until_date=grace_until_date,
        after_cutoff=after_cutoff,
    )
