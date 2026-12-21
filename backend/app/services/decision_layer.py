"""Type-Safe AI Decision Layer (Pydantic v2 Strict Schemas + Deterministic Policy Verifiers).

Ensures every AI decision — Channel Ranking, Unclear Match Selection, Root Cause Second Opinion,
and Household Owner Q&A — is strictly typed (`extra="forbid"`, `strict=True`), schema-validated,
and verified against Python ground-truth VND amounts, percentage rates, and authentic record IDs
before reaching the UI.
"""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.services.contract_math import format_vnd, sanitize_pii

ChannelDecisionVerdict = Literal[
    "KEEP_CURRENT",
    "SWITCH_PROVIDER",
    "REDUCE_OR_DROP",
    "ADD_CHANNEL",
]

SecondOpinionStatus = Literal[
    "AGREED",
    "DISAGREED_ESCALATED",
    "NOT_EVALUATED",
]

DECISION_LABEL_VI: dict[str, str] = {
    "KEEP_CURRENT": "Giữ nhà cung cấp hiện tại",
    "SWITCH_PROVIDER": "Đổi nhà cung cấp",
    "REDUCE_OR_DROP": "Giảm / Bỏ kênh phí cao",
    "ADD_CHANNEL": "Thêm kênh bổ trợ",
}

_PCT_PROSE_PATTERN = re.compile(r"(?<![A-Za-z0-9\-/])(\d{1,3}(?:[.,]\d{1,2})?)\s*%")
_VND_PROSE_PATTERN = re.compile(
    r"(?<![A-Za-z0-9\-/])(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:₫|vnđ|vnd|đ(?![A-Za-zÀ-ỹ0-9]))",
    flags=re.IGNORECASE,
)
_RECORD_ID_PATTERN = re.compile(
    r"\b(?:ORD|CTR|PAY|TXN|STL|BNK|SHP|GL|JNL|TKT|REF)-[A-Z0-9\-]{2,16}\b"
)


