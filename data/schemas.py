"""Shared Pydantic v2 contracts for RevGuard — Single Source of Truth across all 5 modules.

Rules enforced by schema:
- All monetary figures are exact integer VND (never float) to eliminate rounding drift.
- Every AgentProposal must cite >= 1 source_record_id unless it explicitly abstains
  (ExceptionCode.ABSTAIN_MISSING_EVIDENCE) — enforcing "Evidence or Abstain".
- Maker-Checker thresholds: > VND 1,000,000, any book change, or P0 customer money
  always requires 2 distinct named approvers.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator


MAKER_CHECKER_THRESHOLD_VND = 1_000_000


class PaymentChannel(str, Enum):
    CASH = "cash"
    VIETQR = "vietqr"
    CARD = "card"
    EWALLET = "ewallet"
    COD = "cod"
    MARKETPLACE = "marketplace"


class ExceptionCode(str, Enum):
    NO_ACTION_WAIT = "NO_ACTION_WAIT"
    COD_NOT_REMITTED = "COD_NOT_REMITTED"
    REFUND_NOT_SYNCED = "REFUND_NOT_SYNCED"
    FEE_ABOVE_CONTRACT = "FEE_ABOVE_CONTRACT"
    SHORT_PAYOUT = "SHORT_PAYOUT"
    BOOK_VS_PAYOUT = "BOOK_VS_PAYOUT"
    ABSTAIN_MISSING_EVIDENCE = "ABSTAIN_MISSING_EVIDENCE"


class Priority(str, Enum):
    P0 = "P0"  # Customer money (un-synced refund) — <24h SLA, mandatory 2 approvers
    P1 = "P1"  # Money at risk (e.g. overdue COD)
    P2 = "P2"  # Fee / contract overcharge or short payout
    P3 = "P3"  # Bookkeeping mismatch (correct books, not money)
    P4 = "P4"  # Expected delay / no action required


class ApprovalStatus(str, Enum):
    PENDING = "PENDING"
    AWAITING_SECOND_APPROVER = "AWAITING_SECOND_APPROVER"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CLOSED = "CLOSED"


class ConsentScope(str, Enum):
    RECONCILIATION = "RECONCILIATION"
    VPBANK_PRODUCT_FIT = "VPBANK_PRODUCT_FIT"
    SME_LENDING_VERIFIED_REVENUE = "SME_LENDING_VERIFIED_REVENUE"


class MerchantRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    merchant_name: str
    business_type: str = "household"
    archetype: str = "offline_retail_cod"  # e.g. offline_retail_cod | online_ecommerce
    owner_name: str
    staff_count: int = Field(ge=1, le=200)
    monthly_gmv_vnd: StrictInt = Field(ge=0)
    channels: list[PaymentChannel]
    vpbank_account_masked: str
    created_at: datetime


class ContractRule(BaseModel):
    """Versioned contract fee and SLA rule consumed deterministically by forecast/."""

    model_config = ConfigDict(extra="forbid")

    rule_id: str
    rule_version: str
    merchant_id: str
    channel: PaymentChannel
    provider_name: str
    fee_bps: StrictInt = Field(ge=0, description="Basis points (100 bps = 1.00%)")
    fixed_fee_vnd: StrictInt = Field(default=0, ge=0)
    vat_on_fee_bps: StrictInt = Field(default=0, ge=0)
    cutoff_hour: int = Field(default=17, ge=0, le=23)
    cutoff_minute: int = Field(default=0, ge=0, le=59)
    sla_business_days: int = Field(ge=0)
    grace_days: int = Field(default=1, ge=0)
    clause_ref: str
    effective_from: date


class OrderRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order_id: str
    merchant_id: str
    channel: PaymentChannel
    provider_name: str
    order_ref_external: str
    order_timestamp: datetime
    order_value_vnd: StrictInt = Field(ge=0)
    buyer_shipping_vnd: StrictInt = Field(default=0, ge=0)
    platform_subsidy_vnd: StrictInt = Field(default=0, ge=0)
    status: str = "COMPLETED"
    buyer_name: Optional[str] = None
    buyer_phone: Optional[str] = None
    buyer_address: Optional[str] = None
    buyer_account: Optional[str] = None


class PaymentRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payment_id: str
    merchant_id: str
    order_id: Optional[str] = None
    external_ref: str
    channel: PaymentChannel
    provider_name: str
    card_rail: Optional[str] = None  # domestic_debit | international | None
    captured_vnd: StrictInt = Field(ge=0)
    refund_requested_vnd: StrictInt = Field(default=0, ge=0)
    refund_status: Optional[str] = None  # NONE | SUCCEEDED | FAILED
    payment_timestamp: datetime


class SettlementRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    settlement_id: str
    batch_id: str
    merchant_id: str
    order_id: Optional[str] = None
    external_ref: str
    provider_name: str
    gross_vnd: StrictInt = Field(ge=0)
    fee_charged_vnd: StrictInt = Field(ge=0)
    net_settled_vnd: StrictInt
    settlement_date: date


class CarrierCODRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cod_id: str
    waybill_id: str
    merchant_id: str
    order_id: Optional[str] = None
    external_ref: str
    carrier_name: str
    cod_amount_vnd: StrictInt = Field(ge=0)
    carrier_fee_vnd: StrictInt = Field(ge=0)
    shipping_cost_vnd: StrictInt = Field(ge=0)
    pickup_date: Optional[date] = None
    delivered_date: Optional[date] = None
    pod_signed: bool = False
    remitted_vnd: StrictInt = Field(default=0, ge=0)
    remittance_date: Optional[date] = None
    statement_id: Optional[str] = None


class BankTxnRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bank_txn_id: str
    merchant_id: str
    txn_date: date
    amount_vnd: StrictInt
    memo: str
    batch_ref: Optional[str] = None
    counterparty: str
    account_masked: str


class GLEntryRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gl_id: str
    merchant_id: str
    order_id: Optional[str] = None
    entry_date: date
    account_code: str  # e.g. 131_AR, 511_REV, 112_BANK
    debit_vnd: StrictInt = Field(default=0, ge=0)
    credit_vnd: StrictInt = Field(default=0, ge=0)
    receivable_open_vnd: StrictInt = Field(default=0)
    narration: str


class EvidenceEdge(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: str
    source_id: str
    target_type: str
    target_id: str
    match_method: str  # exact_id | normalized_memo | amount_window_fuzzy
    match_confidence: float = Field(ge=0.0, le=1.0)


class EvidenceGraph(BaseModel):
    """PII-masked, tenant-scoped order-to-cash bundle produced by analyze/."""

    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    order_id: str
    pii_masked: bool = True
    order: OrderRecord
    contract: Optional[ContractRule] = None
    payments: list[PaymentRecord] = Field(default_factory=list)
    settlements: list[SettlementRecord] = Field(default_factory=list)
    carrier_cod: Optional[CarrierCODRecord] = None
    bank_txns: list[BankTxnRecord] = Field(default_factory=list)
    gl_entries: list[GLEntryRecord] = Field(default_factory=list)
    edges: list[EvidenceEdge] = Field(default_factory=list)
    source_record_ids: list[str] = Field(default_factory=list)


class ContractForecast(BaseModel):
    """Deterministic Python forecast output (0% LLM math)."""

    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    order_id: str
    rule_id: str
    rule_version: str
    gross_vnd: StrictInt
    expected_fees_vnd: StrictInt
    expected_net_vnd: StrictInt
    expected_payout_date: date
    grace_until_date: date
    after_cutoff: bool = False


class EvaluationResult(BaseModel):
    """Deterministic reconciliation result from evaluate/."""

    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    order_id: str
    as_of_date: date
    expected_net_vnd: StrictInt
    actual_received_vnd: StrictInt
    gap_vnd: StrictInt
    open_exposure_vnd: StrictInt
    is_customer_money: bool = False
    is_book_change: bool = False
    overdue_days: int = Field(ge=0)
    exception_code: ExceptionCode
    priority: Priority
    requires_two_approvers: bool
    rule_version: str

    @model_validator(mode="after")
    def verify_maker_checker_flag(self) -> "EvaluationResult":
        must_two = (
            abs(self.open_exposure_vnd) > MAKER_CHECKER_THRESHOLD_VND
            or self.is_book_change
            or self.is_customer_money
            or self.priority == Priority.P0
        )
        if must_two and not self.requires_two_approvers:
            raise ValueError(
                "requires_two_approvers must be True when exposure > VND 1m, book change, or P0 customer money."
            )
        return self


class AgentProposal(BaseModel):
    """Bounded AI recommendation enforcing 'Evidence or Abstain'."""

    model_config = ConfigDict(extra="forbid")

    proposal_id: str
    merchant_id: str
    order_id: str
    exception_code: ExceptionCode
    priority: Priority
    amount_at_stake_vnd: StrictInt = Field(ge=0)
    root_cause_summary: str
    recommended_action: str
    accountable_owner: str
    required_approvers: int = Field(ge=1, le=2)
    deadline_hours: int = Field(ge=1)
    confidence: float = Field(ge=0.0, le=1.0)
    source_record_ids: list[str]
    alternative_explanation: str
    missing_evidence: list[str] = Field(default_factory=list)
    draft_text: str
    rule_version: str

    @model_validator(mode="after")
    def enforce_evidence_or_abstain(self) -> "AgentProposal":
        if (
            self.exception_code != ExceptionCode.ABSTAIN_MISSING_EVIDENCE
            and len(self.source_record_ids) == 0
        ):
            raise ValueError(
                "Evidence-or-Abstain violation: non-abstain proposal must cite >= 1 source_record_id."
            )
        if self.amount_at_stake_vnd > MAKER_CHECKER_THRESHOLD_VND and self.required_approvers < 2:
            raise ValueError("Proposals above VND 1,000,000 require 2 named approvers.")
        if self.priority == Priority.P0 and self.required_approvers < 2:
            raise ValueError("P0 customer-money proposals always require 2 named approvers.")
        return self


class ApprovalRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approval_id: str
    proposal_id: str
    merchant_id: str
    order_id: str
    required_approvers: int = Field(ge=1, le=2)
    approver_1: Optional[str] = None
    approver_1_at: Optional[datetime] = None
    approver_2: Optional[str] = None
    approver_2_at: Optional[datetime] = None
    status: ApprovalStatus = ApprovalStatus.PENDING
    closure_proof_ref: Optional[str] = None

    @field_validator("approver_2")
    @classmethod
    def distinct_approvers(cls, v: Optional[str], info: Any) -> Optional[str]:
        a1 = info.data.get("approver_1")
        if v is not None and a1 is not None and v.strip().lower() == a1.strip().lower():
            raise ValueError("Second approver must be a different named human than first approver.")
        return v


class AuditEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_id: str
    merchant_id: str
    order_id: Optional[str] = None
    actor: str
    action: str
    rule_version: Optional[str] = None
    source_record_ids: list[str] = Field(default_factory=list)
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ConsentRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    scope: ConsentScope
    granted: bool
    granted_by: str
    updated_at: datetime
    revoked_at: Optional[datetime] = None
