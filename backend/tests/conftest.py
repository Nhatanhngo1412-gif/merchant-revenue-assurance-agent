"""Shared pytest fixtures for isolated database and async FastAPI HTTP client."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.config.settings import get_settings
from app.core.client import DatabaseClient
from app.services.dataset_compiler import ensure_database_seeded
from main import create_app


@pytest_asyncio.fixture(scope="session")
async def master_seeded_sqlite(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Compile and seed the 2,400-order dataset once per test session into a golden SQLite template."""
    db_file = tmp_path_factory.mktemp("golden_db") / "revguard_template.db"
    db_client = DatabaseClient(backend="sqlite", sqlite_path=db_file)
    dataset_dir = get_settings().resolved_dataset_dir()
    await ensure_database_seeded(db_client, dataset_dir)
    return db_file


@pytest_asyncio.fixture()
async def api_client(master_seeded_sqlite: Path, tmp_path: Path) -> AsyncClient:
    """Provide an isolated writable DB copy and httpx.AsyncClient per test function."""
    isolated_db = tmp_path / "test_revguard.db"
    shutil.copy2(master_seeded_sqlite, isolated_db)

    application = create_app()
    application.state.db_client = DatabaseClient(backend="sqlite", sqlite_path=isolated_db)
    application.state.db_seeded = True

    transport = ASGITransport(app=application)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client


def role_headers(
    role: str,
    merchant_id: str = "MCH-018",
    actor: str | None = None,
) -> dict[str, str]:
    from urllib.parse import quote

    headers = {
        "X-RevGuard-Role": role,
        "X-RevGuard-Merchant": merchant_id,
    }
    if actor:
        headers["X-RevGuard-Actor"] = quote(actor)
    return headers
