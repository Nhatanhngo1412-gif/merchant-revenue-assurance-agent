"""API v1 Pydantic response schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "revguard-api"
    version: str
    database_backend: str
    readonly_tools_count: int = 8
    write_tools_count: int = 0
    readonly_tools: list[str]
    prompt_version: str
    rule_engine_version: str


class AgentSpecResponse(BaseModel):
    prompt_version: str
    rule_engine_version: str
    readonly_tools_count: int
    write_tools_count: int
    model_parameters: dict[str, Any]
    system_prompt_investigation: str
    system_prompt_advisory: str
    system_prompt_owner_qa: str
    tools: list[dict[str, Any]]
    guardrails: list[dict[str, str]]


class TestLLMConnectionResponse(BaseModel):
    ok: bool
    endpoint: str
    requested_model: str
    responded_model: str
    latency_ms: int
    tool_calling_supported: bool
    called_tools: list[str] = Field(default_factory=list)
    assistant_preview: str = ""
    usage: dict[str, Any] = Field(default_factory=dict)
    prompt_version: str


class ApprovalsListResponse(BaseModel):
    merchant_id: str
    count: int
    approvals: list[dict[str, Any]]


class ApprovalSingleResponse(BaseModel):
    approval: dict[str, Any]


class ConsentListResponse(BaseModel):
    merchant_id: str
    consents: list[dict[str, Any]]


class AuditEventsResponse(BaseModel):
    merchant_id: str
    count: int
    events: list[dict[str, Any]]


class IngestBatchResponse(BaseModel):
    batch_id: str
    merchant_id: str
    filename: str
    ingested_count: int
    exception_count: int
    clean_or_wait_count: int
    total_exposure_vnd: int
    orders: list[dict[str, Any]]
