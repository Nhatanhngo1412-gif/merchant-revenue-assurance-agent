"""Repository base class enforcing row-level tenant isolation and schema DDL."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from uuid import uuid4

from app.core.client import DatabaseClient
from app.core.exceptions import TenantIsolationError
from app.models.base import ActorContext
from app.services.contract_math import sanitize_pii

SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS merchants (
        merchant_id TEXT PRIMARY KEY,
        merchant_name TEXT NOT NULL,
        legal_name TEXT NOT NULL,
        industry_name TEXT NOT NULL,
        business_type TEXT NOT NULL,
        business_type_vi TEXT NOT NULL,
        city TEXT NOT NULL,
        district TEXT NOT NULL,
        bank_name TEXT NOT NULL,
        account_masked TEXT NOT NULL,
        vat_registered INTEGER NOT NULL DEFAULT 0,
        size_band TEXT NOT NULL DEFAULT 'small',
        channels_json TEXT NOT NULL,
        summary_json TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS reconciled_orders (
        order_id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        priority TEXT NOT NULL,
        priority_rank INTEGER NOT NULL,
        is_exception INTEGER NOT NULL,
        root_cause_code TEXT NOT NULL,
        root_cause_name_vi TEXT NOT NULL,
        channel_code TEXT NOT NULL,
        channel_group TEXT NOT NULL,
        channel_group_vi TEXT NOT NULL,
        method_code TEXT NOT NULL,
        provider_code TEXT NOT NULL,
        channel_order_ref TEXT NOT NULL,
        order_time TEXT NOT NULL,
        gmv_vnd BIGINT NOT NULL,
        customer_payable_vnd BIGINT NOT NULL,
        contractual_net_vnd BIGINT NOT NULL,
        actual_received_vnd BIGINT NOT NULL,
        open_exposure_vnd BIGINT NOT NULL,
        expected_payout_date TEXT,
        grace_limit_date TEXT,
        overdue_days INTEGER NOT NULL DEFAULT 0,
        aging_bucket TEXT NOT NULL DEFAULT 'clean',
        requires_two_approvers INTEGER NOT NULL DEFAULT 0,
        contract_id TEXT,
        summary_json TEXT NOT NULL,
        detail_json TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_orders_merchant_prio ON reconciled_orders (merchant_id, is_exception DESC, priority_rank ASC)",
    "CREATE INDEX IF NOT EXISTS idx_orders_merchant_rc ON reconciled_orders (merchant_id, root_cause_code)",
    """
    CREATE TABLE IF NOT EXISTS benchmarks_meta (
        meta_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS approvals (
        approval_id TEXT PRIMARY KEY,
        proposal_id TEXT NOT NULL,
        merchant_id TEXT NOT NULL,
        order_id TEXT NOT NULL,
        required_approvers INTEGER NOT NULL DEFAULT 1,
        approver_1 TEXT,
        approver_1_at TEXT,
        approver_2 TEXT,
        approver_2_at TEXT,
        status TEXT NOT NULL,
        closure_proof_ref TEXT,
        reject_reason TEXT,
        proposal_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_approvals_merchant ON approvals (merchant_id, created_at DESC)",
    """
    CREATE TABLE IF NOT EXISTS consents (
        merchant_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        granted INTEGER NOT NULL DEFAULT 0,
        granted_by TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        revoked_at TEXT,
        PRIMARY KEY (merchant_id, scope)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS audit_log (
        event_id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        order_id TEXT,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        rule_version TEXT,
        source_record_ids_json TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_audit_merchant_time ON audit_log (merchant_id, created_at DESC)",
    """
    CREATE TABLE IF NOT EXISTS ingested_batches (
        batch_id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        filename TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        total_exposure_vnd BIGINT NOT NULL,
        orders_json TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
)


class BaseRepository:
    """Base repository enforcing strict row-level tenant isolation and immutable violation logging."""

    def __init__(self, db: DatabaseClient) -> None:
        self.db = db

    async def ensure_schema(self) -> None:
        await self.db.execute_script(SCHEMA_STATEMENTS)

    async def enforce_tenant_scope(self, actor: ActorContext, target_merchant_id: str) -> None:
        """Verify actor is authorized to read/write `target_merchant_id`, logging 403 violations."""
        if actor.is_global_viewer:
            return
        if actor.scoped_merchant_id != target_merchant_id:
            await self._log_security_violation(
                target_merchant_id=target_merchant_id,
                actor=actor,
            )
            raise TenantIsolationError(
                f"Chặn truy cập chéo cửa hàng (BR-08): tài khoản thuộc '{actor.scoped_merchant_id}' "
                f"không được phép truy cập dữ liệu của '{target_merchant_id}'.",
                details={
                    "actor_merchant_id": actor.scoped_merchant_id,
                    "target_merchant_id": target_merchant_id,
                    "role": actor.role.value,
                },
            )

    async def _log_security_violation(self, *, target_merchant_id: str, actor: ActorContext) -> None:
        now = datetime.now(UTC).isoformat()
        payload = sanitize_pii(
            {
                "actor_role": actor.role.value,
                "actor_merchant_id": actor.scoped_merchant_id,
                "attempted_merchant_id": target_merchant_id,
            }
        )
        await self.db.execute(
            "INSERT INTO audit_log (event_id, merchant_id, order_id, actor, action, rule_version, "
            "source_record_ids_json, payload_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (
                f"EVT-{uuid4().hex[:12].upper()}",
                actor.scoped_merchant_id,
                None,
                actor.actor_name,
                "cross_tenant_access_blocked",
                "rbac-v2.0",
                json.dumps([target_merchant_id]),
                json.dumps(payload, ensure_ascii=False),
                now,
            ),
        )
