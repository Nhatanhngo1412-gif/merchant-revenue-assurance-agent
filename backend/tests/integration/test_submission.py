"""Contract checks shared by the on-premise app and the submission documents."""

from datetime import date, timedelta
from pathlib import Path

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.config.settings import get_settings
from app.services.dataset_compiler import get_compiled_dataset
from app.services.decision_layer import (
    ChannelAdvisoryDecision,
    HouseholdOwnerAnswer,
    RootCauseSecondOpinion,
    UnclearMatchDecision,
    verify_root_cause_second_opinion,
)
from tests.conftest import role_headers


def test_strict_decisions_no_assumed_agreement() -> None:
    for schema in (ChannelAdvisoryDecision, UnclearMatchDecision, RootCauseSecondOpinion, HouseholdOwnerAnswer):
        assert schema.model_config["strict"] is True
        assert schema.model_config["extra"] == "forbid"
    with pytest.raises(ValidationError):
        UnclearMatchDecision.model_validate({"confidence": "0.8"})
    with pytest.raises(ValidationError):
        UnclearMatchDecision.model_validate({"confidence": 0.8, "extra_field": 1})
    for opinion in (None, {}, {"agrees_with_python": "false"}):
        result = verify_root_cause_second_opinion(opinion, python_root_cause="IN_TRANSIT")
        assert result["opinion_status"] == "NOT_EVALUATED"
        assert result["agrees_with_python"] is None
    assert verify_root_cause_second_opinion(
        {"agrees_with_python": False}, python_root_cause="IN_TRANSIT"
    )["escalate_to_human"]


@pytest.mark.parametrize("mid", ["MCH-018", "MCH-005", "MCH-030"])
async def test_provider_rollups_and_windows(api_client: AsyncClient, mid: str) -> None:
    h = {**role_headers("merchant_owner", mid), "X-RevGuard-LLM-Mode": "offline"}
    base = f"/api/v1/merchants/{mid}"
    ws = (await api_client.get(base + "/workspace", headers=h)).json()
    adv = (await api_client.post(base + "/advisory", headers=h, json={})).json()
    compiled = get_compiled_dataset(str(get_settings().resolved_dataset_dir()))
    orders = [o for o in compiled.reconciled_by_oid.values() if o["merchant_id"] == mid]
    assert any(len(c["provider_metrics"]) > 1 for c in ws["channels_6"])
    for ch in ws["channels_6"]:
        metrics = ch["provider_metrics"]
        assert sum(p["orders"] for p in metrics) == ch["orders"]
        assert sum(p["leakage_vnd"] for p in metrics) == ch["leakage_vnd"]
        if not metrics:
            continue
        rank = next(r for r in adv["channel_rankings"] if r["channel_key"] == ch["key"])
        assert metrics == rank["provider_metrics"] == adv["provider_metrics"][ch["key"]]
        for p in metrics:
            rows = [o for o in orders if o["channel_group"] == ch["key"] and (o["provider_code"] or "UNASSIGNED") == p["provider_code"]]
            assert len(rows) == p["orders"]
            days = [o["settled_days"] for o in rows if o.get("settled_days") is not None]
            assert p["avg_settlement_days"] == (round(sum(days) / len(days), 1) if days else None)
    if mid == "MCH-005":
        assert adv["channel_rankings"][0]["decision"] == "REDUCE_OR_DROP"
    qa = (await api_client.post(base + "/ask-owner", headers=h, json={})).json()
    comparison = qa["period_comparison"]
    end = max(date.fromisoformat(o["order_time"][:10]) for o in orders)
    for label in ("recent", "previous"):
        start = end - timedelta(days=6)
        assert comparison[label + "_start"] == start.isoformat()
        assert comparison[label + "_end"] == end.isoformat()
        assert comparison[label + "_period_received_vnd"] == sum(
            o["actual_received_vnd"] for o in orders if start <= date.fromisoformat(o["order_time"][:10]) <= end
        )
        end = start - timedelta(days=1)


async def test_prompt_parity_and_offline_status(api_client: AsyncClient) -> None:
    doc = (Path(__file__).resolve().parents[3] / "prompt" / "Prompt_Engineering_Doc.md").read_text(encoding="utf8")
    spec = (await api_client.get("/api/v1/agent/spec")).json()
    for key in ("investigation", "advisory", "owner_qa"):
        assert spec["system_prompt_" + key] in doc
    result = await api_client.post(
        "/api/v1/merchants/MCH-036/orders/ORD-00186/investigate", json={},
        headers={**role_headers("merchant_owner", "MCH-036"), "X-RevGuard-LLM-Mode": "offline"},
    )
    inv = result.json()["investigation"]
    assert inv["second_opinion"]["opinion_status"] == "NOT_EVALUATED"
    assert inv["transfer_candidates"][0]["statement_line_id"] == "BNK-001779"
    assert inv["unclear_match_decision"]["requires_human_confirmation"] is True