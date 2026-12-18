"""Base service class providing shared repository access and audit helpers."""

from __future__ import annotations

from app.core.client import DatabaseClient
from app.repositories.domain_repositories import (
    ApprovalRepository,
    AuditRepository,
    ConsentRepository,
    MerchantRepository,
    ReconciliationRepository,
)


class BaseService:
    """Foundation class for all RevGuard domain services."""

    def __init__(self, db: DatabaseClient) -> None:
        self.db = db
        self.merchants = MerchantRepository(db)
        self.reconciliation = ReconciliationRepository(db)
        self.approvals = ApprovalRepository(db)
        self.consents = ConsentRepository(db)
        self.audit = AuditRepository(db)
