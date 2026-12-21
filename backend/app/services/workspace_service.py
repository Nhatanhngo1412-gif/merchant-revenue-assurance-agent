"""Workspace, Order Evidence Pack, Benchmark, and VPBank RM Portfolio service."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.exceptions import ResourceNotFoundError, RolePermissionError, TenantIsolationError
from app.models.base import GOLDEN_SANDBOX_ORDERS, PRIORITY_RANK, ActorContext, ConsentScope
from app.services.base_service import BaseService
from app.services.prompt_registry import PROMPT_VERSION, RULE_ENGINE_VERSION


class WorkspaceService(BaseService):
    """Provides tenant-isolated Merchant Reconciliation Ledger, Order Detail, Evidence Pack, and RM Portfolio."""

    async def get_merchant_workspace(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        only_exceptions: bool = False,
        priority: str | None = None,
        root_cause: str | None = None,
        channel_group: str | None = None,
        query: str | None = None,
    ) -> dict[str, Any]:
        await self.merchants.enforce_tenant_scope(actor, merchant_id)

        summary = await self.merchants.get_merchant_summary(merchant_id)
        if summary is None:
            raise ResourceNotFoundError(f"Không tìm thấy cửa hàng '{merchant_id}'.")

        all_orders = await self.reconciliation.list_merchant_orders(merchant_id)

        aging = {
            "0-7d": {"count": 0, "exposure_vnd": 0},
            "8-30d": {"count": 0, "exposure_vnd": 0},
            "31-60d": {"count": 0, "exposure_vnd": 0},
            "60d+": {"count": 0, "exposure_vnd": 0},
        }
        rc_map: dict[str, dict[str, Any]] = {}
        for o in all_orders:
            if o["is_exception"]:
                bucket = o.get("aging_bucket", "0-7d")
                if bucket in aging:
                    aging[bucket]["count"] += 1
                    aging[bucket]["exposure_vnd"] += abs(int(o["open_exposure_vnd"]))
                rc = o["root_cause_code"]
                entry = rc_map.setdefault(
                    rc,
                    {
                        "code": rc,
                        "name_vi": o["root_cause_name_vi"],
                        "priority": o["priority"],
                        "count": 0,
                        "exposure_vnd": 0,
                    },
                )
                entry["count"] += 1
                entry["exposure_vnd"] += abs(int(o["open_exposure_vnd"]))

        filtered = list(all_orders)
        if only_exceptions:
            filtered = [o for o in filtered if o["is_exception"]]
        if priority:
            p_up = priority.strip().upper()
            filtered = [o for o in filtered if o["priority"] == p_up]
        if root_cause:
            rc_up = root_cause.strip().upper()
            filtered = [o for o in filtered if o["root_cause_code"] == rc_up]
        if channel_group:
            cg = channel_group.strip().lower()
            filtered = [o for o in filtered if o["channel_group"] == cg]
        if query and query.strip():
            ql = query.strip().lower()
            filtered = [
                o
                for o in filtered
                if ql in o["order_id"].lower()
                or ql in o["channel_order_ref"].lower()
                or ql in o["provider_code"].lower()
                or ql in o["root_cause_code"].lower()
                or ql in o["root_cause_name_vi"].lower()
            ]

        consents = await self.consents.list_for_merchant(merchant_id)
        lending_granted = await self.consents.is_granted(
            merchant_id, ConsentScope.SME_LENDING_VERIFIED_REVENUE
        )
        vpbank_fit_granted = await self.consents.is_granted(
            merchant_id, ConsentScope.VPBANK_PRODUCT_FIT
        )
        approvals = await self.approvals.list_for_merchant(merchant_id)
        pending_cnt = sum(1 for a in approvals if a["status"] in ("PENDING", "AWAITING_SECOND_APPROVER"))

        # Recalculate dynamic order counts if user ingested extra orders
        total_orders = len(all_orders)
        exc_orders = [o for o in all_orders if o["is_exception"]]
        matched_orders = total_orders - len(exc_orders)
        exposure_abs = sum(abs(int(o["open_exposure_vnd"])) for o in exc_orders)
        expected_net = sum(int(o["contractual_net_vnd"]) for o in all_orders)
        actual_rec = sum(int(o["actual_received_vnd"]) for o in all_orders)
        gmv_total = sum(int(o["gmv_vnd"]) for o in all_orders)
        deductions_total = sum(int(o.get("deductions_vnd") or 0) for o in all_orders)
        eff_fee_pct = (
            str(
                (Decimal(deductions_total * 100) / Decimal(gmv_total)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            )
            if gmv_total > 0
            else str(summary.get("effective_fee_pct") or "0.00")
        )
        settled_list = [int(o["settled_days"]) for o in all_orders if o.get("settled_days") is not None]
        avg_settle_days = (
            round(sum(settled_list) / len(settled_list), 1)
            if settled_list
            else summary.get("avg_settlement_days")
        )
        chargeback_urgent = sum(1 for o in all_orders if o["root_cause_code"] == "CHARGEBACK")
        match_pct = f"{(matched_orders * 100) / total_orders:.2f}" if total_orders else "100.00"

        return {
            "as_of_date": "2026-12-02",
            "golden_orders": GOLDEN_SANDBOX_ORDERS,
            "merchant": {
                "merchant_id": summary["merchant_id"],
                "merchant_name": summary["merchant_name"],
                "legal_name": summary["legal_name"],
                "industry_name": summary["industry_name"],
                "business_type_vi": summary["business_type_vi"],
                "city": summary["city"],
                "district": summary["district"],
                "bank_name": summary["bank_name"],
                "account_masked": summary["account_masked"],
                "vat_registered": summary["vat_registered"],
                "channels_raw": summary["channels_raw"],
            },
            "kpis": {
                "total_orders": total_orders,
                "matched_orders": matched_orders,
                "exception_orders": len(exc_orders),
                "match_rate_pct": match_pct,
                "gmv_vnd": gmv_total,
                "expected_net_vnd": expected_net,
                "actual_received_vnd": actual_rec,
                "open_exposure_abs_vnd": exposure_abs,
                "open_exposure_signed_vnd": sum(int(o["open_exposure_vnd"]) for o in exc_orders),
                "total_deductions_vnd": deductions_total,
                "effective_fee_pct": eff_fee_pct,
                "avg_settlement_days": avg_settle_days,
                "chargeback_urgent_count": chargeback_urgent,
                "p0_count": sum(1 for o in exc_orders if o["priority"] == "P0"),
                "p1_count": sum(1 for o in exc_orders if o["priority"] == "P1"),
                "pending_approvals": pending_cnt,
                "aml_alert_count": summary["aml_alert_count"],
                "period_adjustments_vnd": summary["period_adjustments_vnd"],
            },
            "sme_lending": {
                "locked": not lending_granted,
                "verified_revenue_vnd": max(0, expected_net - exposure_abs) if lending_granted else None,
            },
            "vpbank_fit_consented": vpbank_fit_granted,
            "channels_6": summary["channels_6"],
            "aging": aging,
            "root_cause_breakdown": sorted(
                rc_map.values(),
                key=lambda x: (PRIORITY_RANK.get(x["priority"], 4), -x["exposure_vnd"]),
            ),
            "fraud_flags": summary["fraud_flags"],
            "vpbank_fit": summary["vpbank_fit"],
            "non_sales_lines": summary["non_sales_lines"],
            "period_adjustments": summary.get("period_adjustments", []),
            "consents": consents,
            "approvals_count": len(approvals),
            "orders": filtered,
        }

    async def get_order_detail(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        order_id: str,
    ) -> dict[str, Any]:
        await self.reconciliation.enforce_tenant_scope(actor, merchant_id)

        global_row = await self.reconciliation.get_order_global(order_id)
        if global_row is None:
            raise ResourceNotFoundError(f"Không tìm thấy đơn hàng '{order_id}'.")
        if global_row["merchant_id"] != merchant_id:
            await self.reconciliation._log_security_violation(
                target_merchant_id=global_row["merchant_id"], actor=actor
            )
            raise TenantIsolationError(
                f"Chặn truy cập chéo (BR-08): đơn '{order_id}' không thuộc cửa hàng '{merchant_id}'."
            )

        detail = json.loads(global_row["detail_json"])
        approvals = [
            a for a in await self.approvals.list_for_merchant(merchant_id) if a["order_id"] == order_id
        ]
        detail["existing_approvals"] = approvals
        return detail

    async def export_evidence_pack(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        order_id: str,
    ) -> dict[str, Any]:
        detail = await self.get_order_detail(actor=actor, merchant_id=merchant_id, order_id=order_id)
        rec = detail["summary"]
        audit_trail = await self.audit.list_events(merchant_id, order_id=order_id, limit=30)

        canonical_body = {
            "pack_version": "revguard-evidence-v2.0",
            "generated_at": datetime.now(UTC).isoformat(),
            "generated_by": actor.actor_name,
            "rule_engine_version": RULE_ENGINE_VERSION,
            "prompt_version": PROMPT_VERSION,
            "pii_compliance": "Decree 13/2023/ND-CP Masked",
            "merchant_id": merchant_id,
            "order_id": order_id,
            "verdict_summary": rec,
            "money_timeline": detail["money_timeline"],
            "contract": detail["contract"],
            "payments": detail["payments"],
            "settlements": detail["settlements"],
            "bank_lines": detail["bank_lines"],
            "cod_shipment": detail["cod_shipment"],
            "ar_subledger": detail["ar_subledger"],
            "existing_approvals": detail["existing_approvals"],
            "audit_trail": audit_trail,
        }
        digest = hashlib.sha256(
            json.dumps(canonical_body, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
        ).hexdigest()
        canonical_body["integrity_sha256"] = digest

        await self.audit.append_event(
            merchant_id=merchant_id,
            order_id=order_id,
            actor=actor.actor_name,
            action="evidence_pack_exported",
            rule_version=RULE_ENGINE_VERSION,
            source_record_ids=rec.get("evidence_ids") or [order_id],
            payload={"integrity_sha256": digest},
        )
        return canonical_body

    async def export_merchant_reconciliation_csv(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        only_exceptions: bool = False,
    ) -> str:
        """Export PII-safe merchant reconciliation ledger as UTF-8 BOM CSV."""
        await self.merchants.enforce_tenant_scope(actor, merchant_id)
        orders = await self.reconciliation.list_merchant_orders(merchant_id)
        if only_exceptions:
            orders = [o for o in orders if o["is_exception"]]

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "order_id",
                "merchant_id",
                "channel_group",
                "provider_code",
                "order_time",
                "expected_payout_date",
                "overdue_days",
                "priority",
                "root_cause_code",
                "root_cause_name_vi",
                "customer_payable_vnd",
                "contractual_net_vnd",
                "actual_received_vnd",
                "open_exposure_vnd",
                "deductions_vnd",
                "requires_two_approvers",
            ]
        )
        for o in orders:
            writer.writerow(
                [
                    o["order_id"],
                    o["merchant_id"],
                    o["channel_group_vi"],
                    o["provider_code"],
                    o["order_time"],
                    o.get("expected_payout_date") or "",
                    o.get("overdue_days", 0),
                    o["priority"],
                    o["root_cause_code"],
                    o["root_cause_name_vi"],
                    o["customer_payable_vnd"],
                    o["contractual_net_vnd"],
                    o["actual_received_vnd"],
                    o["open_exposure_vnd"],
                    o.get("deductions_vnd", 0),
                    "YES" if o["requires_two_approvers"] else "NO",
                ]
            )
        return "\ufeff" + buf.getvalue()

    async def get_portfolio_overview(self, *, actor: ActorContext) -> dict[str, Any]:
        if not actor.permissions.get("can_view_portfolio"):
            raise RolePermissionError(
                "Chỉ Chuyên viên QHKH VPBank (bank_rm) và Kiểm toán nội bộ (ops_auditor) mới được xem danh mục 40 cửa hàng."
            )

        summaries = await self.merchants.list_all_summaries()
        consented_mids = await self.consents.list_granted_lending_merchants()
        benchmarks = await self.reconciliation.get_benchmarks()

        merchants_view: list[dict[str, Any]] = []
        all_aml_lines: list[dict[str, Any]] = []
        total_gmv = 0
        total_leakage = 0
        total_orders = 0
        total_exceptions = 0

        for s in summaries:
            mid = s["merchant_id"]
            is_consented = mid in consented_mids
            total_gmv += int(s["gmv_vnd"])
            total_leakage += int(s["open_exposure_abs_vnd"])
            total_orders += int(s["total_orders"])
            total_exceptions += int(s["exception_orders"])

            for ns in s.get("non_sales_lines", []):
                if ns["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER"):
                    all_aml_lines.append(ns)

            merchants_view.append(
                {
                    "merchant_id": mid,
                    "merchant_name": s["merchant_name"],
                    "industry_name": s["industry_name"],
                    "business_type_vi": s["business_type_vi"],
                    "city": s["city"],
                    "bank_name": s["bank_name"],
                    "account_masked": s["account_masked"],
                    "total_orders": s["total_orders"],
                    "exception_orders": s["exception_orders"],
                    "match_rate_pct": s["match_rate_pct"],
                    "gmv_vnd": s["gmv_vnd"],
                    "open_exposure_abs_vnd": s["open_exposure_abs_vnd"],
                    "p0_count": s["p0_count"],
                    "p1_count": s["p1_count"],
                    "aml_alert_count": s["aml_alert_count"],
                    "sme_lending_locked": not is_consented,
                    "verified_revenue_vnd": s["verified_revenue_vnd"] if is_consented else None,
                    "top_vpbank_product": (
                        s["vpbank_fit"][0]["product"] if s.get("vpbank_fit") else "VPBank NEOBiz"
                    ),
                    "vpbank_fit": s.get("vpbank_fit", []),
                }
            )

        merchants_view.sort(key=lambda m: (-int(m["open_exposure_abs_vnd"]), m["merchant_id"]))
        return {
            "as_of_date": "2026-12-02",
            "totals": {
                "merchant_count": len(merchants_view),
                "total_orders": total_orders,
                "total_exceptions": total_exceptions,
                "total_gmv_vnd": total_gmv,
                "total_leakage_vnd": total_leakage,
                "consented_lending_count": len(consented_mids),
                "aml_alert_count": len(all_aml_lines),
            },
            "benchmarks": benchmarks,
            "merchants": merchants_view,
            "aml_alerts": all_aml_lines,
        }
