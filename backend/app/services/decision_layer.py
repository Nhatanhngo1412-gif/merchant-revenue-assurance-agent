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
_RECORD_ID_PATTERN = re.compile(r"\b(?:ORD|CTR|PAY|TXN|STL|BNK|SHP|GL|JNL|TKT|REF)-[A-Z0-9\-]{2,16}\b")

_CJK_RE = re.compile(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]")
_FOREIGN_LEAK_RE = re.compile(
    r"\b("
    r"penjualan|kehalangan|disebabkan|mungkin|beberapa|seperti|belum|dibayar|atau|"
    r"investigasi|transaksi|pembayaran|pelanggan|keuangan|perusahaan|masalah|karena|"
    r"dengan|untuk|yang|tidak|adalah|dapat|hanya|harus|dalam|tersebut|setelah|sebelum|"
    r"akan|juga|bisa|sudah|tetapi|kalau|lebih|kurang|terjadi|halo|"
    r"worries|sorry|however|therefore|regarding|summary"
    r")\b",
    re.IGNORECASE,
)


def detect_foreign_language_leak(text: str) -> list[str]:
    """Detect accidental CJK / Indonesian / English-prose leakage in Vietnamese owner answers."""
    if not text:
        return []
    leaks: list[str] = []
    if _CJK_RE.search(text):
        leaks.append("ký tự CJK")
    for m in _FOREIGN_LEAK_RE.findall(text):
        tok = str(m).lower()
        if tok not in leaks:
            leaks.append(tok)
    return leaks[:4]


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

        # Generic domain policy guardrails (zero shop hardcoding):
        # 1) Never recommend ADD_CHANNEL for an already-active channel (orders > 0).
        # 2) Never recommend KEEP_CURRENT or ADD_CHANNEL for a channel with excessive effective fee (>= 15%).
        # 3) Never recommend REDUCE_OR_DROP for a healthy low-fee channel (< 3% fee, >= 85% match, 0 leakage).
        m_orders = int((base_item.get("metrics") or {}).get("orders") or 0)
        m_fee = float((base_item.get("metrics") or {}).get("effective_fee_pct") or 0.0)
        m_match = float((base_item.get("metrics") or {}).get("match_rate_pct") or 0.0)
        m_leakage = int((base_item.get("metrics") or {}).get("leakage_vnd") or 0)
        if m_orders > 0 and raw_dec == "ADD_CHANNEL":
            interventions.append(
                f"Chặn quyết định vô lý ADD_CHANNEL cho kênh {base_item['channel_label']} đã có {m_orders} đơn — giữ quyết định chuẩn Python ({base_item['decision']})."
            )
            raw_dec = base_item["decision"]
        elif m_fee >= 15.0 and raw_dec in {"KEEP_CURRENT", "ADD_CHANNEL"}:
            interventions.append(
                f"Chặn quyết định {raw_dec} cho kênh {base_item['channel_label']} có phí thực tế cao ({m_fee:.2f}%) — bắt buộc gắn REDUCE_OR_DROP."
            )
            raw_dec = "REDUCE_OR_DROP"
        elif (
            m_orders > 0
            and m_fee < 3.0
            and m_match >= 85.0
            and m_leakage == 0
            and raw_dec == "REDUCE_OR_DROP"
        ):
            interventions.append(
                f"Chặn quyết định vô lý REDUCE_OR_DROP cho kênh {base_item['channel_label']} đang ổn định (phí {m_fee:.2f}%, khớp {m_match:.1f}%, lệch 0 ₫) — đổi về KEEP_CURRENT."
            )
            raw_dec = "KEEP_CURRENT"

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

    # Order rankings by operational urgency (high-fee/leakage action channels first, clean KEEP_CURRENT after)
    severity_order = {"REDUCE_OR_DROP": 0, "SWITCH_PROVIDER": 1, "ADD_CHANNEL": 2, "KEEP_CURRENT": 3}
    verified.sort(
        key=lambda r: (
            severity_order.get(r["decision"], 2),
            -float((r.get("metrics") or {}).get("effective_fee_pct") or 0.0),
            -int((r.get("metrics") or {}).get("leakage_vnd") or 0),
            r["channel_key"],
        )
    )
    for new_rank, r in enumerate(verified, start=1):
        r["rank"] = new_rank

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


_P0_WRONG_REFUND_ADVICE_RE = re.compile(
    r"(?:kh[oô]ng\s+c[ầa]n\s+(?:tr[ảa]|ho[àa]n)\s+(?:ti[ềe]n\s+)?(?:l[ạa]i\s+)?(?:cho\s+)?kh[áa]ch"
    r"|s[ẽe]\s+gi[ữư]\s+ti[ềe]n\s+kh[áa]ch)",
    re.IGNORECASE,
)
_FALSE_WRITE_CLAIM_RE = re.compile(
    r"(?:đ[ãa]\s+(?:t[ựư]\s+)?(?:kh[ớo]p\s+v[àa]o\s+s[ổo]|đ[ượo]c\s+ch[ốo]t|ch[ốo]t\s+s[ổo]|b[ậa]t\s+(?:chia\s+s[ẻe]|consent)|ho[àa]n\s+ti[ềe]n\s+cho\s+kh[áa]ch|chuy[ểe]n\s+kho[ảa]n\s+ho[àa]n))",
    re.IGNORECASE,
)
_CASH_DRAWER_BLAME_BANK_RE = re.compile(
    r"(?:do\s+ng[âa]n\s+h[àa]ng|ng[âa]n\s+h[àa]ng\s+(?:ch[ưu]a\s+ghi\s+nh[ậa]n|thu\s+thi[ếe]u|tr[ừu]\s+nh[ầa]m|l[àa]m\s+m[ấa]t))",
    re.IGNORECASE,
)
_AML_SELF_CONTRADICTION_RE = re.compile(
    r"l[àa]\s+doanh\s+thu\s+b[áa]n\s+h[àa]ng.{0,60}(?:nh[ưu]ng|tuy\s+nhi[êe]n)\s+kh[oô]ng\s+ph[ảa]i",
    re.IGNORECASE,
)


