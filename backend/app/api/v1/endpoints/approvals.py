"""Maker-Checker 2-Level Approvals API endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.v1.schemas.req.requests import (
    CloseApprovalRequest,
    CreateApprovalRequest,
    DecideApprovalRequest,
)
from app.api.v1.schemas.res.responses import ApprovalSingleResponse, ApprovalsListResponse
from app.dependencies import get_actor_context, get_approval_service
from app.models.base import ActorContext
from app.services.approval_service import ApprovalService

router = APIRouter(tags=["Maker-Checker Approvals"])


@router.get("/merchants/{merchant_id}/approvals", response_model=ApprovalsListResponse)
async def list_approvals(
    merchant_id: str,
    actor: ActorContext = Depends(get_actor_context),
    service: ApprovalService = Depends(get_approval_service),
) -> dict[str, Any]:
    items = await service.list_approvals(actor=actor, merchant_id=merchant_id)
    return {"merchant_id": merchant_id, "count": len(items), "approvals": items}


@router.post("/merchants/{merchant_id}/approvals", response_model=ApprovalSingleResponse)
async def create_approval(
    merchant_id: str,
    body: CreateApprovalRequest,
    actor: ActorContext = Depends(get_actor_context),
    service: ApprovalService = Depends(get_approval_service),
) -> dict[str, Any]:
    record = await service.create_proposal(
        actor=actor,
        merchant_id=merchant_id,
        order_id=body.order_id,
        rationale_override=body.rationale,
    )
    return {"approval": record}


@router.post(
    "/merchants/{merchant_id}/approvals/{approval_id}/decide",
    response_model=ApprovalSingleResponse,
)
async def decide_approval(
    merchant_id: str,
    approval_id: str,
    body: DecideApprovalRequest,
    actor: ActorContext = Depends(get_actor_context),
    service: ApprovalService = Depends(get_approval_service),
) -> dict[str, Any]:
    record = await service.decide(
        actor=actor,
        merchant_id=merchant_id,
        approval_id=approval_id,
        decision=body.decision,
        note=body.note,
        approver_name=body.approver_name,
    )
    return {"approval": record}


@router.post(
    "/merchants/{merchant_id}/approvals/{approval_id}/close",
    response_model=ApprovalSingleResponse,
)
async def close_approval(
    merchant_id: str,
    approval_id: str,
    body: CloseApprovalRequest,
    actor: ActorContext = Depends(get_actor_context),
    service: ApprovalService = Depends(get_approval_service),
) -> dict[str, Any]:
    record = await service.close(
        actor=actor,
        merchant_id=merchant_id,
        approval_id=approval_id,
        proof_ref=body.proof_ref,
    )
    return {"approval": record}
