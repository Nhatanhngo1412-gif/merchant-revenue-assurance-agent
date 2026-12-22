"""Official 40-merchant / 2,400-order / 22-root-cause dataset compiler and DB seeder.

Compiles `dataset/data/revenue_assurance.sqlite` + `practice_t2_payouts.csv` with strictly
integer VND (`0% float`, `0% LLM math`) into indexed relational rows for SQLite, PostgreSQL,
and Cloudflare D1.
"""

from __future__ import annotations

import csv
import json
import re
import sqlite3
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.client import DatabaseClient
from app.models.base import PRIORITY_RANK, ConsentScope
from app.repositories.base_repository import SCHEMA_STATEMENTS
from app.services.contract_math import (
    add_business_days_vn,
    btc_base_date,
    format_vnd,
    mask_account,
    mask_name,
    mask_phone,
    round_bps_vnd,
)

OFFICIAL_AS_OF_DATE = date(2026, 12, 2)
CHARGEBACK_RESPONSE_DAYS = 14

PRIORITY_BY_ROOT_CAUSE: dict[str, str] = {
    "DUPLICATE_CAPTURE": "P0",
    "CANCEL_NOT_REFUNDED": "P0",
    "REFUND_NOT_SYNCED": "P0",
    "COD_NOT_REMITTED": "P1",
    "FALSE_PAYMENT_SUCCESS": "P1",
    "CHARGEBACK": "P1",
    "CASH_DRAWER_SHORT": "P1",
    "PROVIDER_HOLD": "P2",
    "SETTLEMENT_LATE": "P2",
    "FEE_OVERCHARGE": "P2",
    "SHIPPING_OMITTED": "P2",
    "PAYOUT_NETTING": "P2",
    "PARTIAL_PAYMENT": "P2",
    "ORDER_MAPPING_ERROR": "P2",
    "TRANSFER_UNMATCHED": "P3",
    "STALE_FEE_SCHEDULE": "P3",
    "FEE_NOT_ACCRUED": "P3",
    "COMMISSION_NOT_ACCRUED": "P3",
    "WITHHOLDING_NOT_ACCRUED": "P3",
    "PLATFORM_SUBSIDY_MISSING": "P3",
    "IN_TRANSIT": "P4",
    "NONE": "P4",
}

CHANNEL_GROUP_MAP: dict[str, tuple[str, str]] = {
    "CASH": ("cash", "Tiền mặt tại quầy"),
    "VIETQR": ("vietqr_transfer", "VietQR & Chuyển khoản"),
    "TRANSFER": ("vietqr_transfer", "VietQR & Chuyển khoản"),
    "CARD": ("card", "Thẻ (POS & Web)"),
    "EWALLET": ("ewallet", "Ví điện tử & QR cổng"),
    "QR_GATEWAY": ("ewallet", "Ví điện tử & QR cổng"),
    "COD": ("cod", "COD (Giao vận)"),
    "ESCROW": ("marketplace", "Sàn TMĐT & Giao đồ ăn"),
}

OWNER_LABEL_VI: dict[str, str] = {
    "merchant_finance": "Kế toán cửa hàng",
    "payment_ops": "Vận hành thanh toán",
    "carrier_ops": "Vận hành giao vận (COD)",
    "bank_recon": "Đối soát ngân hàng",
    "store_ops": "Vận hành cửa hàng",
    "marketplace_ops": "Vận hành sàn TMĐT",
    "": "Không cần xử lý",
}


def _as_int(val: Any) -> int:
    if val is None or val == "":
        return 0
    return int(val)


def _norm_tokens(text: str) -> set[str]:
    clean = re.sub(r"[^A-Z0-9\s]", " ", (text or "").upper())
    return {t for t in clean.split() if len(t) >= 2 and t not in {"CK", "CHUYEN", "KHOAN", "TT"}}


def _aging_bucket(overdue_days: int) -> str:
    if overdue_days <= 7:
        return "0-7d"
    if overdue_days <= 30:
        return "8-30d"
    if overdue_days <= 60:
        return "31-60d"
    return "60d+"


def evaluate_practice_t2_payouts(dataset_dir: Path) -> dict[str, Any]:
    """Verify exact 50/50 contractual payout accuracy on `practice_t2_payouts.csv`."""
    db_path = dataset_dir / "data" / "revenue_assurance.sqlite"
    csv_path = dataset_dir / "practice_set" / "practice_t2_payouts.csv"
    with csv_path.open(encoding="utf-8") as fh:
        practice_rows = list(csv.DictReader(fh))

    practice_oids = [r["order_id"] for r in practice_rows]
    ph = ",".join("?" for _ in practice_oids)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        orders = {
            r["order_id"]: dict(r)
            for r in conn.execute(f"SELECT * FROM sales_orders WHERE order_id IN ({ph})", practice_oids)
        }
        ref_to_oid = {
            (o["merchant_id"], (o.get("channel_order_ref") or "").strip()): oid for oid, o in orders.items()
        }
        refs = sorted({ref for _, ref in ref_to_oid if ref})
        mids = sorted({o["merchant_id"] for o in orders.values()})
        payments_by_oid: dict[str, list[dict[str, Any]]] = {}
        ref_ph = ",".join("?" for _ in refs)
        pay_sql = (
            f"SELECT * FROM payments WHERE order_id IN ({ph}) OR TRIM(provider_order_ref) IN ({ref_ph})"
            if refs
            else f"SELECT * FROM payments WHERE order_id IN ({ph})"
        )
        for row in conn.execute(pay_sql, practice_oids + refs if refs else practice_oids):
            pd = dict(row)
            pref = (pd.get("provider_order_ref") or "").strip()
            key = (pd["merchant_id"], pref)
            if key in ref_to_oid:
                true_oid = ref_to_oid[key]
            else:
                direct_oid = pd["order_id"]
                if direct_oid not in orders:
                    continue
                oref = (orders[direct_oid].get("channel_order_ref") or "").strip()
                if pref and oref and pref != oref:
                    continue
                true_oid = direct_oid
            payments_by_oid.setdefault(true_oid, []).append(pd)

        mid_ph = ",".join("?" for _ in mids)
        contracts_by_mid: dict[str, list[dict[str, Any]]] = {}
        for row in conn.execute(
            f"SELECT * FROM merchant_provider_contracts WHERE merchant_id IN ({mid_ph})", mids
        ):
            contracts_by_mid.setdefault(row["merchant_id"], []).append(dict(row))
    finally:
        conn.close()

    matched = 0
    for row in practice_rows:
        oid = row["order_id"]
        order = orders[oid]
        valid = [
            p
            for p in payments_by_oid.get(oid, [])
            if p.get("status") in ("success", "collected_by_carrier")
        ]
        net_vnd: int | None = None
        payout_date: date | None = None
        if valid:
            pay = valid[0]
            method = pay["method_code"]
            provider = pay["provider_code"]
            ts_str = (
                order["order_time"] if method == "COD" else (pay.get("completed_at") or pay["initiated_at"])
            )
            ts = datetime.fromisoformat(ts_str)
            tx_d = ts.date().isoformat()
            active = [
                c
                for c in contracts_by_mid.get(order["merchant_id"], [])
                if c["provider_code"] == provider
                and c["method_code"] == method
                and (c.get("effective_from") or "0000-01-01")
                <= tx_d
                <= (c.get("effective_to") or "9999-12-31")
            ]
            if active:
                ambiguous = False
                if len(active) == 1:
                    chosen = active[0]
                else:
                    fee_act = _as_int(pay.get("fee_vnd"))
                    cpay = _as_int(order.get("customer_payable_vnd"))
                    exact = [
                        c
                        for c in active
                        if round_bps_vnd(cpay, _as_int(c.get("percent_bps")))
                        + _as_int(c.get("fixed_fee_vnd"))
                        == fee_act
                    ]
                    if len(exact) == 1:
                        chosen = exact[0]
                    else:
                        chosen = active[0]
                        ambiguous = True
                base_d = btc_base_date(ts, _as_int(chosen.get("cutoff_hour")))
                payout_date = add_business_days_vn(base_d, _as_int(chosen.get("sla_business_days")))
                if not ambiguous:
                    sb = _as_int(order.get("seller_basis_vnd"))
                    dp = _as_int(order.get("discount_platform_vnd"))
                    sc = _as_int(order.get("shipping_customer_vnd"))
                    sm = _as_int(order.get("shipping_merchant_vnd"))
                    cp = _as_int(order.get("customer_payable_vnd"))
                    pf = (
                        round_bps_vnd(cp, _as_int(chosen.get("percent_bps")))
                        + _as_int(chosen.get("fixed_fee_vnd"))
                        + round_bps_vnd(cp, _as_int(chosen.get("payment_fee_bps")))
                    )
                    cm = round_bps_vnd(sb, _as_int(chosen.get("commission_bps")))
                    wh = round_bps_vnd(sb, _as_int(chosen.get("withholding_bps")))
                    net_vnd = sb + dp + sc - pf - cm - wh - sm

        got_net = "" if net_vnd is None else str(net_vnd)
        got_date = "" if payout_date is None else payout_date.isoformat()
        if (
            got_net == (row.get("contractual_net_vnd") or "").strip()
            and got_date == (row.get("expected_payout_date") or "").strip()
        ):
            matched += 1

    return {
        "total": len(practice_rows),
        "matched": matched,
        "accuracy_pct": "100.00"
        if matched == len(practice_rows)
        else f"{(matched * 100) / len(practice_rows):.2f}",
    }


