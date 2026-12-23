"""Scoped Consent Governance & Append-Only Audit Ledger service."""

from __future__ import annotations

from typing import Any

from app.core.exceptions import ResourceNotFoundError, RolePermissionError
from app.models.base import ActorContext, ConsentScope
from app.services.base_service import BaseService


class GovernanceService(BaseService):
    """Manages merchant-owner exclusive SME Lending Consent and append-only Audit events."""

    async def get_consents(self, *, actor: ActorContext, merchant_id: str) -> list[dict[str, Any]]:
        await self.consents.enforce_tenant_scope(actor, merchant_id)
        summary = await self.merchants.get_merchant_summary(merchant_id)
        if summary is None:
            raise ResourceNotFoundError(f"Không tìm thấy cửa hàng '{merchant_id}'.")
        return await self.consents.list_for_merchant(merchant_id)

    async def update_consent(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        scope: ConsentScope,
        granted: bool,
    ) -> dict[str, Any]:
        if not actor.permissions.get("can_toggle_consent"):
            await self.audit.append_event(
                merchant_id=merchant_id,
                actor=actor.actor_name,
                action="unauthorized_consent_toggle_blocked",
                rule_version="rbac-v2.0",
                source_record_ids=[merchant_id, scope.value],
                payload={
                    "scope": scope.value,
                    "actor_role": actor.role.value,
                    "attempted_granted": granted,
                },
            )
            raise RolePermissionError(
                "Chặn HTTP 403 (BR-09): Chỉ Chủ cửa hàng (merchant_owner) mới có quyền cấp hoặc thu hồi "
                "Consent chia sẻ doanh thu xác thực vay vốn SME."
            )

        await self.consents.enforce_tenant_scope(actor, merchant_id)
        summary = await self.merchants.get_merchant_summary(merchant_id)
        if summary is None:
            raise ResourceNotFoundError(f"Không tìm thấy cửa hàng '{merchant_id}'.")

        record = await self.consents.upsert(
            merchant_id=merchant_id,
            scope=scope,
            granted=granted,
            actor_name=actor.actor_name,
        )
        await self.audit.append_event(
            merchant_id=merchant_id,
            actor=actor.actor_name,
            action="consent_granted" if granted else "consent_revoked",
            rule_version="rbac-v2.0",
            source_record_ids=[merchant_id, scope.value],
            payload={"scope": scope.value, "granted": granted},
        )
        return record

    async def list_audit_events(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        order_id: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        await self.audit.enforce_tenant_scope(actor, merchant_id)
        return await self.audit.list_events(merchant_id, order_id=order_id, limit=limit)
