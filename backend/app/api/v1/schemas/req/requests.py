"""API v1 Pydantic request schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.models.base import ConsentScope


class InvestigateOrderRequest(BaseModel):
    question: str = Field(default="", max_length=600)
    create_proposal: bool = False
    custom_system_prompt: str | None = Field(default=None, max_length=8000)


class ChannelAdvisoryRequest(BaseModel):
    focus_question: str = Field(default="", max_length=500)


class OwnerChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=1500)


class OwnerQuestionRequest(BaseModel):
    question: str = Field(
        default="Sao tuần này tôi nhận ít tiền hơn?",
        min_length=1,
        max_length=1500,
    )
    history: list[OwnerChatTurn] = Field(default_factory=list, max_length=20)


class TestLLMConnectionRequest(BaseModel):
    base_url: str | None = None
    api_key: str | None = None
    model: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=1.0)
    max_tool_rounds: int | None = Field(default=None, ge=1, le=8)


class CreateApprovalRequest(BaseModel):
    order_id: str = Field(min_length=3, max_length=40)
    rationale: str | None = Field(default=None, max_length=1000)


class DecideApprovalRequest(BaseModel):
    decision: Literal["approve", "reject"] = "approve"
    note: str = Field(default="", max_length=600)
    approver_name: str | None = Field(default=None, max_length=120)


class CloseApprovalRequest(BaseModel):
    proof_ref: str = Field(min_length=1, max_length=120)


class UpdateConsentRequest(BaseModel):
    scope: ConsentScope
    granted: bool
