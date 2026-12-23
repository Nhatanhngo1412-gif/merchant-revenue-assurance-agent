"""Base domain models, enums, RBAC persona catalog, and Golden Sandbox definitions."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class DomainModel(BaseModel):
    """Strict immutable-friendly base domain entity."""

    model_config = ConfigDict(extra="ignore", populate_by_name=True)


class UserRole(StrEnum):
    MERCHANT_ACCOUNTANT = "merchant_accountant"
    MERCHANT_OWNER = "merchant_owner"
    BANK_RM = "bank_rm"
    OPS_AUDITOR = "ops_auditor"


class Priority(StrEnum):
    P0 = "P0"
    P1 = "P1"
    P2 = "P2"
    P3 = "P3"
    P4 = "P4"


PRIORITY_RANK: dict[str, int] = {"P0": 0, "P1": 1, "P2": 2, "P3": 3, "P4": 4}
MAKER_CHECKER_THRESHOLD_VND: int = 1_000_000


class ConsentScope(StrEnum):
    RECONCILIATION = "RECONCILIATION"
    VPBANK_PRODUCT_FIT = "VPBANK_PRODUCT_FIT"
    SME_LENDING_VERIFIED_REVENUE = "SME_LENDING_VERIFIED_REVENUE"


class ApprovalStatus(StrEnum):
    PENDING = "PENDING"
    AWAITING_SECOND_APPROVER = "AWAITING_SECOND_APPROVER"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CLOSED = "CLOSED"


class AIMode(StrEnum):
    LIVE_TOOL_CALLING = "live_tool_calling"
    DETERMINISTIC_FALLBACK = "deterministic_fallback"


ROLE_CATALOG: list[dict[str, Any]] = [
    {
        "role": UserRole.MERCHANT_ACCOUNTANT.value,
        "label_vi": "Kế toán cửa hàng",
        "label_en": "Merchant Accountant",
        "actor_name": "Nguyễn Lan Anh (Kế toán)",
        "default_merchant_id": "MCH-018",
        "portal": "merchant",
        "scope_desc_vi": "Đối soát dòng tiền, chạy AI Agent điều tra chứng từ, nạp CSV/Excel và duyệt bước 1 (Maker).",
        "scope_desc_en": "Reconcile orders, run 8-tool AI investigation, upload batches, and sign Maker Step 1.",
        "permissions": {
            "can_view_portfolio": False,
            "can_investigate": True,
            "can_propose": True,
            "can_approve_l1": True,
            "can_approve_l2": False,
            "can_close_case": True,
            "can_toggle_consent": False,
            "can_upload": True,
        },
    },
    {
        "role": UserRole.MERCHANT_OWNER.value,
        "label_vi": "Chủ cửa hàng",
        "label_en": "Merchant Owner",
        "actor_name": "Trần Minh Quân (Chủ cửa hàng)",
        "default_merchant_id": "MCH-018",
        "portal": "merchant",
        "scope_desc_vi": "Duyệt độc lập bước 2 (Checker) và độc quyền cấp/thu hồi Consent chia sẻ doanh thu vay SME.",
        "scope_desc_en": "Independent Checker Step 2 sign-off and exclusive SME Lending Consent control.",
        "permissions": {
            "can_view_portfolio": False,
            "can_investigate": True,
            "can_propose": True,
            "can_approve_l1": True,
            "can_approve_l2": True,
            "can_close_case": True,
            "can_toggle_consent": True,
            "can_upload": True,
        },
    },
    {
        "role": UserRole.BANK_RM.value,
        "label_vi": "Chuyên viên QHKH VPBank",
        "label_en": "VPBank Relationship Manager",
        "actor_name": "Lê Hoàng Nam (VPBank RM)",
        "default_merchant_id": "MCH-018",
        "portal": "bank_rm",
        "scope_desc_vi": "Giám sát danh mục 40 cửa hàng, tư vấn giải pháp VPBank, theo dõi AML và xem doanh thu vay khi có Consent.",
        "scope_desc_en": "Monitor 40-merchant portfolio, VPBank product fit, AML signals, and consented SME revenue.",
        "permissions": {
            "can_view_portfolio": True,
            "can_investigate": False,
            "can_propose": False,
            "can_approve_l1": False,
            "can_approve_l2": False,
            "can_close_case": False,
            "can_toggle_consent": False,
            "can_upload": False,
        },
    },
    {
        "role": UserRole.OPS_AUDITOR.value,
        "label_vi": "Kiểm toán & Vận hành",
        "label_en": "Internal Ops Auditor",
        "actor_name": "Phạm Thu Hà (Kiểm toán nội bộ)",
        "default_merchant_id": "MCH-018",
        "portal": "audit",
        "scope_desc_vi": "Thanh tra nhật ký bất biến, gói chứng từ gốc, vết gọi tool của Agent và tuân thủ Maker-Checker.",
        "scope_desc_en": "Inspect immutable audit ledger, evidence packs, tool-call traces, and Maker-Checker compliance.",
        "permissions": {
            "can_view_portfolio": True,
            "can_investigate": True,
            "can_propose": False,
            "can_approve_l1": False,
            "can_approve_l2": False,
            "can_close_case": False,
            "can_toggle_consent": False,
            "can_upload": False,
        },
    },
]

ROLE_BY_KEY: dict[str, dict[str, Any]] = {r["role"]: r for r in ROLE_CATALOG}

GOLDEN_SANDBOX_ORDERS: list[dict[str, str]] = [
    {
        "order_id": "ORD-00047",
        "merchant_id": "MCH-018",
        "label_vi": "COD quá hạn 78 ngày (P1)",
        "label_en": "COD 78d Overdue (P1)",
        "scenario": "COD_NOT_REMITTED",
    },
    {
        "order_id": "ORD-00373",
        "merchant_id": "MCH-011",
        "label_vi": "Thu trùng 2 lần VNPAY (P0 · 2 cấp)",
        "label_en": "Duplicate VNPAY Capture (P0 · 2L)",
        "scenario": "DUPLICATE_CAPTURE",
    },
    {
        "order_id": "ORD-02186",
        "merchant_id": "MCH-018",
        "label_vi": "Sau 17:00 Cut-off · Chờ về (P4)",
        "label_en": "After 17:00 Cut-off · Wait (P4)",
        "scenario": "IN_TRANSIT",
    },
    {
        "order_id": "ORD-01267",
        "merchant_id": "MCH-033",
        "label_vi": "Thu vượt phí hợp đồng (P2)",
        "label_en": "Fee Overcharge vs Contract (P2)",
        "scenario": "FEE_OVERCHARGE",
    },
    {
        "order_id": "ORD-00315",
        "merchant_id": "MCH-018",
        "label_vi": "Tiền đã về, lệch sổ phụ AR (P3)",
        "label_en": "Bank Settled, Open AR Subledger (P3)",
        "scenario": "FEE_NOT_ACCRUED",
    },
]


class ActorContext(DomainModel):
    """Authenticated / scoped actor context resolved per HTTP request."""

    role: UserRole
    actor_name: str
    scoped_merchant_id: str

    @property
    def permissions(self) -> dict[str, bool]:
        return dict(ROLE_BY_KEY[self.role.value]["permissions"])

    @property
    def is_global_viewer(self) -> bool:
        return self.role in (UserRole.BANK_RM, UserRole.OPS_AUDITOR)


class ToolCallStep(DomainModel):
    """Single read-only tool invocation captured during the multi-turn Agent loop."""

    step: int
    tool_name: str
    mode: str = "READ_ONLY"
    arguments: dict[str, Any] = Field(default_factory=dict)
    status: str = "ok"
    duration_ms: int = 0
    cited_records: list[str] = Field(default_factory=list)
    summary: str = ""
    output_preview: dict[str, Any] = Field(default_factory=dict)


class ApprovalEntity(DomainModel):
    approval_id: str
    proposal_id: str
    merchant_id: str
    order_id: str
    required_approvers: int = 1
    approver_1: str | None = None
    approver_1_at: datetime | None = None
    approver_2: str | None = None
    approver_2_at: datetime | None = None
    status: ApprovalStatus = ApprovalStatus.PENDING
    closure_proof_ref: str | None = None
    reject_reason: str | None = None
    proposal: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
