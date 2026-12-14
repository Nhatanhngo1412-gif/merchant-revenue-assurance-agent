"""US-08 — Append-only Audit Ledger layer (INSERT only; UPDATE/DELETE blocked by DB triggers)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from typing import Any, Optional
from uuid import uuid4

from analyze.pii_masker import sanitize_payload
from data.database import get_connection
from data.schemas import AuditEvent


def record_audit_event(
    merchant_id: str,
    actor: str,
    action: str,
    *,
    order_id: Optional[str] = None,
    rule_version: Optional[str] = None,
    source_record_ids: Optional[list[str]] = None,
    payload: Optional[dict[str, Any]] = None,
    db_path: Optional[Path | str] = None,
    conn: Optional[sqlite3.Connection] = None,
) -> AuditEvent:
    """Append a single immutable audit event into SQLite `audit_log` (INSERT only)."""
    clean_payload = sanitize_payload(payload or {})
    event = AuditEvent(
        event_id=f"EVT-{uuid4().hex[:12].upper()}",
        merchant_id=merchant_id,
        order_id=order_id,
        actor=(actor or "system").strip() or "system",
        action=action,
        rule_version=rule_version,
        source_record_ids=list(source_record_ids or []),
        payload=clean_payload if isinstance(clean_payload, dict) else {"value": clean_payload},
        created_at=datetime.now(timezone.utc),
    )

    own_conn = conn is None
    active_conn = conn if conn is not None else get_connection(db_path)
    try:
        active_conn.execute(
            "INSERT INTO audit_log (event_id, merchant_id, order_id, actor, action, rule_version, "
            "source_record_ids_json, payload_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (
                event.event_id,
                event.merchant_id,
                event.order_id,
                event.actor,
                event.action,
                event.rule_version,
                json.dumps(event.source_record_ids, ensure_ascii=False),
                json.dumps(event.payload, ensure_ascii=False, default=str),
                event.created_at.isoformat(),
            ),
        )
        if own_conn:
            active_conn.commit()
    finally:
        if own_conn:
            active_conn.close()
    return event


def list_audit_events(
    merchant_id: str,
    order_id: Optional[str] = None,
    *,
    limit: int = 100,
    db_path: Optional[Path | str] = None,
) -> list[dict[str, Any]]:
    """Read append-only audit events scoped strictly to `merchant_id` (optionally filtered by `order_id`)."""
    conn = get_connection(db_path)
    try:
        if order_id is not None:
            rows = conn.execute(
                "SELECT * FROM audit_log WHERE merchant_id = ? AND order_id = ? "
                "ORDER BY created_at DESC, rowid DESC LIMIT ?",
                (merchant_id, order_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM audit_log WHERE merchant_id = ? "
                "ORDER BY created_at DESC, rowid DESC LIMIT ?",
                (merchant_id, limit),
            ).fetchall()
    finally:
        conn.close()

    return [
        {
            "event_id": r["event_id"],
            "merchant_id": r["merchant_id"],
            "order_id": r["order_id"],
            "actor": r["actor"],
            "action": r["action"],
            "rule_version": r["rule_version"],
            "source_record_ids": json.loads(r["source_record_ids_json"]),
            "payload": json.loads(r["payload_json"]),
            "created_at": r["created_at"],
        }
        for r in rows
    ]