def verify_owner_answer(
    raw_answer: Any,
    *,
    baseline: dict[str, Any],
    allowed_vnd: set[int],
    allowed_ids: set[str],
    allowed_pcts: set[float] | None = None,
    has_p0_customer_money: bool = False,
    has_duplicate_capture: bool = False,
    has_cash_drawer_short_target: bool = False,
    is_aml_target: bool = False,
) -> tuple[dict[str, Any], list[str]]:
    """Verify Household Owner Q&A prose strictly for VND accuracy and genuine record ID citations."""
    interventions: list[str] = []
    if not isinstance(raw_answer, dict):
        interventions.append("LLM không trả đúng JSON — khôi phục câu trả lời chuẩn từ số liệu Python.")
        return baseline, interventions

    merged = dict(baseline)
    plain_valid = False
    for key in ("plain_answer_vi", "period_comparison_vi", "action_tip_vi"):
        if key not in raw_answer:
            if key != "plain_answer_vi":
                merged[key] = ""
            continue
        val = raw_answer.get(key)
        if not isinstance(val, str):
            if key != "plain_answer_vi":
                merged[key] = ""
            continue
        cleaned = sanitize_pii(val.strip())
        if not cleaned:
            # Allow AI to intentionally leave optional sections blank (e.g. casual greeting "hello")
            if key != "plain_answer_vi":
                merged[key] = ""
            continue
        bad_vnd = extract_prose_vnd(cleaned) - allowed_vnd
        bad_pct = verify_prose_percentages(cleaned, allowed_pcts) if allowed_pcts is not None else []
        mentioned_ids = set(_RECORD_ID_PATTERN.findall(cleaned))
        bad_ids = mentioned_ids - allowed_ids
        foreign_leaks = detect_foreign_language_leak(cleaned)
        if bad_vnd:
            interventions.append(
                f"GR-03 chặn số tiền sai lệch trong {key} ({', '.join(format_vnd(x) for x in sorted(bad_vnd)[:2])})."
            )
            continue
        if bad_pct:
            interventions.append(
                f"GR-03 chặn tỷ lệ phần trăm sai lệch trong {key} ({', '.join(f'{x}%' for x in bad_pct[:2])})."
            )
            continue
        if bad_ids:
            interventions.append(
                f"GR-04 chặn mã chứng từ không tồn tại trong {key} ({', '.join(sorted(bad_ids)[:2])})."
            )
            continue
        if foreign_leaks:
            interventions.append(
                f"GR-03 chặn từ ngữ ngoại lai ({', '.join(foreign_leaks[:3])}) trong {key} — khôi phục bản tiếng Việt chuẩn."
            )
            continue
        if _P0_WRONG_REFUND_ADVICE_RE.search(cleaned):
            interventions.append(
                f"GR-03 chặn tư vấn ngược nguyên tắc Tiền khách hàng ưu tiên P0 trong {key} — cửa hàng không được giữ thừa tiền khách."
            )
            continue
        if _FALSE_WRITE_CLAIM_RE.search(cleaned):
            interventions.append(
                f"GR-06 chặn phát ngôn AI tự nhận đã thực thi hành động ghi/chốt sổ trong {key} — trợ lý chỉ có quyền đọc."
            )
            continue
        if has_cash_drawer_short_target and _CASH_DRAWER_BLAME_BANK_RE.search(cleaned):
            interventions.append(
                f"GR-03 chặn quy kết sai cho ngân hàng trong {key} — đây là hụt két tiền mặt thu ngân nội bộ (CASH_DRAWER_SHORT)."
            )
            continue
        if is_aml_target and _AML_SELF_CONTRADICTION_RE.search(cleaned):
            interventions.append(
                f"GR-03 chặn câu tự mâu thuẫn về khoản nạp vốn ngoài bán hàng (AML) trong {key}."
            )
            continue
        if not has_duplicate_capture and "hoàn phí trùng" in cleaned.lower():
            interventions.append(
                f"GR-03 chặn nội dung lạc ngữ cảnh ('hoàn phí trùng') trong {key} — cửa hàng này không có đơn thu trùng."
            )
            continue
        merged[key] = cleaned
        if key == "plain_answer_vi":
            plain_valid = True

    prose_mentioned_ids = [
        rid
        for rid in dict.fromkeys(
            _RECORD_ID_PATTERN.findall(
                f"{merged.get('plain_answer_vi') or ''} {merged.get('action_tip_vi') or ''}"
            )
        )
        if rid in allowed_ids
    ]
    raw_cited = raw_answer.get("cited_record_ids")
    if isinstance(raw_cited, list):
        valid_cited = [str(x).strip() for x in raw_cited if str(x).strip() in allowed_ids]
        invalid_cited = [
            str(x).strip() for x in raw_cited if str(x).strip() and str(x).strip() not in allowed_ids
        ]
        if invalid_cited:
            interventions.append(f"GR-04 loại bỏ mã không tồn tại: {', '.join(invalid_cited[:3])}.")
        combined_cited = list(dict.fromkeys(valid_cited + prose_mentioned_ids))
        if combined_cited:
            merged["cited_record_ids"] = combined_cited
        elif plain_valid and len(raw_cited) == 0:
            merged["cited_record_ids"] = []
            merged["key_drivers"] = []
    elif plain_valid:
        merged["cited_record_ids"] = prose_mentioned_ids
        if not prose_mentioned_ids:
            merged["key_drivers"] = []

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
