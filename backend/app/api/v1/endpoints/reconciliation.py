"""Reconciliation workspace, order evidence detail, evidence pack export, and RM portfolio routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse

from app.dependencies import get_actor_context, get_workspace_service
from app.models.base import ActorContext
from app.services.workspace_service import WorkspaceService

router = APIRouter(tags=["Reconciliation & Portfolio"])


@router.get("/merchants/{merchant_id}/workspace")
async def get_merchant_workspace(
    merchant_id: str,
    only_exceptions: bool = Query(default=False),
    priority: str | None = Query(default=None),
    root_cause: str | None = Query(default=None),
    channel_group: str | None = Query(default=None),
    q: str | None = Query(default=None),
    actor: ActorContext = Depends(get_actor_context),
    service: WorkspaceService = Depends(get_workspace_service),
) -> dict[str, Any]:
    return await service.get_merchant_workspace(
        actor=actor,
        merchant_id=merchant_id,
        only_exceptions=only_exceptions,
        priority=priority,
        root_cause=root_cause,
        channel_group=channel_group,
        query=q,
    )


@router.get("/merchants/{merchant_id}/orders/{order_id}")
async def get_order_detail(
    merchant_id: str,
    order_id: str,
    actor: ActorContext = Depends(get_actor_context),
    service: WorkspaceService = Depends(get_workspace_service),
) -> dict[str, Any]:
    return await service.get_order_detail(
        actor=actor,
        merchant_id=merchant_id,
        order_id=order_id,
    )


@router.get("/merchants/{merchant_id}/orders/{order_id}/evidence-pack")
async def export_evidence_pack(
    merchant_id: str,
    order_id: str,
    actor: ActorContext = Depends(get_actor_context),
    service: WorkspaceService = Depends(get_workspace_service),
) -> dict[str, Any]:
    return await service.export_evidence_pack(
        actor=actor,
        merchant_id=merchant_id,
        order_id=order_id,
    )


@router.get("/merchants/{merchant_id}/export.csv", response_class=PlainTextResponse)
async def export_merchant_csv(
    merchant_id: str,
    only_exceptions: bool = Query(default=False),
    actor: ActorContext = Depends(get_actor_context),
    service: WorkspaceService = Depends(get_workspace_service),
) -> PlainTextResponse:
    csv_body = await service.export_merchant_reconciliation_csv(
        actor=actor,
        merchant_id=merchant_id,
        only_exceptions=only_exceptions,
    )
    return PlainTextResponse(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="revguard_{merchant_id}_reconciliation.csv"'
        },
    )


@router.get("/portfolio/overview")
async def get_portfolio_overview(
    actor: ActorContext = Depends(get_actor_context),
    service: WorkspaceService = Depends(get_workspace_service),
) -> dict[str, Any]:
    return await service.get_portfolio_overview(actor=actor)
