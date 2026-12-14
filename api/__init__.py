"""RevGuard FastAPI, Maker-Checker Approval, Append-Only Audit & Consent Gate (US-08)."""

from api.approval import (
    ApprovalNotFoundError,
    MakerCheckerError,
    ProofRequiredError,
    close_approval,
    create_approval,
    get_approval,
    list_approvals,
    submit_approval,
)
from api.audit import list_audit_events, record_audit_event
from api.consent import get_consents, is_consent_granted, set_consent
from api.main import app

__all__ = [
    "ApprovalNotFoundError",
    "MakerCheckerError",
    "ProofRequiredError",
    "app",
    "close_approval",
    "create_approval",
    "get_approval",
    "get_consents",
    "is_consent_granted",
    "list_approvals",
    "list_audit_events",
    "record_audit_event",
    "set_consent",
    "submit_approval",
]