class OfficialDatasetCompiler:
    """Deterministic compiler producing all 40 merchant summaries and 2,400 order evidence records."""

    def __init__(
        self,
        dataset_dir: Path,
        as_of_date: date = OFFICIAL_AS_OF_DATE,
        *,
        verify_practice: bool = True,
    ) -> None:
        self.dataset_dir = Path(dataset_dir)
        self.db_path = self.dataset_dir / "data" / "revenue_assurance.sqlite"
        self.as_of_date = as_of_date
        practice_csv = self.dataset_dir / "practice_set" / "practice_t2_payouts.csv"
        if verify_practice and practice_csv.is_file():
            self.practice_verification = evaluate_practice_t2_payouts(self.dataset_dir)
        else:
            self.practice_verification = {"total": 0, "matched": 0, "accuracy_pct": "100.00"}
        self._compile()

    def _compile(self) -> None:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        try:
            self.root_causes = {
                r["root_cause_code"]: dict(r) for r in conn.execute("SELECT * FROM root_causes")
            }
            self.merchants = {
                r["merchant_id"]: dict(r)
                for r in conn.execute("SELECT * FROM merchants ORDER BY merchant_id")
            }
            self.sales_orders = {
                r["order_id"]: dict(r) for r in conn.execute("SELECT * FROM sales_orders ORDER BY order_id")
            }
            self.order_lines_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM order_lines"):
                d = dict(r)
                self.order_lines_by_oid.setdefault(d["order_id"], []).append(d)
            self.contracts_by_merchant: dict[str, list[dict[str, Any]]] = {}
            self.contracts_by_id: dict[str, dict[str, Any]] = {}
            for r in conn.execute("SELECT * FROM merchant_provider_contracts"):
                d = dict(r)
                self.contracts_by_id[d["contract_id"]] = d
                self.contracts_by_merchant.setdefault(d["merchant_id"], []).append(d)
            self.ar_by_oid = {r["order_id"]: dict(r) for r in conn.execute("SELECT * FROM ar_subledger")}
            self.gl_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM gl_journal"):
                d = dict(r)
                if d.get("order_id"):
                    self.gl_by_oid.setdefault(d["order_id"], []).append(d)
            self.cod_by_oid = {r["order_id"]: dict(r) for r in conn.execute("SELECT * FROM cod_shipments")}
            self.refunds_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM refunds"):
                d = dict(r)
                self.refunds_by_oid.setdefault(d["order_id"], []).append(d)
            self.tickets_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM ops_tickets"):
                d = dict(r)
                if d.get("order_id"):
                    self.tickets_by_oid.setdefault(d["order_id"], []).append(d)
            self.cash_drawer_rows = [dict(r) for r in conn.execute("SELECT * FROM cash_drawer_daily")]
            self.settlements_by_id = {
                r["settlement_id"]: dict(r) for r in conn.execute("SELECT * FROM settlements")
            }
            self.bank_lines = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM bank_statement ORDER BY booking_date DESC, statement_line_id DESC"
                )
            ]
            raw_payments = [dict(r) for r in conn.execute("SELECT * FROM payments")]
            raw_settle_lines = [dict(r) for r in conn.execute("SELECT * FROM settlement_lines")]
        finally:
            conn.close()

        self.bank_by_e2e: dict[str, dict[str, Any]] = {}
        for bl in self.bank_lines:
            e2e = (bl.get("end_to_end_id") or "").strip()
            if e2e:
                self.bank_by_e2e[e2e] = bl

        self.ref_to_oid = {
            (o["merchant_id"], (o.get("channel_order_ref") or "").strip()): oid
            for oid, o in self.sales_orders.items()
            if (o.get("channel_order_ref") or "").strip()
        }

        self.payments_by_oid: dict[str, list[dict[str, Any]]] = {}
        self.raw_payments_by_oid: dict[str, list[dict[str, Any]]] = {}
        self.mapping_error_oids: set[str] = set()
        self.mapping_source_by_oid: dict[str, dict[str, Any]] = {}
        self.txn_to_oid: dict[str, str] = {}

        for p in raw_payments:
            direct_oid = p["order_id"]
            self.raw_payments_by_oid.setdefault(direct_oid, []).append(p)
            pref = (p.get("provider_order_ref") or "").strip()
            key = (p["merchant_id"], pref)
            true_oid = self.ref_to_oid[key] if (pref and key in self.ref_to_oid) else direct_oid
            if true_oid != direct_oid:
                self.mapping_error_oids.add(direct_oid)
                self.mapping_source_by_oid[direct_oid] = {
                    "payment_id": p["payment_id"],
                    "oms_order_id": direct_oid,
                    "provider_order_ref": pref,
                    "true_order_id": true_oid,
                }
            self.payments_by_oid.setdefault(true_oid, []).append(p)
            txn_id = (p.get("provider_txn_id") or "").strip()
            if txn_id:
                self.txn_to_oid[txn_id] = true_oid

        self.settle_lines_by_oid: dict[str, list[dict[str, Any]]] = {}
        self.period_adjustments_by_merchant: dict[str, list[dict[str, Any]]] = {}
        for sl in raw_settle_lines:
            ref = (sl.get("channel_order_ref") or "").strip()
            txn = (sl.get("provider_txn_id") or "").strip()
            oid = (
                self.txn_to_oid[txn]
                if (txn and txn in self.txn_to_oid)
                else self.ref_to_oid.get((sl["merchant_id"], ref))
            )
            if oid:
                self.settle_lines_by_oid.setdefault(oid, []).append(sl)
            elif sl.get("line_type") == "adjustment":
                self.period_adjustments_by_merchant.setdefault(sl["merchant_id"], []).append(sl)

        settle_refs = {
            (s.get("bank_reference") or "").strip()
            for s in self.settlements_by_id.values()
            if (s.get("bank_reference") or "").strip()
        }
        self.chargeback_by_oid: dict[str, list[dict[str, Any]]] = {}
        self.non_sales_by_merchant: dict[str, list[dict[str, Any]]] = {}
        self.unmatched_transfers_by_merchant: dict[str, list[dict[str, Any]]] = {}

        for bl in self.bank_lines:
            e2e = (bl.get("end_to_end_id") or "").strip()
            if e2e and e2e in settle_refs:
                continue
            desc = (bl.get("description") or "").upper()
            mid = bl["merchant_id"]
            amt = _as_int(bl["amount_vnd"])
            if desc.startswith("CHARGEBACK"):
                parts = desc.split()
                if len(parts) >= 2:
                    cb_oid = self.ref_to_oid.get((mid, parts[1].strip()))
                    if cb_oid:
                        self.chargeback_by_oid.setdefault(cb_oid, []).append(bl)
                continue
            if "TRA LAI" in desc:
                cat, risk, label_vi, advice = (
                    "INTEREST",
                    "low",
                    "Lãi tiền gửi ngân hàng",
                    "Ghi nhận thu nhập tài chính, tách khỏi doanh thu bán hàng.",
                )
            elif "PHI DICH VU" in desc:
                cat, risk, label_vi, advice = (
                    "BANK_FEE",
                    "low",
                    "Phí dịch vụ tài khoản",
                    "Hạch toán chi phí quản lý tài khoản, không trừ vào đơn hàng.",
                )
            elif "BO SUNG VON" in desc:
                cat, risk, label_vi, advice = (
                    "OWNER_TOPUP",
                    "high",
                    "Chủ cửa hàng tự nạp thêm vốn",
                    "Khoản chủ quán tự nạp vốn (không phải doanh thu bán hàng); nên tách tài khoản kinh doanh riêng trên VPBank NEOBiz.",
                )
            else:
                cat, risk, label_vi, advice = (
                    "UNIDENTIFIED_TRANSFER",
                    "medium",
                    "Chuyển khoản thiếu mã đơn / nguồn cá nhân",
                    "Đối chiếu mờ theo số tiền, ngày và người chuyển; tách dòng tiền cá nhân khỏi tài khoản bán hàng.",
                )
                self.unmatched_transfers_by_merchant.setdefault(mid, []).append(bl)

            self.non_sales_by_merchant.setdefault(mid, []).append(
                {
                    "statement_line_id": bl["statement_line_id"],
                    "merchant_id": mid,
                    "merchant_name": self.merchants[mid]["trade_name"],
                    "bank_name": bl["bank_name"],
                    "booking_date": bl["booking_date"],
                    "amount_vnd": amt,
                    "counterparty": mask_name(bl.get("counterparty") or "Đối tác"),
                    "description": bl["description"],
                    "category": cat,
                    "category_vi": label_vi,
                    "aml_risk": risk,
                    "advisory_vi": advice,
                }
            )

        self.cash_shortage_by_oid: dict[str, dict[str, Any]] = {}
        cash_orders_by_mdate: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for oid, o in self.sales_orders.items():
            if any(p.get("method_code") == "CASH" for p in self.payments_by_oid.get(oid, [])):
                cash_orders_by_mdate.setdefault((o["merchant_id"], o["order_time"][:10]), []).append(o)
        for cd in self.cash_drawer_rows:
            var = _as_int(cd["variance_vnd"])
            if var < 0:
                cands = cash_orders_by_mdate.get((cd["merchant_id"], cd["business_date"]), [])
                if cands:
                    cands.sort(
                        key=lambda x: (_as_int(x["customer_payable_vnd"]), x["order_id"]), reverse=True
                    )
                    self.cash_shortage_by_oid[cands[0]["order_id"]] = {
                        "business_date": cd["business_date"],
                        "expected_cash_vnd": _as_int(cd["expected_cash_vnd"]),
                        "counted_cash_vnd": _as_int(cd["counted_cash_vnd"]),
                        "variance_vnd": var,
                        "shortage_vnd": abs(var),
                        "note": cd.get("note") or "",
                    }

        self.reconciled_by_oid: dict[str, dict[str, Any]] = {}
        self.details_by_oid: dict[str, dict[str, Any]] = {}
        self.reconciled_by_merchant: dict[str, list[dict[str, Any]]] = {mid: [] for mid in self.merchants}
        self.root_cause_counts: dict[str, int] = {k: 0 for k in self.root_causes}
        self.cod_delivered_checked = 0

        for oid, o in self.sales_orders.items():
            rec = self._reconcile_order(oid, o)
            self.reconciled_by_oid[oid] = rec
            self.reconciled_by_merchant[o["merchant_id"]].append(rec)
            self.root_cause_counts[rec["root_cause_code"]] = (
                self.root_cause_counts.get(rec["root_cause_code"], 0) + 1
            )
            self.details_by_oid[oid] = self._build_order_detail(oid, o, rec)

        self.merchant_summaries: dict[str, dict[str, Any]] = {
            mid: self._build_merchant_summary(mid) for mid in self.merchants
        }

    def _select_contract(
        self, order: dict[str, Any], pay: dict[str, Any]
    ) -> tuple[dict[str, Any] | None, bool]:
        mid = order["merchant_id"]
        method = pay["method_code"]
        provider = pay["provider_code"]
        ts_str = (
            order["order_time"] if method == "COD" else (pay.get("completed_at") or pay["initiated_at"])
        )
        tx_date_iso = datetime.fromisoformat(ts_str).date().isoformat()
        active = [
            c
            for c in self.contracts_by_merchant.get(mid, [])
            if c["provider_code"] == provider
            and c["method_code"] == method
            and (c.get("effective_from") or "0000-01-01")
            <= tx_date_iso
            <= (c.get("effective_to") or "9999-12-31")
        ]
        if not active:
            return None, False
        if len(active) == 1:
            return active[0], False
        fee_actual = _as_int(pay.get("fee_vnd"))
        cust_pay = _as_int(order.get("customer_payable_vnd"))
        matched = [
            c
            for c in active
            if round_bps_vnd(cust_pay, _as_int(c.get("percent_bps"))) + _as_int(c.get("fixed_fee_vnd"))
            == fee_actual
        ]
        if len(matched) == 1:
            return matched[0], False
        dom = [c for c in active if "DOM" in (c.get("rail_code") or "").upper()]
        return (dom[0] if dom else active[0]), True

    def _has_superseded_contract(
        self,
        mid: str,
        provider: str,
        method: str,
        active_contract: dict[str, Any] | None,
    ) -> bool:
        """Return True if an older contract version existed before `active_contract.effective_from`."""
        if not active_contract:
            return False
        active_from = active_contract.get("effective_from") or "0000-01-01"
        return any(
            c["provider_code"] == provider
            and c["method_code"] == method
            and c["contract_id"] != active_contract["contract_id"]
            and (c.get("effective_from") or "0000-01-01") < active_from
            for c in self.contracts_by_merchant.get(mid, [])
        )

    def _compute_breakdown(self, order: dict[str, Any], contract: dict[str, Any]) -> dict[str, int]:
        sb = _as_int(order["seller_basis_vnd"])
        dp = _as_int(order["discount_platform_vnd"])
        sc = _as_int(order["shipping_customer_vnd"])
        sm = _as_int(order["shipping_merchant_vnd"])
        cp = _as_int(order["customer_payable_vnd"])
        pf = (
            round_bps_vnd(cp, _as_int(contract.get("percent_bps")))
            + _as_int(contract.get("fixed_fee_vnd"))
            + round_bps_vnd(cp, _as_int(contract.get("payment_fee_bps")))
        )
        cm = round_bps_vnd(sb, _as_int(contract.get("commission_bps")))
        wh = round_bps_vnd(sb, _as_int(contract.get("withholding_bps")))
        net_vnd = sb + dp + sc - pf - cm - wh - sm
        return {
            "seller_basis_vnd": sb,
            "customer_payable_vnd": cp,
            "discount_platform_vnd": dp,
            "shipping_customer_vnd": sc,
            "shipping_merchant_vnd": sm,
            "processing_fee_vnd": pf,
            "commission_vnd": cm,
            "withholding_vnd": wh,
            "contractual_net_vnd": net_vnd,
        }

    def _find_transfer_candidates(self, order: dict[str, Any]) -> list[dict[str, Any]]:
        mid = order["merchant_id"]
        target_amt = _as_int(order["customer_payable_vnd"])
        order_date = datetime.fromisoformat(order["order_time"]).date()
        buyer_tokens = _norm_tokens(order.get("customer_name") or "")
        cands: list[dict[str, Any]] = []
        for bl in self.unmatched_transfers_by_merchant.get(mid, []):
            amt = _as_int(bl["amount_vnd"])
            bdate = date.fromisoformat(bl["booking_date"])
            day_diff = abs((bdate - order_date).days)
            score = 0
            reasons: list[str] = []
            if amt == target_amt:
                score += 65
                reasons.append("Khớp chính xác số tiền")
            elif abs(amt - target_amt) <= 20000:
                score += 25
                reasons.append("Chênh lệch số tiền nhỏ")
            else:
                continue
            if day_diff <= 1:
                score += 20
                reasons.append(f"Chênh {day_diff} ngày")
            elif day_diff <= 5:
                score += 10
                reasons.append(f"Chênh {day_diff} ngày")
            if buyer_tokens & _norm_tokens(f"{bl.get('counterparty', '')} {bl.get('description', '')}"):
                score += 15
                reasons.append("Trùng tên người chuyển")
            raw_cp = bl.get("counterparty") or "Người chuyển"
            masked_cp = mask_name(raw_cp)
            raw_desc = bl.get("description") or ""
            safe_desc = (
                raw_desc.replace(raw_cp, masked_cp) if raw_cp and raw_cp != "CHUYEN KHOAN" else raw_desc
            )
            cands.append(
                {
                    "statement_line_id": bl["statement_line_id"],
                    "booking_date": bl["booking_date"],
                    "amount_vnd": amt,
                    "counterparty_masked": masked_cp,
                    "description": safe_desc,
                    "confidence_pct": min(99, score),
                    "match_reasons": reasons,
                }
            )
        cands.sort(key=lambda x: (-x["confidence_pct"], x["booking_date"]))
        return cands[:3]

    def _reconcile_order(self, oid: str, order: dict[str, Any]) -> dict[str, Any]:
        mid = order["merchant_id"]
        pays = self.payments_by_oid.get(oid, [])
        raw_pays = self.raw_payments_by_oid.get(oid, [])
        slines = self.settle_lines_by_oid.get(oid, [])
        ar = self.ar_by_oid.get(oid) or {}
        cod = self.cod_by_oid.get(oid)
        refunds = self.refunds_by_oid.get(oid, [])
        cbs = self.chargeback_by_oid.get(oid, [])
        cash_short = self.cash_shortage_by_oid.get(oid)
        tickets = self.tickets_by_oid.get(oid, [])

        if cod and cod.get("delivered_at"):
            self.cod_delivered_checked += 1

        valid_pays = [p for p in pays if p.get("status") in ("success", "collected_by_carrier")]
        primary_pay = (
            valid_pays[0] if valid_pays else (pays[0] if pays else (raw_pays[0] if raw_pays else None))
        )
        method = primary_pay["method_code"] if primary_pay else ("COD" if cod else "CASH")
        provider = (
            primary_pay["provider_code"]
            if primary_pay
            else (cod["carrier"] if cod else order["channel_code"])
        )
        ch_group_key, ch_group_vi = CHANNEL_GROUP_MAP.get(method, ("marketplace", "Sàn TMĐT & Giao đồ ăn"))

        contract: dict[str, Any] | None = None
        assumed_card_rail = False
        breakdown = {
            "seller_basis_vnd": _as_int(order["seller_basis_vnd"]),
            "customer_payable_vnd": _as_int(order["customer_payable_vnd"]),
            "discount_platform_vnd": _as_int(order["discount_platform_vnd"]),
            "shipping_customer_vnd": _as_int(order["shipping_customer_vnd"]),
            "shipping_merchant_vnd": _as_int(order["shipping_merchant_vnd"]),
            "processing_fee_vnd": 0,
            "commission_vnd": 0,
            "withholding_vnd": 0,
            "contractual_net_vnd": _as_int(order["customer_payable_vnd"]),
        }
        expected_payout_date: date | None = None
        grace_limit_date: date | None = None

        if primary_pay:
            contract, assumed_card_rail = self._select_contract(order, primary_pay)
            if contract:
                breakdown = self._compute_breakdown(order, contract)
                ts_str = (
                    order["order_time"]
                    if method == "COD"
                    else (primary_pay.get("completed_at") or primary_pay["initiated_at"])
                )
                ts = datetime.fromisoformat(ts_str)
                base_d = btc_base_date(ts, _as_int(contract.get("cutoff_hour")))
                expected_payout_date = add_business_days_vn(
                    base_d, _as_int(contract.get("sla_business_days"))
                )
                grace_limit_date = add_business_days_vn(expected_payout_date, 1)

        settle_ids = sorted({sl["settlement_id"] for sl in slines})
        bank_lines_linked = [
            self.bank_by_e2e[(self.settlements_by_id[sid].get("bank_reference") or "").strip()]
            for sid in settle_ids
            if sid in self.settlements_by_id
            and (self.settlements_by_id[sid].get("bank_reference") or "").strip() in self.bank_by_e2e
        ]

        sale_sum = sum(_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "sale")
        fee_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "payment_fee")
        comm_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "commission")
        wh_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "withholding")
        sub_sl_sum = sum(
            _as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "platform_subsidy"
        )
        ref_sl_sum = sum(_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "refund")
        pen_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "penalty")
        net_settled_sum = sum(_as_int(sl["amount_vnd"]) for sl in slines)
        cb_debit_sum = sum(-_as_int(cb["amount_vnd"]) for cb in cbs)

        contractual_net = breakdown["contractual_net_vnd"]
        actual_received = net_settled_sum - cb_debit_sum
        if method == "CASH":
            actual_received = _as_int(order["customer_payable_vnd"]) - (
                cash_short["shortage_vnd"] if cash_short else 0
            )

        in_grace = bool(grace_limit_date and self.as_of_date <= grace_limit_date)
        overdue_days = (
            max(0, (self.as_of_date - grace_limit_date).days)
            if (grace_limit_date and self.as_of_date > grace_limit_date)
            else 0
        )

        rc_code = "NONE"
        open_exposure = 0
        transfer_candidates: list[dict[str, Any]] = []

        if len(valid_pays) >= 2:
            rc_code = "DUPLICATE_CAPTURE"
            open_exposure = contractual_net - actual_received
            if open_exposure == 0:
                open_exposure = -contractual_net
        elif order["fulfillment_status"] == "cancelled" and valid_pays and not refunds:
            rc_code = "CANCEL_NOT_REFUNDED"
            open_exposure = -actual_received if actual_received > 0 else -contractual_net
        elif refunds or ref_sl_sum < 0:
            rc_code = "REFUND_NOT_SYNCED"
            open_exposure = 0
        elif cbs:
            rc_code = "CHARGEBACK"
            open_exposure = cb_debit_sum
        elif oid in self.mapping_error_oids:
            rc_code = "ORDER_MAPPING_ERROR"
            open_exposure = contractual_net - actual_received
        elif primary_pay and primary_pay["status"] == "held":
            rc_code = "PROVIDER_HOLD" if not in_grace else "IN_TRANSIT"
            open_exposure = contractual_net if rc_code == "PROVIDER_HOLD" else 0
        elif order["oms_payment_status"] == "paid" and not valid_pays:
            rc_code = "FALSE_PAYMENT_SUCCESS"
            open_exposure = _as_int(order["customer_payable_vnd"])
        elif primary_pay and primary_pay["status"] == "partial":
            rc_code = "PARTIAL_PAYMENT"
            open_exposure = max(
                0, _as_int(order["customer_payable_vnd"]) - _as_int(primary_pay["amount_vnd"])
            )
        elif primary_pay and primary_pay["status"] == "pending" and method == "TRANSFER":
            rc_code = "TRANSFER_UNMATCHED"
            transfer_candidates = self._find_transfer_candidates(order)
            actual_received = transfer_candidates[0]["amount_vnd"] if transfer_candidates else 0
            open_exposure = 0 if transfer_candidates else _as_int(order["customer_payable_vnd"])
        elif cash_short:
            rc_code = "CASH_DRAWER_SHORT"
            open_exposure = cash_short["shortage_vnd"]
        elif method == "COD" and not slines:
            rc_code = (
                "IN_TRANSIT" if (in_grace or (cod and not cod.get("delivered_at"))) else "COD_NOT_REMITTED"
            )
            open_exposure = 0 if rc_code == "IN_TRANSIT" else contractual_net
        elif method != "CASH" and not slines:
            rc_code = (
                "IN_TRANSIT"
                if (in_grace or order["fulfillment_status"] == "in_transit")
                else "SETTLEMENT_LATE"
            )
            open_exposure = 0 if rc_code == "IN_TRANSIT" else contractual_net
        elif pen_sl_sum > 0:
            rc_code = "PAYOUT_NETTING"
            open_exposure = pen_sl_sum
        elif (
            breakdown["shipping_customer_vnd"] > 0
            and sale_sum > 0
            and (_as_int(order["customer_payable_vnd"]) - sale_sum == breakdown["shipping_customer_vnd"])
        ):
            rc_code = "SHIPPING_OMITTED"
            open_exposure = breakdown["shipping_customer_vnd"]
        elif (
            fee_sl_sum > breakdown["processing_fee_vnd"]
            and (fee_sl_sum - breakdown["processing_fee_vnd"]) > 1
        ):
            rc_code = "FEE_OVERCHARGE"
            open_exposure = fee_sl_sum - breakdown["processing_fee_vnd"]
        elif (
            self._has_superseded_contract(mid, provider, method, contract)
            and ar
            and 0 < _as_int(ar.get("fee_booked_vnd")) < fee_sl_sum
        ):
            rc_code = "STALE_FEE_SCHEDULE"
        elif sub_sl_sum > 0 and ar and _as_int(ar.get("liability_3387_vnd")) > 0:
            rc_code = "PLATFORM_SUBSIDY_MISSING"
        elif comm_sl_sum > 0 and ar and _as_int(ar.get("commission_booked_vnd")) < comm_sl_sum:
            rc_code = "COMMISSION_NOT_ACCRUED"
        elif wh_sl_sum > 0 and ar and _as_int(ar.get("withholding_booked_vnd")) < wh_sl_sum:
            rc_code = "WITHHOLDING_NOT_ACCRUED"
        elif fee_sl_sum > 0 and ar and _as_int(ar.get("fee_booked_vnd")) < fee_sl_sum:
            rc_code = "FEE_NOT_ACCRUED"
        elif abs(contractual_net - actual_received) > 1 and method != "CASH":
            rc_code = "FEE_OVERCHARGE" if contractual_net > actual_received else "DUPLICATE_CAPTURE"
            open_exposure = contractual_net - actual_received

        rc_meta = self.root_causes[rc_code]
        is_exception = int(rc_meta["is_exception"]) == 1
        priority = PRIORITY_BY_ROOT_CAUSE.get(rc_code, "P4")
        is_book_change = rc_meta["loss_stage"] == "accounting" or rc_code == "ORDER_MAPPING_ERROR"
        is_customer_money = priority == "P0"
        requires_two_approvers = bool(abs(open_exposure) > 1_000_000 or is_customer_money or is_book_change)

        evidence_ids: list[str] = []
        evidence_ids.extend(p["payment_id"] for p in pays)
        evidence_ids.extend(settle_ids)
        evidence_ids.extend(bl["statement_line_id"] for bl in bank_lines_linked)
        evidence_ids.extend(cb["statement_line_id"] for cb in cbs)
        if cod:
            evidence_ids.append(cod["shipment_id"])
        evidence_ids.extend(rf["refund_id"] for rf in refunds)
        if contract:
            evidence_ids.append(contract["contract_id"])
        evidence_ids.extend(tc["statement_line_id"] for tc in transfer_candidates)
        evidence_ids.extend(tk["ticket_id"] for tk in tickets)
        evidence_ids.extend(sorted({g["journal_id"] for g in self.gl_by_oid.get(oid, [])})[:2])
        evidence_ids = list(dict.fromkeys(evidence_ids))

        order_date = datetime.fromisoformat(order["order_time"]).date()
        settled_days: int | None = None
        if method == "CASH":
            settled_days = 0
        elif bank_lines_linked:
            b_dates = [
                date.fromisoformat(str(b["booking_date"])[:10])
                for b in bank_lines_linked
                if b.get("booking_date")
            ]
            if b_dates:
                settled_days = max(0, (min(b_dates) - order_date).days)
        elif settle_ids:
            s_dates: list[date] = []
            for sid in settle_ids:
                s_obj = self.settlements_by_id.get(sid) or {}
                raw_d = s_obj.get("payout_date") or s_obj.get("settlement_date") or s_obj.get("period_end")
                if raw_d:
                    s_dates.append(date.fromisoformat(str(raw_d)[:10]))
            if s_dates:
                settled_days = max(0, (min(s_dates) - order_date).days)

        contractual_deductions = (
            breakdown["processing_fee_vnd"]
            + breakdown["commission_vnd"]
            + breakdown["withholding_vnd"]
            + breakdown["shipping_merchant_vnd"]
        )
        deductions_vnd = (
            (fee_sl_sum + comm_sl_sum + wh_sl_sum + pen_sl_sum + breakdown["shipping_merchant_vnd"])
            if slines
            else contractual_deductions
        )

        chargeback_tracking: dict[str, Any] | None = None
        if rc_code == "CHARGEBACK" and cbs:
            cb0 = cbs[0]
            cb_date_str = str(cb0.get("booking_date") or self.as_of_date.isoformat())[:10]
            cb_date = date.fromisoformat(cb_date_str)
            cb_deadline = cb_date + timedelta(days=CHARGEBACK_RESPONSE_DAYS)
            days_left = (cb_deadline - self.as_of_date).days
            chargeback_tracking = {
                "statement_line_id": cb0["statement_line_id"],
                "debit_date": cb_date.isoformat(),
                "response_deadline": cb_deadline.isoformat(),
                "days_remaining": days_left,
                "is_overdue": days_left < 0,
                "scheme_note": (
                    f"Quy tắc tranh chấp thẻ (Visa/Mastercard/NAPAS — giả định khung phản hồi {CHARGEBACK_RESPONSE_DAYS} ngày kể từ ngày ghi nợ)."
                ),
                "required_documents": [
                    "Hóa đơn bán hàng / chứng từ giao dịch gốc (POS hoặc cổng Ecom)",
                    "Bằng chứng giao hàng thành công có xác nhận nhận hàng (POD)",
                    "Nhật ký đối chiếu giao dịch cổng thanh toán và trao đổi với chủ thẻ",
                ],
            }

        double_charge_breakdown: dict[str, Any] | None = None
        if rc_code == "DUPLICATE_CAPTURE" and len(valid_pays) >= 2:
            gross_charged = sum(_as_int(p["amount_vnd"]) for p in valid_pays)
            order_payable = _as_int(order["customer_payable_vnd"])
            refund_gross = max(0, gross_charged - order_payable)
            net_over = abs(open_exposure)
            dup_fee = max(0, refund_gross - net_over)
            double_charge_breakdown = {
                "duplicate_charge_count": len(valid_pays),
                "customer_charged_total_vnd": gross_charged,
                "customer_refund_gross_vnd": refund_gross,
                "merchant_net_overcollected_vnd": net_over,
                "duplicate_gateway_fee_vnd": dup_fee,
                "provider_code": provider,
                "fee_responsibility_note_vi": (
                    f"Phải hoàn đủ {format_vnd(refund_gross)} cho khách hàng (toàn bộ lần trừ trùng). "
                    f"Cửa hàng đang giữ thừa net {format_vnd(net_over)}; khoản phí cổng thu trùng "
                    f"{format_vnd(dup_fee)} cần lập tra soát đòi {provider} hoàn phí "
                    "(nếu cổng không hoàn thì xử lý theo điều khoản hợp đồng giữa cửa hàng và acquirer)."
                ),
            }

        vat_registered = int(self.merchants[mid]["vat_registered"]) == 1
        vat_rate_bps = _as_int(order.get("vat_rate_bps"))
        is_mp = order["channel_code"] in {"SHOPEE", "TIKTOK", "LAZADA", "SFOOD", "GRAB"}
        vat_base = _as_int(order["seller_basis_vnd"]) if is_mp else _as_int(order["customer_payable_vnd"])
        vat_amt = (
            (vat_base * vat_rate_bps) // (10000 + vat_rate_bps)
            if (vat_registered and vat_rate_bps > 0)
            else 0
        )

        return {
            "order_id": oid,
            "merchant_id": mid,
            "merchant_name": self.merchants[mid]["trade_name"],
            "channel_code": order["channel_code"],
            "channel_group": ch_group_key,
            "channel_group_vi": ch_group_vi,
            "method_code": method,
            "provider_code": provider,
            "channel_order_ref": (order.get("channel_order_ref") or "").strip(),
            "order_time": order["order_time"],
            "fulfillment_status": order["fulfillment_status"],
            "oms_payment_status": order["oms_payment_status"],
            "gmv_vnd": _as_int(order["gmv_vnd"]),
            "customer_payable_vnd": _as_int(order["customer_payable_vnd"]),
            "contractual_net_vnd": contractual_net,
            "actual_received_vnd": actual_received,
            "open_exposure_vnd": open_exposure,
            "deductions_vnd": max(0, deductions_vnd),
            "settled_days": settled_days,
            "chargeback_tracking": chargeback_tracking,
            "vat_registered": vat_registered,
            "vat_rate_bps": vat_rate_bps,
            "vat_base_vnd": vat_base if vat_registered else 0,
            "vat_amount_vnd": vat_amt,
            "expected_payout_date": expected_payout_date.isoformat() if expected_payout_date else None,
            "grace_limit_date": grace_limit_date.isoformat() if grace_limit_date else None,
            "overdue_days": overdue_days,
            "aging_bucket": _aging_bucket(overdue_days) if is_exception else "clean",
            "root_cause_code": rc_code,
            "root_cause_name_vi": rc_meta["name_vi"],
            "root_cause_definition_vi": rc_meta["definition_vi"],
            "default_action_vi": rc_meta["default_action_vi"],
            "loss_stage": rc_meta["loss_stage"],
            "default_owner": rc_meta["default_owner"],
            "default_owner_vi": OWNER_LABEL_VI.get(rc_meta["default_owner"], "Vận hành"),
            "is_exception": is_exception,
            "priority": priority,
            "is_customer_money": is_customer_money,
            "is_book_change": is_book_change,
            "requires_two_approvers": requires_two_approvers,
            "assumed_card_rail": assumed_card_rail,
            "contract_id": contract["contract_id"] if contract else None,
            "cutoff_hour": _as_int(contract.get("cutoff_hour")) if contract else None,
            "double_charge_breakdown": double_charge_breakdown,
            "breakdown": breakdown,
            "evidence_ids": evidence_ids,
            "transfer_candidates": transfer_candidates,
            "buyer_masked": {
                "name": mask_name(order.get("customer_name") or "Khách lẻ"),
                "phone": mask_phone(order.get("customer_phone_masked") or "0900000000"),
                "city": order.get("ship_city") or "",
            },
        }

    def _build_order_detail(self, oid: str, order: dict[str, Any], rec: dict[str, Any]) -> dict[str, Any]:
        pays = self.payments_by_oid.get(oid, [])
        slines = self.settle_lines_by_oid.get(oid, [])
        settle_ids = sorted({sl["settlement_id"] for sl in slines})
        settlements = [self.settlements_by_id[sid] for sid in settle_ids if sid in self.settlements_by_id]
        bank_linked = [
            self.bank_by_e2e[(s.get("bank_reference") or "").strip()]
            for s in settlements
            if (s.get("bank_reference") or "").strip() in self.bank_by_e2e
        ] + self.chargeback_by_oid.get(oid, [])

        cod = self.cod_by_oid.get(oid)
        refunds = self.refunds_by_oid.get(oid, [])
        ar = self.ar_by_oid.get(oid) or {}
        gl = self.gl_by_oid.get(oid, [])
        contract = self.contracts_by_id.get(rec["contract_id"]) if rec["contract_id"] else None
        tickets = self.tickets_by_oid.get(oid, [])
        items = self.order_lines_by_oid.get(oid, [])
        cash_short = self.cash_shortage_by_oid.get(oid)

        s1 = "danger" if order["fulfillment_status"] == "cancelled" else "ok"
        s2 = (
            "ok"
            if any(p["status"] in ("success", "collected_by_carrier") for p in pays)
            and len([p for p in pays if p["status"] == "success"]) <= 1
            else ("warn" if any(p["status"] in ("pending", "partial") for p in pays) else "danger")
        )
        if rec["root_cause_code"] in (
            "DUPLICATE_CAPTURE",
            "FALSE_PAYMENT_SUCCESS",
            "ORDER_MAPPING_ERROR",
            "PROVIDER_HOLD",
        ):
            s2 = "danger"

        if rec["method_code"] == "CASH":
            s3 = "danger" if cash_short else "ok"
            s3_txt = (
                f"Hụt két cuối ca {format_vnd(cash_short['shortage_vnd'])}"
                if cash_short
                else "Thu tiền mặt tại quầy (khớp két)"
            )
        elif settlements:
            s3 = (
                "danger"
                if rec["root_cause_code"]
                in ("FEE_OVERCHARGE", "SHIPPING_OMITTED", "PAYOUT_NETTING", "DUPLICATE_CAPTURE")
                else "ok"
            )
            s3_txt = f"{len(settlements)} đợt quyết toán · Net {format_vnd(sum(_as_int(sl['amount_vnd']) for sl in slines))}"
        elif rec["root_cause_code"] == "IN_TRANSIT":
            s3, s3_txt = "info", f"Trong hạn quyết toán (hạn {rec['expected_payout_date']})"
        elif rec["method_code"] in ("TRANSFER", "VIETQR"):
            s3, s3_txt = "info", "Chuyển khoản trực tiếp vào tài khoản (không qua bảng kê đối tác)"
        else:
            s3, s3_txt = "danger", "Chưa có lệnh quyết toán quá hạn"

        if rec["method_code"] == "CASH":
            s4, s4_txt = s3, "Kiểm quỹ tiền mặt cuối ngày"
        elif bank_linked:
            s4 = "danger" if self.chargeback_by_oid.get(oid) else "ok"
            s4_txt = f"{len(bank_linked)} dòng sao kê ({bank_linked[0]['statement_line_id']})"
        elif rec["transfer_candidates"]:
            s4, s4_txt = (
                "warn",
                f"Khớp mờ {rec['transfer_candidates'][0]['statement_line_id']} ({rec['transfer_candidates'][0]['confidence_pct']}%)",
            )
        elif rec["root_cause_code"] == "IN_TRANSIT":
            s4, s4_txt = "info", "Chờ ghi có ngân hàng"
        else:
            s4, s4_txt = "danger", "Chưa có báo có sao kê"

        s5 = "warn" if (rec["loss_stage"] == "accounting" or _as_int(ar.get("open_ar_vnd")) != 0) else "ok"
        s5_txt = (
            f"Công nợ AR mở {format_vnd(_as_int(ar.get('open_ar_vnd')))} · {len(gl)} bút toán GL"
            if ar
            else f"{len(gl)} bút toán GL"
        )

        return {
            "summary": rec,
            "money_timeline": [
                {
                    "step": 1,
                    "title": "Đơn hàng bán ra",
                    "status": s1,
                    "amount_vnd": rec["customer_payable_vnd"],
                    "detail": f"{order['channel_code']} · {rec['channel_order_ref']} · {order['order_time'][:16].replace('T', ' ')}",
                },
                {
                    "step": 2,
                    "title": "Thanh toán cổng / COD",
                    "status": s2,
                    "amount_vnd": sum(_as_int(p["amount_vnd"]) for p in pays),
                    "detail": f"{rec['provider_code']} ({len(pays)} giao dịch)"
                    if pays
                    else "Không có giao dịch thành công",
                },
                {
                    "step": 3,
                    "title": "Quyết toán / Giao vận",
                    "status": s3,
                    "amount_vnd": sum(_as_int(sl["amount_vnd"]) for sl in slines),
                    "detail": s3_txt,
                },
                {
                    "step": 4,
                    "title": "Sao kê ngân hàng",
                    "status": s4,
                    "amount_vnd": rec["actual_received_vnd"],
                    "detail": s4_txt,
                },
                {
                    "step": 5,
                    "title": "Sổ kế toán AR / GL",
                    "status": s5,
                    "amount_vnd": _as_int(ar.get("open_ar_vnd")),
                    "detail": s5_txt,
                },
            ],
            "items": [
                {
                    "sku": it["sku"],
                    "product_name": it["product_name"],
                    "qty": _as_int(it["qty"]),
                    "unit_price_vnd": _as_int(it["unit_price_vnd"]),
                    "line_amount_vnd": _as_int(it["line_amount_vnd"]),
                }
                for it in items
            ],
            "contract": contract,
            "payments": [
                {
                    "payment_id": p["payment_id"],
                    "provider_code": p["provider_code"],
                    "method_code": p["method_code"],
                    "provider_txn_id": p["provider_txn_id"],
                    "provider_order_ref": (p.get("provider_order_ref") or "").strip(),
                    "status": p["status"],
                    "amount_vnd": _as_int(p["amount_vnd"]),
                    "fee_vnd": _as_int(p["fee_vnd"]),
                    "net_vnd": _as_int(p["net_vnd"]),
                    "completed_at": p.get("completed_at") or p.get("initiated_at"),
                    "payer_masked": mask_name(p.get("payer_name") or "Người thanh toán"),
                }
                for p in pays
            ],
            "settlements": settlements,
            "settlement_lines": slines,
            "bank_lines": [
                {
                    "statement_line_id": b["statement_line_id"],
                    "booking_date": b["booking_date"],
                    "bank_name": b["bank_name"],
                    "amount_vnd": _as_int(b["amount_vnd"]),
                    "counterparty": mask_name(b.get("counterparty") or "Đối tác"),
                    "description": b["description"],
                    "end_to_end_id": b.get("end_to_end_id") or "",
                }
                for b in bank_linked
            ],
            "cod_shipment": cod,
            "refunds": refunds,
            "cash_shortage": cash_short,
            "ar_subledger": ar,
            "gl_entries": gl[:8],
            "ops_tickets": tickets,
            "mapping_issue": self.mapping_source_by_oid.get(oid),
        }

    def _build_vpbank_fit(
        self,
        orders: list[dict[str, Any]],
        non_sales: list[dict[str, Any]],
        channels_6: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        """Build honest, shop-specific Market-First channel advice driven by real fee, speed, and match metrics."""
        recs: list[tuple[int, dict[str, Any]]] = []
        by_key = {c["key"]: c for c in channels_6}

        unmatched_cnt = sum(1 for o in orders if o["root_cause_code"] == "TRANSFER_UNMATCHED")
        fee_overcharge_by_ch: dict[str, int] = {}
        cb_by_ch: dict[str, int] = {}
        for o in orders:
            cg = o["channel_group"]
            if o["root_cause_code"] == "FEE_OVERCHARGE":
                fee_overcharge_by_ch[cg] = fee_overcharge_by_ch.get(cg, 0) + 1
            if o["root_cause_code"] == "CHARGEBACK":
                cb_by_ch[cg] = cb_by_ch.get(cg, 0) + 1

        # 1. Evaluate Marketplace channel (honest high-fee warning vs keep)
        mp = by_key.get("marketplace", {})
        if int(mp.get("orders") or 0) > 0:
            mp_fee = float(mp.get("effective_fee_pct") or 0.0)
            mp_match = float(mp.get("match_rate_pct") or 100.0)
            mp_days = mp.get("avg_settlement_days")
            mp_leak = int(mp.get("leakage_vnd") or 0)
            mp_provs = ", ".join(mp.get("providers") or ["Sàn TMĐT"])
            if mp_fee >= 15.0:
                recs.append(
                    (
                        100 + int(mp_fee),
                        {
                            "channel_key": "marketplace",
                            "providers": mp.get("providers") or [],
                            "product": f"Giảm lệ thuộc {mp['label']} ({mp_provs} · phí {mp['effective_fee_pct']}%)",
                            "action_type": "DROP",
                            "action_label_vi": "Giảm tỷ trọng / Tối ưu phí",
                            "is_market_first": True,
                            "priority": "Cao",
                            "market_best_vi": (
                                f"Kênh {mp_provs} đang có phí thực tế rất cao ({mp['effective_fee_pct']}%, khấu trừ "
                                f"{format_vnd(int(mp['deductions_vnd']))} trên {mp['orders']} đơn, khớp {mp['match_rate_pct']}%). "
                                "Lựa chọn #1 thị trường: rà soát gói voucher/hoa hồng sàn và kéo khách mua lại sang kênh trực tiếp (Web/Zalo/QR)."
                            ),
                            "vpbank_closest_vi": (
                                "VPBank không thay thế được lưu lượng đơn từ sàn TMĐT; giải pháp bổ trợ gần nhất là "
                                "chuyển khách quen sang trả trước qua VPBank MerchantQR và gom tiền sàn về VPBank NEOBiz."
                            ),
                            "better_choice_condition_vi": (
                                "VPBank chỉ là lựa chọn tốt hơn cho nhóm khách mua lại trực tiếp (không cần sàn kéo traffic) "
                                "và khi cửa hàng cần gom đối soát nhiều sàn về 1 tài khoản."
                            ),
                            "fee_note": "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank.",
                        },
                    )
                )
            elif mp_match >= 95.0 and mp_leak == 0:
                recs.append(
                    (
                        20,
                        {
                            "channel_key": "marketplace",
                            "providers": mp.get("providers") or [],
                            "product": f"Giữ kênh {mp['label']} ({mp_provs})",
                            "action_type": "KEEP",
                            "action_label_vi": "Giữ nhà cung cấp hiện tại",
                            "is_market_first": True,
                            "priority": "Thấp",
                            "market_best_vi": (
                                f"Kênh {mp_provs} đang vận hành tốt ({mp['orders']} đơn, khớp {mp['match_rate_pct']}%, "
                                f"phí thực tế {mp['effective_fee_pct']}%, tiền về TB {mp_days if mp_days is not None else 0} ngày, lệch 0 ₫). "
                                "Khuyến nghị GIỮ nguyên nhà cung cấp hiện tại, không cần thay đổi."
                            ),
                            "vpbank_closest_vi": (
                                "Không cần chuyển đổi sang sản phẩm VPBank ở kênh này; chỉ gom tiền quyết toán về "
                                "tài khoản kinh doanh (như VPBank NEOBiz) nếu muốn tự động đối soát."
                            ),
                            "better_choice_condition_vi": (
                                "Chỉ cân nhắc VPBank NEOBiz khi muốn tự động đối chiếu sao kê nhiều sàn cùng lúc."
                            ),
                            "fee_note": "Giữ nhà cung cấp hiện tại — biểu phí VPBank cần xác nhận chính thức nếu mở thêm.",
                        },
                    )
                )
            elif mp_leak > 0 or int(mp.get("exceptions") or 0) > 0:
                recs.append(
                    (
                        65,
                        {
                            "channel_key": "marketplace",
                            "providers": mp.get("providers") or [],
                            "product": f"Giữ {mp['label']} ({mp_provs}) + Siết đối soát",
                            "action_type": "KEEP",
                            "action_label_vi": "Giữ kênh & Siết đối soát",
                            "is_market_first": True,
                            "priority": "Trung bình",
                            "market_best_vi": (
                                f"Giữ {mp_provs} ({mp['orders']} đơn, phí thực tế {mp['effective_fee_pct']}%, "
                                f"khớp {mp['match_rate_pct']}%, lệch {format_vnd(mp_leak)}) nhưng bật đối soát tự động "
                                "để thu hồi chênh lệch hoa hồng/trợ giá."
                            ),
                            "vpbank_closest_vi": (
                                "VPBank không thay thế sàn TMĐT; phương án hỗ trợ gần nhất là VPBank NEOBiz nhận quyết toán tập trung."
                            ),
                            "better_choice_condition_vi": (
                                "Cần gom bảng kê nhiều sàn về 1 tài khoản doanh nghiệp riêng biệt."
                            ),
                            "fee_note": "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank.",
                        },
                    )
                )

        # 2. Evaluate COD channel
        cod = by_key.get("cod", {})
        if int(cod.get("orders") or 0) > 0:
            cod_match = float(cod.get("match_rate_pct") or 100.0)
            cod_leak = int(cod.get("leakage_vnd") or 0)
            cod_days = cod.get("avg_settlement_days")
            cod_provs = ", ".join(cod.get("providers") or ["COD"])
            if cod_match <= 65.0 or cod_leak >= 300_000:
                act = "DROP" if cod_match <= 65.0 else "CHANGE_PROVIDER"
                act_lbl = (
                    "Giảm tỷ trọng hãng COD chậm" if act == "DROP" else "Đổi hãng COD / Chuyển trả trước"
                )
                recs.append(
                    (
                        95,
                        {
                            "channel_key": "cod",
                            "providers": cod.get("providers") or [],
                            "product": f"Tối ưu COD ({cod_provs} · khớp {cod['match_rate_pct']}%)",
                            "action_type": act,
                            "action_label_vi": act_lbl,
                            "is_market_first": True,
                            "priority": "Cao",
                            "market_best_vi": (
                                f"COD qua {cod_provs} đang có tỷ lệ khớp {cod['match_rate_pct']}% ({cod['exceptions']}/{cod['orders']} đơn lệch, "
                                f"kẹt {format_vnd(cod_leak)}, phí thực tế {cod['effective_fee_pct']}%, về tiền TB "
                                f"{cod_days if cod_days is not None else 'N/A'} ngày). Lựa chọn #1 thị trường: cắt giảm hãng trễ, "
                                "chuyển sang hãng đối soát ≤ 3 ngày làm việc và khuyến khích khách thanh toán trước bằng QR động."
                            ),
                            "vpbank_closest_vi": (
                                "VPBank không trực tiếp giao hàng COD; giải pháp thay thế dòng tiền là chuyển khách nội thành/khách quen "
                                "sang trả trước bằng VPBank MerchantQR và gom tiền COD về VPBank NEOBiz."
                            ),
                            "better_choice_condition_vi": (
                                "Khách chấp nhận trả trước QR khi miễn/giảm phí ship, giúp rút vòng quay tiền từ 7+ ngày xuống tức thì."
                            ),
                            "fee_note": "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank.",
                        },
                    )
                )
            elif cod_match >= 95.0 and cod_leak == 0:
                recs.append(
                    (
                        18,
                        {
                            "channel_key": "cod",
                            "providers": cod.get("providers") or [],
                            "product": f"Giữ kênh COD ({cod_provs})",
                            "action_type": "KEEP",
                            "action_label_vi": "Giữ nhà cung cấp hiện tại",
                            "is_market_first": True,
                            "priority": "Thấp",
                            "market_best_vi": (
                                f"Hãng {cod_provs} đang đối soát chuẩn ({cod['orders']} đơn, khớp {cod['match_rate_pct']}%, "
                                f"phí thực tế {cod['effective_fee_pct']}%, lệch 0 ₫). Khuyến nghị GIỮ nhà cung cấp hiện tại."
                            ),
                            "vpbank_closest_vi": "Không cần đổi đối tác ở kênh COD hiện tại.",
                            "better_choice_condition_vi": "Chỉ mở rộng sang QR trả trước VPBank khi muốn giảm thêm tỷ lệ hoàn đơn COD.",
                            "fee_note": "Giữ nhà cung cấp hiện tại — không phát sinh chi phí chuyển đổi.",
                        },
                    )
                )

        # 3. Evaluate VietQR & Bank Transfer channel
        vt = by_key.get("vietqr_transfer", {})
        if int(vt.get("orders") or 0) > 0 or unmatched_cnt > 0:
            vt_match = float(vt.get("match_rate_pct") or 100.0)
            vt_leak = int(vt.get("leakage_vnd") or 0)
            vt_provs = ", ".join(vt.get("providers") or ["Chuyển khoản"])
            if unmatched_cnt > 0 or int(vt.get("exceptions") or 0) > 0:
                recs.append(
                    (
                        85,
                        {
                            "channel_key": "vietqr_transfer",
                            "providers": vt.get("providers") or [],
                            "product": "QR Động gắn mã đơn (So sánh: VPBank MerchantQR)",
                            "action_type": "CHANGE_PROVIDER",
                            "action_label_vi": "Đổi sang QR động",
                            "is_market_first": True,
                            "priority": "Cao",
                            "market_best_vi": (
                                f"Kênh chuyển khoản ({vt['orders']} đơn, khớp {vt['match_rate_pct']}%, {unmatched_cnt} ca thiếu mã đơn) "
                                "đang phải dò sao kê thủ công. Lựa chọn #1 thị trường: đổi từ chuyển khoản/QR tĩnh sang VietQR động "
                                "gắn sẵn mã đơn (của ngân hàng hiện tại hoặc bất kỳ ngân hàng hỗ trợ QR động nào)."
                            ),
                            "vpbank_closest_vi": (
                                f"VPBank MerchantQR tự sinh mã QR động theo đơn, khóa nội dung chuyển khoản và báo có tức thì "
                                f"để loại bỏ hoàn toàn {unmatched_cnt} ca thiếu mã đơn."
                            ),
                            "better_choice_condition_vi": (
                                "VPBank MerchantQR tốt hơn khi ngân hàng hiện tại chưa cấp API đối soát QR động tự động hoặc có phí cao hơn."
                            ),
                            "fee_note": "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank.",
                        },
                    )
                )
            elif vt_match >= 95.0 and vt_leak == 0 and int(vt.get("orders") or 0) >= 3:
                recs.append(
                    (
                        25,
                        {
                            "channel_key": "vietqr_transfer",
                            "providers": vt.get("providers") or [],
                            "product": f"Giữ kênh VietQR & CK ({vt_provs})",
                            "action_type": "KEEP",
                            "action_label_vi": "Giữ nhà cung cấp hiện tại",
                            "is_market_first": True,
                            "priority": "Thấp",
                            "market_best_vi": (
                                f"Kênh chuyển khoản/VietQR hiện tại khớp {vt['match_rate_pct']}% trên {vt['orders']} đơn, "
                                f"phí thực tế {vt['effective_fee_pct']}%, lệch 0 ₫. Khuyến nghị GIỮ nguyên ngân hàng hiện tại."
                            ),
                            "vpbank_closest_vi": (
                                "Không khuyến nghị đổi sang VPBank MerchantQR khi kênh hiện tại đã khớp 100% và miễn phí."
                            ),
                            "better_choice_condition_vi": (
                                "Chỉ cân nhắc VPBank MerchantQR khi mở thêm nhiều chi nhánh cần phân quyền nhân viên thu ngân & loa báo nhận tiền."
                            ),
                            "fee_note": "Giữ nhà cung cấp hiện tại — không cần đổi ngân hàng.",
                        },
                    )
                )

        # 4. Evaluate E-Wallet & QR Gateway channel
        ew = by_key.get("ewallet", {})
        if int(ew.get("orders") or 0) > 0:
            ew_match = float(ew.get("match_rate_pct") or 100.0)
            ew_leak = int(ew.get("leakage_vnd") or 0)
            ew_fee = float(ew.get("effective_fee_pct") or 0.0)
            ew_provs = ", ".join(ew.get("providers") or ["Ví điện tử"])
            ew_over = fee_overcharge_by_ch.get("ewallet", 0)
            if ew_over > 0 or int(ew.get("exceptions") or 0) >= 2 or ew_leak > 0:
                recs.append(
                    (
                        80,
                        {
                            "channel_key": "ewallet",
                            "providers": ew.get("providers") or [],
                            "product": f"Rà soát cổng thanh toán ({ew_provs} · So sánh: VPBank EcomPay)",
                            "action_type": "CHANGE_PROVIDER",
                            "action_label_vi": "Đổi / Đàm phán lại cổng",
                            "is_market_first": True,
                            "priority": "Cao" if (ew_over > 0 or ew_leak >= 200_000) else "Trung bình",
                            "market_best_vi": (
                                f"Cổng {ew_provs} có {ew['exceptions']}/{ew['orders']} đơn lệch (khớp {ew['match_rate_pct']}%, "
                                f"lệch {format_vnd(ew_leak)}, phí thực tế {ew['effective_fee_pct']}%). Lựa chọn #1 thị trường: "
                                "đối soát lại phụ lục phí với nhà cung cấp hiện tại hoặc chọn cổng tách minh bạch phí từng giao dịch."
                            ),
                            "vpbank_closest_vi": (
                                "VPBank EcomPay Gateway gom thẻ và QR trực tuyến về 1 cổng thanh toán của ngân hàng, đồng bộ sao kê trực tiếp."
                            ),
                            "better_choice_condition_vi": (
                                "VPBank EcomPay tốt hơn nếu biểu phí đàm phán thấp hơn mức "
                                f"{ew['effective_fee_pct']}% hiện tại và cửa hàng cần ngân hàng đứng ra tra soát trực tiếp."
                            ),
                            "fee_note": "Chưa gồm biểu phí hợp đồng — cần xác nhận chính thức từ VPBank.",
                        },
                    )
                )
            elif ew_match >= 95.0 and ew_fee < 3.0 and int(ew.get("orders") or 0) >= 3:
                recs.append(
                    (
                        15,
                        {
                            "channel_key": "ewallet",
                            "providers": ew.get("providers") or [],
                            "product": f"Giữ cổng {ew['label']} ({ew_provs})",
                            "action_type": "KEEP",
                            "action_label_vi": "Giữ nhà cung cấp hiện tại",
                            "is_market_first": True,
                            "priority": "Thấp",
                            "market_best_vi": (
                                f"Cổng {ew_provs} ổn định ({ew['orders']} đơn, khớp {ew['match_rate_pct']}%, "
                                f"phí thực tế {ew['effective_fee_pct']}%, lệch 0 ₫). Khuyến nghị GIỮ nguyên nhà cung cấp hiện tại."
                            ),
                            "vpbank_closest_vi": "Không cần chuyển đổi cổng thanh toán khi phí và tỷ lệ khớp hiện tại đã tối ưu.",
                            "better_choice_condition_vi": "Chỉ cân nhắc VPBank EcomPay nếu muốn gom hợp đồng thanh toán về 1 đầu mối duy nhất.",
                            "fee_note": "Giữ nhà cung cấp hiện tại.",
                        },
                    )
                )

        # 5. Evaluate Card (POS / Web) & Cash shortage
        card = by_key.get("card", {})
        cash = by_key.get("cash", {})
        card_orders = int(card.get("orders") or 0)
        card_exc = int(card.get("exceptions") or 0)
        card_leak = int(card.get("leakage_vnd") or 0)
        card_provs = ", ".join(card.get("providers") or ["POS/Thẻ"])
        cash_exc = int(cash.get("exceptions") or 0)
        if card_exc > 0 or cb_by_ch.get("card", 0) > 0 or cash_exc > 0:
            use_softpos = card_orders <= 12
            vp_prod = "VPBank SoftPOS (NFC)" if use_softpos else "VPBank SmartPOS"
            act = "CHANGE_PROVIDER" if card_exc > 0 else "ADD"
            recs.append(
                (
                    75 if card_exc > 0 else 55,
                    {
                        "channel_key": "card" if card_exc > 0 else "cash",
                        "providers": card.get("providers") or ["CASH"],
                        "product": f"Tối ưu nhận thẻ / chốt ca (So sánh: {vp_prod})",
                        "action_type": act,
                        "action_label_vi": "Đổi thiết bị / ngân hàng acquirer"
                        if card_exc > 0
                        else "Bổ sung thanh toán không tiền mặt",
                        "is_market_first": True,
                        "priority": "Cao"
                        if (cb_by_ch.get("card", 0) > 0 or card_leak > 0)
                        else "Trung bình",
                        "market_best_vi": (
                            f"Kênh thẻ ({card_provs}: {card_orders} đơn, {card_exc} lệch, phí {card.get('effective_fee_pct', '0.00')}%) "
                            + (f"và tiền mặt ({cash_exc} ca hụt két) " if cash_exc > 0 else "")
                            + "cần thiết bị chốt ca tự động và quy trình xử lý tra soát/chargeback rõ ràng từ ngân hàng acquirer."
                        ),
                        "vpbank_closest_vi": (
                            f"{vp_prod} cho phép chốt ca tự động cuối ngày"
                            + (
                                " và không tốn chi phí mua máy POS riêng (chạm NFC trên điện thoại)."
                                if use_softpos
                                else " và in hóa đơn tại quầy."
                            )
                        ),
                        "better_choice_condition_vi": (
                            "VPBank tốt hơn khi biểu phí thẻ nội địa/quốc tế cạnh tranh hơn hợp đồng hiện tại và hỗ trợ tra soát chargeback nhanh."
                        ),
                        "fee_note": "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank.",
                    },
                )
            )
        elif card_orders >= 3 and card_exc == 0:
            recs.append(
                (
                    16,
                    {
                        "channel_key": "card",
                        "providers": card.get("providers") or [],
                        "product": f"Giữ kênh thẻ hiện tại ({card_provs})",
                        "action_type": "KEEP",
                        "action_label_vi": "Giữ nhà cung cấp hiện tại",
                        "is_market_first": True,
                        "priority": "Thấp",
                        "market_best_vi": (
                            f"Kênh thẻ qua {card_provs} đạt khớp {card.get('match_rate_pct', '100.00')}% trên {card_orders} đơn, "
                            f"phí thực tế {card.get('effective_fee_pct', '0.00')}%, lệch 0 ₫. Khuyến nghị GIỮ nguyên máy POS/cổng hiện tại."
                        ),
                        "vpbank_closest_vi": "Không cần thay đổi thiết bị POS hiện tại.",
                        "better_choice_condition_vi": "Chỉ cân nhắc đổi sang VPBank SmartPOS/SoftPOS khi hết hạn hợp đồng POS cũ hoặc phí thẻ thấp hơn.",
                        "fee_note": "Giữ nhà cung cấp hiện tại.",
                    },
                )
            )

        # 6. AML Mixed Cashflow (only when detected!)
        aml_hits = [n for n in non_sales if n["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER")]
        if aml_hits:
            aml_total = sum(abs(int(n["amount_vnd"])) for n in aml_hits)
            recs.append(
                (
                    90,
                    {
                        "channel_key": "non_sales_aml",
                        "providers": ["BANK_ACCOUNT"],
                        "product": "Tách tài khoản kinh doanh riêng (So sánh: VPBank NEOBiz)",
                        "action_type": "ADD",
                        "action_label_vi": "Tách dòng tiền cá nhân",
                        "is_market_first": True,
                        "priority": "Cao",
                        "market_best_vi": (
                            f"Phát hiện {len(aml_hits)} giao dịch nạp vốn/cá nhân trộn lẫn ({format_vnd(aml_total)}) trong sao kê bán hàng. "
                            "Lựa chọn #1 thị trường: mở 1 tài khoản chuyên biệt chỉ nhận doanh thu bán hàng (tại ngân hàng đang dùng hoặc bất kỳ ngân hàng nào) để tách sạch dòng tiền."
                        ),
                        "vpbank_closest_vi": (
                            "Tài khoản Kinh doanh VPBank NEOBiz tách riêng doanh thu kinh doanh, giảm cảnh báo AML và chuẩn hóa hồ sơ doanh thu xác thực (SME Lending là Roadmap, cần chủ quán bật đồng ý)."
                        ),
                        "better_choice_condition_vi": (
                            "VPBank NEOBiz tốt hơn khi cửa hàng muốn đồng bộ trực tiếp sao kê doanh thu với RevGuard để đối soát tự động."
                        ),
                        "fee_note": "Cần xác nhận biểu phí tài khoản chính thức từ VPBank.",
                    },
                )
            )

        recs.sort(key=lambda item: (-item[0], item[1]["product"]))
        return [r for _, r in recs[:5]]

    def _build_merchant_summary(self, mid: str) -> dict[str, Any]:
        m = self.merchants[mid]
        orders = self.reconciled_by_merchant[mid]
        non_sales = self.non_sales_by_merchant.get(mid, [])
        adjustments = self.period_adjustments_by_merchant.get(mid, [])
        total = len(orders)
        gmv = sum(o["gmv_vnd"] for o in orders)
        expected = sum(o["contractual_net_vnd"] for o in orders)
        received = sum(o["actual_received_vnd"] for o in orders)
        exceptions = [o for o in orders if o["is_exception"]]
        matched = total - len(exceptions)
        match_rate = (
            str((Decimal(matched * 100) / Decimal(total)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
            if total
            else "100.00"
        )
        exposure_abs = sum(abs(o["open_exposure_vnd"]) for o in exceptions)
        exposure_signed = sum(o["open_exposure_vnd"] for o in exceptions)
        aml_alerts = [n for n in non_sales if n["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER")]

        channels_6: dict[str, dict[str, Any]] = {
            "cash": {
                "key": "cash",
                "label": "Tiền mặt",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
            "vietqr_transfer": {
                "key": "vietqr_transfer",
                "label": "VietQR & CK",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
            "card": {
                "key": "card",
                "label": "Thẻ POS/Web",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
            "ewallet": {
                "key": "ewallet",
                "label": "Ví điện tử",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
            "cod": {
                "key": "cod",
                "label": "COD Giao vận",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
            "marketplace": {
                "key": "marketplace",
                "label": "Sàn TMĐT",
                "orders": 0,
                "gmv_vnd": 0,
                "expected_vnd": 0,
                "received_vnd": 0,
                "deductions_vnd": 0,
                "leakage_vnd": 0,
                "exceptions": 0,
                "_settled_days_sum": 0,
                "_settled_count": 0,
            },
        }
        total_deductions = 0
        all_settled_days: list[int] = []
        by_provider: dict[str, dict[str, list[dict[str, Any]]]] = {k: {} for k in channels_6}
        for o in orders:
            c = channels_6[o["channel_group"]]
            c["orders"] += 1
            provider = str(o.get("provider_code") or "UNASSIGNED")
            by_provider[o["channel_group"]].setdefault(provider, []).append(o)
            c["gmv_vnd"] += o["gmv_vnd"]
            c["expected_vnd"] += o["contractual_net_vnd"]
            c["received_vnd"] += o["actual_received_vnd"]
            d_vnd = int(o.get("deductions_vnd") or 0)
            c["deductions_vnd"] += d_vnd
            total_deductions += d_vnd
            if o.get("settled_days") is not None:
                sd = int(o["settled_days"])
                c["_settled_days_sum"] += sd
                c["_settled_count"] += 1
                all_settled_days.append(sd)
            if o["is_exception"]:
                c["exceptions"] += 1
                c["leakage_vnd"] += abs(o["open_exposure_vnd"])

        channels_6_out: list[dict[str, Any]] = []
        for c in channels_6.values():
            ch_orders = c["orders"]
            ch_matched = ch_orders - c["exceptions"]
            ch_match_pct = (
                str(
                    (Decimal(ch_matched * 100) / Decimal(ch_orders)).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                )
                if ch_orders
                else "100.00"
            )
            ch_eff_fee_pct = (
                str(
                    (Decimal(c["deductions_vnd"] * 100) / Decimal(c["gmv_vnd"])).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                )
                if c["gmv_vnd"] > 0
                else "0.00"
            )
            ch_avg_days = (
                round(c["_settled_days_sum"] / c["_settled_count"], 1) if c["_settled_count"] > 0 else None
            )
            provider_metrics = []
            for code, rows in sorted(by_provider[c["key"]].items()):
                gross = sum(row["gmv_vnd"] for row in rows)
                fees = sum(int(row.get("deductions_vnd") or 0) for row in rows)
                issues = [row for row in rows if row["is_exception"]]
                days = [int(row["settled_days"]) for row in rows if row.get("settled_days") is not None]
                fee = Decimal(100 * fees) / gross if gross > 0 else Decimal(0)
                match = Decimal(100 * (len(rows) - len(issues))) / len(rows)
                provider_metrics.append(
                    {
                        "provider_code": code,
                        "orders": len(rows),
                        "effective_fee_pct": str(fee.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                        "match_rate_pct": str(match.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                        "avg_settlement_days": round(sum(days) / len(days), 1) if days else None,
                        "leakage_vnd": sum(abs(row["open_exposure_vnd"]) for row in issues),
                    }
                )
            channels_6_out.append(
                {
                    "key": c["key"],
                    "label": c["label"],
                    "providers": sorted(by_provider[c["key"]]),
                    "provider_metrics": provider_metrics,
                    "orders": ch_orders,
                    "gmv_vnd": c["gmv_vnd"],
                    "expected_vnd": c["expected_vnd"],
                    "received_vnd": c["received_vnd"],
                    "deductions_vnd": c["deductions_vnd"],
                    "effective_fee_pct": ch_eff_fee_pct,
                    "match_rate_pct": ch_match_pct,
                    "avg_settlement_days": ch_avg_days,
                    "leakage_vnd": c["leakage_vnd"],
                    "exceptions": c["exceptions"],
                }
            )

        merchant_eff_fee_pct = (
            str(
                (Decimal(total_deductions * 100) / Decimal(gmv)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            )
            if gmv > 0
            else "0.00"
        )
        merchant_avg_settle_days = (
            round(sum(all_settled_days) / len(all_settled_days), 1) if all_settled_days else None
        )
        chargeback_urgent_cnt = sum(1 for o in orders if o["root_cause_code"] == "CHARGEBACK")

        fraud_flags: list[dict[str, str]] = []
        refund_cnt = sum(
            1
            for o in orders
            if o["root_cause_code"] in ("REFUND_NOT_SYNCED", "CANCEL_NOT_REFUNDED", "CHARGEBACK")
        )
        if refund_cnt >= 2:
            fraud_flags.append(
                {
                    "code": "HIGH_REFUND_DISPUTE",
                    "severity": "high",
                    "title": "Tần suất hoàn tiền / khiếu nại cao",
                    "detail": f"Ghi nhận {refund_cnt} đơn hoàn tiền hoặc hủy/chargeback cần đối chiếu chứng từ gốc.",
                }
            )
        if aml_alerts:
            aml_sum = sum(a["amount_vnd"] for a in aml_alerts)
            fraud_flags.append(
                {
                    "code": "MIXED_CASHFLOW_AML",
                    "severity": "high",
                    "title": "Trộn lẫn dòng tiền cá nhân & bán hàng",
                    "detail": f"Phát hiện {len(aml_alerts)} dòng nạp vốn/chuyển khoản thiếu mã đơn ({format_vnd(aml_sum)}) đã tách khỏi doanh thu thực.",
                }
            )

        return {
            "merchant_id": mid,
            "merchant_name": m["trade_name"],
            "legal_name": m["legal_name"],
            "industry_name": m["industry_name"],
            "business_type": m["business_type"],
            "business_type_vi": "Doanh nghiệp" if m["business_type"] == "company" else "Hộ kinh doanh",
            "city": m["city"],
            "district": m["district"],
            "bank_name": m["bank_name"],
            "account_masked": mask_account(m["bank_account_no"]),
            "channels_raw": m["channels"].split("|"),
            "vat_registered": int(m["vat_registered"]) == 1,
            "size_band": m["size_band"],
            "total_orders": total,
            "matched_orders": matched,
            "exception_orders": len(exceptions),
            "match_rate_pct": match_rate,
            "gmv_vnd": gmv,
            "expected_net_vnd": expected,
            "actual_received_vnd": received,
            "open_exposure_abs_vnd": exposure_abs,
            "open_exposure_signed_vnd": exposure_signed,
            "total_deductions_vnd": total_deductions,
            "effective_fee_pct": merchant_eff_fee_pct,
            "avg_settlement_days": merchant_avg_settle_days,
            "chargeback_urgent_count": chargeback_urgent_cnt,
            "verified_revenue_vnd": max(0, expected - exposure_abs),
            "p0_count": sum(1 for o in exceptions if o["priority"] == "P0"),
            "p1_count": sum(1 for o in exceptions if o["priority"] == "P1"),
            "aml_alert_count": len(aml_alerts),
            "period_adjustments_vnd": sum(_as_int(a["amount_vnd"]) for a in adjustments),
            "period_adjustments": [
                {
                    "line_id": a["line_id"],
                    "settlement_id": a["settlement_id"],
                    "provider_code": a["provider_code"],
                    "amount_vnd": _as_int(a["amount_vnd"]),
                    "description": a.get("description") or "Phí định kỳ của sàn",
                }
                for a in adjustments
            ],
            "fraud_flags": fraud_flags,
            "channels_6": channels_6_out,
            "vpbank_fit": self._build_vpbank_fit(orders, non_sales, channels_6_out),
            "non_sales_lines": non_sales,
        }

    def benchmark_payload(self) -> dict[str, Any]:
        total_aml = sum(s["aml_alert_count"] for s in self.merchant_summaries.values())
        return {
            "as_of_date": self.as_of_date.isoformat(),
            "total_merchants": len(self.merchants),
            "total_orders": len(self.sales_orders),
            "root_causes_total": len([k for k, v in self.root_cause_counts.items() if v > 0]),
            "root_cause_counts": self.root_cause_counts,
            "practice_t2_payouts": self.practice_verification,
            "cod_shipments_verified": self.cod_delivered_checked,
            "aml_alerts_detected": total_aml,
        }


@lru_cache(maxsize=2)
def get_compiled_dataset(dataset_dir_str: str) -> OfficialDatasetCompiler:
    return OfficialDatasetCompiler(Path(dataset_dir_str))


async def ensure_database_seeded(db: DatabaseClient, dataset_dir: Path) -> None:
    """Idempotently initialize tables and seed the 40-merchant / 2,400-order dataset."""
    await db.execute_script(SCHEMA_STATEMENTS)
    await db.execute(
        "DELETE FROM approvals WHERE approval_id LIKE '%-SEED' AND status = 'PENDING' AND approver_1 IS NULL"
    )
    row = await db.fetch_one("SELECT COUNT(*) AS cnt FROM merchants")
    if row and int(row["cnt"]) >= 40:
        sample = await db.fetch_one("SELECT summary_json FROM merchants WHERE merchant_id = 'MCH-018'")
        raw_s = str(sample["summary_json"]) if sample and sample.get("summary_json") else ""
        if (
            '"effective_fee_pct"' in raw_s
            and '"better_choice_condition_vi"' in raw_s
            and '"provider_metrics"' in raw_s
            and '"channel_key"' in raw_s
        ):
            return
        compiler = get_compiled_dataset(str(dataset_dir.resolve()))
        await persist_compiled_bundle(db, compiler)
        return

    compiler = get_compiled_dataset(str(dataset_dir.resolve()))
    now = datetime.now(UTC).isoformat()

    merchant_params = [
        (
            mid,
            s["merchant_name"],
            s["legal_name"],
            s["industry_name"],
            s["business_type"],
            s["business_type_vi"],
            s["city"],
            s["district"],
            s["bank_name"],
            s["account_masked"],
            1 if s["vat_registered"] else 0,
            s["size_band"],
            json.dumps(s["channels_raw"], ensure_ascii=False),
            json.dumps(s, ensure_ascii=False),
        )
        for mid, s in compiler.merchant_summaries.items()
    ]

    order_params = [
        (
            oid,
            rec["merchant_id"],
            rec["priority"],
            PRIORITY_RANK.get(rec["priority"], 4),
            1 if rec["is_exception"] else 0,
            rec["root_cause_code"],
            rec["root_cause_name_vi"],
            rec["channel_code"],
            rec["channel_group"],
            rec["channel_group_vi"],
            rec["method_code"],
            rec["provider_code"],
            rec["channel_order_ref"],
            rec["order_time"],
            int(rec["gmv_vnd"]),
            int(rec["customer_payable_vnd"]),
            int(rec["contractual_net_vnd"]),
            int(rec["actual_received_vnd"]),
            int(rec["open_exposure_vnd"]),
            rec["expected_payout_date"],
            rec["grace_limit_date"],
            int(rec["overdue_days"]),
            rec["aging_bucket"],
            1 if rec["requires_two_approvers"] else 0,
            rec["contract_id"],
            json.dumps(rec, ensure_ascii=False),
            json.dumps(compiler.details_by_oid[oid], ensure_ascii=False),
        )
        for oid, rec in compiler.reconciled_by_oid.items()
    ]

    consent_params: list[tuple[Any, ...]] = []
    for mid in compiler.merchants:
        for scope, default_val in (
            (ConsentScope.RECONCILIATION.value, 1),
            (ConsentScope.VPBANK_PRODUCT_FIT.value, 0),
            (ConsentScope.SME_LENDING_VERIFIED_REVENUE.value, 0),
        ):
            consent_params.append(
                (mid, scope, default_val, "system:seed", now, None if default_val else now)
            )

    bench_json = json.dumps(compiler.benchmark_payload(), ensure_ascii=False)

    if db.backend == "sqlite":
        conn = db._open_sqlite()
        try:
            conn.executemany(
                "INSERT OR REPLACE INTO merchants VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                merchant_params,
            )
            conn.executemany(
                "INSERT OR REPLACE INTO reconciled_orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                order_params,
            )
            conn.executemany(
                "INSERT OR IGNORE INTO consents VALUES (?,?,?,?,?,?)",
                consent_params,
            )
            conn.execute(
                "INSERT OR REPLACE INTO benchmarks_meta (meta_key, payload_json) VALUES (?, ?)",
                ("official_benchmark", bench_json),
            )
            conn.commit()
        finally:
            conn.close()
        return

    for mp in merchant_params:
        await db.execute(
            "INSERT INTO merchants VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(merchant_id) DO NOTHING",
            mp,
        )
    for op in order_params:
        await db.execute(
            "INSERT INTO reconciled_orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(order_id) DO NOTHING",
            op,
        )
    for cp in consent_params:
        await db.execute(
            "INSERT INTO consents VALUES (?,?,?,?,?,?) ON CONFLICT(merchant_id, scope) DO NOTHING",
            cp,
        )
    await db.execute(
        "INSERT INTO benchmarks_meta (meta_key, payload_json) VALUES (?, ?) "
        "ON CONFLICT(meta_key) DO UPDATE SET payload_json = excluded.payload_json",
        ("official_benchmark", bench_json),
    )


async def persist_compiled_bundle(db: DatabaseClient, compiler: OfficialDatasetCompiler) -> None:
    """Replace reconciled merchant/order rows from a freshly uploaded BTC dataset compilation."""
    merchant_params = [
        (
            mid,
            s["merchant_name"],
            s["legal_name"],
            s["industry_name"],
            s["business_type"],
            s["business_type_vi"],
            s["city"],
            s["district"],
            s["bank_name"],
            s["account_masked"],
            1 if s["vat_registered"] else 0,
            s["size_band"],
            json.dumps(s["channels_raw"], ensure_ascii=False),
            json.dumps(s, ensure_ascii=False),
        )
        for mid, s in compiler.merchant_summaries.items()
    ]
    order_params = [
        (
            oid,
            rec["merchant_id"],
            rec["priority"],
            PRIORITY_RANK.get(rec["priority"], 4),
            1 if rec["is_exception"] else 0,
            rec["root_cause_code"],
            rec["root_cause_name_vi"],
            rec["channel_code"],
            rec["channel_group"],
            rec["channel_group_vi"],
            rec["method_code"],
            rec["provider_code"],
            rec["channel_order_ref"],
            rec["order_time"],
            rec["gmv_vnd"],
            rec["customer_payable_vnd"],
            rec["contractual_net_vnd"],
            rec["actual_received_vnd"],
            rec["open_exposure_vnd"],
            rec["expected_payout_date"],
            rec["grace_limit_date"],
            rec["overdue_days"],
            rec["aging_bucket"],
            1 if rec["requires_two_approvers"] else 0,
            rec["contract_id"],
            json.dumps(rec, ensure_ascii=False),
            json.dumps(compiler.details_by_oid[oid], ensure_ascii=False),
        )
        for oid, rec in compiler.reconciled_by_oid.items()
    ]
    bench_json = json.dumps(compiler.benchmark_payload(), ensure_ascii=False)

    if db.backend == "sqlite":
        conn = db._open_sqlite()
        try:
            conn.execute(
                "DELETE FROM reconciled_orders WHERE order_id LIKE 'ORD-UPL-%' "
                "OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%'"
            )
            conn.executemany(
                "INSERT OR REPLACE INTO merchants VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                merchant_params,
            )
            conn.executemany(
                "INSERT OR REPLACE INTO reconciled_orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                order_params,
            )
            conn.execute(
                "INSERT OR REPLACE INTO benchmarks_meta (meta_key, payload_json) VALUES (?, ?)",
                ("official_benchmark", bench_json),
            )
            conn.commit()
        finally:
            conn.close()
        return

    await db.execute(
        "DELETE FROM reconciled_orders WHERE order_id LIKE 'ORD-UPL-%' "
        "OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%'"
    )
    await db.execute_many(
        "INSERT INTO merchants VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT(merchant_id) DO UPDATE SET "
        "merchant_name = excluded.merchant_name, "
        "legal_name = excluded.legal_name, "
        "industry_name = excluded.industry_name, "
        "business_type = excluded.business_type, "
        "business_type_vi = excluded.business_type_vi, "
        "city = excluded.city, "
        "district = excluded.district, "
        "bank_name = excluded.bank_name, "
        "account_masked = excluded.account_masked, "
        "vat_registered = excluded.vat_registered, "
        "size_band = excluded.size_band, "
        "channels_json = excluded.channels_json, "
        "summary_json = excluded.summary_json",
        merchant_params,
    )
    await db.execute_many(
        "INSERT INTO reconciled_orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT(order_id) DO UPDATE SET "
        "merchant_id = excluded.merchant_id, "
        "priority = excluded.priority, "
        "priority_rank = excluded.priority_rank, "
        "is_exception = excluded.is_exception, "
        "root_cause_code = excluded.root_cause_code, "
        "root_cause_name_vi = excluded.root_cause_name_vi, "
        "channel_code = excluded.channel_code, "
        "channel_group = excluded.channel_group, "
        "channel_group_vi = excluded.channel_group_vi, "
        "method_code = excluded.method_code, "
        "provider_code = excluded.provider_code, "
        "channel_order_ref = excluded.channel_order_ref, "
        "order_time = excluded.order_time, "
        "gmv_vnd = excluded.gmv_vnd, "
        "customer_payable_vnd = excluded.customer_payable_vnd, "
        "contractual_net_vnd = excluded.contractual_net_vnd, "
        "actual_received_vnd = excluded.actual_received_vnd, "
        "open_exposure_vnd = excluded.open_exposure_vnd, "
        "expected_payout_date = excluded.expected_payout_date, "
        "grace_limit_date = excluded.grace_limit_date, "
        "overdue_days = excluded.overdue_days, "
        "aging_bucket = excluded.aging_bucket, "
        "requires_two_approvers = excluded.requires_two_approvers, "
        "contract_id = excluded.contract_id, "
        "summary_json = excluded.summary_json, "
        "detail_json = excluded.detail_json",
        order_params,
    )
    await db.execute(
        "INSERT INTO benchmarks_meta (meta_key, payload_json) VALUES (?, ?) "
        "ON CONFLICT(meta_key) DO UPDATE SET payload_json = excluded.payload_json",
        ("official_benchmark", bench_json),
    )
