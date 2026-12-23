"""Unit tests for integer-VND math, VN 2026 business calendar, PII masking, 22 root causes, and Deliverable #8 parity."""

from __future__ import annotations

from datetime import date, datetime
from pathlib import Path

import pytest

from app.config.settings import get_settings
from app.services.contract_math import (
    add_business_days_vn,
    assert_no_raw_pii,
    btc_base_date,
    round_bps_vnd,
    sanitize_pii,
)
from app.services.dataset_compiler import get_compiled_dataset
from app.services.prompt_registry import (
    OPENAI_READONLY_TOOLS,
    PROMPT_VERSION,
    READONLY_TOOL_NAMES,
    SYSTEM_PROMPT_ADVISORY,
    SYSTEM_PROMPT_INVESTIGATION,
    WRITE_VERB_DENYLIST,
)


def test_strict_integer_vnd_math_rejects_float_and_bool() -> None:
    assert round_bps_vnd(436_000, 150) == 6_540
    assert round_bps_vnd(931_000, 88) == 8_193
    assert round_bps_vnd(0, 150) == 0

    with pytest.raises(TypeError):
        round_bps_vnd(100_000.5, 150)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        round_bps_vnd(True, 150)  # type: ignore[arg-type]


def test_vn_business_calendar_holidays_and_cutoff() -> None:
    # National Day 02/09/2026 rolls base date to 03/09/2026; + 7 BD = 14/09/2026 (ORD-00047)
    ts_holiday = datetime.fromisoformat("2026-09-02T11:05:28+07:00")
    base_d = btc_base_date(ts_holiday, 17)
    assert base_d == date(2026, 9, 3)
    assert add_business_days_vn(base_d, 7) == date(2026, 9, 14)

    # Saturday after 17:00 cut-off rolls to Monday 23/11/2026; + 7 BD = 02/12/2026 (ORD-02186)
    ts_sat_evening = datetime.fromisoformat("2026-11-21T18:58:13+07:00")
    base_sat = btc_base_date(ts_sat_evening, 17)
    assert base_sat == date(2026, 11, 23)
    assert add_business_days_vn(base_sat, 7) == date(2026, 12, 2)


def test_decree_13_pii_masking_and_leak_guard() -> None:
    raw = {
        "customer_name": "Nguyễn Thị Minh Châu",
        "customer_phone": "0987654321",
        "customer_address": "128 Nguyễn Thị Minh Khai, Quận 3, TP.HCM",
        "bank_account_no": "19038899112233",
        "memo": "CK don hang SĐT 0912345678 STK 19038899112233",
    }
    masked = sanitize_pii(raw)
    assert "Châu" not in masked["customer_name"]
    assert "0987654321" not in masked["customer_phone"]
    assert "128 Nguyễn" not in masked["customer_address"]
    assert masked["bank_account_no"] == "****2233"
    assert "0912345678" not in masked["memo"]
    assert "19038899112233" not in masked["memo"]

    with pytest.raises(ValueError):
        assert_no_raw_pii("Khách Nguyễn Thị Minh Châu SĐT 0987654321", ["0987654321"])


def test_official_dataset_benchmarks_50_of_50_and_22_root_causes() -> None:
    compiler = get_compiled_dataset(str(get_settings().resolved_dataset_dir()))
    bench = compiler.benchmark_payload()
    assert bench["total_merchants"] == 40
    assert bench["total_orders"] == 2400
    assert bench["practice_t2_payouts"]["total"] == 50
    assert bench["practice_t2_payouts"]["matched"] == 50
    assert bench["cod_shipments_verified"] == 145
    assert bench["root_causes_total"] == 22


def test_deliverable_8_prompt_doc_matches_code() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    doc_text = (repo_root / "prompt" / "Prompt_Engineering_Doc.md").read_text(encoding="utf-8")

    assert PROMPT_VERSION in doc_text
    assert len(OPENAI_READONLY_TOOLS) == 8
    for tool_name in READONLY_TOOL_NAMES:
        assert tool_name in doc_text
        assert not any(v in tool_name.lower() for v in WRITE_VERB_DENYLIST)

    # Core paragraphs of BOTH SYSTEM_PROMPT_INVESTIGATION and SYSTEM_PROMPT_ADVISORY must appear verbatim
    inv_first_line = SYSTEM_PROMPT_INVESTIGATION.splitlines()[0].strip()
    adv_first_line = SYSTEM_PROMPT_ADVISORY.splitlines()[0].strip()
    assert inv_first_line in doc_text
    assert adv_first_line in doc_text


def test_llm_endpoint_ssrf_guard_blocks_metadata_and_invalid_schemes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.client import validate_llm_endpoint_url
    from app.core.exceptions import UpstreamLLMError

    assert validate_llm_endpoint_url("https://api.openai.com/v1/chat/completions").startswith("https://")

    with pytest.raises(UpstreamLLMError):
        validate_llm_endpoint_url("file:///etc/passwd")

    with pytest.raises(UpstreamLLMError):
        validate_llm_endpoint_url("http://169.254.169.254/latest/meta-data")

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("ALLOW_PRIVATE_LLM_ENDPOINTS", raising=False)
    with pytest.raises(UpstreamLLMError):
        validate_llm_endpoint_url("http://127.0.0.1:8000/v1/chat/completions")
    with pytest.raises(UpstreamLLMError):
        validate_llm_endpoint_url("https://10.0.0.5/v1/chat/completions")

    # 100% Local On-Premise Bank VPC mode: ALLOW_PRIVATE_LLM_ENDPOINTS=true permits local Ollama/vLLM
    # while STILL blocking cloud metadata IPs!
    monkeypatch.setenv("ALLOW_PRIVATE_LLM_ENDPOINTS", "true")
    assert validate_llm_endpoint_url("http://localhost:11434/v1/chat/completions").startswith(
        "http://localhost"
    )
    assert validate_llm_endpoint_url("http://ollama:11434/v1/chat/completions").startswith("http://ollama")
    with pytest.raises(UpstreamLLMError):
        validate_llm_endpoint_url("http://169.254.169.254/latest/meta-data")
