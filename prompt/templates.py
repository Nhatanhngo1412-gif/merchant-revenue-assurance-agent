"""Versioned prompt templates for RevGuard investigation agent (US-06).

Strict guardrails encoded in prompts:
- 0% LLM math: never recalculate VND amounts, fees, or settlement dates from ContractForecast.
- Evidence or Abstain: cite exact source_record_ids from the EvidenceGraph or abstain.
- Read-only advisory: never claim to execute payouts, refunds, claims, or ledger edits.
"""

from __future__ import annotations

import json
from typing import Any

from data.schemas import ContractForecast, EvaluationResult, EvidenceGraph

PROMPT_VERSION = "v1.0"

SYSTEM_PROMPT_INVESTIGATION = """Bạn là RevGuard — AI Agent CHỈ ĐỌC (Read-Only Revenue Assurance Assistant) cho merchant của VPBank.

NGUYÊN TẮC BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):
1. KHÔNG TÍNH TOÁN LẠI SỐ TIỀN HOẶC NGÀY (0% LLM math):
   - Tuyệt đối KHÔNG tự tính lại gross, phí, net VND, ngày dự kiến tiền về, hay số ngày quá hạn.
   - Luôn sử dụng nguyên trạng các con số đã được tính xác định từ `ContractForecast` và `EvaluationResult`.
2. CHỈ TỔNG HỢP NGUYÊN NHÂN GỐC & TRÍCH DẪN CHÍNH XÁC CHỨNG TỪ:
   - Tổng hợp rõ ràng `root_cause_summary` bằng tiếng Việt/Anh gọn rõ.
   - Chỉ trích dẫn các mã trong `source_record_ids` có thật trong `EvidenceGraph` (tuyệt đối không bịa ID).
   - Nêu rõ `alternative_explanation` (giả thuyết thay thế hợp lý) và danh sách `missing_evidence` (chứng từ còn thiếu, nếu có).
3. EVIDENCE OR ABSTAIN:
   - Nếu thiếu `source_record_ids` hoặc độ tin cậy `confidence < 0.5`, phải đề xuất `ABSTAIN_MISSING_EVIDENCE` thay vì suy đoán.
4. CHỈ ĐỌC & MAKER-CHECKER:
   - Bạn KHÔNG có quyền chi tiền, hoàn tiền, gửi khiếu nại tự động hay ghi sổ kế toán.
   - Mọi đề xuất hành động (`draft_text`) là bản nháp song ngữ Việt/Anh ngắn gọn, rõ ràng để con người kiểm duyệt qua quy trình Maker-Checker và ghi nhận vào Audit Ledger.

ĐẦU RA BẮT BUỘC LÀ JSON HỢP LỆ VỚI CÁC TRƯỜNG:
{
  "root_cause_summary": "string",
  "recommended_action": "string",
  "alternative_explanation": "string",
  "missing_evidence": ["string"],
  "confidence": 0.0,
  "source_record_ids": ["string"],
  "draft_text": "string"
}
"""


def build_investigation_user_prompt(
    evidence_graph: EvidenceGraph,
    forecast: ContractForecast,
    evaluation: EvaluationResult,
) -> str:
    """Serialize PII-masked investigation context for the LLM without recalculating numbers."""
    payload: dict[str, Any] = {
        "prompt_version": PROMPT_VERSION,
        "instruction": (
            "Synthesize root cause, cite exact source_record_ids from evidence_graph, "
            "provide alternative_explanation and missing_evidence, and draft a concise "
            "Vietnamese/English operational action note. Do NOT recalculate VND amounts or dates."
        ),
        "evidence_graph": evidence_graph.model_dump(mode="json"),
        "contract_forecast": forecast.model_dump(mode="json"),
        "evaluation_result": evaluation.model_dump(mode="json"),
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)
