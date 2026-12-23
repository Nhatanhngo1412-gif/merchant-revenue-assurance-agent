"""Session, RBAC Role Catalog, Merchant Directory, and Official Benchmark endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.core.client import DatabaseClient
from app.dependencies import get_db_client
from app.models.base import GOLDEN_SANDBOX_ORDERS, ROLE_CATALOG
from app.repositories.domain_repositories import MerchantRepository, ReconciliationRepository

router = APIRouter(tags=["Session & Directory"])


@router.get("/roles")
async def list_roles() -> dict[str, Any]:
    return {"roles": ROLE_CATALOG, "golden_orders": GOLDEN_SANDBOX_ORDERS}


@router.get("/merchants")
async def list_merchants(db: DatabaseClient = Depends(get_db_client)) -> dict[str, Any]:
    repo = MerchantRepository(db)
    merchants = await repo.list_directory()
    return {"count": len(merchants), "merchants": merchants}


@router.get("/benchmarks")
async def get_official_benchmarks(db: DatabaseClient = Depends(get_db_client)) -> dict[str, Any]:
    repo = ReconciliationRepository(db)
    return await repo.get_benchmarks()
