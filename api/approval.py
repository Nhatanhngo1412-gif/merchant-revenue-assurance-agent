"""US-08 — Maker-Checker 2-layer Approval workflow backed by SQLite `approvals` table.

Invariants enforced server-side:
- `create_approval(proposal)` -> `PENDING` (enforcing required_approvers == 2 for > 1,000,000 VND,
  P0 customer money, or BOOK_VS_PAYOUT book changes).
- `submit_approval(approval_id, approver_name)`:
  - When `required_approvers == 2` and only `approver_1` signs -> `AWAITING_SECOND_APPROVER`.
  - Second approver MUST be a distinct named human (case-insensitive check) -> `APPROVED`.
- `close_approval(approval_id, proof_ref)`:
  - Refuses closure if `proof_ref` is empty or blank (Closure only with proof).
  - Refuses closure unless the approval has already reached `APPROVED`.
- Every state transition appends an immutable row to `audit_log`.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Optional
from uuid import uuid4

from analyze.tenant_guard import TenantIsolationError
from api.audit import record_audit_event
from data.database import get_connection
from data.schemas import (
    AgentProposal,
    ApprovalRecord,
    ApprovalStatus,
    ExceptionCode,
    MAKER_CHECKER_THRESHOLD_VND,
    Priority,
)


class MakerCheckerError(ValueError):
    """Raised when an approval or closure attempt violates Maker-Checker policy."""


class ProofRequiredError(MakerCheckerError):
    """Raised when attempting to close an approval without a non-empty proof reference."""


class ApprovalNotFoundError(KeyError):
    """Raised when an approval_id does not exist."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _row_to_record(row: sqlite3.Row) -> ApprovalRecord:
    return ApprovalRecord(
        approval_id=row["approval_id"],
        proposal_id=row["proposal_id"],
        merchant_id=row["merchant_id"],
        order_id=row["order_id"],
        required_approvers=int(row["required_approvers"]),
        approver_1=row["approver_1"],
        approver_1_at=datetime.fromisoformat(row["approver_1_at"]) if row["approver_1_at"] else None,
        approver_2=row["approver_2"],
        approver_2_at=datetime.fromisoformat(row["approver_2_at"]) if row["approver_2_at"] else None,
        status=ApprovalStatus(row["status"]),
        closure_proof_ref=row["closure_proof_ref"],
    )


def _assert_tenant(record: ApprovalRecord, merchant_id: Optional[str]) -> None:
    if merchant_id is not None and record.merchant_id != merchant_id:
        raise TenantIsolationError(
            f"Cross-merchant access blocked: tenant '{merchant_id}' cannot access "
            f"approval '{record.approval_id}' belonging to '{record.merchant_id}'."
        )


def _effective_required_approvers(proposal: AgentProposal) -> int:
    must_two = (
        proposal.required_approvers >= 2
        or proposal.amount_at_stake_vnd > MAKER_CHECKER_THRESHOLD_VND
        or proposal.priority == Priority.P0
        or proposal.exception_code == ExceptionCode.BOOK_VS_PAYOUT
    )
    return 2 if must_two else 1


