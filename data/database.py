"""SQLite canonical database layer with DB-enforced append-only audit ledger (US-02)."""

from __future__ import annotations

import os
import sqlite3
import tempfile
from pathlib import Path
from typing import Optional


DEFAULT_DB_URL = "sqlite:///./data/app.db"


def resolve_db_path(database_url: Optional[str] = None) -> Path:
    """Resolve sqlite:/// URL into a local filesystem Path (uses /tmp on Vercel serverless)."""
    explicit = database_url or os.getenv("DATABASE_URL")
    if not explicit and os.getenv("VERCEL"):
        return Path(tempfile.gettempdir()) / "revguard_app.db"
    url = explicit or DEFAULT_DB_URL
    if url.startswith("sqlite:///"):
        raw = url[len("sqlite:///") :]
        return Path(raw)
    return Path(url)


def get_connection(db_path: Optional[Path | str] = None) -> sqlite3.Connection:
    """Open SQLite connection with foreign keys and Row factory enabled."""
    path = Path(db_path) if db_path is not None else resolve_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS merchants (
    merchant_id TEXT PRIMARY KEY,
    merchant_name TEXT NOT NULL,
    business_type TEXT NOT NULL,
    archetype TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    staff_count INTEGER NOT NULL,
    monthly_gmv_vnd INTEGER NOT NULL,
    channels_json TEXT NOT NULL,
    vpbank_account_masked TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contracts (
    rule_id TEXT PRIMARY KEY,
    rule_version TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    fee_bps INTEGER NOT NULL,
    fixed_fee_vnd INTEGER NOT NULL DEFAULT 0,
    vat_on_fee_bps INTEGER NOT NULL DEFAULT 0,
    cutoff_hour INTEGER NOT NULL DEFAULT 17,
    cutoff_minute INTEGER NOT NULL DEFAULT 0,
    sla_business_days INTEGER NOT NULL,
    grace_days INTEGER NOT NULL DEFAULT 1,
    clause_ref TEXT NOT NULL,
    effective_from TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS orders (
    order_id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    order_ref_external TEXT NOT NULL,
    order_timestamp TEXT NOT NULL,
    order_value_vnd INTEGER NOT NULL,
    buyer_shipping_vnd INTEGER NOT NULL DEFAULT 0,
    platform_subsidy_vnd INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    buyer_name TEXT,
    buyer_phone TEXT,
    buyer_address TEXT,
    buyer_account TEXT,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS payments (
    payment_id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    order_id TEXT,
    external_ref TEXT NOT NULL,
    channel TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    card_rail TEXT,
    captured_vnd INTEGER NOT NULL,
    refund_requested_vnd INTEGER NOT NULL DEFAULT 0,
    refund_status TEXT,
    payment_timestamp TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS settlements (
    settlement_id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    order_id TEXT,
    external_ref TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    gross_vnd INTEGER NOT NULL,
    fee_charged_vnd INTEGER NOT NULL,
    net_settled_vnd INTEGER NOT NULL,
    settlement_date TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS carrier_cod (
    cod_id TEXT PRIMARY KEY,
    waybill_id TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    order_id TEXT,
    external_ref TEXT NOT NULL,
    carrier_name TEXT NOT NULL,
    cod_amount_vnd INTEGER NOT NULL,
    carrier_fee_vnd INTEGER NOT NULL,
    shipping_cost_vnd INTEGER NOT NULL,
    pickup_date TEXT,
    delivered_date TEXT,
    pod_signed INTEGER NOT NULL DEFAULT 0,
    remitted_vnd INTEGER NOT NULL DEFAULT 0,
    remittance_date TEXT,
    statement_id TEXT,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS bank_txns (
    bank_txn_id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    txn_date TEXT NOT NULL,
    amount_vnd INTEGER NOT NULL,
    memo TEXT NOT NULL,
    batch_ref TEXT,
    counterparty TEXT NOT NULL,
    account_masked TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS gl_entries (
    gl_id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    order_id TEXT,
    entry_date TEXT NOT NULL,
    account_code TEXT NOT NULL,
    debit_vnd INTEGER NOT NULL DEFAULT 0,
    credit_vnd INTEGER NOT NULL DEFAULT 0,
    receivable_open_vnd INTEGER NOT NULL DEFAULT 0,
    narration TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS approvals (
    approval_id TEXT PRIMARY KEY,
    proposal_id TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    order_id TEXT NOT NULL,
    required_approvers INTEGER NOT NULL,
    approver_1 TEXT,
    approver_1_at TEXT,
    approver_2 TEXT,
    approver_2_at TEXT,
    status TEXT NOT NULL,
    closure_proof_ref TEXT,
    proposal_json TEXT,
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS consents (
    merchant_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    granted INTEGER NOT NULL DEFAULT 0,
    granted_by TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    revoked_at TEXT,
    PRIMARY KEY (merchant_id, scope),
    FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
);

CREATE TABLE IF NOT EXISTS audit_log (
    event_id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    order_id TEXT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    rule_version TEXT,
    source_record_ids_json TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contracts_merchant ON contracts(merchant_id, channel);
CREATE INDEX IF NOT EXISTS idx_orders_merchant ON orders(merchant_id, order_timestamp);
CREATE INDEX IF NOT EXISTS idx_payments_merchant_order ON payments(merchant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_settlements_merchant_order ON settlements(merchant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_cod_merchant_order ON carrier_cod(merchant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_bank_merchant_date ON bank_txns(merchant_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_gl_merchant_order ON gl_entries(merchant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_audit_merchant ON audit_log(merchant_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
BEFORE UPDATE ON audit_log
BEGIN
    SELECT RAISE(ABORT, 'audit_log is append-only: UPDATE forbidden');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
BEFORE DELETE ON audit_log
BEGIN
    SELECT RAISE(ABORT, 'audit_log is append-only: DELETE forbidden');
END;
"""


def init_db(db_path: Optional[Path | str] = None, reset: bool = False) -> Path:
    """Create canonical tables, indexes, and append-only triggers."""
    path = Path(db_path) if db_path is not None else resolve_db_path()
    if reset and path.exists():
        path.unlink()
    conn = get_connection(path)
    try:
        conn.executescript(SCHEMA_SQL)
        # In-place migration for DBs created before US-10 added proposal snapshot storage.
        approval_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(approvals)").fetchall()
        }
        if "proposal_json" not in approval_cols:
            conn.execute("ALTER TABLE approvals ADD COLUMN proposal_json TEXT")
        conn.commit()
    finally:
        conn.close()
    return path
