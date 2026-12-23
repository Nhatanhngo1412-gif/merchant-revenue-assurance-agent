"""Maker-Checker 2-level Approval workflow service with HTTP 409 self-approval blocking."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.exceptions import (
    DomainValidationError,
    MakerCheckerConflictError,
    ResourceNotFoundError,
    RolePermissionError,
)
from app.models.base import (
    MAKER_CHECKER_THRESHOLD_VND,
    ActorContext,
    ApprovalStatus,
    UserRole,
)
from app.services.base_service import BaseService
from app.services.prompt_registry import RULE_ENGINE_VERSION


class ApprovalService(BaseService):
    """Enforces 2-layer distinct human Maker-Checker approvals and proof-gated closure."""

    async def list_approvals(self, *, actor: ActorContext, merchant_id: str) -> list[dict[str, Any]]:
        await self.approvals.enforce_tenant_scope(actor, merchant_id)
        return await self.approvals.list_for_merchant(merchant_id)

    async def create_proposal(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        order_id: str,
        rationale_override: str | None = None,
    ) -> dict[str, Any]:
        await self.approvals.enforce_tenant_scope(actor, merchant_id)
        if not actor.permissions.get("can_propose"):
            raise RolePermissionError(
                "Vai trò hiện tại không được phép khởi tạo đề xuất xử lý tài chính cho cửa hàng."
            )

        row = await self.reconciliation.get_order_scoped(merchant_id, order_id)
        if row is None:
            raise ResourceNotFoundError(f"Không tìm thấy đơn '{order_id}' thuộc cửa hàng '{merchant_id}'.")

        rec = json.loads(row["summary_json"])
        if not rec["is_exception"] or rec["root_cause_code"] in ("IN_TRANSIT", "NONE"):
            raise DomainValidationError(
                f"Đơn '{order_id}' thuộc nhóm '{rec['root_cause_code']}' (NO ACTION / WAIT — 0 ₫ rủi ro mở), "
                "hệ thống chặn tạo khiếu nại giả theo BR-05."
            )

        existing = await self.approvals.find_open_for_order(merchant_id, order_id)
        if existing is not None:
            return existing

        amount_at_stake = abs(int(rec["open_exposure_vnd"]))
        must_two = bool(
            rec.get("requires_two_approvers")
            or amount_at_stake > MAKER_CHECKER_THRESHOLD_VND
            or rec["priority"] == "P0"
            or rec.get("is_book_change")
        )
        req_approvers = 2 if must_two else 1
        now = datetime.now(UTC).isoformat()

        proposal = {
            "proposal_id": f"PROP-{merchant_id}-{order_id}",
            "merchant_id": merchant_id,
            "order_id": order_id,
            "root_cause_code": rec["root_cause_code"],
            "root_cause_name_vi": rec["root_cause_name_vi"],
            "priority": rec["priority"],
            "amount_at_stake_vnd": amount_at_stake,
            "recommended_action": (rationale_override or "").strip() or rec["default_action_vi"],
            "required_approvers": req_approvers,
            "source_record_ids": rec.get("evidence_ids") or [order_id],
            "rule_version": RULE_ENGINE_VERSION,
        }
        record = {
            "approval_id": f"APR-{order_id}-{uuid4().hex[:6].upper()}",
            "proposal_id": proposal["proposal_id"],
            "merchant_id": merchant_id,
            "order_id": order_id,
            "required_approvers": req_approvers,
            "approver_1": None,
            "approver_1_at": None,
            "approver_2": None,
            "approver_2_at": None,
            "status": ApprovalStatus.PENDING.value,
            "closure_proof_ref": None,
            "reject_reason": None,
            "proposal": proposal,
            "created_at": now,
            "updated_at": now,
        }
        await self.approvals.insert(record)
        await self.audit.append_event(
            merchant_id=merchant_id,
            order_id=order_id,
            actor=actor.actor_name,
            action="approval_created",
            rule_version=RULE_ENGINE_VERSION,
            source_record_ids=proposal["source_record_ids"],
            payload={
                "approval_id": record["approval_id"],
                "required_approvers": req_approvers,
                "amount_at_stake_vnd": amount_at_stake,
                "priority": rec["priority"],
            },
        )
        return record

    async def decide(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        approval_id: str,
        decision: str,
        note: str = "",
        approver_name: str | None = None,
    ) -> dict[str, Any]:
        await self.approvals.enforce_tenant_scope(actor, merchant_id)
        if actor.role in (UserRole.BANK_RM, UserRole.OPS_AUDITOR):
            raise RolePermissionError(
                "Chuyên viên ngân hàng và Kiểm toán chỉ có quyền giám sát, không được duyệt chi/sửa sổ của cửa hàng."
            )

        current = await self.approvals.get_by_id(approval_id)
        if current is None or current["merchant_id"] != merchant_id:
            raise ResourceNotFoundError(f"Không tìm thấy hồ sơ phê duyệt '{approval_id}'.")

        status = ApprovalStatus(current["status"])
        if status in (ApprovalStatus.APPROVED, ApprovalStatus.REJECTED, ApprovalStatus.CLOSED):
            raise MakerCheckerConflictError(
                f"Hồ sơ '{approval_id}' đã ở trạng thái kết thúc '{status.value}', không thể duyệt lại."
            )

        signer = (approver_name or actor.actor_name).strip()
        if len(signer) < 2:
            raise DomainValidationError("Tên người phê duyệt phải có ít nhất 2 ký tự.")
        clean_note = (note or "").strip()
        now = datetime.now(UTC).isoformat()

        if decision == "reject":
            if not clean_note:
                raise DomainValidationError("Vui lòng nhập lý do từ chối đề xuất để lưu vết kiểm toán.")
            updated = await self.approvals.update_state(
                approval_id,
                status=ApprovalStatus.REJECTED,
                approver_1=current["approver_1"],
                approver_1_at=current["approver_1_at"],
                approver_2=current["approver_2"],
                approver_2_at=current["approver_2_at"],
                reject_reason=clean_note,
            )
            await self.audit.append_event(
                merchant_id=merchant_id,
                order_id=current["order_id"],
                actor=signer,
                action="approval_rejected",
                rule_version=RULE_ENGINE_VERSION,
                source_record_ids=current["proposal"].get("source_record_ids", []),
                payload={"approval_id": approval_id, "decision": "reject", "comment": clean_note},
            )
            return updated

        # Approve branch
        if status == ApprovalStatus.PENDING:
            # Maker-checker separation: for dual-control cases the Store Owner (L2 checker)
            # must not sign Step 1, otherwise they can never independently sign Step 2.
            if current["required_approvers"] >= 2 and actor.permissions.get("can_approve_l2"):
                raise MakerCheckerConflictError(
                    "Bước 1 (Người lập) phải do Kế toán cửa hàng ký; Chủ cửa hàng chỉ ký Bước 2 (Người duyệt cuối) "
                    "để bảo đảm nguyên tắc Maker-Checker độc lập (BR-03)."
                )
            next_status = (
                ApprovalStatus.AWAITING_SECOND_APPROVER
                if current["required_approvers"] >= 2
                else ApprovalStatus.APPROVED
            )
            updated = await self.approvals.update_state(
                approval_id,
                status=next_status,
                approver_1=signer,
                approver_1_at=now,
            )
            await self.audit.append_event(
                merchant_id=merchant_id,
                order_id=current["order_id"],
                actor=signer,
                action="approval_first_approved"
                if next_status == ApprovalStatus.AWAITING_SECOND_APPROVER
                else "approval_approved",
                rule_version=RULE_ENGINE_VERSION,
                source_record_ids=current["proposal"].get("source_record_ids", []),
                payload={
                    "approval_id": approval_id,
                    "step": 1,
                    "status": next_status.value,
                    "comment": clean_note,
                },
            )
            return updated

        # Step 2 (AWAITING_SECOND_APPROVER): enforce distinct human Maker-Checker (HTTP 409)
        first_signer = (current.get("approver_1") or "").strip()
        if first_signer.lower() == signer.lower():
            await self.audit.append_event(
                merchant_id=merchant_id,
                order_id=current["order_id"],
                actor=signer,
                action="maker_checker_self_approval_blocked",
                rule_version=RULE_ENGINE_VERSION,
                source_record_ids=[approval_id],
                payload={
                    "approval_id": approval_id,
                    "approver_1": first_signer,
                    "attempted_approver_2": signer,
                },
            )
            raise MakerCheckerConflictError(
                f"Vi phạm kiểm soát 2 cấp (Maker-Checker BR-03): '{signer}' đã duyệt Bước 1 nên KHÔNG ĐƯỢC tự duyệt Bước 2. "
                "Vui lòng chuyển sang tài khoản Chủ cửa hàng (Checker) độc lập."
            )

        if not actor.permissions.get("can_approve_l2"):
            # Recovery path: Step 1 was wrongly signed by a Checker (Store Owner), which would
            # deadlock Step 2 under BR-03. Let the Maker (Store Accountant) re-sign Step 1 while
            # the approval stays AWAITING_SECOND_APPROVER so an independent Owner can sign Step 2.
            if not actor.permissions.get("can_approve_l1"):
                raise MakerCheckerConflictError(
                    "Bước 2 (Checker) bắt buộc do Chủ cửa hàng phê duyệt độc lập."
                )
            updated = await self.approvals.update_state(
                approval_id,
                status=ApprovalStatus.AWAITING_SECOND_APPROVER,
                approver_1=signer,
                approver_1_at=now,
                approver_2=current["approver_2"],
                approver_2_at=current["approver_2_at"],
            )
            await self.audit.append_event(
                merchant_id=merchant_id,
                order_id=current["order_id"],
                actor=signer,
                action="approval_first_reassigned",
                rule_version=RULE_ENGINE_VERSION,
                source_record_ids=current["proposal"].get("source_record_ids", []),
                payload={
                    "approval_id": approval_id,
                    "step": 1,
                    "status": ApprovalStatus.AWAITING_SECOND_APPROVER.value,
                    "previous_approver_1": first_signer,
                    "comment": clean_note,
                },
            )
            return updated

        updated = await self.approvals.update_state(
            approval_id,
            status=ApprovalStatus.APPROVED,
            approver_1=current["approver_1"],
            approver_1_at=current["approver_1_at"],
            approver_2=signer,
            approver_2_at=now,
        )
        await self.audit.append_event(
            merchant_id=merchant_id,
            order_id=current["order_id"],
            actor=signer,
            action="approval_second_approved",
            rule_version=RULE_ENGINE_VERSION,
            source_record_ids=current["proposal"].get("source_record_ids", []),
            payload={
                "approval_id": approval_id,
                "step": 2,
                "approver_1": first_signer,
                "approver_2": signer,
                "comment": clean_note,
            },
        )
        return updated

    async def close(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        approval_id: str,
        proof_ref: str,
    ) -> dict[str, Any]:
        await self.approvals.enforce_tenant_scope(actor, merchant_id)
        if not actor.permissions.get("can_close_case"):
            raise RolePermissionError("Vai trò hiện tại không có quyền đóng hồ sơ đối soát.")

        clean_proof = (proof_ref or "").strip()
        if len(clean_proof) < 3:
            raise DomainValidationError(
                "Bắt buộc nhập mã chứng từ thực hiện (proof_ref tối thiểu 3 ký tự, ví dụ BNK-REF-9912) để đóng hồ sơ."
            )

        current = await self.approvals.get_by_id(approval_id)
        if current is None or current["merchant_id"] != merchant_id:
            raise ResourceNotFoundError(f"Không tìm thấy hồ sơ phê duyệt '{approval_id}'.")

        if current["status"] != ApprovalStatus.APPROVED.value:
            raise MakerCheckerConflictError(
                f"Chỉ được đóng hồ sơ khi đã hoàn tất phê duyệt (trạng thái hiện tại: {current['status']})."
            )

        updated = await self.approvals.update_state(
            approval_id,
            status=ApprovalStatus.CLOSED,
            approver_1=current["approver_1"],
            approver_1_at=current["approver_1_at"],
            approver_2=current["approver_2"],
            approver_2_at=current["approver_2_at"],
            closure_proof_ref=clean_proof,
        )
        await self.audit.append_event(
            merchant_id=merchant_id,
            order_id=current["order_id"],
            actor=actor.actor_name,
            action="approval_closed",
            rule_version=RULE_ENGINE_VERSION,
            source_record_ids=[approval_id, clean_proof],
            payload={"approval_id": approval_id, "closure_proof_ref": clean_proof},
        )
        return updated