def create_approval(
    proposal: AgentProposal,
    *,
    actor: str = "agent:revguard",
    db_path: Optional[Path | str] = None,
) -> ApprovalRecord:
    """Create a PENDING Maker-Checker approval row for an AgentProposal and log an audit event."""
    required = _effective_required_approvers(proposal)
    record = ApprovalRecord(
        approval_id=f"APR-{proposal.order_id}-{uuid4().hex[:8].upper()}",
        proposal_id=proposal.proposal_id,
        merchant_id=proposal.merchant_id,
        order_id=proposal.order_id,
        required_approvers=required,
        status=ApprovalStatus.PENDING,
    )

    conn = get_connection(db_path)
    try:
        conn.execute(
            "INSERT INTO approvals (approval_id, proposal_id, merchant_id, order_id, "
            "required_approvers, approver_1, approver_1_at, approver_2, approver_2_at, "
            "status, closure_proof_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (
                record.approval_id,
                record.proposal_id,
                record.merchant_id,
                record.order_id,
                record.required_approvers,
                None,
                None,
                None,
                None,
                record.status.value,
                None,
            ),
        )
        record_audit_event(
            merchant_id=proposal.merchant_id,
            order_id=proposal.order_id,
            actor=actor,
            action="approval_created",
            rule_version=proposal.rule_version,
            source_record_ids=proposal.source_record_ids,
            payload={
                "approval_id": record.approval_id,
                "proposal_id": proposal.proposal_id,
                "exception_code": proposal.exception_code.value,
                "priority": proposal.priority.value,
                "amount_at_stake_vnd": proposal.amount_at_stake_vnd,
                "required_approvers": required,
                "status": record.status.value,
            },
            conn=conn,
        )
        conn.commit()
    finally:
        conn.close()
    return record


def get_approval(
    approval_id: str,
    *,
    merchant_id: Optional[str] = None,
    db_path: Optional[Path | str] = None,
) -> ApprovalRecord:
    """Load an ApprovalRecord by ID, enforcing tenant isolation when `merchant_id` is given."""
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM approvals WHERE approval_id = ?",
            (approval_id,),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        raise ApprovalNotFoundError(f"Approval '{approval_id}' not found.")
    record = _row_to_record(row)
    _assert_tenant(record, merchant_id)
    return record


def list_approvals(
    merchant_id: str,
    *,
    db_path: Optional[Path | str] = None,
) -> list[ApprovalRecord]:
    """List all approvals scoped strictly to a merchant."""
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            "SELECT * FROM approvals WHERE merchant_id = ? ORDER BY rowid DESC",
            (merchant_id,),
        ).fetchall()
    finally:
        conn.close()
    return [_row_to_record(r) for r in rows]


def submit_approval(
    approval_id: str,
    approver_name: str,
    *,
    decision: str = "approve",
    note: str = "",
    merchant_id: Optional[str] = None,
    db_path: Optional[Path | str] = None,
) -> ApprovalRecord:
    """Submit a named human approval/rejection enforcing 2-layer distinct Maker-Checker."""
    name = (approver_name or "").strip()
    if len(name) < 2:
        raise MakerCheckerError("Approver name must be a non-empty named human (at least 2 characters).")

    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM approvals WHERE approval_id = ?",
            (approval_id,),
        ).fetchone()
        if row is None:
            raise ApprovalNotFoundError(f"Approval '{approval_id}' not found.")

        current = _row_to_record(row)
        _assert_tenant(current, merchant_id)

        if current.status in (ApprovalStatus.APPROVED, ApprovalStatus.REJECTED, ApprovalStatus.CLOSED):
            raise MakerCheckerError(
                f"Approval '{approval_id}' is already in terminal/approved state '{current.status.value}'."
            )

        now = _now()
        if decision == "reject":
            updated = current.model_copy(update={"status": ApprovalStatus.REJECTED})
            audit_action = "approval_rejected"
        elif decision == "approve":
            if current.approver_1 is None:
                next_status = (
                    ApprovalStatus.APPROVED
                    if current.required_approvers == 1
                    else ApprovalStatus.AWAITING_SECOND_APPROVER
                )
                updated = ApprovalRecord(
                    approval_id=current.approval_id,
                    proposal_id=current.proposal_id,
                    merchant_id=current.merchant_id,
                    order_id=current.order_id,
                    required_approvers=current.required_approvers,
                    approver_1=name,
                    approver_1_at=now,
                    approver_2=None,
                    approver_2_at=None,
                    status=next_status,
                    closure_proof_ref=current.closure_proof_ref,
                )
                audit_action = (
                    "approval_approved"
                    if next_status == ApprovalStatus.APPROVED
                    else "approval_first_approved"
                )
            elif current.approver_2 is None:
                if current.approver_1.strip().lower() == name.lower():
                    raise MakerCheckerError(
                        "Second approver must be a distinct named human; the same person cannot approve twice."
                    )
                updated = ApprovalRecord(
                    approval_id=current.approval_id,
                    proposal_id=current.proposal_id,
                    merchant_id=current.merchant_id,
                    order_id=current.order_id,
                    required_approvers=current.required_approvers,
                    approver_1=current.approver_1,
                    approver_1_at=current.approver_1_at,
                    approver_2=name,
                    approver_2_at=now,
                    status=ApprovalStatus.APPROVED,
                    closure_proof_ref=current.closure_proof_ref,
                )
                audit_action = "approval_approved"
            else:
                raise MakerCheckerError(f"Approval '{approval_id}' already has both approvers.")
        else:
            raise MakerCheckerError(f"Unsupported decision '{decision}' (expected 'approve' or 'reject').")

        conn.execute(
            "UPDATE approvals SET approver_1 = ?, approver_1_at = ?, approver_2 = ?, "
            "approver_2_at = ?, status = ? WHERE approval_id = ?",
            (
                updated.approver_1,
                updated.approver_1_at.isoformat() if updated.approver_1_at else None,
                updated.approver_2,
                updated.approver_2_at.isoformat() if updated.approver_2_at else None,
                updated.status.value,
                updated.approval_id,
            ),
        )
        record_audit_event(
            merchant_id=updated.merchant_id,
            order_id=updated.order_id,
            actor=name,
            action=audit_action,
            source_record_ids=[updated.order_id, updated.approval_id],
            payload={
                "approval_id": updated.approval_id,
                "proposal_id": updated.proposal_id,
                "status": updated.status.value,
                "approver_1": updated.approver_1,
                "approver_2": updated.approver_2,
                "note": note,
            },
            conn=conn,
        )
        conn.commit()
        return updated
    finally:
        conn.close()


