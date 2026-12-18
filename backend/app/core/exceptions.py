"""Domain exceptions and structured FastAPI HTTP error handlers."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class RevGuardError(Exception):
    """Base domain error mapped deterministically to an HTTP status and error code."""

    status_code: int = 400
    error_code: str = "REVGUARD_ERROR"

    def __init__(self, message: str, *, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class TenantIsolationError(RevGuardError):
    """Raised when an actor attempts cross-merchant data access (HTTP 403)."""

    status_code = 403
    error_code = "TENANT_ISOLATION_VIOLATION"


class RolePermissionError(RevGuardError):
    """Raised when an RBAC persona lacks permission for an action (HTTP 403)."""

    status_code = 403
    error_code = "RBAC_PERMISSION_DENIED"


class ResourceNotFoundError(RevGuardError):
    """Raised when a merchant, order, or approval record does not exist (HTTP 404)."""

    status_code = 404
    error_code = "RESOURCE_NOT_FOUND"


class MakerCheckerConflictError(RevGuardError):
    """Raised when Maker-Checker dual-control policy is violated (HTTP 409)."""

    status_code = 409
    error_code = "MAKER_CHECKER_CONFLICT"


class DomainValidationError(RevGuardError):
    """Raised when business input fails domain invariants such as missing proof_ref (HTTP 422)."""

    status_code = 422
    error_code = "DOMAIN_VALIDATION_ERROR"


class ToolNotAllowedError(RevGuardError):
    """Raised if any non-allowlisted or write tool is requested in the AI sandbox (HTTP 400)."""

    status_code = 400
    error_code = "TOOL_NOT_ALLOWED"


class UpstreamLLMError(RevGuardError):
    """Raised when a user-supplied custom LLM API fails connectivity or auth (HTTP 502)."""

    status_code = 502
    error_code = "UPSTREAM_LLM_ERROR"


def register_exception_handlers(app: FastAPI) -> None:
    """Attach uniform JSON error handlers matching Deliverable #7 OpenAPI contract."""

    @app.exception_handler(RevGuardError)
    async def handle_revguard_error(_request: Request, exc: RevGuardError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": exc.message,
                "error": {
                    "code": exc.error_code,
                    "message": exc.message,
                    "details": exc.details,
                },
            },
        )