class ProviderMetrics(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    provider_code: str
    orders: int = Field(gt=0)
    effective_fee_pct: str
    match_rate_pct: str
    avg_settlement_days: float | None
    leakage_vnd: int = Field(ge=0)


class ChannelMetricsSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    orders: int = 0
    gmv_vnd: int = 0
    effective_fee_pct: str = "0.00"
    avg_settlement_days: float | int | None = None
    match_rate_pct: str = "100.00"
    leakage_vnd: int = 0
    exceptions: int = 0


class ChannelRankedOption(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    rank: int = Field(ge=1, le=10)
    channel_key: str
    channel_label: str
    current_providers: list[str] = Field(default_factory=list)
    provider_metrics: list[ProviderMetrics] = Field(default_factory=list)
    decision: ChannelDecisionVerdict
    decision_label_vi: str
    is_keep_current: bool
    market_number_one_vi: str
    vpbank_comparison_vi: str
    vpbank_better_when_vi: str
    reason_vi: str
    metrics: ChannelMetricsSnapshot


class ChannelAdvisoryDecision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    headline_vi: str
    channel_diagnosis_vi: str
    vpbank_recommendation_vi: str
    vpbank_better_condition_vi: str
    disclaimer_vi: str
    channel_rankings: list[ChannelRankedOption] = Field(default_factory=list)


class UnclearMatchDecision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    selected_statement_line_id: str | None = None
    candidate_amount_vnd: int = 0
    candidate_booking_date: str = ""
    candidate_sender_masked: str = ""
    evidence_amount_vi: str = ""
    evidence_time_vi: str = ""
    evidence_sender_vi: str = ""
    rationale_vi: str = ""
    confidence: float = Field(ge=0.0, le=1.0)
    requires_human_confirmation: Literal[True] = True


class RootCauseSecondOpinion(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    opinion_status: SecondOpinionStatus
    agrees_with_python: bool | None
    python_root_cause: str
    ai_proposed_root_cause: str | None = None
    disagreement_reason_vi: str = ""
    escalate_to_human: bool
    confidence: float = Field(ge=0.0, le=1.0)


class OwnerKeyDriver(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    label_vi: str
    amount_vnd: int = 0
    record_ids: list[str] = Field(default_factory=list)


class HouseholdOwnerAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    plain_answer_vi: str
    period_comparison_vi: str = ""
    action_tip_vi: str = ""
    key_drivers: list[OwnerKeyDriver] = Field(default_factory=list)
    cited_record_ids: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


def _clamp_confidence(raw: Any, fallback: float) -> float:
    if isinstance(raw, bool):
        return fallback
    if isinstance(raw, (int, float)):
        return max(0.0, min(1.0, round(float(raw), 3)))
    return fallback


def extract_prose_vnd(text: str) -> set[int]:
    """Extract integer VND figures mentioned with currency suffixes."""
    out: set[int] = set()
    for m in _VND_PROSE_PATTERN.finditer(text or ""):
        digits = m.group(1).replace(".", "").replace(",", "")
        if digits.isdigit():
            out.add(int(digits))
    return out


def extract_prose_percentages(text: str) -> set[float]:
    """Extract percentage numbers (e.g. 26.9% -> 26.9) from prose."""
    out: set[float] = set()
    for m in _PCT_PROSE_PATTERN.finditer(text or ""):
        raw = m.group(1).replace(",", ".")
        try:
            out.add(round(float(raw), 2))
        except ValueError:
            continue
    return out


def verify_prose_percentages(text: str, allowed_pcts: set[float], tolerance: float = 0.15) -> list[float]:
    """Return any percentage values in `text` not matching Python ground truth within `tolerance`."""
    bad: list[float] = []
    for p in extract_prose_percentages(text):
        if not any(abs(p - ref) <= tolerance for ref in allowed_pcts):
            bad.append(p)
    return bad


def verify_channel_rankings(
    raw_rankings: Any,
    baseline_rankings: list[dict[str, Any]],
    allowed_vnd: set[int],
    allowed_pcts: set[float],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Validate AI-produced channel rankings against strict schema and Python ground-truth metrics (VND + %)."""
    interventions: list[str] = []
    if not isinstance(raw_rankings, list) or not raw_rankings:
        return baseline_rankings, interventions

    base_by_key = {r["channel_key"]: r for r in baseline_rankings}
    verified: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    for idx, item in enumerate(raw_rankings, start=1):
        if not isinstance(item, dict):
            continue
        ckey = str(item.get("channel_key") or "").strip()
        if ckey not in base_by_key or ckey in seen_keys:
            continue
        seen_keys.add(ckey)
        base_item = dict(base_by_key[ckey])

        raw_dec = str(item.get("decision") or base_item["decision"]).strip().upper()
        if raw_dec not in DECISION_LABEL_VI:
            interventions.append(
                f"Quyết định kênh '{raw_dec}' không thuộc danh mục hợp lệ — giữ quyết định chuẩn Python."
            )
            raw_dec = base_item["decision"]

        # Verify every prose field in the AI ranking item for VND and % accuracy
        checked_fields: dict[str, str] = {}
        for field_name in (
            "market_number_one_vi",
            "vpbank_comparison_vi",
            "vpbank_better_when_vi",
            "reason_vi",
        ):
            val = item.get(field_name)
            if not isinstance(val, str) or not val.strip():
                checked_fields[field_name] = base_item[field_name]
                continue
            cleaned = sanitize_pii(val.strip())
            bad_vnd = extract_prose_vnd(cleaned) - allowed_vnd
            bad_pct = verify_prose_percentages(cleaned, allowed_pcts)
            if bad_vnd or bad_pct:
                parts: list[str] = []
                if bad_vnd:
                    parts.append(", ".join(format_vnd(x) for x in sorted(bad_vnd)[:2]))
                if bad_pct:
                    parts.append(", ".join(f"{x}%" for x in bad_pct[:2]))
                interventions.append(
                    f"Chặn số liệu sai lệch tại kênh {base_item['channel_label']} ({'; '.join(parts)}) — giữ số chuẩn Python."
                )
                checked_fields[field_name] = base_item[field_name]
            else:
                checked_fields[field_name] = cleaned

        try:
            validated = ChannelRankedOption(
                rank=idx,
                channel_key=ckey,
                channel_label=str(base_item["channel_label"]),
                current_providers=[str(p) for p in base_item.get("current_providers", [])],
                provider_metrics=base_item.get("provider_metrics", []),
                decision=raw_dec,  # type: ignore[arg-type]
                decision_label_vi=DECISION_LABEL_VI[raw_dec],
                is_keep_current=(raw_dec == "KEEP_CURRENT"),
                market_number_one_vi=checked_fields["market_number_one_vi"],
                vpbank_comparison_vi=checked_fields["vpbank_comparison_vi"],
                vpbank_better_when_vi=checked_fields["vpbank_better_when_vi"],
                reason_vi=checked_fields["reason_vi"],
                metrics=ChannelMetricsSnapshot(**base_item["metrics"]),
            )
            verified.append(validated.model_dump(mode="json"))
        except ValidationError:
            interventions.append(
                f"Schema ranking kênh {base_item['channel_label']} không đạt chuẩn strict — giữ bản chuẩn Python."
            )
            verified.append(base_item)

    # Append any active channels omitted by the AI so no shop channel is silently dropped
    for base_item in baseline_rankings:
        if base_item["channel_key"] not in seen_keys:
            cloned = dict(base_item)
            cloned["rank"] = len(verified) + 1
            verified.append(cloned)

    return verified, interventions


def verify_unclear_match_decision(
    raw_decision: Any,
    candidates: list[dict[str, Any]],
    allowed_vnd: set[int] | None = None,
) -> tuple[dict[str, Any] | None, list[str]]:
    """Validate AI's candidate selection and evidence prose for unclear bank transfers (e.g. ORD-00186)."""
    interventions: list[str] = []
    if not candidates:
        return None, interventions

    cand_by_id = {str(c["statement_line_id"]): c for c in candidates if c.get("statement_line_id")}
    top = candidates[0]
    baseline = UnclearMatchDecision(
        selected_statement_line_id=str(top["statement_line_id"]),
        candidate_amount_vnd=int(top["amount_vnd"]),
        candidate_booking_date=str(top["booking_date"]),
        candidate_sender_masked=str(top.get("counterparty_masked") or "Người chuyển"),
        evidence_amount_vi=f"Số tiền chuyển khoản {format_vnd(int(top['amount_vnd']))} khớp với giá trị đơn.",
        evidence_time_vi=f"Ngày ghi có sao kê {top['booking_date']} nằm sát thời điểm đặt hàng.",
        evidence_sender_vi=f"Người chuyển (đã ẩn PII): {top.get('counterparty_masked') or 'Người chuyển'} · {', '.join(top.get('match_reasons') or [])}.",
        rationale_vi=(
            f"Ứng viên {top['statement_line_id']} đạt mức khớp {top['confidence_pct']}% "
            f"({', '.join(top.get('match_reasons') or ['Khớp số tiền & thời gian'])}). "
            "Cần kế toán / chủ cửa hàng xác nhận trước khi chốt đối soát."
        ),
        confidence=round(min(0.99, float(top.get("confidence_pct", 70)) / 100.0), 2),
        requires_human_confirmation=True,
    )

    if not isinstance(raw_decision, dict):
        return baseline.model_dump(mode="json"), interventions

    picked_id = str(raw_decision.get("selected_statement_line_id") or "").strip()
    if picked_id not in cand_by_id:
        if picked_id:
            interventions.append(
                f"AI chọn mã sao kê '{picked_id}' không nằm trong danh sách ứng viên — khôi phục ứng viên chuẩn {top['statement_line_id']}."
            )
        return baseline.model_dump(mode="json"), interventions

    picked = cand_by_id[picked_id]
    valid_vnd = (allowed_vnd or set()) | {0, int(picked["amount_vnd"])}

    def _safe_field(key: str, default_val: str) -> str:
        raw_val = raw_decision.get(key)
        if not isinstance(raw_val, str) or not raw_val.strip():
            return default_val
        cleaned = sanitize_pii(raw_val.strip())
        bad_vnd = extract_prose_vnd(cleaned) - valid_vnd
        if bad_vnd:
            interventions.append(
                f"GR-03 chặn số tiền sai lệch trong mục {key} của khớp mờ — khôi phục bằng chứng chuẩn."
            )
            return default_val
        return cleaned

    validated = UnclearMatchDecision(
        selected_statement_line_id=picked_id,
        candidate_amount_vnd=int(picked["amount_vnd"]),
        candidate_booking_date=str(picked["booking_date"]),
        candidate_sender_masked=str(picked.get("counterparty_masked") or "Người chuyển"),
        evidence_amount_vi=_safe_field(
            "evidence_amount_vi", f"Số tiền {format_vnd(int(picked['amount_vnd']))} khớp chứng từ sao kê."
        ),
        evidence_time_vi=_safe_field("evidence_time_vi", f"Ngày sao kê {picked['booking_date']}."),
        evidence_sender_vi=_safe_field(
            "evidence_sender_vi", f"Người chuyển: {picked.get('counterparty_masked') or 'Người chuyển'}."
        ),
        rationale_vi=_safe_field("rationale_vi", baseline.rationale_vi),
        confidence=_clamp_confidence(
            raw_decision.get("confidence"),
            round(min(0.99, float(picked.get("confidence_pct", 70)) / 100.0), 2),
        ),
        requires_human_confirmation=True,
    )
    return validated.model_dump(mode="json"), interventions


def verify_root_cause_second_opinion(
    raw_opinion: Any,
    *,
    python_root_cause: str,
    valid_root_causes: set[str] | None = None,
) -> dict[str, Any]:
    """Validate AI second opinion strictly.

    - If no live AI opinion was provided (`raw_opinion is None`), returns `opinion_status = "NOT_EVALUATED"`
      and `agrees_with_python = None` (never fakes AI agreement in offline/fallback mode).
    - If AI sets `agrees_with_python = False`, NEVER silently flips it to agreement even if
      `ai_proposed_root_cause` is blank or unknown — always escalates to human (`escalate_to_human = True`).
    """
    if not isinstance(raw_opinion, dict) or not isinstance(raw_opinion.get("agrees_with_python"), bool):
        return RootCauseSecondOpinion(
            opinion_status="NOT_EVALUATED",
            agrees_with_python=None,
            python_root_cause=python_root_cause,
            ai_proposed_root_cause=None,
            disagreement_reason_vi="Chưa có ý kiến AI độc lập (đang chạy chế độ nội bộ hoặc LLM không trả trường second_opinion).",
            escalate_to_human=False,
            confidence=0.0,
        ).model_dump(mode="json")

    raw_agrees = raw_opinion.get("agrees_with_python")
    agrees = bool(raw_agrees) if isinstance(raw_agrees, bool) else True

    raw_proposed = str(raw_opinion.get("ai_proposed_root_cause") or "").strip().upper()
    if raw_proposed and valid_root_causes and raw_proposed not in valid_root_causes:
        proposed: str | None = "NEEDS_HUMAN_REVIEW"
    else:
        proposed = raw_proposed or (python_root_cause if agrees else "NEEDS_HUMAN_REVIEW")

    # Only treat as agreed if AI explicitly agreed AND did not propose a different root cause
    if agrees and proposed and proposed != python_root_cause:
        agrees = False

    reason = sanitize_pii(str(raw_opinion.get("disagreement_reason_vi") or "").strip())
    if not agrees and not reason:
        reason = (
            f"AI không đồng ý với phân loại '{python_root_cause}' của Python "
            f"(đề xuất xem xét: '{proposed or 'NEEDS_HUMAN_REVIEW'}') — chuyển cho nhân sự đối soát kiểm tra."
        )

    validated = RootCauseSecondOpinion(
        opinion_status="AGREED" if agrees else "DISAGREED_ESCALATED",
        agrees_with_python=agrees,
        python_root_cause=python_root_cause,
        ai_proposed_root_cause=proposed,
        disagreement_reason_vi=reason,
        escalate_to_human=not agrees,
        confidence=_clamp_confidence(raw_opinion.get("confidence"), 0.9 if agrees else 0.78),
    )
    return validated.model_dump(mode="json")


def verify_owner_answer(
    raw_answer: Any,
    *,
    baseline: dict[str, Any],
    allowed_vnd: set[int],
    allowed_ids: set[str],
) -> tuple[dict[str, Any], list[str]]:
    """Verify Household Owner Q&A prose strictly for VND accuracy and genuine record ID citations."""
    interventions: list[str] = []
    if not isinstance(raw_answer, dict):
        interventions.append("LLM không trả đúng JSON — khôi phục câu trả lời chuẩn từ số liệu Python.")
        return baseline, interventions

    merged = dict(baseline)
    for key in ("plain_answer_vi", "period_comparison_vi", "action_tip_vi"):
        val = raw_answer.get(key)
        if not isinstance(val, str) or not val.strip():
            continue
        cleaned = sanitize_pii(val.strip())
        bad_vnd = extract_prose_vnd(cleaned) - allowed_vnd
        mentioned_ids = set(_RECORD_ID_PATTERN.findall(cleaned))
        bad_ids = mentioned_ids - allowed_ids
        if bad_vnd:
            interventions.append(
                f"GR-03 chặn số tiền sai lệch trong {key} ({', '.join(format_vnd(x) for x in sorted(bad_vnd)[:2])})."
            )
            continue
        if bad_ids:
            interventions.append(
                f"GR-04 chặn mã chứng từ không tồn tại trong {key} ({', '.join(sorted(bad_ids)[:2])})."
            )
            continue
        merged[key] = cleaned

    raw_cited = raw_answer.get("cited_record_ids")
    if isinstance(raw_cited, list):
        valid_cited = [str(x).strip() for x in raw_cited if str(x).strip() in allowed_ids]
        invalid_cited = [
            str(x).strip()
            for x in raw_cited
            if str(x).strip() and str(x).strip() not in allowed_ids
        ]
        if invalid_cited:
            interventions.append(f"GR-04 loại bỏ mã không tồn tại: {', '.join(invalid_cited[:3])}.")
        if valid_cited:
            merged["cited_record_ids"] = list(dict.fromkeys(valid_cited))

    # Validate final assembled object through strict Pydantic schema
    validated = HouseholdOwnerAnswer(
        plain_answer_vi=str(merged["plain_answer_vi"]),
        period_comparison_vi=str(merged.get("period_comparison_vi") or ""),
        action_tip_vi=str(merged.get("action_tip_vi") or ""),
        key_drivers=[OwnerKeyDriver(**d) for d in (merged.get("key_drivers") or [])],
        cited_record_ids=[str(x) for x in merged.get("cited_record_ids") or []],
        confidence=_clamp_confidence(merged.get("confidence"), 0.94),
    )
    return validated.model_dump(mode="json"), interventions
