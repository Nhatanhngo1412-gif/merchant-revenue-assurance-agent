"""RevGuard FastAPI, Maker-Checker Approval, Append-Only Audit & Consent Gate (US-08 + US-10)."""

from api.approval import (
    ApprovalNotFoundError,
    MakerCheckerError,
    ProofRequiredError,
    RejectReasonRequiredError,
    close_approval,
    create_approval,
    get_approval,
    get_approval_case,
    list_approval_cases,
    list_approvals,
    submit_approval,
)
from api.audit import list_audit_events, record_audit_event
from api.consent import get_consents, is_consent_granted, set_consent


def __getattr__(name: str):
    if name == "app":
        from api.main import app as _app

        return _app
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")

__all__ = [
    "ApprovalNotFoundError",
    "MakerCheckerError",
    "ProofRequiredError",
    "RejectReasonRequiredError",
    "app",
    "close_approval",
    "create_approval",
    "get_approval",
    "get_approval_case",
    "get_consents",
    "is_consent_granted",
    "list_approval_cases",
    "list_approvals",
    "list_audit_events",
    "record_audit_event",
    "set_consent",
    "submit_approval",
]
