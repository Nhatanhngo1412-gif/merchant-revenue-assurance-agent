"""Real Multi-Turn Function/Tool-Calling AI Agent Service with 5 Hard Post-LLM Guardrails.

Executes genuine OpenAI-compatible `tool_calls` loops when a live LLM API is configured
(via Custom API Settings tab headers or server `.env`), and falls back cleanly to deterministic
8-tool execution when offline so CI tests and zero-key demos work seamlessly.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

from app.core.client import DatabaseClient, LLMHttpClient, LLMRuntimeConfig
from app.core.exceptions import ResourceNotFoundError, ToolNotAllowedError, UpstreamLLMError
from app.models.base import ActorContext, AIMode, ToolCallStep
from app.services.base_service import BaseService
from app.services.contract_math import assert_no_raw_pii, format_vnd, sanitize_pii
from app.services.prompt_registry import (
    DEFAULT_MODEL_PARAMETERS,
    GUARDRAIL_POLICIES,
    OPENAI_READONLY_TOOLS,
    PROMPT_VERSION,
    READONLY_TOOL_NAMES,
    RULE_ENGINE_VERSION,
    SYSTEM_PROMPT_ADVISORY,
    SYSTEM_PROMPT_INVESTIGATION,
    WRITE_VERB_DENYLIST,
)


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    """Parse JSON object from assistant text, handling optional ```json fences."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
    return None


class ScopedReadOnlyToolset:
    """Executes the 8 allowlisted read-only tools strictly within one merchant's order scope."""

    def __init__(self, *, merchant_id: str, order_id: str, detail: dict[str, Any]) -> None:
        self.merchant_id = merchant_id
        self.order_id = order_id
        self.detail = detail
        self.summary = detail["summary"]

    def execute(self, tool_name: str, arguments: dict[str, Any]) -> tuple[dict[str, Any], list[str], str]:
        """Validate tool allowlist, enforce order/tenant scope, and return `(payload, cited_ids, summary_vi)`."""
        clean_name = (tool_name or "").strip()
        if (
            any(v in clean_name.lower() for v in WRITE_VERB_DENYLIST)
            or clean_name not in READONLY_TOOL_NAMES
        ):
            raise ToolNotAllowedError(
                f"Chặn công cụ '{clean_name}': Agent chỉ được cấp quyền 8 công cụ đọc chứng từ (0 công cụ ghi)."
            )

        requested_oid = str(arguments.get("order_id") or self.order_id).strip()
        if requested_oid != self.order_id:
            return (
                {
                    "error": f"Phạm vi phiên điều tra đang khóa trên đơn {self.order_id} của {self.merchant_id}.",
                    "allowed_order_id": self.order_id,
                },
                [],
                f"Từ chối đọc ngoài đơn {self.order_id}",
            )

        rec = self.summary
        if clean_name == "tool_get_order":
            payload = sanitize_pii(
                {
                    "order_id": rec["order_id"],
                    "merchant_id": rec["merchant_id"],
                    "merchant_name": rec["merchant_name"],
                    "channel_code": rec["channel_code"],
                    "channel_order_ref": rec["channel_order_ref"],
                    "order_time": rec["order_time"],
                    "fulfillment_status": rec["fulfillment_status"],
                    "oms_payment_status": rec["oms_payment_status"],
                    "gmv_vnd": rec["gmv_vnd"],
                    "customer_payable_vnd": rec["customer_payable_vnd"],
                    "buyer_masked": rec["buyer_masked"],
                    "items": self.detail.get("items", []),
                }
            )
            return (
                payload,
                [rec["order_id"]],
                f"Đơn {rec['order_id']} ({rec['channel_code']}) · Khách trả {format_vnd(rec['customer_payable_vnd'])} · Đã che PII ({rec['buyer_masked']['name']})",
            )

        if clean_name == "tool_get_contract":
            contract = self.detail.get("contract")
            cid = rec.get("contract_id")
            payload = sanitize_pii(
                {
                    "found": contract is not None,
                    "contract_id": cid,
                    "assumed_card_rail": rec.get("assumed_card_rail", False),
                    "contract": contract,
                    "breakdown": rec.get("breakdown", {}),
                }
            )
            cited = [cid] if cid else []
            msg = (
                f"Hợp đồng {cid} · Net kỳ vọng {format_vnd(rec['contractual_net_vnd'])} · Hạn {rec['expected_payout_date'] or 'T+0'}"
                if contract
                else "Giao dịch tiền mặt / không áp dụng hợp đồng trả sau"
            )
            return payload, cited, msg

        if clean_name == "tool_get_payments":
            pays = sanitize_pii(self.detail.get("payments", []))
            refunds = sanitize_pii(self.detail.get("refunds", []))
            cited = [p["payment_id"] for p in pays] + [r["refund_id"] for r in refunds]
            return (
                {
                    "count": len(pays),
                    "payments": pays,
                    "refunds": refunds,
                    "mapping_issue": self.detail.get("mapping_issue"),
                },
                cited,
                f"Đọc {len(pays)} bản ghi cổng {rec['provider_code']} & {len(refunds)} bản ghi hoàn tiền",
            )

        if clean_name == "tool_get_settlements":
            sts = sanitize_pii(self.detail.get("settlements", []))
            slines = sanitize_pii(self.detail.get("settlement_lines", []))
            cited = [s["settlement_id"] for s in sts]
            return (
                {"settlement_count": len(sts), "settlements": sts, "settlement_lines": slines},
                cited,
                f"Đối chiếu {len(sts)} lô quyết toán ({len(slines)} dòng chi tiết phí/hoa hồng)",
            )

        if clean_name == "tool_get_carrier_cod":
            cod = sanitize_pii(self.detail.get("cod_shipment"))
            cited = [cod["shipment_id"]] if cod and cod.get("shipment_id") else []
            msg = (
                f"Vận đơn {cod.get('tracking_no')} ({cod.get('shipment_id')}) · Trạng thái trả COD: {cod.get('remittance_status')}"
                if cod
                else "Đơn hàng không sử dụng vận đơn thu hộ COD"
            )
            return {"found": cod is not None, "cod_shipment": cod}, cited, msg

        if clean_name == "tool_get_bank_txns":
            blines = sanitize_pii(self.detail.get("bank_lines", []))
            cands = sanitize_pii(rec.get("transfer_candidates", []))
            cited = [b["statement_line_id"] for b in blines] + [c["statement_line_id"] for c in cands]
            return (
                {
                    "matched_bank_lines": blines,
                    "fuzzy_transfer_candidates": cands,
                    "actual_received_vnd": rec["actual_received_vnd"],
                },
                cited,
                f"Đọc {len(blines)} dòng sao kê khớp trực tiếp & {len(cands)} ứng viên chuyển khoản khớp mờ",
            )

        if clean_name == "tool_get_gl_entries":
            ar = sanitize_pii(self.detail.get("ar_subledger") or {})
            gl = sanitize_pii(self.detail.get("gl_entries", []))
            tickets = sanitize_pii(self.detail.get("ops_tickets", []))
            cash_short = sanitize_pii(self.detail.get("cash_shortage"))
            cited = sorted({g["journal_id"] for g in gl if g.get("journal_id")})[:2] + [
                t["ticket_id"] for t in tickets if t.get("ticket_id")
            ]
            open_ar = int(ar.get("open_ar_vnd") or 0)
            return (
                {
                    "ar_subledger": ar,
                    "gl_entries": gl,
                    "cash_shortage": cash_short,
                    "ops_tickets": tickets,
                },
                cited,
                f"Sổ phụ AR mở {format_vnd(open_ar)} · {len(gl)} bút toán GL · {len(tickets)} ticket vận hành",
            )

        # tool_get_reconciliation_verdict
        verdict = {
            "order_id": rec["order_id"],
            "merchant_id": rec["merchant_id"],
            "as_of_date": "2026-12-02",
            "root_cause_code": rec["root_cause_code"],
            "root_cause_name_vi": rec["root_cause_name_vi"],
            "root_cause_definition_vi": rec["root_cause_definition_vi"],
            "priority": rec["priority"],
            "is_exception": rec["is_exception"],
            "customer_payable_vnd": rec["customer_payable_vnd"],
            "contractual_net_vnd": rec["contractual_net_vnd"],
            "actual_received_vnd": rec["actual_received_vnd"],
            "open_exposure_vnd": rec["open_exposure_vnd"],
            "expected_payout_date": rec["expected_payout_date"],
            "grace_limit_date": rec["grace_limit_date"],
            "overdue_days": rec["overdue_days"],
            "default_owner": rec["default_owner"],
            "default_owner_vi": rec["default_owner_vi"],
            "default_action_vi": rec["default_action_vi"],
            "requires_two_approvers": rec["requires_two_approvers"],
            "verified_evidence_ids": rec["evidence_ids"],
            "rule_version": RULE_ENGINE_VERSION,
        }
        return (
            verdict,
            list(rec["evidence_ids"])[:6],
            f"Phán quyết số nguyên: {rec['root_cause_code']} ({rec['priority']}) · Chênh lệch {format_vnd(rec['open_exposure_vnd'])} · {'2 cấp duyệt' if rec['requires_two_approvers'] else '1 cấp duyệt'}",
        )


class AgentService(BaseService):
    """True Multi-Turn Function-Calling Agent + Deterministic Grounding Engine."""

    def __init__(self, db: DatabaseClient, llm_client: LLMHttpClient | None = None) -> None:
        super().__init__(db)
        self.llm_client = llm_client or LLMHttpClient()

    def get_agent_specification(self, active_config: LLMRuntimeConfig) -> dict[str, Any]:
        """Return Deliverable #8 live prompt, tool schemas, parameters, and active guardrails."""
        return {
            "prompt_version": PROMPT_VERSION,
            "rule_engine_version": RULE_ENGINE_VERSION,
            "readonly_tools_count": len(OPENAI_READONLY_TOOLS),
            "write_tools_count": 0,
            "model_parameters": {
                **DEFAULT_MODEL_PARAMETERS,
                "active_base_url": active_config.base_url,
                "active_model": active_config.model,
                "active_temperature": active_config.temperature,
                "active_max_tool_rounds": active_config.max_tool_rounds,
                "has_api_key": active_config.is_configured,
                "config_source": active_config.source,
            },
            "system_prompt_investigation": SYSTEM_PROMPT_INVESTIGATION,
            "system_prompt_advisory": SYSTEM_PROMPT_ADVISORY,
            "tools": OPENAI_READONLY_TOOLS,
            "guardrails": GUARDRAIL_POLICIES,
        }

    async def test_connection(self, llm_config: LLMRuntimeConfig) -> dict[str, Any]:
        """Run a real live tool-calling handshake against the user's configured LLM API."""
        if not llm_config.is_configured:
            raise UpstreamLLMError(
                "Vui lòng nhập API Key trong Tab Cài đặt AI & API trước khi kiểm tra kết nối."
            )

        messages: list[dict[str, Any]] = [
            {
                "role": "system",
                "content": (
                    "Bạn là RevGuard Read-Only Agent. Khi người dùng yêu cầu kiểm tra đơn hàng, "
                    "BẮT BUỘC gọi công cụ `tool_get_order` hoặc `tool_get_reconciliation_verdict`."
                ),
            },
            {
                "role": "user",
                "content": "Kiểm tra kết nối hệ thống: hãy gọi công cụ đọc thông tin cho mã đơn ORD-00047.",
            },
        ]

        data, latency_ms = await self.llm_client.chat_completion(
            llm_config,
            messages=messages,
            tools=OPENAI_READONLY_TOOLS,
            tool_choice="auto",
        )
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        tool_calls = msg.get("tool_calls") or []
        called_names = [tc.get("function", {}).get("name", "") for tc in tool_calls if isinstance(tc, dict)]

        return {
            "ok": True,
            "endpoint": llm_config.endpoint,
            "requested_model": llm_config.model,
            "responded_model": data.get("model") or llm_config.model,
            "latency_ms": latency_ms,
            "tool_calling_supported": len(called_names) > 0,
            "called_tools": called_names,
            "assistant_preview": (msg.get("content") or "")[:240],
            "usage": data.get("usage") or {},
            "prompt_version": PROMPT_VERSION,
        }

    async def investigate_order(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        order_id: str,
        llm_config: LLMRuntimeConfig,
        question: str = "",
        custom_system_prompt: str | None = None,
    ) -> dict[str, Any]:
        """Execute 8-tool read-only investigation via live LLM tool-calling or deterministic fallback."""
        await self.reconciliation.enforce_tenant_scope(actor, merchant_id)

        global_row = await self.reconciliation.get_order_global(order_id)
        if global_row is None:
            raise ResourceNotFoundError(f"Không tìm thấy đơn hàng '{order_id}'.")
        if global_row["merchant_id"] != merchant_id:
            await self.reconciliation._log_security_violation(
                target_merchant_id=global_row["merchant_id"], actor=actor
            )
            from app.core.exceptions import TenantIsolationError

            raise TenantIsolationError(
                f"Chặn truy cập chéo (BR-08): đơn '{order_id}' không thuộc phạm vi cửa hàng '{merchant_id}'."
            )

        detail = json.loads(global_row["detail_json"])
        rec = detail["summary"]
        toolset = ScopedReadOnlyToolset(merchant_id=merchant_id, order_id=order_id, detail=detail)

        # Build baseline deterministic output & deterministic 8-tool trace first
        baseline = self._build_deterministic_synthesis(detail=detail, question=question)

        ai_mode = AIMode.DETERMINISTIC_FALLBACK.value
        live_trace: list[ToolCallStep] = []
        llm_metadata: dict[str, Any] = {
            "provider_endpoint": llm_config.endpoint if llm_config.is_configured else None,
            "model": llm_config.model if llm_config.is_configured else "deterministic-engine-v2",
            "tool_rounds": 0,
            "total_latency_ms": 0,
            "fallback_reason": None,
        }

        if llm_config.is_configured and not baseline["abstained"]:
            try:
                live_result, live_trace, meta = await self._run_live_tool_calling_loop(
                    toolset=toolset,
                    detail=detail,
                    llm_config=llm_config,
                    question=question,
                    system_prompt_override=custom_system_prompt,
                )
                ai_mode = AIMode.LIVE_TOOL_CALLING.value
                llm_metadata.update(meta)
                baseline = self._apply_post_llm_guardrails(
                    baseline=baseline,
                    llm_json=live_result,
                    allowed_ids=set(rec["evidence_ids"]) | {order_id},
                )
            except (UpstreamLLMError, ToolNotAllowedError) as exc:
                if isinstance(exc, ToolNotAllowedError):
                    raise
                llm_metadata["fallback_reason"] = exc.message

        final_trace = (
            [step.model_dump(mode="json") for step in live_trace]
            if live_trace
            else baseline["deterministic_trace"]
        )

        result_payload = {
            "order_id": order_id,
            "merchant_id": merchant_id,
            "merchant_name": rec["merchant_name"],
            "actor": actor.actor_name,
            "question": (question or "").strip(),
            "ai_mode": ai_mode,
            "prompt_version": PROMPT_VERSION,
            "rule_version": RULE_ENGINE_VERSION,
            "abstained": baseline["abstained"],
            "pii_masked": True,
            "readonly_tools_used": len(final_trace),
            "root_cause_code": rec["root_cause_code"],
            "root_cause_name_vi": rec["root_cause_name_vi"],
            "priority": rec["priority"],
            "is_exception": rec["is_exception"],
            "default_owner": rec["default_owner"],
            "default_owner_vi": rec["default_owner_vi"],
            "customer_payable_vnd": rec["customer_payable_vnd"],
            "contractual_net_vnd": rec["contractual_net_vnd"],
            "actual_received_vnd": rec["actual_received_vnd"],
            "open_exposure_vnd": rec["open_exposure_vnd"],
            "expected_payout_date": rec["expected_payout_date"],
            "grace_limit_date": rec["grace_limit_date"],
            "requires_two_approvers": rec["requires_two_approvers"],
            "confidence": baseline["confidence"],
            "cited_evidence_ids": baseline["cited_evidence_ids"],
            "summary_vi": baseline["summary_vi"],
            "explanation_vi": baseline["explanation_vi"],
            "recommended_action_vi": baseline["recommended_action_vi"],
            "approval_note_vi": baseline["approval_note_vi"],
            "claim_draft_vi": baseline["claim_draft_vi"],
            "tool_trace": final_trace,
            "transfer_candidates": rec.get("transfer_candidates", []),
            "llm_metadata": llm_metadata,
        }

        await self.audit.append_event(
            merchant_id=merchant_id,
            order_id=order_id,
            actor=actor.actor_name,
            action="ai_agent_order_investigated",
            rule_version=RULE_ENGINE_VERSION,
            source_record_ids=result_payload["cited_evidence_ids"],
            payload={
                "ai_mode": ai_mode,
                "model": llm_metadata["model"],
                "tool_rounds": llm_metadata["tool_rounds"],
                "tools_called": [t["tool_name"] for t in final_trace],
                "root_cause_code": rec["root_cause_code"],
                "priority": rec["priority"],
                "open_exposure_vnd": rec["open_exposure_vnd"],
                "pii_masked": True,
            },
        )
        return result_payload

    async def _run_live_tool_calling_loop(
        self,
        *,
        toolset: ScopedReadOnlyToolset,
        detail: dict[str, Any],
        llm_config: LLMRuntimeConfig,
        question: str,
        system_prompt_override: str | None = None,
    ) -> tuple[dict[str, Any], list[ToolCallStep], dict[str, Any]]:
        """Execute multi-turn OpenAI-compatible function-calling loop over the 8 read-only tools."""
        rec = detail["summary"]
        sys_prompt = (system_prompt_override or "").strip() or SYSTEM_PROMPT_INVESTIGATION
        user_task = (
            f"Hãy điều tra đối soát toàn diện cho đơn hàng `{rec['order_id']}` của cửa hàng "
            f"`{rec['merchant_id']}` ({rec['merchant_name']}). "
            "Bắt buộc gọi các công cụ chỉ đọc để kiểm tra hợp đồng, thanh toán, quyết toán/COD, sao kê, "
            "sổ kế toán và `tool_get_reconciliation_verdict` trước khi trả về JSON kết luận chuẩn."
        )
        if question and question.strip():
            user_task += f"\nCâu hỏi trọng tâm từ người dùng: {question.strip()}"

        assert_no_raw_pii(user_task, [])
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_task},
        ]

        trace: list[ToolCallStep] = []
        total_latency = 0
        responded_model = llm_config.model
        verdict_called = False
        final_content = ""

        for _round_idx in range(1, llm_config.max_tool_rounds + 1):
            data, lat_ms = await self.llm_client.chat_completion(
                llm_config,
                messages=messages,
                tools=OPENAI_READONLY_TOOLS,
                tool_choice="auto",
            )
            total_latency += lat_ms
            responded_model = data.get("model") or responded_model
            choice = (data.get("choices") or [{}])[0]
            msg = choice.get("message") or {}
            tool_calls = msg.get("tool_calls") or []

            if not tool_calls:
                final_content = msg.get("content") or ""
                break

            messages.append(
                {
                    "role": "assistant",
                    "content": msg.get("content"),
                    "tool_calls": tool_calls,
                }
            )

            for tc in tool_calls:
                fn = tc.get("function") or {}
                t_name = fn.get("name") or ""
                raw_args = fn.get("arguments") or "{}"
                try:
                    parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
                except json.JSONDecodeError:
                    parsed_args = {"order_id": rec["order_id"]}

                t0 = time.perf_counter()
                output_dict, cited_ids, summary_vi = toolset.execute(t_name, parsed_args)
                dur_ms = max(1, int((time.perf_counter() - t0) * 1000))
                if t_name == "tool_get_reconciliation_verdict":
                    verdict_called = True

                trace.append(
                    ToolCallStep(
                        step=len(trace) + 1,
                        tool_name=t_name,
                        mode="READ_ONLY",
                        arguments=parsed_args,
                        status="ok",
                        duration_ms=dur_ms,
                        cited_records=cited_ids,
                        summary=summary_vi,
                        output_preview=output_dict,
                    )
                )
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.get("id") or f"call_{len(trace)}",
                        "name": t_name,
                        "content": json.dumps(output_dict, ensure_ascii=False),
                    }
                )

        # Ensure verdict tool is always recorded in trace for numeric grounding transparency
        if not verdict_called:
            t0 = time.perf_counter()
            out_v, cited_v, sum_v = toolset.execute(
                "tool_get_reconciliation_verdict", {"order_id": rec["order_id"]}
            )
            trace.append(
                ToolCallStep(
                    step=len(trace) + 1,
                    tool_name="tool_get_reconciliation_verdict",
                    mode="READ_ONLY",
                    arguments={"order_id": rec["order_id"]},
                    status="ok",
                    duration_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                    cited_records=cited_v,
                    summary=sum_v,
                    output_preview=out_v,
                )
            )

        if not final_content:
            # Final synthesis turn without tools if max_tool_rounds was spent gathering tools
            messages.append(
                {
                    "role": "user",
                    "content": "Đã thu thập đủ chứng từ từ công cụ. Hãy xuất JSON kết luận cuối cùng theo đúng schema quy định.",
                }
            )
            data, lat_ms = await self.llm_client.chat_completion(
                llm_config,
                messages=messages,
                tools=None,
                tool_choice=None,
            )
            total_latency += lat_ms
            final_content = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""

        parsed = _extract_json_object(final_content) or {}
        meta = {
            "model": responded_model,
            "tool_rounds": len(trace),
            "total_latency_ms": total_latency,
        }
        return parsed, trace, meta

    def _apply_post_llm_guardrails(
        self,
        *,
        baseline: dict[str, Any],
        llm_json: dict[str, Any],
        allowed_ids: set[str],
    ) -> dict[str, Any]:
        """Enforce 5 Post-LLM Guardrails: citation check, numeric integrity, and abstain check."""
        if not llm_json:
            return baseline

        merged = dict(baseline)
        raw_cited = llm_json.get("cited_evidence_ids")
        if isinstance(raw_cited, list):
            verified_cited = [str(cid).strip() for cid in raw_cited if str(cid).strip() in allowed_ids]
            if verified_cited:
                merged["cited_evidence_ids"] = list(dict.fromkeys(verified_cited))

        # Guardrail: reject explanations that invent document IDs outside allowed_ids
        id_pattern = re.compile(r"\b(?:ORD|CTR|PAY|TXN|STL|BNK|SHP|GL|TKT|REF)-\d{3,8}\b")
        for key in (
            "summary_vi",
            "explanation_vi",
            "recommended_action_vi",
            "approval_note_vi",
            "claim_draft_vi",
        ):
            val = llm_json.get(key)
            if isinstance(val, str) and val.strip():
                mentioned_ids = set(id_pattern.findall(val))
                illegal_ids = mentioned_ids - allowed_ids
                if not illegal_ids:
                    merged[key] = sanitize_pii(val.strip())

        if "confidence" in llm_json:
            try:
                conf = float(llm_json["confidence"])
                merged["confidence"] = max(0.0, min(1.0, conf))
            except (TypeError, ValueError):
                pass

        if merged["confidence"] < 0.5 or not merged["cited_evidence_ids"]:
            merged["abstained"] = True
        return merged

    def _build_deterministic_synthesis(self, *, detail: dict[str, Any], question: str) -> dict[str, Any]:
        """Execute all 8 read-only tools deterministically for instant baseline & offline mode."""
        rec = detail["summary"]
        oid = rec["order_id"]
        toolset = ScopedReadOnlyToolset(merchant_id=rec["merchant_id"], order_id=oid, detail=detail)

        det_trace: list[dict[str, Any]] = []
        for idx, t_spec in enumerate(OPENAI_READONLY_TOOLS, start=1):
            t_name = t_spec["function"]["name"]
            out_dict, cited, sum_vi = toolset.execute(t_name, {"order_id": oid})
            det_trace.append(
                ToolCallStep(
                    step=idx,
                    tool_name=t_name,
                    mode="READ_ONLY",
                    arguments={"order_id": oid},
                    status="ok",
                    duration_ms=1,
                    cited_records=cited,
                    summary=sum_vi,
                    output_preview=out_dict,
                ).model_dump(mode="json")
            )

        evidence_ids = list(rec.get("evidence_ids") or [])
        cited_all = evidence_ids if evidence_ids else [oid]
        abstained = len(evidence_ids) == 0 and rec["method_code"] != "CASH"
        cited_str = ", ".join(cited_all[:5])
        cod = detail.get("cod_shipment")
        tickets = detail.get("ops_tickets") or []

        if abstained:
            return {
                "abstained": True,
                "confidence": 0.35,
                "cited_evidence_ids": [],
                "summary_vi": f"Tạm dừng kết luận (ABSTAIN) cho đơn {oid} do thiếu chứng từ đối chiếu gốc.",
                "explanation_vi": f"Hệ thống không tìm thấy bản ghi hợp đồng/thanh toán hợp lệ cho đơn {oid}. Yêu cầu kế toán bổ sung chứng từ gốc trước khi xử lý.",
                "recommended_action_vi": "Tạm dừng xử lý — bổ sung chứng từ gốc (BR-02).",
                "approval_note_vi": "Chưa tạo đề xuất phê duyệt cho tới khi đủ chứng từ.",
                "claim_draft_vi": "",
                "deterministic_trace": det_trace,
            }

        if not rec["is_exception"]:
            summary_vi = (
                f"Đơn {oid} đang trong hạn thanh toán SLA/cut-off ({rec['root_cause_code']}), rủi ro mở 0 ₫ — KHÔNG báo động giả."
                if rec["root_cause_code"] == "IN_TRANSIT"
                else f"Đơn {oid} đã khớp dòng tiền hợp đồng ({format_vnd(rec['actual_received_vnd'])}), rủi ro mở 0 ₫."
            )
            explanation_vi = (
                f"Đơn {oid} ({rec['merchant_name']} · {rec['provider_code']}) có giá trị net hợp đồng {format_vnd(rec['contractual_net_vnd'])}. "
                + (
                    f"Giao dịch nằm trong chu kỳ quyết toán dự kiến ngày {rec['expected_payout_date']} (hạn chót gồm ân hạn: {rec['grace_limit_date']}) do quy tắc ngày làm việc Việt Nam & giờ cut-off. "
                    if rec["root_cause_code"] == "IN_TRANSIT"
                    else f"Đã ghi nhận đủ {format_vnd(rec['actual_received_vnd'])} đúng điều khoản hợp đồng. "
                )
                + f"Chứng từ xác thực: {cited_str}."
            )
            return {
                "abstained": False,
                "confidence": 0.98,
                "cited_evidence_ids": cited_all,
                "summary_vi": summary_vi,
                "explanation_vi": explanation_vi,
                "recommended_action_vi": "NO ACTION / WAIT — Không mở khiếu nại; tiếp tục theo dõi tự động đến hết hạn ân hạn.",
                "approval_note_vi": "Không yêu cầu phê duyệt tài chính do is_exception = false (open_exposure_vnd = 0 ₫).",
                "claim_draft_vi": "",
                "deterministic_trace": det_trace,
            }

        gap_abs = format_vnd(abs(int(rec["open_exposure_vnd"])))
        gap_phrase = (
            f"đang thiếu {format_vnd(rec['open_exposure_vnd'])}"
            if rec["open_exposure_vnd"] > 0
            else (
                f"đang giữ thừa {gap_abs} cần hoàn trả/đối trừ"
                if rec["open_exposure_vnd"] < 0
                else "tiền ngân hàng đã khớp nhưng sổ phụ kế toán AR chưa cấn trừ"
            )
        )

        extra = ""
        if rec["root_cause_code"] == "TRANSFER_UNMATCHED" and rec.get("transfer_candidates"):
            top = rec["transfer_candidates"][0]
            extra = f" Khớp mờ tìm thấy dòng sao kê {top['statement_line_id']} ({top['booking_date']}, {format_vnd(top['amount_vnd'])}, độ tin cậy {top['confidence_pct']}%)."
        elif rec["root_cause_code"] == "ORDER_MAPPING_ERROR" and detail.get("mapping_issue"):
            mi = detail["mapping_issue"]
            extra = f" Giao dịch {mi['payment_id']} mang mã tham chiếu {mi['provider_order_ref']} của đơn {mi['true_order_id']} nhưng OMS gắn nhầm sang {mi['oms_order_id']}."
        if tickets:
            tk = tickets[0]
            extra += f' Ghi chú ticket cũ ({tk["ticket_id"]}, trạng thái {tk.get("status")}): "{tk.get("latest_note") or tk.get("symptom") or ""}".'

        summary_vi = (
            f"Đơn {oid} phát sinh ngoại lệ {rec['root_cause_code']} ({rec['priority']}): {gap_phrase}."
        )
        explanation_vi = (
            f"Theo hợp đồng {rec['contract_id'] or 'áp dụng'} trên kênh {rec['provider_code']}, đơn {oid} "
            f"(khách trả {format_vnd(rec['customer_payable_vnd'])}) có số tiền net phải nhận là {format_vnd(rec['contractual_net_vnd'])} "
            f"(hạn quyết toán {rec['expected_payout_date'] or 'T+0'}, hạn chót {rec['grace_limit_date'] or 'T+0'}). "
            f"Đến ngày chốt 02/12/2026 thực nhận {format_vnd(rec['actual_received_vnd'])}, dẫn tới {gap_phrase} — {rec['root_cause_name_vi']}.{extra} "
            f"Chứng từ gốc đã kiểm chứng: {cited_str}."
        )
        approval_note_vi = (
            "BẮT BUỘC phê duyệt 2 cấp độc lập (Maker-Checker: Kế toán lập/duyệt bước 1, Chủ cửa hàng duyệt bước 2) theo BR-01 & BR-03."
            if rec["requires_two_approvers"]
            else f"Yêu cầu 1 cấp phê duyệt bởi bộ phận {rec['default_owner_vi']} trước khi thực hiện."
        )

        ref_extra = ""
        if cod and cod.get("tracking_no"):
            ref_extra = f", vận đơn {cod['tracking_no']} ({cod['shipment_id']})"
        elif detail.get("payments"):
            p0 = detail["payments"][0]
            ref_extra = f", mã giao dịch {p0['provider_txn_id']} ({p0['payment_id']})"

        if rec["open_exposure_vnd"] > 0:
            claim_draft_vi = (
                f"Kính gửi bộ phận đối soát {rec['provider_code']},\n"
                f"Đề nghị kiểm tra và thanh toán bổ sung cho đơn {oid} (tham chiếu {rec['channel_order_ref']}{ref_extra}).\n"
                f"- Net hợp đồng ({rec['contract_id'] or 'SLA'}): {format_vnd(rec['contractual_net_vnd'])}\n"
                f"- Thực nhận đến 02/12/2026: {format_vnd(rec['actual_received_vnd'])}\n"
                f"- Số tiền đề nghị thanh toán bổ sung: {format_vnd(rec['open_exposure_vnd'])} ({rec['root_cause_name_vi']}).\n"
                f"Căn cứ chứng từ: {cited_str}."
            )
        elif rec["open_exposure_vnd"] < 0:
            claim_draft_vi = (
                f"[Phiếu đề xuất hoàn trả / đối trừ tiền khách hàng — {rec['merchant_name']}]\n"
                f"- Đơn hàng: {oid} ({rec['provider_code']}{ref_extra}) · Mã lỗi: {rec['root_cause_code']} ({rec['priority']})\n"
                f"- Số tiền giữ thừa: {gap_abs}\n"
                f"- Chứng từ căn cứ: {cited_str} · Trình duyệt Maker-Checker 2 cấp độc lập."
            )
        else:
            claim_draft_vi = (
                f"[Phiếu điều chỉnh bút toán sổ phụ kế toán — {rec['merchant_name']}]\n"
                f"- Đơn hàng: {oid} · Tiền ngân hàng đã về đủ {format_vnd(rec['actual_received_vnd'])}\n"
                f"- Đề xuất hạch toán: {rec['default_action_vi']} ({rec['root_cause_code']})\n"
                f"- Chứng từ căn cứ: {cited_str}."
            )

        q_clean = (question or "").strip().lower()
        if q_clean and any(k in q_clean for k in ("2 người", "hai người", "maker", "checker", "duyệt")):
            explanation_vi = f"{approval_note_vi} {explanation_vi}"

        return {
            "abstained": False,
            "confidence": 0.96,
            "cited_evidence_ids": cited_all,
            "summary_vi": summary_vi,
            "explanation_vi": explanation_vi,
            "recommended_action_vi": f"[{rec['default_owner_vi']}] {rec['default_action_vi']}",
            "approval_note_vi": approval_note_vi,
            "claim_draft_vi": claim_draft_vi,
            "deterministic_trace": det_trace,
        }
