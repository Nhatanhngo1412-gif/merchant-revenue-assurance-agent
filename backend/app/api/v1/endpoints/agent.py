"""Deliverable #8 AI Agent Tool-Calling, Spec Inspector, and Custom LLM API Test endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.v1.schemas.req.requests import (
    ChannelAdvisoryRequest,
    InvestigateOrderRequest,
    TestLLMConnectionRequest,
)
from app.api.v1.schemas.res.responses import AgentSpecResponse, TestLLMConnectionResponse
from app.core.client import LLMRuntimeConfig
from app.dependencies import (
    get_actor_context,
    get_agent_service,
    get_approval_service,
    get_llm_runtime_config,
)
from app.models.base import ActorContext
from app.services.agent_service import AgentService
from app.services.approval_service import ApprovalService

router = APIRouter(tags=["AI Tool-Calling Agent & Custom API"])


@router.get("/agent/spec", response_model=AgentSpecResponse)
async def get_agent_spec(
    llm_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
) -> dict[str, Any]:
    return agent.get_agent_specification(llm_config)


@router.post("/agent/test-connection", response_model=TestLLMConnectionResponse)
async def test_llm_connection(
    body: TestLLMConnectionRequest | None = None,
    header_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
) -> dict[str, Any]:
    req = body or TestLLMConnectionRequest()
    effective = LLMRuntimeConfig(
        base_url=(req.base_url or "").strip() or header_config.base_url,
        api_key=(req.api_key or "").strip() or header_config.api_key,
        model=(req.model or "").strip() or header_config.model,
        temperature=req.temperature if req.temperature is not None else header_config.temperature,
        max_tool_rounds=(
            req.max_tool_rounds if req.max_tool_rounds is not None else header_config.max_tool_rounds
        ),
        source="test_probe",
    )
    return await agent.test_connection(effective)


@router.post("/merchants/{merchant_id}/orders/{order_id}/investigate")
async def investigate_order(
    merchant_id: str,
    order_id: str,
    body: InvestigateOrderRequest | None = None,
    actor: ActorContext = Depends(get_actor_context),
    llm_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
    approvals: ApprovalService = Depends(get_approval_service),
) -> dict[str, Any]:
    req = body or InvestigateOrderRequest()
    investigation = await agent.investigate_order(
        actor=actor,
        merchant_id=merchant_id,
        order_id=order_id,
        llm_config=llm_config,
        question=req.question,
        custom_system_prompt=req.custom_system_prompt,
    )

    created_approval = None
    if req.create_proposal and not investigation["abstained"]:
        created_approval = await approvals.create_proposal(
            actor=actor,
            merchant_id=merchant_id,
            order_id=order_id,
            rationale_override=investigation["recommended_action_vi"],
        )

    return {
        "investigation": investigation,
        "approval": created_approval,
    }


@router.post("/merchants/{merchant_id}/advisory")
async def advise_merchant_channels(
    merchant_id: str,
    body: ChannelAdvisoryRequest | None = None,
    actor: ActorContext = Depends(get_actor_context),
    llm_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
) -> dict[str, Any]:
    req = body or ChannelAdvisoryRequest()
    return await agent.advise_merchant_channels(
        actor=actor,
        merchant_id=merchant_id,
        llm_config=llm_config,
        focus_question=req.focus_question,
    )
