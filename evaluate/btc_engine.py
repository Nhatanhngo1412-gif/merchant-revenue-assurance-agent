"""Full 22-root-cause deterministic reconciliation engine for the 2,400-order official dataset.

Implements all rules in `dataset/docs/reconciliation-rules.md` using strictly integer VND
(`int`, 0% float, 0% LLM for calculations), classifies all 22 official root causes, extracts
non-sales / AML / mixed-cashflow bank signals and acquirer fraud indicators, computes fuzzy
bank-transfer match candidates, and powers the 8-tool read-only AI investigation trace.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from pathlib import Path
import re
import sqlite3
import time
from typing import Any, Optional

from analyze.pii_masker import mask_address, mask_name, mask_phone
from forecast.calendar_vn import add_business_days_vn, is_business_day, next_business_day
from forecast.contract_math import round_bps_vnd
from forecast.official_btc import evaluate_btc_practice_set

OFFICIAL_AS_OF_DATE = date(2026, 12, 2)
DEFAULT_DATASET_DIR = Path(__file__).resolve().parent.parent / "dataset"

PRIORITY_BY_ROOT_CAUSE: dict[str, str] = {
    # P0: Customer money — highest priority, mandatory 2-level Maker-Checker
    "DUPLICATE_CAPTURE": "P0",
    "CANCEL_NOT_REFUNDED": "P0",
    "REFUND_NOT_SYNCED": "P0",
    # P1: Direct high-risk cash/COD/fraud loss
    "COD_NOT_REMITTED": "P1",
    "FALSE_PAYMENT_SUCCESS": "P1",
    "CHARGEBACK": "P1",
    "CASH_DRAWER_SHORT": "P1",
    # P2: Partner/gateway payout leakage or allocation error
    "PROVIDER_HOLD": "P2",
    "SETTLEMENT_LATE": "P2",
    "FEE_OVERCHARGE": "P2",
    "SHIPPING_OMITTED": "P2",
    "PAYOUT_NETTING": "P2",
    "PARTIAL_PAYMENT": "P2",
    "ORDER_MAPPING_ERROR": "P2",
    # P3: Internal bookkeeping or unapplied bank transfer
    "TRANSFER_UNMATCHED": "P3",
    "STALE_FEE_SCHEDULE": "P3",
    "FEE_NOT_ACCRUED": "P3",
    "COMMISSION_NOT_ACCRUED": "P3",
    "WITHHOLDING_NOT_ACCRUED": "P3",
    "PLATFORM_SUBSIDY_MISSING": "P3",
    # P4: Clean / within SLA + grace period
    "IN_TRANSIT": "P4",
    "NONE": "P4",
}

PRIORITY_RANK: dict[str, int] = {"P0": 0, "P1": 1, "P2": 2, "P3": 3, "P4": 4}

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


def _btc_base_date(ts: datetime, cutoff_hour: int) -> date:
    d = ts.date()
    if is_business_day(d) and ts.hour < cutoff_hour:
        return d
    return next_business_day(d)


def _norm_tokens(text: str) -> set[str]:
    clean = re.sub(r"[^A-Z0-9\s]", " ", (text or "").upper())
    return {tok for tok in clean.split() if len(tok) >= 2 and tok not in {"CK", "CHUYEN", "KHOAN", "TT"}}


def _aging_bucket(overdue_days: int) -> str:
    if overdue_days <= 7:
        return "0-7d"
    if overdue_days <= 30:
        return "8-30d"
    if overdue_days <= 60:
        return "31-60d"
    return "60d+"


def _mask_account(acc: str) -> str:
    s = (acc or "").strip()
    if len(s) <= 4:
        return "****"
    return f"****{s[-4:]}"


def _format_vnd(amount: int) -> str:
    sign = "-" if amount < 0 else ""
    return f"{sign}{abs(int(amount)):,}đ".replace(",", ".")


class OfficialDatasetEngine:
    """In-memory deterministic reconciliation engine over `dataset/data/revenue_assurance.sqlite`."""

    def __init__(
        self,
        dataset_dir: Path | str = DEFAULT_DATASET_DIR,
        as_of_date: date = OFFICIAL_AS_OF_DATE,
    ) -> None:
        self.dataset_dir = Path(dataset_dir)
        self.db_path = self.dataset_dir / "data" / "revenue_assurance.sqlite"
        self.as_of_date = as_of_date

        t0 = time.perf_counter_ns()
        self._load_and_reconcile()
        elapsed_tenths_ms = (time.perf_counter_ns() - t0) // 100_000
        self.compute_ms = str(Decimal(elapsed_tenths_ms) / Decimal(10))
        self.practice_verification = evaluate_btc_practice_set(self.dataset_dir)

    def _load_and_reconcile(self) -> None:
        ro_uri = f"file:{self.db_path.resolve().as_posix()}?mode=ro"
        try:
            conn = sqlite3.connect(ro_uri, uri=True)
        except sqlite3.OperationalError:
            conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            self.root_causes: dict[str, dict[str, Any]] = {
                r["root_cause_code"]: dict(r)
                for r in conn.execute("SELECT * FROM root_causes")
            }
            self.merchants: dict[str, dict[str, Any]] = {
                r["merchant_id"]: dict(r)
                for r in conn.execute("SELECT * FROM merchants ORDER BY merchant_id")
            }
            self.sales_orders: dict[str, dict[str, Any]] = {
                r["order_id"]: dict(r)
                for r in conn.execute("SELECT * FROM sales_orders ORDER BY order_id")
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

            self.ar_by_oid: dict[str, dict[str, Any]] = {
                r["order_id"]: dict(r) for r in conn.execute("SELECT * FROM ar_subledger")
            }
            self.gl_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM gl_journal"):
                d = dict(r)
                if d.get("order_id"):
                    self.gl_by_oid.setdefault(d["order_id"], []).append(d)

            self.cod_by_oid: dict[str, dict[str, Any]] = {
                r["order_id"]: dict(r) for r in conn.execute("SELECT * FROM cod_shipments")
            }
            self.refunds_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM refunds"):
                d = dict(r)
                self.refunds_by_oid.setdefault(d["order_id"], []).append(d)

            self.tickets_by_oid: dict[str, list[dict[str, Any]]] = {}
            for r in conn.execute("SELECT * FROM ops_tickets"):
                d = dict(r)
                if d.get("order_id"):
                    self.tickets_by_oid.setdefault(d["order_id"], []).append(d)

            self.cash_drawer_rows: list[dict[str, Any]] = [
                dict(r) for r in conn.execute("SELECT * FROM cash_drawer_daily")
            ]

            self.settlements_by_id: dict[str, dict[str, Any]] = {
                r["settlement_id"]: dict(r) for r in conn.execute("SELECT * FROM settlements")
            }
            self.bank_lines: list[dict[str, Any]] = [
                dict(r) for r in conn.execute("SELECT * FROM bank_statement ORDER BY booking_date DESC, statement_line_id DESC")
            ]
            self.bank_by_e2e: dict[str, dict[str, Any]] = {}
            self.bank_by_merchant: dict[str, list[dict[str, Any]]] = {}
            for bl in self.bank_lines:
                self.bank_by_merchant.setdefault(bl["merchant_id"], []).append(bl)
                e2e = (bl.get("end_to_end_id") or "").strip()
                if e2e:
                    self.bank_by_e2e[e2e] = bl

            raw_payments = [dict(r) for r in conn.execute("SELECT * FROM payments")]
            raw_settle_lines = [dict(r) for r in conn.execute("SELECT * FROM settlement_lines")]
        finally:
            conn.close()

        # Index trimmed (merchant_id, channel_order_ref) -> order_id
        self.ref_to_oid: dict[tuple[str, str], str] = {}
        for oid, o in self.sales_orders.items():
            ref = (o.get("channel_order_ref") or "").strip()
            if ref:
                self.ref_to_oid[(o["merchant_id"], ref)] = oid

        # Resolve payments with provider_order_ref authoritative override (rule 4)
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
            if pref and key in self.ref_to_oid:
                true_oid = self.ref_to_oid[key]
            else:
                true_oid = direct_oid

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

        # Link settlement_lines to true order_id & collect period adjustments
        self.settle_lines_by_oid: dict[str, list[dict[str, Any]]] = {}
        self.period_adjustments_by_merchant: dict[str, list[dict[str, Any]]] = {}
        for sl in raw_settle_lines:
            ltype = sl.get("line_type")
            ref = (sl.get("channel_order_ref") or "").strip()
            txn = (sl.get("provider_txn_id") or "").strip()
            oid: Optional[str] = None
            if txn and txn in self.txn_to_oid:
                oid = self.txn_to_oid[txn]
            elif ref and (sl["merchant_id"], ref) in self.ref_to_oid:
                oid = self.ref_to_oid[(sl["merchant_id"], ref)]

            if oid:
                self.settle_lines_by_oid.setdefault(oid, []).append(sl)
            elif ltype == "adjustment":
                self.period_adjustments_by_merchant.setdefault(sl["merchant_id"], []).append(sl)

        # Link CHARGEBACK bank_statement lines to orders & classify non-sales/AML lines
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
                    ref_code = parts[1].strip()
                    cb_oid = self.ref_to_oid.get((mid, ref_code))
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
                    "Chủ hộ bổ sung vốn lưu động (AML)",
                    "Ghi nhận nguồn vốn góp chủ sở hữu (không phải doanh thu); RM tư vấn tách tài khoản kinh doanh riêng và kiểm tra nguồn tiền.",
                )
            else:
                cat, risk, label_vi, advice = (
                    "UNIDENTIFIED_TRANSFER",
                    "medium",
                    "Chuyển khoản thiếu mã đơn / nguồn cá nhân",
                    "Đối chiếu mờ theo số tiền, ngày và tên người chuyển; nếu là dòng tiền cá nhân cần tách riêng khỏi tài khoản kinh doanh.",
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
                    "counterparty": bl["counterparty"],
                    "description": bl["description"],
                    "category": cat,
                    "category_vi": label_vi,
                    "aml_risk": risk,
                    "advisory_vi": advice,
                }
            )

        # Cash drawer shortage attribution rule: assign daily negative variance to largest cash order
        self.cash_shortage_by_oid: dict[str, dict[str, Any]] = {}
        cash_orders_by_mdate: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for oid, o in self.sales_orders.items():
            pays = self.payments_by_oid.get(oid, [])
            if any(p.get("method_code") == "CASH" for p in pays):
                bdate = o["order_time"][:10]
                cash_orders_by_mdate.setdefault((o["merchant_id"], bdate), []).append(o)

        for cd in self.cash_drawer_rows:
            var = _as_int(cd["variance_vnd"])
            if var < 0:
                key = (cd["merchant_id"], cd["business_date"])
                cands = cash_orders_by_mdate.get(key, [])
                if cands:
                    cands.sort(key=lambda x: (_as_int(x["customer_payable_vnd"]), x["order_id"]), reverse=True)
                    chosen_oid = cands[0]["order_id"]
                    self.cash_shortage_by_oid[chosen_oid] = {
                        "business_date": cd["business_date"],
                        "expected_cash_vnd": _as_int(cd["expected_cash_vnd"]),
                        "counted_cash_vnd": _as_int(cd["counted_cash_vnd"]),
                        "variance_vnd": var,
                        "shortage_vnd": abs(var),
                        "note": cd.get("note") or "",
                    }

        # Reconcile all 2,400 orders
        self.reconciled_by_oid: dict[str, dict[str, Any]] = {}
        self.reconciled_by_merchant: dict[str, list[dict[str, Any]]] = {
            mid: [] for mid in self.merchants
        }
        self.root_cause_counts: dict[str, int] = {k: 0 for k in self.root_causes}
        self.cod_delivered_checked = 0

        for oid, o in self.sales_orders.items():
            rec = self._reconcile_single_order(oid, o)
            self.reconciled_by_oid[oid] = rec
            self.reconciled_by_merchant[o["merchant_id"]].append(rec)
            self.root_cause_counts[rec["root_cause_code"]] = (
                self.root_cause_counts.get(rec["root_cause_code"], 0) + 1
            )

        # Compute merchant-level summaries, 6-channel breakdowns, VPBank fit, and acquirer fraud flags
        self.merchant_summaries: dict[str, dict[str, Any]] = {}
        for mid in self.merchants:
            self.merchant_summaries[mid] = self._build_merchant_summary(mid)

    def _select_contract(
        self,
        order: dict[str, Any],
        pay: dict[str, Any],
    ) -> tuple[Optional[dict[str, Any]], bool]:
        mid = order["merchant_id"]
        method = pay["method_code"]
        provider = pay["provider_code"]
        ts_str = (
            order["order_time"]
            if method == "COD"
            else (pay.get("completed_at") or pay["initiated_at"])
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

        # Fallback to domestic card rail per reconciliation-rules.md and tag assumption
        dom = [c for c in active if "DOM" in (c.get("rail_code") or "").upper()]
        return (dom[0] if dom else active[0]), True

    def _compute_contract_breakdown(
        self,
        order: dict[str, Any],
        contract: dict[str, Any],
        paid_base_override: Optional[int] = None,
    ) -> dict[str, int]:
        seller_basis = _as_int(order["seller_basis_vnd"])
        discount_platform = _as_int(order["discount_platform_vnd"])
        shipping_customer = _as_int(order["shipping_customer_vnd"])
        shipping_merchant = _as_int(order["shipping_merchant_vnd"])
        customer_payable = (
            paid_base_override
            if paid_base_override is not None
            else _as_int(order["customer_payable_vnd"])
        )
        processing_fee = (
            round_bps_vnd(customer_payable, _as_int(contract.get("percent_bps")))
            + _as_int(contract.get("fixed_fee_vnd"))
            + round_bps_vnd(customer_payable, _as_int(contract.get("payment_fee_bps")))
        )
        commission = round_bps_vnd(seller_basis, _as_int(contract.get("commission_bps")))
        withholding = round_bps_vnd(seller_basis, _as_int(contract.get("withholding_bps")))
        net_vnd = (
            seller_basis
            + discount_platform
            + shipping_customer
            - processing_fee
            - commission
            - withholding
            - shipping_merchant
        )
        return {
            "seller_basis_vnd": seller_basis,
            "customer_payable_vnd": _as_int(order["customer_payable_vnd"]),
            "discount_platform_vnd": discount_platform,
            "shipping_customer_vnd": shipping_customer,
            "shipping_merchant_vnd": shipping_merchant,
            "processing_fee_vnd": processing_fee,
            "commission_vnd": commission,
            "withholding_vnd": withholding,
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
                reasons.append(f"Chênh {day_diff} ngày giao dịch")
            elif day_diff <= 5:
                score += 10
                reasons.append(f"Chênh {day_diff} ngày giao dịch")

            bl_tokens = _norm_tokens(f"{bl.get('counterparty','')} {bl.get('description','')}")
            overlap = buyer_tokens & bl_tokens
            if overlap:
                score += 15
                reasons.append("Trùng tên người chuyển khoản")

            raw_cp = bl.get("counterparty") or "Người chuyển"
            masked_cp = mask_name(raw_cp)
            raw_desc = bl.get("description") or ""
            safe_desc = raw_desc.replace(raw_cp, masked_cp) if raw_cp and raw_cp != "CHUYEN KHOAN" else raw_desc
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

    def _reconcile_single_order(self, oid: str, order: dict[str, Any]) -> dict[str, Any]:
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
        primary_pay = valid_pays[0] if valid_pays else (pays[0] if pays else (raw_pays[0] if raw_pays else None))

        method = primary_pay["method_code"] if primary_pay else ("COD" if cod else "CASH")
        provider = primary_pay["provider_code"] if primary_pay else (cod["carrier"] if cod else order["channel_code"])
        ch_group_key, ch_group_vi = CHANNEL_GROUP_MAP.get(method, ("marketplace", "Sàn TMĐT & Giao đồ ăn"))

        # Compute contractual net & expected payout date
        contract: Optional[dict[str, Any]] = None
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
        expected_payout_date: Optional[date] = None
        grace_limit_date: Optional[date] = None

        if primary_pay:
            contract, assumed_card_rail = self._select_contract(order, primary_pay)
            if contract:
                breakdown = self._compute_contract_breakdown(order, contract)
                ts_str = (
                    order["order_time"]
                    if method == "COD"
                    else (primary_pay.get("completed_at") or primary_pay["initiated_at"])
                )
                ts = datetime.fromisoformat(ts_str)
                base_d = _btc_base_date(ts, _as_int(contract.get("cutoff_hour")))
                expected_payout_date = add_business_days_vn(base_d, _as_int(contract.get("sla_business_days")))
                grace_limit_date = add_business_days_vn(expected_payout_date, 1)

        # Aggregate settlement lines & bank inflows
        settle_ids = sorted({sl["settlement_id"] for sl in slines})
        bank_lines_linked: list[dict[str, Any]] = []
        for sid in settle_ids:
            s = self.settlements_by_id.get(sid)
            if s:
                bref = (s.get("bank_reference") or "").strip()
                if bref and bref in self.bank_by_e2e:
                    bank_lines_linked.append(self.bank_by_e2e[bref])

        sale_sum = sum(_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "sale")
        fee_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "payment_fee")
        comm_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "commission")
        wh_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "withholding")
        ship_sl_sum = sum(-_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "shipping_fee")
        sub_sl_sum = sum(_as_int(sl["amount_vnd"]) for sl in slines if sl["line_type"] == "platform_subsidy")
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
            if grace_limit_date and self.as_of_date > grace_limit_date
            else 0
        )

        # Deterministic 22-root-cause classification (priority order P0 -> P4)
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
            paid_amt = _as_int(primary_pay["amount_vnd"])
            open_exposure = max(0, _as_int(order["customer_payable_vnd"]) - paid_amt)
        elif primary_pay and primary_pay["status"] == "pending" and method == "TRANSFER":
            rc_code = "TRANSFER_UNMATCHED"
            transfer_candidates = self._find_transfer_candidates(order)
            actual_received = transfer_candidates[0]["amount_vnd"] if transfer_candidates else 0
            open_exposure = 0 if transfer_candidates else _as_int(order["customer_payable_vnd"])
        elif cash_short:
            rc_code = "CASH_DRAWER_SHORT"
            open_exposure = cash_short["shortage_vnd"]
        elif method == "COD" and not slines:
            if in_grace or (cod and not cod.get("delivered_at")):
                rc_code = "IN_TRANSIT"
                open_exposure = 0
            else:
                rc_code = "COD_NOT_REMITTED"
                open_exposure = contractual_net
        elif method != "CASH" and not slines:
            if in_grace or order["fulfillment_status"] == "in_transit":
                rc_code = "IN_TRANSIT"
                open_exposure = 0
            else:
                rc_code = "SETTLEMENT_LATE"
                open_exposure = contractual_net
        elif pen_sl_sum > 0:
            rc_code = "PAYOUT_NETTING"
            open_exposure = pen_sl_sum
        elif breakdown["shipping_customer_vnd"] > 0 and sale_sum > 0 and (
            _as_int(order["customer_payable_vnd"]) - sale_sum == breakdown["shipping_customer_vnd"]
        ):
            rc_code = "SHIPPING_OMITTED"
            open_exposure = breakdown["shipping_customer_vnd"]
        elif fee_sl_sum > breakdown["processing_fee_vnd"] and (fee_sl_sum - breakdown["processing_fee_vnd"]) > 1:
            rc_code = "FEE_OVERCHARGE"
            open_exposure = fee_sl_sum - breakdown["processing_fee_vnd"]
        elif (
            provider == "MOMO"
            and order["order_time"][:10] >= "2026-10-15"
            and ar
            and _as_int(ar.get("fee_booked_vnd")) > 0
            and _as_int(ar.get("fee_booked_vnd")) < fee_sl_sum
        ):
            rc_code = "STALE_FEE_SCHEDULE"
            open_exposure = 0
        elif sub_sl_sum > 0 and ar and _as_int(ar.get("liability_3387_vnd")) > 0:
            rc_code = "PLATFORM_SUBSIDY_MISSING"
            open_exposure = 0
        elif comm_sl_sum > 0 and ar and _as_int(ar.get("commission_booked_vnd")) < comm_sl_sum:
            rc_code = "COMMISSION_NOT_ACCRUED"
            open_exposure = 0
        elif wh_sl_sum > 0 and ar and _as_int(ar.get("withholding_booked_vnd")) < wh_sl_sum:
            rc_code = "WITHHOLDING_NOT_ACCRUED"
            open_exposure = 0
        elif fee_sl_sum > 0 and ar and _as_int(ar.get("fee_booked_vnd")) < fee_sl_sum:
            rc_code = "FEE_NOT_ACCRUED"
            open_exposure = 0
        elif abs(contractual_net - actual_received) > 1 and method != "CASH":
            # Residual discrepancy fallback
            rc_code = "FEE_OVERCHARGE" if contractual_net > actual_received else "DUPLICATE_CAPTURE"
            open_exposure = contractual_net - actual_received
        else:
            rc_code = "NONE"
            open_exposure = 0

        rc_meta = self.root_causes[rc_code]
        is_exception = int(rc_meta["is_exception"]) == 1
        priority = PRIORITY_BY_ROOT_CAUSE.get(rc_code, "P4")
        is_book_change = rc_meta["loss_stage"] == "accounting" or rc_code == "ORDER_MAPPING_ERROR"
        is_customer_money = priority == "P0"
        requires_two_approvers = bool(
            abs(open_exposure) > 1_000_000 or is_customer_money or is_book_change
        )

        # Build verified evidence IDs for zero-hallucination citations
        evidence_ids: list[str] = []
        for p in pays:
            evidence_ids.append(p["payment_id"])
        for sid in settle_ids:
            evidence_ids.append(sid)
        for bl in bank_lines_linked:
            evidence_ids.append(bl["statement_line_id"])
        for cb in cbs:
            evidence_ids.append(cb["statement_line_id"])
        if cod:
            evidence_ids.append(cod["shipment_id"])
        for rf in refunds:
            evidence_ids.append(rf["refund_id"])
        if contract:
            evidence_ids.append(contract["contract_id"])
        for tc in transfer_candidates:
            evidence_ids.append(tc["statement_line_id"])
        for tk in tickets:
            evidence_ids.append(tk["ticket_id"])
        gl_ids = sorted({g["journal_id"] for g in self.gl_by_oid.get(oid, [])})
        evidence_ids.extend(gl_ids[:2])
        evidence_ids = list(dict.fromkeys(evidence_ids))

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
            "had_whitespace_dirty_ref": (order.get("channel_order_ref") or "") != (order.get("channel_order_ref") or "").strip(),
            "order_time": order["order_time"],
            "fulfillment_status": order["fulfillment_status"],
            "oms_payment_status": order["oms_payment_status"],
            "gmv_vnd": _as_int(order["gmv_vnd"]),
            "customer_payable_vnd": _as_int(order["customer_payable_vnd"]),
            "contractual_net_vnd": contractual_net,
            "actual_received_vnd": actual_received,
            "open_exposure_vnd": open_exposure,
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
            "breakdown": breakdown,
            "evidence_ids": evidence_ids,
            "transfer_candidates": transfer_candidates,
            "has_ops_ticket": len(tickets) > 0,
            "ops_ticket_status": tickets[0]["status"] if tickets else None,
            "buyer_masked": {
                "name": mask_name(order.get("customer_name") or "Khách lẻ"),
                "phone": mask_phone(order.get("customer_phone_masked") or "0900000000"),
                "city": order.get("ship_city") or "",
            },
        }

    def _build_vpbank_fit_for_merchant(
        self,
        mid: str,
        orders: list[dict[str, Any]],
        non_sales: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        recs: list[dict[str, Any]] = []
        by_group: dict[str, dict[str, int]] = {}
        for o in orders:
            g = o["channel_group"]
            by_group.setdefault(g, {"orders": 0, "gmv": 0, "exceptions": 0, "exposure": 0})
            by_group[g]["orders"] += 1
            by_group[g]["gmv"] += o["gmv_vnd"]
            if o["is_exception"]:
                by_group[g]["exceptions"] += 1
                by_group[g]["exposure"] += abs(o["open_exposure_vnd"])

        # 1. MerchantQR (VietQR / Transfer unmatched / Cash leakage)
        vt = by_group.get("vietqr_transfer", {})
        unmatched_cnt = sum(1 for o in orders if o["root_cause_code"] == "TRANSFER_UNMATCHED")
        if vt.get("orders", 0) > 0 or unmatched_cnt > 0:
            recs.append(
                {
                    "product": "VPBank MerchantQR / Soundbox",
                    "priority": "Cao" if unmatched_cnt > 0 else "Trung bình",
                    "fee_note": "Miễn phí thanh toán QR định danh theo biểu phí công bố 01/08/2026",
                    "reason": (
                        f"Phát hiện {unmatched_cnt} đơn chuyển khoản thiếu mã đơn; QR động định danh theo từng đơn tự động đối soát tức thì và loại bỏ nhầm lẫn tại quầy."
                        if unmatched_cnt > 0
                        else f"Đang có {vt.get('orders', 0)} giao dịch VietQR/chuyển khoản; nâng cấp QR định danh giúp hạch toán tự động 100%."
                    ),
                }
            )

        # 2. POS / SmartPOS / SoftPOS (Card / Cash)
        card = by_group.get("card", {})
        cash = by_group.get("cash", {})
        if card.get("orders", 0) > 0 or cash.get("exceptions", 0) > 0:
            recs.append(
                {
                    "product": "VPBank SmartPOS / SoftPOS",
                    "priority": "Cao" if card.get("exceptions", 0) > 0 else "Trung bình",
                    "fee_note": "Biểu phí thẻ công bố 01/08/2026 (nội địa ưu đãi, tích hợp đối soát tập trung)",
                    "reason": f"Ghi nhận {card.get('orders', 0)} đơn thẻ ({card.get('exceptions', 0)} ngoại lệ) và {cash.get('exceptions', 0)} ca hụt két tiền mặt; chuyển về SmartPOS giúp chốt sổ tự động theo ca.",
                }
            )

        # 3. EcomPay Gateway (E-wallet / Web / Fee overcharge)
        ew = by_group.get("ewallet", {})
        if ew.get("orders", 0) > 0:
            recs.append(
                {
                    "product": "VPBank EcomPay Gateway",
                    "priority": "Cao" if ew.get("exceptions", 0) >= 2 else "Trung bình",
                    "fee_note": "Cổng thanh toán tập trung, đối soát 1 bảng kê duy nhất (giả định gói SME)",
                    "reason": f"Đang phân tán qua nhiều ví/cổng ({ew.get('orders', 0)} đơn, {ew.get('exceptions', 0)} ngoại lệ phí/chậm payout); gom về EcomPay rút gọn lịch trả tiền.",
                }
            )

        # 4. Separate VPBank Business Account for AML / Mixed Cashflow
        aml_hits = [n for n in non_sales if n["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER")]
        if aml_hits:
            recs.append(
                {
                    "product": "Tài khoản Kinh doanh VPBank NEO Biz",
                    "priority": "Cao",
                    "fee_note": "Tách bạch dòng tiền cá nhân & kinh doanh (tuân thủ quản trị rủi ro AML)",
                    "reason": f"Phát hiện {len(aml_hits)} giao dịch bổ sung vốn hoặc chuyển khoản cá nhân lẫn trong tài khoản bán hàng; cần tách tài khoản để minh bạch hồ sơ vay SME.",
                }
            )

        return recs[:3]

    def _build_merchant_summary(self, mid: str) -> dict[str, Any]:
        m = self.merchants[mid]
        orders = self.reconciled_by_merchant[mid]
        non_sales = self.non_sales_by_merchant.get(mid, [])
        adjustments = self.period_adjustments_by_merchant.get(mid, [])

        total_orders = len(orders)
        gmv_total = sum(o["gmv_vnd"] for o in orders)
        expected_total = sum(o["contractual_net_vnd"] for o in orders)
        received_total = sum(o["actual_received_vnd"] for o in orders)
        exceptions = [o for o in orders if o["is_exception"]]
        matched_orders = total_orders - len(exceptions)
        match_rate_dec = (
            (Decimal(matched_orders * 100) / Decimal(total_orders)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            if total_orders
            else Decimal("100.00")
        )
        match_rate_pct = str(match_rate_dec)
        open_exposure_abs = sum(abs(o["open_exposure_vnd"]) for o in exceptions)
        open_exposure_signed = sum(o["open_exposure_vnd"] for o in exceptions)

        p0_count = sum(1 for o in exceptions if o["priority"] == "P0")
        p1_count = sum(1 for o in exceptions if o["priority"] == "P1")
        refund_count = sum(1 for o in orders if o["root_cause_code"] in ("REFUND_NOT_SYNCED", "CANCEL_NOT_REFUNDED", "CHARGEBACK"))
        card_anomalies = sum(1 for o in orders if o["root_cause_code"] in ("FALSE_PAYMENT_SUCCESS", "ORDER_MAPPING_ERROR", "CHARGEBACK"))
        aml_alerts = [n for n in non_sales if n["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER")]

        fraud_flags: list[dict[str, str]] = []
        refund_rate_dec = (
            (Decimal(refund_count * 100) / Decimal(total_orders)).quantize(
                Decimal("0.1"), rounding=ROUND_HALF_UP
            )
            if total_orders
            else Decimal("0.0")
        )
        if refund_count >= 2 or refund_rate_dec >= Decimal("3.0"):
            fraud_flags.append(
                {
                    "code": "HIGH_REFUND_DISPUTE",
                    "severity": "high",
                    "title": "Tỷ lệ hoàn tiền / tranh chấp cao",
                    "detail": f"{refund_count} đơn hoàn tiền/hủy/chargeback ({refund_rate_dec}% tổng đơn) — cần rà soát rủi ro tranh chấp thẻ theo thời hạn NHNN.",
                }
            )
        if card_anomalies >= 1:
            fraud_flags.append(
                {
                    "code": "ACQUIRER_CARD_MISMATCH",
                    "severity": "medium",
                    "title": "Bất thường đối khớp thẻ / POS",
                    "detail": f"Phát hiện {card_anomalies} đơn báo thành công giả, gắn nhầm mã hoặc chargeback cần kiểm tra log thiết bị thanh toán.",
                }
            )
        if aml_alerts:
            topup_sum = sum(a["amount_vnd"] for a in aml_alerts if a["category"] == "OWNER_TOPUP")
            fraud_flags.append(
                {
                    "code": "MIXED_CASHFLOW_AML",
                    "severity": "high" if topup_sum > 0 else "medium",
                    "title": "Dấu hiệu trộn dòng tiền cá nhân / AML",
                    "detail": f"Có {len(aml_alerts)} dòng tiền nạp vốn hoặc chuyển khoản không rõ mã đơn (tổng {_format_vnd(sum(a['amount_vnd'] for a in aml_alerts))}); đã phân loại riêng ngoài doanh thu.",
                }
            )

        # 6-channel breakdown
        channels_6: dict[str, dict[str, Any]] = {
            "cash": {"key": "cash", "label": "Tiền mặt", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
            "vietqr_transfer": {"key": "vietqr_transfer", "label": "VietQR & CK", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
            "card": {"key": "card", "label": "Thẻ POS/Web", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
            "ewallet": {"key": "ewallet", "label": "Ví điện tử", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
            "cod": {"key": "cod", "label": "COD Giao vận", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
            "marketplace": {"key": "marketplace", "label": "Sàn TMĐT", "orders": 0, "gmv_vnd": 0, "expected_vnd": 0, "leakage_vnd": 0, "exceptions": 0},
        }
        for o in orders:
            c = channels_6[o["channel_group"]]
            c["orders"] += 1
            c["gmv_vnd"] += o["gmv_vnd"]
            c["expected_vnd"] += o["contractual_net_vnd"]
            if o["is_exception"]:
                c["exceptions"] += 1
                c["leakage_vnd"] += abs(o["open_exposure_vnd"])

        vpbank_fit = self._build_vpbank_fit_for_merchant(mid, orders, non_sales)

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
            "account_masked": _mask_account(m["bank_account_no"]),
            "channels_raw": m["channels"].split("|"),
            "vat_registered": int(m["vat_registered"]) == 1,
            "size_band": m["size_band"],
            "total_orders": total_orders,
            "matched_orders": matched_orders,
            "exception_orders": len(exceptions),
            "match_rate_pct": match_rate_pct,
            "gmv_vnd": gmv_total,
            "expected_net_vnd": expected_total,
            "actual_received_vnd": received_total,
            "open_exposure_abs_vnd": open_exposure_abs,
            "open_exposure_signed_vnd": open_exposure_signed,
            "verified_revenue_vnd": max(0, expected_total - open_exposure_abs),
            "p0_count": p0_count,
            "p1_count": p1_count,
            "aml_alert_count": len(aml_alerts),
            "period_adjustments_vnd": sum(_as_int(a["amount_vnd"]) for a in adjustments),
            "fraud_flags": fraud_flags,
            "channels_6": list(channels_6.values()),
            "vpbank_fit": vpbank_fit,
            "non_sales_lines": non_sales,
        }

    def get_order_detail(self, merchant_id: str, order_id: str) -> dict[str, Any]:
        if order_id not in self.sales_orders:
            raise KeyError(f"Không tìm thấy đơn hàng {order_id}.")
        order = self.sales_orders[order_id]
        if order["merchant_id"] != merchant_id:
            raise PermissionError(
                f"Chặn truy cập chéo: đơn {order_id} không thuộc cửa hàng {merchant_id}."
            )
        rec = self.reconciled_by_oid[order_id]
        pays = self.payments_by_oid.get(order_id, [])
        slines = self.settle_lines_by_oid.get(order_id, [])
        settle_ids = sorted({sl["settlement_id"] for sl in slines})
        settlements = [self.settlements_by_id[sid] for sid in settle_ids if sid in self.settlements_by_id]
        bank_linked = []
        for s in settlements:
            bref = (s.get("bank_reference") or "").strip()
            if bref and bref in self.bank_by_e2e:
                bank_linked.append(self.bank_by_e2e[bref])
        bank_linked.extend(self.chargeback_by_oid.get(order_id, []))

        cod = self.cod_by_oid.get(order_id)
        refunds = self.refunds_by_oid.get(order_id, [])
        ar = self.ar_by_oid.get(order_id) or {}
        gl = self.gl_by_oid.get(order_id, [])
        contract = self.contracts_by_id.get(rec["contract_id"]) if rec["contract_id"] else None
        tickets = self.tickets_by_oid.get(order_id, [])
        items = self.order_lines_by_oid.get(order_id, [])
        cash_short = self.cash_shortage_by_oid.get(order_id)

        # Build 5-stage visual Money Flow timeline
        stage1_status = "danger" if order["fulfillment_status"] == "cancelled" else "ok"
        stage2_status = (
            "ok"
            if any(p["status"] in ("success", "collected_by_carrier") for p in pays)
            and len([p for p in pays if p["status"] == "success"]) <= 1
            else ("warn" if any(p["status"] in ("pending", "partial") for p in pays) else "danger")
        )
        if rec["root_cause_code"] in ("DUPLICATE_CAPTURE", "FALSE_PAYMENT_SUCCESS", "ORDER_MAPPING_ERROR", "PROVIDER_HOLD"):
            stage2_status = "danger"

        if rec["method_code"] == "CASH":
            stage3_status = "danger" if cash_short else "ok"
            stage3_detail = (
                f"Hụt két cuối ca {_format_vnd(cash_short['shortage_vnd'])}"
                if cash_short
                else "Thu tiền mặt tại quầy (khớp két)"
            )
        elif settlements:
            stage3_status = (
                "danger"
                if rec["root_cause_code"] in ("FEE_OVERCHARGE", "SHIPPING_OMITTED", "PAYOUT_NETTING", "DUPLICATE_CAPTURE")
                else "ok"
            )
            stage3_detail = f"{len(settlements)} đợt quyết toán · Net {_format_vnd(sum(_as_int(sl['amount_vnd']) for sl in slines))}"
        elif rec["root_cause_code"] == "IN_TRANSIT":
            stage3_status = "info"
            stage3_detail = f"Trong hạn quyết toán (hạn {rec['expected_payout_date']})"
        else:
            stage3_status = "danger"
            stage3_detail = "Chưa có lệnh quyết toán quá hạn"

        if rec["method_code"] == "CASH":
            stage4_status = stage3_status
            stage4_detail = "Kiểm quỹ tiền mặt cuối ngày"
        elif bank_linked:
            stage4_status = "danger" if self.chargeback_by_oid.get(order_id) else "ok"
            stage4_detail = f"{len(bank_linked)} dòng sao kê ({bank_linked[0]['statement_line_id']})"
        elif rec["transfer_candidates"]:
            stage4_status = "warn"
            stage4_detail = f"Gợi ý khớp mờ {rec['transfer_candidates'][0]['statement_line_id']} ({rec['transfer_candidates'][0]['confidence_pct']}%)"
        elif rec["root_cause_code"] == "IN_TRANSIT":
            stage4_status = "info"
            stage4_detail = "Chờ ghi có ngân hàng"
        else:
            stage4_status = "danger"
            stage4_detail = "Chưa có báo có trên sao kê"

        stage5_status = (
            "warn"
            if rec["loss_stage"] == "accounting" or _as_int(ar.get("open_ar_vnd")) != 0
            else "ok"
        )
        stage5_detail = (
            f"Công nợ AR còn mở {_format_vnd(_as_int(ar.get('open_ar_vnd')))} · {len(gl)} bút toán GL"
            if ar
            else f"{len(gl)} bút toán GL"
        )

        money_timeline = [
            {
                "step": 1,
                "title": "Đơn hàng bán ra",
                "status": stage1_status,
                "amount_vnd": rec["customer_payable_vnd"],
                "detail": f"{order['channel_code']} · {rec['channel_order_ref']} · {order['order_time'][:16].replace('T',' ')}",
            },
            {
                "step": 2,
                "title": "Thanh toán cổng / COD",
                "status": stage2_status,
                "amount_vnd": sum(_as_int(p["amount_vnd"]) for p in pays),
                "detail": (
                    f"{rec['provider_code']} ({len(pays)} giao dịch · {pays[0]['status']})"
                    if pays
                    else "Không ghi nhận giao dịch thành công trên cổng"
                ),
            },
            {
                "step": 3,
                "title": "Quyết toán / Giao vận",
                "status": stage3_status,
                "amount_vnd": sum(_as_int(sl["amount_vnd"]) for sl in slines),
                "detail": stage3_detail,
            },
            {
                "step": 4,
                "title": "Sao kê ngân hàng",
                "status": stage4_status,
                "amount_vnd": rec["actual_received_vnd"],
                "detail": stage4_detail,
            },
            {
                "step": 5,
                "title": "Sổ kế toán AR / GL",
                "status": stage5_status,
                "amount_vnd": _as_int(ar.get("open_ar_vnd")),
                "detail": stage5_detail,
            },
        ]

        # Sanitize PII from payments/orders before returning to UI/AI
        safe_payments = [
            {
                "payment_id": p["payment_id"],
                "provider_code": p["provider_code"],
                "method_code": p["method_code"],
                "provider_txn_id": p["provider_txn_id"],
                "provider_order_ref": p["provider_order_ref"],
                "status": p["status"],
                "amount_vnd": _as_int(p["amount_vnd"]),
                "fee_vnd": _as_int(p["fee_vnd"]),
                "net_vnd": _as_int(p["net_vnd"]),
                "completed_at": p.get("completed_at") or p.get("initiated_at"),
                "payer_masked": mask_name(p.get("payer_name") or "Người thanh toán"),
            }
            for p in pays
        ]

        return {
            "summary": rec,
            "money_timeline": money_timeline,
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
            "payments": safe_payments,
            "settlements": settlements,
            "settlement_lines": slines,
            "bank_lines": [
                {
                    "statement_line_id": b["statement_line_id"],
                    "booking_date": b["booking_date"],
                    "bank_name": b["bank_name"],
                    "amount_vnd": _as_int(b["amount_vnd"]),
                    "counterparty": b["counterparty"],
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
            "mapping_issue": self.mapping_source_by_oid.get(order_id),
        }

    def investigate_order_with_trace(
        self,
        merchant_id: str,
        order_id: str,
        actor: str = "agent:revguard",
    ) -> dict[str, Any]:
        """Run 8 read-only tools with PII masking, verified citation check, and ABSTAIN guard."""
        detail = self.get_order_detail(merchant_id, order_id)
        rec = detail["summary"]

        # Real 8-tool read-only execution trace
        tool_trace = [
            {
                "tool": "get_order_snapshot",
                "mode": "READ_ONLY",
                "status": "ok",
                "records": [order_id],
                "summary": f"Đơn {order_id} ({rec['channel_code']}) · Khách phải trả {_format_vnd(rec['customer_payable_vnd'])}",
            },
            {
                "tool": "mask_buyer_pii",
                "mode": "READ_ONLY",
                "status": "ok",
                "records": ["ND13-2023-PII"],
                "summary": f"Đã che ẩn định danh người mua ({rec['buyer_masked']['name']} · {rec['buyer_masked']['phone']})",
            },
            {
                "tool": "get_merchant_contracts",
                "mode": "READ_ONLY",
                "status": "ok" if detail["contract"] else "warn",
                "records": [rec["contract_id"]] if rec["contract_id"] else [],
                "summary": (
                    f"Hợp đồng {rec['contract_id']} · Tiền thực nhận đúng hợp đồng {_format_vnd(rec['contractual_net_vnd'])}"
                    + (" (tạm tính biểu nội địa theo quy ước giả định)" if rec["assumed_card_rail"] else "")
                    if detail["contract"]
                    else "Không cần hợp đồng trả sau (giao dịch tiền mặt / không phí)"
                ),
            },
            {
                "tool": "get_payment_logs",
                "mode": "READ_ONLY",
                "status": "ok" if detail["payments"] else "warn",
                "records": [p["payment_id"] for p in detail["payments"]],
                "summary": f"Tra cứu {len(detail['payments'])} giao dịch từ {rec['provider_code']}",
            },
            {
                "tool": "get_settlement_and_cod",
                "mode": "READ_ONLY",
                "status": "ok" if (detail["settlements"] or detail["cod_shipment"]) else "warn",
                "records": [s["settlement_id"] for s in detail["settlements"]]
                + ([detail["cod_shipment"]["shipment_id"]] if detail["cod_shipment"] else []),
                "summary": f"{len(detail['settlements'])} bảng kê quyết toán · {len(detail['settlement_lines'])} dòng chi tiết",
            },
            {
                "tool": "get_bank_statement_lines",
                "mode": "READ_ONLY",
                "status": "ok" if detail["bank_lines"] else "warn",
                "records": [b["statement_line_id"] for b in detail["bank_lines"]],
                "summary": f"{len(detail['bank_lines'])} dòng sao kê đối chiếu · Thực nhận {_format_vnd(rec['actual_received_vnd'])}",
            },
            {
                "tool": "get_ar_gl_ledger",
                "mode": "READ_ONLY",
                "status": "ok" if detail["gl_entries"] else "warn",
                "records": sorted({g["journal_id"] for g in detail["gl_entries"]})[:2],
                "summary": f"Sổ AR mở {_format_vnd(_as_int(detail['ar_subledger'].get('open_ar_vnd')))} · {len(detail['gl_entries'])} bút toán sổ cái",
            },
            {
                "tool": "verify_citations_and_policy",
                "mode": "READ_ONLY",
                "status": "ok" if rec["evidence_ids"] else "abstain",
                "records": rec["evidence_ids"][:6],
                "summary": f"Xác thực {len(rec['evidence_ids'])} mã chứng từ thật · Chính sách duyệt {'2 cấp Maker-Checker' if rec['requires_two_approvers'] else '1 cấp'}",
            },
        ]

        abstained = len(rec["evidence_ids"]) == 0
        cited_str = ", ".join(rec["evidence_ids"][:5]) if rec["evidence_ids"] else "Không có"

        if abstained:
            explanation_vi = (
                f"Hệ thống dừng kết luận (Chưa đủ chứng từ) cho đơn {order_id} vì không tìm thấy mã chứng từ gốc để đối chiếu. "
                "Đề nghị kế toán cửa hàng kiểm tra trực tiếp bảng kê gốc trước khi mở xử lý."
            )
            recommended_action_vi = "Tạm dừng mở đề xuất — bổ sung chứng từ gốc."
        elif not rec["is_exception"]:
            explanation_vi = (
                f"Đơn {order_id} của {rec['merchant_name']} ({rec['provider_code']}) "
                + (
                    f"đang nằm trong hạn quyết toán (hạn dự kiến {rec['expected_payout_date']}, ân hạn tới {rec['grace_limit_date']}), chưa phát sinh thất thoát. "
                    if rec["root_cause_code"] == "IN_TRANSIT"
                    else f"đã đối khớp đầy đủ {_format_vnd(rec['actual_received_vnd'])} theo đúng hợp đồng {rec['contract_id'] or 'hiện hành'}. "
                )
                + f"Chứng từ đối chiếu: {cited_str}."
            )
            recommended_action_vi = rec["default_action_vi"]
        else:
            gap_desc = (
                f"đang thiếu {_format_vnd(rec['open_exposure_vnd'])}"
                if rec["open_exposure_vnd"] > 0
                else (
                    f"đang giữ thừa {_format_vnd(abs(rec['open_exposure_vnd']))} (tiền cần xử lý trả lại)"
                    if rec["open_exposure_vnd"] < 0
                    else "không lệch dòng tiền thực tế nhưng đang sai lệch hạch toán sổ sách"
                )
            )
            extra = ""
            if rec["root_cause_code"] == "TRANSFER_UNMATCHED" and rec["transfer_candidates"]:
                top = rec["transfer_candidates"][0]
                extra = f" Gợi ý khớp mờ cao nhất: sao kê {top['statement_line_id']} ngày {top['booking_date']} số tiền {_format_vnd(top['amount_vnd'])} (độ tin cậy {top['confidence_pct']}%)."
            elif rec["root_cause_code"] == "ORDER_MAPPING_ERROR" and detail["mapping_issue"]:
                mi = detail["mapping_issue"]
                extra = f" Chứng từ cổng {mi['payment_id']} mang mã tham chiếu {mi['provider_order_ref']} thực chất thuộc đơn {mi['true_order_id']}, bị OMS gắn nhầm vào {mi['oms_order_id']}."
            elif rec["assumed_card_rail"]:
                extra = " Lưu ý: phí thẻ không khớp hai biểu mẫu nên hệ thống tạm tính theo biểu thẻ nội địa (cần vận hành xác nhận lại)."

            approval_note = (
                " Bắt buộc duyệt 2 cấp độc lập (Maker-Checker) do vượt ngưỡng 1.000.000đ, liên quan tiền khách hàng (P0) hoặc điều chỉnh sổ kế toán."
                if rec["requires_two_approvers"]
                else " Cần 1 cấp phụ trách xác nhận trước khi thực hiện."
            )
            explanation_vi = (
                f"Đơn {order_id} ({rec['merchant_name']} · {rec['provider_code']}) thuộc nhóm lỗi \"{rec['root_cause_name_vi']}\" (mức {rec['priority']}): "
                f"tiền đúng hợp đồng là {_format_vnd(rec['contractual_net_vnd'])}, thực nhận {_format_vnd(rec['actual_received_vnd'])}, hiện {gap_desc}. "
                f"{rec['root_cause_definition_vi']}{extra}{approval_note} "
                f"Mã chứng từ đã kiểm chứng: {cited_str}."
            )
            recommended_action_vi = f"[{rec['default_owner_vi']}] {rec['default_action_vi']}"

        return {
            "order_id": order_id,
            "merchant_id": merchant_id,
            "actor": actor,
            "abstained": abstained,
            "pii_masked": True,
            "readonly_tools_used": len(tool_trace),
            "root_cause_code": rec["root_cause_code"],
            "root_cause_name_vi": rec["root_cause_name_vi"],
            "priority": rec["priority"],
            "default_owner": rec["default_owner"],
            "default_owner_vi": rec["default_owner_vi"],
            "contractual_net_vnd": rec["contractual_net_vnd"],
            "actual_received_vnd": rec["actual_received_vnd"],
            "open_exposure_vnd": rec["open_exposure_vnd"],
            "requires_two_approvers": rec["requires_two_approvers"],
            "cited_evidence_ids": rec["evidence_ids"],
            "explanation_vi": explanation_vi,
            "recommended_action_vi": recommended_action_vi,
            "tool_trace": tool_trace,
            "transfer_candidates": rec["transfer_candidates"],
            "rule_version": "btc-v2.0-int-vnd",
        }


@lru_cache(maxsize=1)
def get_official_engine() -> OfficialDatasetEngine:
    """Singleton cached reconciliation engine over the 2,400-order official dataset."""
    return OfficialDatasetEngine()
