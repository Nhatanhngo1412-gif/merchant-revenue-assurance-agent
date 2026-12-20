"""Health endpoint unit & HTTP tests."""

from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_v1_health_and_root_alias(api_client: AsyncClient) -> None:
    resp = await api_client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "revguard-api"
    assert body["readonly_tools_count"] == 8
    assert body["write_tools_count"] == 0
    assert len(body["readonly_tools"]) == 8
    assert body["prompt_version"] == "v2.1-hack4biz"

    root_resp = await api_client.get("/health")
    assert root_resp.status_code == 200
    assert root_resp.json()["readonly_tools_count"] == 8
