"""Domain repositories for Merchants, Reconciled Orders, Approvals, Consents, Audit, and Ingest."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.models.base import ApprovalStatus, ConsentScope
from app.repositories.base_repository import BaseRepository
from app.services.contract_math import sanitize_pii


class MerchantRepository(BaseRepository):
    """Data access for the 40 official SME merchants."""

    async def count_merchants(self) -> int:
        row = await self.db.fetch_one("SELECT COUNT(*) AS cnt FROM merchants")
        return int(row["cnt"]) if row else 0

    async def list_directory(self) -> list[dict[str, Any]]:
        rows = await self.db.fetch_all(
            "SELECT merchant_id, merchant_name, legal_name, industry_name, business_type, "
            "business_type_vi, city, district, bank_name, account_masked, vat_registered, "
            "size_band, channels_json FROM merchants "
            "ORDER BY CASE merchant_id WHEN 'MCH-018' THEN 0 WHEN 'MCH-011' THEN 1 ELSE 2 END, "
            "merchant_id ASC"
        )
        out: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["channels"] = json.loads(item.pop("channels_json"))
            item["vat_registered"] = bool(item["vat_registered"])
            out.append(item)
        return out

    async def get_merchant_summary(self, merchant_id: str) -> dict[str, Any] | None:
        row = await self.db.fetch_one(
            "SELECT summary_json FROM merchants WHERE merchant_id = ?",
            (merchant_id,),
        )
        if row is None:
            return None
        return json.loads(row["summary_json"])

    async def list_all_summaries(self) -> list[dict[str, Any]]:
        rows = await self.db.fetch_all("SELECT summary_json FROM merchants ORDER BY merchant_id ASC")
        return [json.loads(r["summary_json"]) for r in rows]


class ReconciliationRepository(BaseRepository):
    """Tenant-scoped access to reconciled orders, 5-stage evidence details, and benchmarks."""

    async def list_merchant_orders(self, merchant_id: str) -> list[dict[str, Any]]:
        rows = await self.db.fetch_all(
            "SELECT summary_json FROM reconciled_orders WHERE merchant_id = ? "
            "ORDER BY is_exception DESC, priority_rank ASC, ABS(open_exposure_vnd) DESC, "
            "overdue_days DESC, order_id ASC",
            (merchant_id,),
        )
        return [json.loads(r["summary_json"]) for r in rows]

    async def get_order_global(self, order_id: str) -> dict[str, Any] | None:
        return await self.db.fetch_one(
            "SELECT order_id, merchant_id, summary_json, detail_json "
            "FROM reconciled_orders WHERE order_id = ?",
            (order_id,),
        )

    async def get_order_scoped(self, merchant_id: str, order_id: str) -> dict[str, Any] | None:
        return await self.db.fetch_one(
            "SELECT order_id, merchant_id, summary_json, detail_json "
            "FROM reconciled_orders WHERE merchant_id = ? AND order_id = ?",
            (merchant_id, order_id),
        )

    async def upsert_order(self, summary: dict[str, Any], detail: dict[str, Any]) -> None:
        from app.models.base import PRIORITY_RANK

        await self.db.execute(
            "INSERT INTO reconciled_orders ("
            "order_id, merchant_id, priority, priority_rank, is_exception, "
            "root_cause_code, root_cause_name_vi, channel_code, channel_group, channel_group_vi, "
            "method_code, provider_code, channel_order_ref, order_time, gmv_vnd, "
            "customer_payable_vnd, contractual_net_vnd, actual_received_vnd, open_exposure_vnd, "
            "expected_payout_date, grace_limit_date, overdue_days, aging_bucket, "
            "requires_two_approvers, contract_id, summary_json, detail_json"
            ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(order_id) DO UPDATE SET "
            "priority = excluded.priority, priority_rank = excluded.priority_rank, "
            "is_exception = excluded.is_exception, root_cause_code = excluded.root_cause_code, "
            "root_cause_name_vi = excluded.root_cause_name_vi, "
            "contractual_net_vnd = excluded.contractual_net_vnd, "
            "actual_received_vnd = excluded.actual_received_vnd, "
            "open_exposure_vnd = excluded.open_exposure_vnd, "
            "summary_json = excluded.summary_json, detail_json = excluded.detail_json",
            (
                summary["order_id"],
                summary["merchant_id"],
                summary["priority"],
                PRIORITY_RANK.get(summary["priority"], 4),
                1 if summary["is_exception"] else 0,
                summary["root_cause_code"],
                summary["root_cause_name_vi"],
                summary["channel_code"],
                summary["channel_group"],
                summary["channel_group_vi"],
                summary["method_code"],
                summary["provider_code"],
                summary["channel_order_ref"],
                summary["order_time"],
                int(summary["gmv_vnd"]),
                int(summary["customer_payable_vnd"]),
                int(summary["contractual_net_vnd"]),
                int(summary["actual_received_vnd"]),
                int(summary["open_exposure_vnd"]),
                summary.get("expected_payout_date"),
                summary.get("grace_limit_date"),
                int(summary.get("overdue_days", 0)),
                summary.get("aging_bucket", "clean"),
                1 if summary.get("requires_two_approvers") else 0,
                summary.get("contract_id"),
                json.dumps(summary, ensure_ascii=False),
                json.dumps(detail, ensure_ascii=False),
            ),
        )

    async def get_benchmarks(self) -> dict[str, Any]:
        row = await self.db.fetch_one(
            "SELECT payload_json FROM benchmarks_meta WHERE meta_key = ?",
            ("official_benchmark",),
        )
        return json.loads(row["payload_json"]) if row else {}


class ApprovalRepository(BaseRepository):
    """Data access for Maker-Checker 2-level approvals."""

    async def list_for_merchant(self, merchant_id: str) -> list[dict[str, Any]]:
        rows = await self.db.fetch_all(
            "SELECT * FROM approvals WHERE merchant_id = ? ORDER BY created_at DESC",
            (merchant_id,),
        )
        return [self._deserialize(r) for r in rows]

    async def get_by_id(self, approval_id: str) -> dict[str, Any] | None:
        row = await self.db.fetch_one(
            "SELECT * FROM approvals WHERE approval_id = ?",
            (approval_id,),
        )
        return self._deserialize(row) if row else None

    async def find_open_for_order(self, merchant_id: str, order_id: str) -> dict[str, Any] | None:
        row = await self.db.fetch_one(
            "SELECT * FROM approvals WHERE merchant_id = ? AND order_id = ? "
            "AND status IN ('PENDING', 'AWAITING_SECOND_APPROVER', 'APPROVED') "
            "ORDER BY created_at DESC LIMIT 1",
            (merchant_id, order_id),
        )
        return self._deserialize(row) if row else None

    async def insert(self, record: dict[str, Any]) -> dict[str, Any]:
        await self.db.execute(
            "INSERT INTO approvals (approval_id, proposal_id, merchant_id, order_id, "
            "required_approvers, approver_1, approver_1_at, approver_2, approver_2_at, "
            "status, closure_proof_ref, reject_reason, proposal_json, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                record["approval_id"],
                record["proposal_id"],
                record["merchant_id"],
                record["order_id"],
                int(record["required_approvers"]),
                record.get("approver_1"),
                record.get("approver_1_at"),
                record.get("approver_2"),
                record.get("approver_2_at"),
                record["status"],
                record.get("closure_proof_ref"),
                record.get("reject_reason"),
                json.dumps(record["proposal"], ensure_ascii=False),
                record["created_at"],
                record["updated_at"],
            ),
        )
        return record

    async def update_state(
        self,
        approval_id: str,
        *,
        status: ApprovalStatus,
        approver_1: str | None = None,
        approver_1_at: str | None = None,
        approver_2: str | None = None,
        approver_2_at: str | None = None,
        closure_proof_ref: str | None = None,
        reject_reason: str | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(UTC).isoformat()
        await self.db.execute(
            "UPDATE approvals SET status = ?, approver_1 = ?, approver_1_at = ?, "
            "approver_2 = ?, approver_2_at = ?, closure_proof_ref = ?, reject_reason = ?, "
            "updated_at = ? WHERE approval_id = ?",
            (
                status.value,
                approver_1,
                approver_1_at,
                approver_2,
                approver_2_at,
                closure_proof_ref,
                reject_reason,
                now,
                approval_id,
            ),
        )
        updated = await self.get_by_id(approval_id)
        assert updated is not None
        return updated

    @staticmethod
    def _deserialize(row: dict[str, Any]) -> dict[str, Any]:
        data = dict(row)
        data["proposal"] = json.loads(data.pop("proposal_json"))
        data["required_approvers"] = int(data["required_approvers"])
        return data


class ConsentRepository(BaseRepository):
    """Data access for scoped revocable merchant data-sharing consents."""

    async def list_for_merchant(self, merchant_id: str) -> list[dict[str, Any]]:
        rows = await self.db.fetch_all(
            "SELECT * FROM consents WHERE merchant_id = ? ORDER BY scope ASC",
            (merchant_id,),
        )
        return [
            {
                "merchant_id": r["merchant_id"],
                "scope": r["scope"],
                "granted": bool(r["granted"]) and r["revoked_at"] is None,
                "granted_by": r["granted_by"],
                "updated_at": r["updated_at"],
                "revoked_at": r["revoked_at"],
            }
            for r in rows
        ]

    async def is_granted(self, merchant_id: str, scope: ConsentScope) -> bool:
        row = await self.db.fetch_one(
            "SELECT granted, revoked_at FROM consents WHERE merchant_id = ? AND scope = ?",
            (merchant_id, scope.value),
        )
        if row is None:
            return False
        return bool(row["granted"]) and row["revoked_at"] is None

    async def list_granted_lending_merchants(self) -> set[str]:
        rows = await self.db.fetch_all(
            "SELECT merchant_id FROM consents WHERE scope = ? AND granted = 1 AND revoked_at IS NULL",
            (ConsentScope.SME_LENDING_VERIFIED_REVENUE.value,),
        )
        return {r["merchant_id"] for r in rows}

    async def upsert(
        self,
        *,
        merchant_id: str,
        scope: ConsentScope,
        granted: bool,
        actor_name: str,
    ) -> dict[str, Any]:
        now = datetime.now(UTC).isoformat()
        revoked_at = None if granted else now
        await self.db.execute(
            "INSERT INTO consents (merchant_id, scope, granted, granted_by, updated_at, revoked_at) "
            "VALUES (?,?,?,?,?,?) "
            "ON CONFLICT(merchant_id, scope) DO UPDATE SET "
            "granted = excluded.granted, granted_by = excluded.granted_by, "
            "updated_at = excluded.updated_at, revoked_at = excluded.revoked_at",
            (merchant_id, scope.value, 1 if granted else 0, actor_name, now, revoked_at),
        )
        return {
            "merchant_id": merchant_id,
            "scope": scope.value,
            "granted": granted,
            "granted_by": actor_name,
            "updated_at": now,
            "revoked_at": revoked_at,
        }


class AuditRepository(BaseRepository):
    """Append-only immutable audit ledger (INSERT only — zero update/delete methods)."""

    async def append_event(
        self,
        *,
        merchant_id: str,
        actor: str,
        action: str,
        order_id: str | None = None,
        rule_version: str = "btc-v2.1-int-vnd",
        source_record_ids: list[str] | None = None,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(UTC).isoformat()
        clean_payload = sanitize_pii(payload or {})
        event = {
            "event_id": f"EVT-{uuid4().hex[:12].upper()}",
            "merchant_id": merchant_id,
            "order_id": order_id,
            "actor": (actor or "system").strip() or "system",
            "action": action,
            "rule_version": rule_version,
            "source_record_ids": list(source_record_ids or []),
            "payload": clean_payload,
            "created_at": now,
        }
        await self.db.execute(
            "INSERT INTO audit_log (event_id, merchant_id, order_id, actor, action, rule_version, "
            "source_record_ids_json, payload_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (
                event["event_id"],
                event["merchant_id"],
                event["order_id"],
                event["actor"],
                event["action"],
                event["rule_version"],
                json.dumps(event["source_record_ids"], ensure_ascii=False),
                json.dumps(event["payload"], ensure_ascii=False, default=str),
                event["created_at"],
            ),
        )
        return event

    async def list_events(
        self,
        merchant_id: str,
        *,
        order_id: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        if order_id:
            rows = await self.db.fetch_all(
                "SELECT * FROM audit_log WHERE merchant_id = ? AND order_id = ? "
                "ORDER BY created_at DESC LIMIT ?",
                (merchant_id, order_id, limit),
            )
        else:
            rows = await self.db.fetch_all(
                "SELECT * FROM audit_log WHERE merchant_id = ? ORDER BY created_at DESC LIMIT ?",
                (merchant_id, limit),
            )
        return [
            {
                "event_id": r["event_id"],
                "merchant_id": r["merchant_id"],
                "order_id": r["order_id"],
                "actor": r["actor"],
                "action": r["action"],
                "rule_version": r["rule_version"],
                "source_record_ids": json.loads(r["source_record_ids_json"]),
                "payload": json.loads(r["payload_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
