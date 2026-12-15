"""Row-level tenant isolation guard preventing any cross-merchant data retrieval (US-03)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Optional

from data.database import get_connection
from data.schemas import (
    BankTxnRecord,
    CarrierCODRecord,
    ContractRule,
    GLEntryRecord,
    OrderRecord,
    PaymentChannel,
    PaymentRecord,
    SettlementRecord,
)


class TenantIsolationError(PermissionError):
    """Raised immediately whenever a request attempts cross-merchant retrieval."""


@dataclass(frozen=True)
class TenantContext:
    merchant_id: str
    actor: str = "system"
    role: str = "merchant"

    def __post_init__(self) -> None:
        if not self.merchant_id or not self.merchant_id.strip():
            raise TenantIsolationError("TenantContext requires a non-empty merchant_id.")


class ScopedRepository:
    """Merchant-scoped read repository enforcing row-level tenant isolation on every query."""

    def __init__(self, tenant: TenantContext, db_path: Optional[Path | str] = None) -> None:
        self.tenant = tenant
        self.db_path = db_path

    def _assert_same_tenant(self, row_merchant_id: str, resource: str) -> None:
        if row_merchant_id != self.tenant.merchant_id:
            raise TenantIsolationError(
                f"Cross-merchant access blocked: tenant '{self.tenant.merchant_id}' "
                f"cannot access {resource} belonging to '{row_merchant_id}'."
            )

    def get_order(self, order_id: str) -> Optional[OrderRecord]:
        """Fetch an order strictly within the current tenant; raise on cross-tenant probe."""
        conn = get_connection(self.db_path)
        try:
            row = conn.execute(
                "SELECT * FROM orders WHERE order_id = ?",
                (order_id,),
            ).fetchone()
            if row is None:
                return None
            self._assert_same_tenant(row["merchant_id"], f"order:{order_id}")
            return OrderRecord(
                order_id=row["order_id"],
                merchant_id=row["merchant_id"],
                channel=PaymentChannel(row["channel"]),
                provider_name=row["provider_name"],
                order_ref_external=row["order_ref_external"],
                order_timestamp=datetime.fromisoformat(row["order_timestamp"]),
                order_value_vnd=int(row["order_value_vnd"]),
                buyer_shipping_vnd=int(row["buyer_shipping_vnd"]),
                platform_subsidy_vnd=int(row["platform_subsidy_vnd"]),
                status=row["status"],
                buyer_name=row["buyer_name"],
                buyer_phone=row["buyer_phone"],
                buyer_address=row["buyer_address"],
                buyer_account=row["buyer_account"],
            )
        finally:
            conn.close()

    def list_orders(self, limit: int = 100) -> list[OrderRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM orders WHERE merchant_id = ? ORDER BY order_timestamp DESC LIMIT ?",
                (self.tenant.merchant_id, limit),
            ).fetchall()
            return [
                OrderRecord(
                    order_id=r["order_id"],
                    merchant_id=r["merchant_id"],
                    channel=PaymentChannel(r["channel"]),
                    provider_name=r["provider_name"],
                    order_ref_external=r["order_ref_external"],
                    order_timestamp=datetime.fromisoformat(r["order_timestamp"]),
                    order_value_vnd=int(r["order_value_vnd"]),
                    buyer_shipping_vnd=int(r["buyer_shipping_vnd"]),
                    platform_subsidy_vnd=int(r["platform_subsidy_vnd"]),
                    status=r["status"],
                    buyer_name=r["buyer_name"],
                    buyer_phone=r["buyer_phone"],
                    buyer_address=r["buyer_address"],
                    buyer_account=r["buyer_account"],
                )
                for r in rows
            ]
        finally:
            conn.close()

    def get_contract(self, channel: PaymentChannel) -> Optional[ContractRule]:
        conn = get_connection(self.db_path)
        try:
            row = conn.execute(
                "SELECT * FROM contracts WHERE merchant_id = ? AND channel = ? ORDER BY effective_from DESC LIMIT 1",
                (self.tenant.merchant_id, channel.value),
            ).fetchone()
            if row is None:
                return None
            return ContractRule(
                rule_id=row["rule_id"],
                rule_version=row["rule_version"],
                merchant_id=row["merchant_id"],
                channel=PaymentChannel(row["channel"]),
                provider_name=row["provider_name"],
                fee_bps=int(row["fee_bps"]),
                fixed_fee_vnd=int(row["fixed_fee_vnd"]),
                vat_on_fee_bps=int(row["vat_on_fee_bps"]),
                cutoff_hour=int(row["cutoff_hour"]),
                cutoff_minute=int(row["cutoff_minute"]),
                sla_business_days=int(row["sla_business_days"]),
                grace_days=int(row["grace_days"]),
                clause_ref=row["clause_ref"],
                effective_from=date.fromisoformat(row["effective_from"]),
            )
        finally:
            conn.close()

    def list_payments(self) -> list[PaymentRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM payments WHERE merchant_id = ?",
                (self.tenant.merchant_id,),
            ).fetchall()
            return [
                PaymentRecord(
                    payment_id=r["payment_id"],
                    merchant_id=r["merchant_id"],
                    order_id=r["order_id"],
                    external_ref=r["external_ref"],
                    channel=PaymentChannel(r["channel"]),
                    provider_name=r["provider_name"],
                    card_rail=r["card_rail"],
                    captured_vnd=int(r["captured_vnd"]),
                    refund_requested_vnd=int(r["refund_requested_vnd"]),
                    refund_status=r["refund_status"],
                    payment_timestamp=datetime.fromisoformat(r["payment_timestamp"]),
                )
                for r in rows
            ]
        finally:
            conn.close()

    def list_settlements(self) -> list[SettlementRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM settlements WHERE merchant_id = ?",
                (self.tenant.merchant_id,),
            ).fetchall()
            return [
                SettlementRecord(
                    settlement_id=r["settlement_id"],
                    batch_id=r["batch_id"],
                    merchant_id=r["merchant_id"],
                    order_id=r["order_id"],
                    external_ref=r["external_ref"],
                    provider_name=r["provider_name"],
                    gross_vnd=int(r["gross_vnd"]),
                    fee_charged_vnd=int(r["fee_charged_vnd"]),
                    net_settled_vnd=int(r["net_settled_vnd"]),
                    settlement_date=date.fromisoformat(r["settlement_date"]),
                )
                for r in rows
            ]
        finally:
            conn.close()

    def list_carrier_cod(self) -> list[CarrierCODRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM carrier_cod WHERE merchant_id = ?",
                (self.tenant.merchant_id,),
            ).fetchall()
            return [
                CarrierCODRecord(
                    cod_id=r["cod_id"],
                    waybill_id=r["waybill_id"],
                    merchant_id=r["merchant_id"],
                    order_id=r["order_id"],
                    external_ref=r["external_ref"],
                    carrier_name=r["carrier_name"],
                    cod_amount_vnd=int(r["cod_amount_vnd"]),
                    carrier_fee_vnd=int(r["carrier_fee_vnd"]),
                    shipping_cost_vnd=int(r["shipping_cost_vnd"]),
                    pickup_date=date.fromisoformat(r["pickup_date"]) if r["pickup_date"] else None,
                    delivered_date=date.fromisoformat(r["delivered_date"]) if r["delivered_date"] else None,
                    pod_signed=bool(r["pod_signed"]),
                    remitted_vnd=int(r["remitted_vnd"]),
                    remittance_date=date.fromisoformat(r["remittance_date"]) if r["remittance_date"] else None,
                    statement_id=r["statement_id"],
                )
                for r in rows
            ]
        finally:
            conn.close()

    def list_bank_txns(self) -> list[BankTxnRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM bank_txns WHERE merchant_id = ?",
                (self.tenant.merchant_id,),
            ).fetchall()
            return [
                BankTxnRecord(
                    bank_txn_id=r["bank_txn_id"],
                    merchant_id=r["merchant_id"],
                    txn_date=date.fromisoformat(r["txn_date"]),
                    amount_vnd=int(r["amount_vnd"]),
                    memo=r["memo"],
                    batch_ref=r["batch_ref"],
                    counterparty=r["counterparty"],
                    account_masked=r["account_masked"],
                )
                for r in rows
            ]
        finally:
            conn.close()

    def list_gl_entries(self) -> list[GLEntryRecord]:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM gl_entries WHERE merchant_id = ?",
                (self.tenant.merchant_id,),
            ).fetchall()
            return [
                GLEntryRecord(
                    gl_id=r["gl_id"],
                    merchant_id=r["merchant_id"],
                    order_id=r["order_id"],
                    entry_date=date.fromisoformat(r["entry_date"]),
                    account_code=r["account_code"],
                    debit_vnd=int(r["debit_vnd"]),
                    credit_vnd=int(r["credit_vnd"]),
                    receivable_open_vnd=int(r["receivable_open_vnd"]),
                    narration=r["narration"],
                )
                for r in rows
            ]
        finally:
            conn.close()
