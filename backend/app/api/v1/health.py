"""Health check endpoint verifying DB adapter and read-only AI tool allowlist."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.v1.schemas.res.responses import HealthResponse
from app.config.settings import AppSettings, get_settings
from app.core.client import DatabaseClient
from app.dependencies import get_db_client
from app.services.prompt_registry import (
    PROMPT_VERSION,
    READONLY_TOOL_NAMES,
    RULE_ENGINE_VERSION,
)

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
async def get_health(
    settings: AppSettings = Depends(get_settings),
    db: DatabaseClient = Depends(get_db_client),
) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="revguard-api",
        version=settings.app_version,
        database_backend=db.backend,
        readonly_tools_count=len(READONLY_TOOL_NAMES),
        write_tools_count=0,
        readonly_tools=sorted(READONLY_TOOL_NAMES),
        prompt_version=PROMPT_VERSION,
        rule_engine_version=RULE_ENGINE_VERSION,
    )