def close_approval(
    approval_id: str,
    proof_ref: Optional[str],
    *,
    actor: str = "ops:closer",
    merchant_id: Optional[str] = None,
    db_path: Optional[Path | str] = None,
) -> ApprovalRecord:
    """Close an APPROVED case — strictly refuses closure when `proof_ref` is empty."""
    cleaned_proof = (proof_ref or "").strip()
    if not cleaned_proof:
        raise ProofRequiredError(
            "Closure only with proof: non-empty `proof_ref` is required to close an approval."
        )

    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM approvals WHERE approval_id = ?",
            (approval_id,),
        ).fetchone()
        if row is None:
            raise ApprovalNotFoundError(f"Approval '{approval_id}' not found.")

        current = _row_to_record(row)
        _assert_tenant(current, merchant_id)

        if current.status != ApprovalStatus.APPROVED:
            raise MakerCheckerError(
                f"Approval '{approval_id}' cannot be closed in state '{current.status.value}'; "
                "all required Maker-Checker approvals must complete first."
            )

        updated = current.model_copy(
            update={
                "status": ApprovalStatus.CLOSED,
                "closure_proof_ref": cleaned_proof,
            }
        )
        conn.execute(
            "UPDATE approvals SET status = ?, closure_proof_ref = ? WHERE approval_id = ?",
            (updated.status.value, updated.closure_proof_ref, updated.approval_id),
        )
        record_audit_event(
            merchant_id=updated.merchant_id,
            order_id=updated.order_id,
            actor=(actor or "ops:closer").strip() or "ops:closer",
            action="approval_closed",
            source_record_ids=[updated.order_id, updated.approval_id],
            payload={
                "approval_id": updated.approval_id,
                "proposal_id": updated.proposal_id,
                "status": updated.status.value,
                "closure_proof_ref": cleaned_proof,
            },
            conn=conn,
        )
        conn.commit()
        return updated
    finally:
        conn.close()
