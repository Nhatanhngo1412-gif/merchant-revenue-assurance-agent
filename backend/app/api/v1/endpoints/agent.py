"""Deliverable #8 AI Agent Tool-Calling, Spec Inspector, and Custom LLM API Test endpoints."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.api.v1.schemas.req.requests import (
    ChannelAdvisoryRequest,
    InvestigateOrderRequest,
    OwnerQuestionRequest,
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
        timeout_seconds=header_config.timeout_seconds,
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


@router.post("/merchants/{merchant_id}/orders/{order_id}/investigate-stream")
async def investigate_order_stream(
    merchant_id: str,
    order_id: str,
    body: InvestigateOrderRequest | None = None,
    actor: ActorContext = Depends(get_actor_context),
    llm_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
    approvals: ApprovalService = Depends(get_approval_service),
) -> StreamingResponse:
    """Stream real-time SSE progress (`stage`, `tool_step`, `complete`) during 8-tool AI investigation."""
    req = body or InvestigateOrderRequest()
    # Pre-validate tenant scope and order existence so 403/404 return standard HTTP errors before SSE opens
    await agent.reconciliation.enforce_tenant_scope(actor, merchant_id)
    global_row = await agent.reconciliation.get_order_global(order_id)
    if global_row is None:
        from app.core.exceptions import ResourceNotFoundError

        raise ResourceNotFoundError(f"Không tìm thấy đơn hàng '{order_id}'.")
    if global_row["merchant_id"] != merchant_id:
        await agent.reconciliation._log_security_violation(
            target_merchant_id=global_row["merchant_id"], actor=actor
        )
        from app.core.exceptions import TenantIsolationError

        raise TenantIsolationError(
            f"Chặn truy cập chéo (BR-08): đơn '{order_id}' không thuộc phạm vi cửa hàng '{merchant_id}'."
        )

    queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()

    async def _emit(event_name: str, payload: dict[str, Any]) -> None:
        await queue.put((event_name, payload))

    async def _worker() -> None:
        try:
            investigation = await agent.investigate_order(
                actor=actor,
                merchant_id=merchant_id,
                order_id=order_id,
                llm_config=llm_config,
                question=req.question,
                custom_system_prompt=req.custom_system_prompt,
                on_event=_emit,
            )
            created_approval = None
            if req.create_proposal and not investigation["abstained"]:
                created_approval = await approvals.create_proposal(
                    actor=actor,
                    merchant_id=merchant_id,
                    order_id=order_id,
                    rationale_override=investigation["recommended_action_vi"],
                )
            await queue.put(("complete", {"investigation": investigation, "approval": created_approval}))
        except Exception as exc:  # noqa: BLE001
            msg = getattr(exc, "message", None) or str(exc) or "Lỗi khi chạy trợ lý AI."
            await queue.put(("error", {"message": msg}))
        finally:
            await queue.put(None)

    async def _event_generator() -> AsyncIterator[str]:
        task = asyncio.create_task(_worker())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                ev_name, data = item
                yield f"event: {ev_name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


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


@router.post("/merchants/{merchant_id}/ask-owner")
async def ask_household_owner_assistant(
    merchant_id: str,
    body: OwnerQuestionRequest | None = None,
    actor: ActorContext = Depends(get_actor_context),
    llm_config: LLMRuntimeConfig = Depends(get_llm_runtime_config),
    agent: AgentService = Depends(get_agent_service),
) -> dict[str, Any]:
    """Plain-Vietnamese Q&A for household shop owners citing real record IDs (ORD/STL/BNK)."""
    req = body or OwnerQuestionRequest()
    return await agent.answer_owner_question(
        actor=actor,
        merchant_id=merchant_id,
        llm_config=llm_config,
        question=req.question,
        history=[{"role": h.role, "text": h.text} for h in req.history],
    )
