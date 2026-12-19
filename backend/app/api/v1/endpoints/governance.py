"""SME Lending Consent, Immutable Audit Ledger, and Pure-Python CSV/XLSX Ingest endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import PlainTextResponse, Response

from app.api.v1.schemas.req.requests import UpdateConsentRequest
from app.api.v1.schemas.res.responses import (
    AuditEventsResponse,
    ConsentListResponse,
    IngestBatchResponse,
)
from app.dependencies import (
    get_actor_context,
    get_governance_service,
    get_ingest_service,
)
from app.models.base import ActorContext
from app.services.governance_service import GovernanceService
from app.services.ingest_service import IngestService

router = APIRouter(tags=["Governance, Audit & Batch Ingest"])


@router.get("/merchants/{merchant_id}/consents", response_model=ConsentListResponse)
async def list_consents(
    merchant_id: str,
    actor: ActorContext = Depends(get_actor_context),
    service: GovernanceService = Depends(get_governance_service),
) -> dict[str, Any]:
    consents = await service.get_consents(actor=actor, merchant_id=merchant_id)
    return {"merchant_id": merchant_id, "consents": consents}


@router.put("/merchants/{merchant_id}/consents")
async def update_consent(
    merchant_id: str,
    body: UpdateConsentRequest,
    actor: ActorContext = Depends(get_actor_context),
    service: GovernanceService = Depends(get_governance_service),
) -> dict[str, Any]:
    updated = await service.update_consent(
        actor=actor,
        merchant_id=merchant_id,
        scope=body.scope,
        granted=body.granted,
    )
    return {"consent": updated}


@router.get("/merchants/{merchant_id}/audit-events", response_model=AuditEventsResponse)
async def list_audit_events(
    merchant_id: str,
    order_id: str | None = Query(default=None),
    limit: int = Query(default=80, ge=1, le=300),
    actor: ActorContext = Depends(get_actor_context),
    service: GovernanceService = Depends(get_governance_service),
) -> dict[str, Any]:
    events = await service.list_audit_events(
        actor=actor,
        merchant_id=merchant_id,
        order_id=order_id,
        limit=limit,
    )
    return {"merchant_id": merchant_id, "count": len(events), "events": events}


@router.get("/ingest/sample.csv", response_class=PlainTextResponse)
async def download_sample_csv() -> PlainTextResponse:
    return PlainTextResponse(
        content=IngestService.SAMPLE_CSV,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="revguard_sample_orders.csv"'},
    )


@router.get("/ingest/sample.xlsx")
async def download_sample_xlsx() -> Response:
    return Response(
        content=IngestService.build_sample_xlsx_bytes(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="revguard_sample_orders_4_scenarios.xlsx"'},
    )


@router.post("/merchants/{merchant_id}/ingest", response_model=IngestBatchResponse)
async def ingest_orders_file(
    merchant_id: str,
    file: UploadFile = File(...),
    actor: ActorContext = Depends(get_actor_context),
    service: IngestService = Depends(get_ingest_service),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    return await service.ingest_file(
        actor=actor,
        merchant_id=merchant_id,
        filename=file.filename or "upload.csv",
        raw_bytes=raw_bytes,
    )


@router.post("/merchants/{merchant_id}/ingest-bundle")
async def ingest_btc_dataset_bundle(
    merchant_id: str,
    files: list[UploadFile] = File(...),
    actor: ActorContext = Depends(get_actor_context),
    service: IngestService = Depends(get_ingest_service),
) -> dict[str, Any]:
    uploaded: list[tuple[str, bytes]] = []
    for item in files:
        uploaded.append((item.filename or "unknown.csv", await item.read()))
    return await service.ingest_btc_bundle(
        actor=actor,
        merchant_id=merchant_id,
        uploaded_files=uploaded,
    )


@router.delete("/merchants/{merchant_id}/uploaded-orders")
async def clear_uploaded_trial_orders(
    merchant_id: str,
    actor: ActorContext = Depends(get_actor_context),
    service: IngestService = Depends(get_ingest_service),
) -> dict[str, Any]:
    return await service.clear_uploaded_orders(actor=actor, merchant_id=merchant_id)
