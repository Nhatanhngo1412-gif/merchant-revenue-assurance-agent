"""FastAPI Dependency Injection container for DB, RBAC Actor, Custom LLM Config, and Services."""

from __future__ import annotations

from urllib.parse import unquote

from fastapi import Depends, Header, Request

from app.config.settings import AppSettings, get_settings
from app.core.client import DatabaseClient, LLMRuntimeConfig
from app.core.exceptions import RolePermissionError
from app.models.base import ROLE_BY_KEY, ActorContext, UserRole
from app.services.agent_service import AgentService
from app.services.approval_service import ApprovalService
from app.services.dataset_compiler import ensure_database_seeded
from app.services.governance_service import GovernanceService
from app.services.ingest_service import IngestService
from app.services.workspace_service import WorkspaceService


async def get_db_client(
    request: Request,
    settings: AppSettings = Depends(get_settings),
) -> DatabaseClient:
    """Resolve active DatabaseClient (Cloudflare D1 binding, app.state override, or local/Postgres)."""
    cf_env = request.scope.get("env") or getattr(request.app.state, "cf_env", None)
    if cf_env is not None and getattr(cf_env, "DB", None) is not None:
        return DatabaseClient.from_runtime(settings, cf_env=cf_env)

    existing: DatabaseClient | None = getattr(request.app.state, "db_client", None)
    if existing is None:
        existing = DatabaseClient.from_runtime(settings)
        request.app.state.db_client = existing

    if existing.backend != "d1" and not getattr(request.app.state, "db_seeded", False):
        await ensure_database_seeded(existing, settings.resolved_dataset_dir())
        request.app.state.db_seeded = True
    return existing


def get_actor_context(
    x_revguard_role: str = Header(default=UserRole.MERCHANT_ACCOUNTANT.value),
    x_revguard_merchant: str | None = Header(default=None),
    x_revguard_actor: str | None = Header(default=None),
) -> ActorContext:
    """Resolve and validate RBAC persona and tenant scope from HTTP headers."""
    role_clean = (x_revguard_role or UserRole.MERCHANT_ACCOUNTANT.value).strip().lower()
    if role_clean not in ROLE_BY_KEY:
        raise RolePermissionError(f"Vai trò RBAC không hợp lệ: '{role_clean}'.")

    role_meta = ROLE_BY_KEY[role_clean]
    actor_name = (
        unquote(x_revguard_actor).strip()
        if x_revguard_actor and unquote(x_revguard_actor).strip()
        else role_meta["actor_name"]
    )
    scoped_mid = (
        x_revguard_merchant.strip().upper()
        if x_revguard_merchant and x_revguard_merchant.strip()
        else role_meta["default_merchant_id"]
    )
    return ActorContext(
        role=UserRole(role_clean),
        actor_name=actor_name,
        scoped_merchant_id=scoped_mid,
    )


def get_llm_runtime_config(
    settings: AppSettings = Depends(get_settings),
    x_revguard_llm_base_url: str | None = Header(default=None),
    x_revguard_llm_key: str | None = Header(default=None),
    x_revguard_llm_model: str | None = Header(default=None),
    x_revguard_llm_temperature: float | None = Header(default=None),
    x_revguard_llm_max_rounds: int | None = Header(default=None),
    x_revguard_llm_mode: str | None = Header(default=None),
) -> LLMRuntimeConfig:
    """Resolve effective LLM API configuration (Custom API Settings tab override > server .env)."""
    if (x_revguard_llm_mode or "").strip().lower() == "offline":
        return LLMRuntimeConfig(
            base_url=settings.llm_base_url,
            api_key="",
            model="deterministic-engine-v2",
            temperature=0.0,
            source="offline_forced",
        )

    has_custom_key = bool(x_revguard_llm_key and x_revguard_llm_key.strip())
    custom_base = (x_revguard_llm_base_url or "").strip()
    effective_base = custom_base or settings.llm_base_url
    return LLMRuntimeConfig(
        base_url=effective_base,
        api_key=(
            x_revguard_llm_key.strip()
            if has_custom_key
            else ("" if custom_base and custom_base != settings.llm_base_url else settings.llm_api_key)
        ),
        model=(x_revguard_llm_model or "").strip() or settings.llm_model,
        temperature=(
            x_revguard_llm_temperature
            if x_revguard_llm_temperature is not None
            else settings.llm_temperature
        ),
        top_p=settings.llm_top_p,
        max_tokens=settings.llm_max_tokens,
        max_tool_rounds=(
            x_revguard_llm_max_rounds
            if x_revguard_llm_max_rounds is not None
            else settings.llm_max_tool_rounds
        ),
        timeout_seconds=settings.llm_timeout_seconds,
        source="custom_ui" if (has_custom_key or custom_base) else "server_env",
    )


def get_workspace_service(db: DatabaseClient = Depends(get_db_client)) -> WorkspaceService:
    return WorkspaceService(db)


def get_agent_service(db: DatabaseClient = Depends(get_db_client)) -> AgentService:
    return AgentService(db)


def get_approval_service(db: DatabaseClient = Depends(get_db_client)) -> ApprovalService:
    return ApprovalService(db)


def get_governance_service(db: DatabaseClient = Depends(get_db_client)) -> GovernanceService:
    return GovernanceService(db)


def get_ingest_service(db: DatabaseClient = Depends(get_db_client)) -> IngestService:
    return IngestService(db)
