"""API v1 top-level router aggregation."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import health
from app.api.v1.endpoints import agent, approvals, governance, reconciliation, session

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(session.router)
api_v1_router.include_router(reconciliation.router)
api_v1_router.include_router(agent.router)
api_v1_router.include_router(approvals.router)
api_v1_router.include_router(governance.router)
