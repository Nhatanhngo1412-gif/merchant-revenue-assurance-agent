"""US-08 — Merchant Consent Gate with mandatory audit logging on every toggle."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from api.audit import record_audit_event
from data.database import get_connection
from data.schemas import ConsentRecord, ConsentScope


def get_consents(
    merchant_id: str,
    *,
    db_path: Optional[Path | str] = None,
) -> list[ConsentRecord]:
    """Return all ConsentRecord entries for `merchant_id`."""
    conn = get_connection(db_path)
    try:
        merchant = conn.execute(
            "SELECT merchant_id FROM merchants WHERE merchant_id = ?",
            (merchant_id,),
        ).fetchone()
        if merchant is None:
            raise KeyError(f"Merchant '{merchant_id}' not found.")

        rows = conn.execute(
            "SELECT * FROM consents WHERE merchant_id = ? ORDER BY scope ASC",
            (merchant_id,),
        ).fetchall()
    finally:
        conn.close()

    return [
        ConsentRecord(
            merchant_id=r["merchant_id"],
            scope=ConsentScope(r["scope"]),
            granted=bool(r["granted"]) and r["revoked_at"] is None,
            granted_by=r["granted_by"],
            updated_at=datetime.fromisoformat(r["updated_at"]),
            revoked_at=datetime.fromisoformat(r["revoked_at"]) if r["revoked_at"] else None,
        )
        for r in rows
    ]


def is_consent_granted(
    merchant_id: str,
    scope: ConsentScope | str,
    *,
    db_path: Optional[Path | str] = None,
) -> bool:
    """Check whether a merchant currently grants a specific ConsentScope."""
    sc = scope if isinstance(scope, ConsentScope) else ConsentScope(str(scope))
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT granted, revoked_at FROM consents WHERE merchant_id = ? AND scope = ?",
            (merchant_id, sc.value),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return False
    return bool(row["granted"]) and row["revoked_at"] is None


def set_consent(
    merchant_id: str,
    scope: ConsentScope | str,
    granted: bool,
    actor: str,
    *,
    db_path: Optional[Path | str] = None,
) -> ConsentRecord:
    """Enable or revoke a merchant ConsentScope and append 1 immutable audit_log row."""
    sc = scope if isinstance(scope, ConsentScope) else ConsentScope(str(scope))
    actor_clean = (actor or "").strip()
    if not actor_clean:
        raise ValueError("Actor name is required when updating consent.")

    now = datetime.now(timezone.utc)
    revoked_at = None if granted else now

    conn = get_connection(db_path)
    try:
        merchant = conn.execute(
            "SELECT merchant_id FROM merchants WHERE merchant_id = ?",
            (merchant_id,),
        ).fetchone()
        if merchant is None:
            raise KeyError(f"Merchant '{merchant_id}' not found.")

        conn.execute(
            "INSERT INTO consents (merchant_id, scope, granted, granted_by, updated_at, revoked_at) "
            "VALUES (?,?,?,?,?,?) "
            "ON CONFLICT(merchant_id, scope) DO UPDATE SET "
            "granted = excluded.granted, "
            "granted_by = excluded.granted_by, "
            "updated_at = excluded.updated_at, "
            "revoked_at = excluded.revoked_at",
            (
                merchant_id,
                sc.value,
                1 if granted else 0,
                actor_clean,
                now.isoformat(),
                revoked_at.isoformat() if revoked_at else None,
            ),
        )
        record_audit_event(
            merchant_id=merchant_id,
            actor=actor_clean,
            action="consent_granted" if granted else "consent_revoked",
            source_record_ids=[merchant_id, sc.value],
            payload={
                "scope": sc.value,
                "granted": bool(granted),
                "revoked_at": revoked_at.isoformat() if revoked_at else None,
            },
            conn=conn,
        )
        conn.commit()
    finally:
        conn.close()

    return ConsentRecord(
        merchant_id=merchant_id,
        scope=sc,
        granted=bool(granted),
        granted_by=actor_clean,
        updated_at=now,
        revoked_at=revoked_at,
    )
