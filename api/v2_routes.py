"""Sprint 2 Unified Platform API (/v2) — Official 2,400-order / 22-root-cause engine + RBAC.

Mounted cleanly alongside legacy v1 routes in `api/main.py` so 100% of Sprint 1 tests pass
without regression while the unified Banking Web App runs on the real 40-merchant / 2,400-order
official dataset with strict role separation (Merchant Accountant, Merchant Owner, VPBank RM,
and Ops Auditor).
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
from typing import Any, Literal, Optional
from urllib.parse import unquote
from uuid import uuid4

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from api.approval import (
    ApprovalNotFoundError,
    MakerCheckerError,
    ProofRequiredError,
    RejectReasonRequiredError,
    close_approval,
    create_approval,
    list_approval_cases,
    submit_approval,
)
from api.audit import list_audit_events, record_audit_event
from api.consent import get_consents, is_consent_granted, set_consent
from data.adapters import FileUploadAdapter
from data.database import get_connection, init_db, resolve_db_path
from data.schemas import (
    AgentProposal,
    ConsentScope,
    ExceptionCode,
    Priority,
)
from evaluate.btc_engine import (
    PRIORITY_RANK,
    OfficialDatasetEngine,
    get_official_engine,
)
from forecast.contract_math import round_bps_vnd

router = APIRouter(prefix="/v2", tags=["Unified Platform v2"])

DEMO_ROLES: list[dict[str, Any]] = [
    {
        "role": "merchant_accountant",
        "label_vi": "Kế toán cửa hàng",
        "actor_name": "Nguyễn Lan Anh (Kế toán)",
        "default_merchant_id": "MCH-018",
        "portal": "merchant",
        "scope_desc": "Đối soát dòng tiền, dùng AI điều tra chứng từ, tải CSV và duyệt bước 1 (Maker).",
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
        "role": "merchant_owner",
        "label_vi": "Chủ cửa hàng",
        "actor_name": "Trần Minh Quân (Chủ cửa hàng)",
        "default_merchant_id": "MCH-018",
        "portal": "merchant",
        "scope_desc": "Duyệt độc lập bước 2 (Checker), độc quyền bật/tắt chia sẻ doanh thu vay SME.",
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
        "role": "bank_rm",
        "label_vi": "Chuyên viên QHKH VPBank",
        "actor_name": "Lê Hoàng Nam (VPBank RM)",
        "default_merchant_id": "MCH-018",
        "portal": "bank_rm",
        "scope_desc": "Theo dõi 40 cửa hàng, tư vấn gói thu hộ VPBank, cảnh báo AML và xem doanh thu vay khi đã có Consent.",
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
        "role": "ops_auditor",
        "label_vi": "Vận hành & Kiểm toán",
        "actor_name": "Phạm Thu Hà (Kiểm toán nội bộ)",
        "default_merchant_id": "MCH-018",
        "portal": "audit",
        "scope_desc": "Kiểm tra nhật ký bất biến, gói chứng từ đối chiếu và giám sát tuân thủ Maker-Checker.",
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

ROLE_MAP = {r["role"]: r for r in DEMO_ROLES}

# Map 22 official root cause codes to legacy ActionProposal ExceptionCode enum for persistence in approvals table
RC_TO_LEGACY_EXCEPTION: dict[str, ExceptionCode] = {
    "COD_NOT_REMITTED": ExceptionCode.COD_NOT_REMITTED,
    "REFUND_NOT_SYNCED": ExceptionCode.REFUND_NOT_SYNCED,
    "CANCEL_NOT_REFUNDED": ExceptionCode.REFUND_NOT_SYNCED,
    "DUPLICATE_CAPTURE": ExceptionCode.REFUND_NOT_SYNCED,
    "FEE_OVERCHARGE": ExceptionCode.FEE_ABOVE_CONTRACT,
    "STALE_FEE_SCHEDULE": ExceptionCode.FEE_ABOVE_CONTRACT,
    "SHIPPING_OMITTED": ExceptionCode.SHORT_PAYOUT,
    "PAYOUT_NETTING": ExceptionCode.SHORT_PAYOUT,
    "PARTIAL_PAYMENT": ExceptionCode.SHORT_PAYOUT,
    "CHARGEBACK": ExceptionCode.SHORT_PAYOUT,
    "SETTLEMENT_LATE": ExceptionCode.SHORT_PAYOUT,
    "PROVIDER_HOLD": ExceptionCode.SHORT_PAYOUT,
    "FALSE_PAYMENT_SUCCESS": ExceptionCode.SHORT_PAYOUT,
    "CASH_DRAWER_SHORT": ExceptionCode.SHORT_PAYOUT,
    "TRANSFER_UNMATCHED": ExceptionCode.BOOK_VS_PAYOUT,
    "ORDER_MAPPING_ERROR": ExceptionCode.BOOK_VS_PAYOUT,
    "FEE_NOT_ACCRUED": ExceptionCode.BOOK_VS_PAYOUT,
    "COMMISSION_NOT_ACCRUED": ExceptionCode.BOOK_VS_PAYOUT,
    "WITHHOLDING_NOT_ACCRUED": ExceptionCode.BOOK_VS_PAYOUT,
    "PLATFORM_SUBSIDY_MISSING": ExceptionCode.BOOK_VS_PAYOUT,
    "IN_TRANSIT": ExceptionCode.NO_ACTION_WAIT,
    "NONE": ExceptionCode.NO_ACTION_WAIT,
}


def _resolve_actor(raw_actor: Optional[str], role: str, fallback: str = "user") -> str:
    if raw_actor:
        decoded = unquote(raw_actor).strip()
        if decoded:
            return decoded
    return ROLE_MAP.get(role, {}).get("actor_name", fallback)


def _get_db_path(request: Request) -> Path:
    configured = getattr(request.app.state, "db_path", None)
    return Path(configured) if configured is not None else resolve_db_path()


def _ensure_official_merchants_synced(db_path: Path, engine: OfficialDatasetEngine) -> None:
    """Ensure all 40 official merchants exist in app.db so consents/approvals/audit FKs always succeed."""
    init_db(db_path)
    conn = get_connection(db_path)
    now = datetime.now(timezone.utc).isoformat()
    try:
        existing = {
            r["merchant_id"] for r in conn.execute("SELECT merchant_id FROM merchants").fetchall()
        }
        for mid, m in engine.merchants.items():
            if mid not in existing:
                s = engine.merchant_summaries[mid]
                conn.execute(
                    "INSERT INTO merchants (merchant_id, merchant_name, business_type, archetype, "
                    "owner_name, staff_count, monthly_gmv_vnd, channels_json, vpbank_account_masked, created_at) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (
                        mid,
                        m["trade_name"],
                        m["business_type"],
                        m["industry_name"],
                        f"Đại diện {m['trade_name']}",
                        12 if m["size_band"] == "medium" else 6,
                        int(s["gmv_vnd"]),
                        json.dumps(m["channels"].split("|")),
                        s["account_masked"],
                        now,
                    ),
                )
            # Ensure default consent rows exist (SME Lending ALWAYS defaults to 0 / Locked!)
            for scope, default_val in [
                (ConsentScope.RECONCILIATION.value, 1),
                (ConsentScope.VPBANK_PRODUCT_FIT.value, 1),
                (ConsentScope.SME_LENDING_VERIFIED_REVENUE.value, 0),
            ]:
                conn.execute(
                    "INSERT OR IGNORE INTO consents (merchant_id, scope, granted, granted_by, updated_at) "
                    "VALUES (?,?,?,?,?)",
                    (mid, scope, default_val, f"Đại diện {m['trade_name']}", now),
                )
        conn.commit()
    finally:
        conn.close()


def _seed_initial_v2_approvals(db_path: Path, engine: OfficialDatasetEngine) -> None:
    """Seed realistic pending approval cases from real official dataset exceptions on first boot."""
    conn = get_connection(db_path)
    try:
        has_v2 = conn.execute(
            "SELECT COUNT(*) FROM approvals WHERE proposal_id LIKE 'PROP-V2-%'"
        ).fetchone()[0]
    finally:
        conn.close()
    if has_v2 > 0:
        return

    # Seed key representative real orders: MCH-018 ORD-00047 (COD), MCH-011 ORD-00373 (P0 Duplicate),
    # plus a mandatory 2-approver (Maker-Checker) case for MCH-018 so 2-level flow is testable immediately!
    seed_targets: list[tuple[str, str]] = [("MCH-018", "ORD-00047"), ("MCH-011", "ORD-00373")]
    for mid in ("MCH-018", "MCH-011"):
        excs = [
            o
            for o in engine.reconciled_by_merchant[mid]
            if o["is_exception"] and o["order_id"] not in ("ORD-00047", "ORD-00373")
        ]
        # Prefer a 2-approver exception first so Maker-Checker self-block is testable out of the box
        excs.sort(
            key=lambda x: (
                0 if x["requires_two_approvers"] else 1,
                PRIORITY_RANK[x["priority"]],
                -abs(x["open_exposure_vnd"]),
            )
        )
        if excs:
            seed_targets.append((mid, excs[0]["order_id"]))

    for mid, oid in seed_targets:
        inv = engine.investigate_order_with_trace(mid, oid, actor="agent:revguard")
        _persist_proposal_as_approval(db_path, engine, inv, actor="agent:revguard")


def _persist_proposal_as_approval(
    db_path: Path,
    engine: OfficialDatasetEngine,
    inv: dict[str, Any],
    actor: str,
) -> dict[str, Any]:
    rec = engine.reconciled_by_oid[inv["order_id"]]
    # Avoid duplicate open approvals for the exact same order
    existing_cases = list_approval_cases(inv["merchant_id"], db_path=db_path)
    for c in existing_cases:
        if c["order_id"] == inv["order_id"] and c["status"] not in ("REJECTED", "CLOSED"):
            return c

    req_approvers = 2 if inv["requires_two_approvers"] else 1
    deadline_hours = 24 if inv["priority"] == "P0" else (48 if inv["priority"] == "P1" else 72)
    prop = AgentProposal(
        proposal_id=f"PROP-V2-{uuid4().hex[:8].upper()}",
        merchant_id=inv["merchant_id"],
        order_id=inv["order_id"],
        exception_code=RC_TO_LEGACY_EXCEPTION.get(
            inv["root_cause_code"], ExceptionCode.SHORT_PAYOUT
        ),
        priority=Priority(inv["priority"]),
        amount_at_stake_vnd=abs(int(inv["open_exposure_vnd"])),
        root_cause_summary=f"[{rec['root_cause_name_vi']}] Đơn {inv['order_id']} ({rec['provider_code']})",
        recommended_action=inv["recommended_action_vi"],
        accountable_owner=rec["default_owner_vi"] or "Kế toán cửa hàng",
        required_approvers=req_approvers,
        deadline_hours=deadline_hours,
        confidence=0.96 if not inv["abstained"] else 0.0,
        source_record_ids=inv["cited_evidence_ids"] or [inv["order_id"]],
        alternative_explanation=(
            "Kiểm tra khả năng chứng từ bổ sung từ đối tác chưa đồng bộ về hệ thống."
        ),
        missing_evidence=[] if not inv["abstained"] else ["Chứng từ gốc đối chiếu"],
        draft_text=inv["explanation_vi"],
        rule_version=inv["rule_version"],
    )
    approval = create_approval(prop, actor=actor, db_path=db_path)
    # Return enriched dict
    cases = list_approval_cases(inv["merchant_id"], db_path=db_path)
    for c in cases:
        if c["approval_id"] == approval.approval_id:
            return c
    return approval.model_dump(mode="json")


def _enforce_tenant_scope(
    merchant_id: str,
    role: str,
    scoped_merchant: Optional[str],
    db_path: Path,
    actor: str,
) -> None:
    """Enforce strict cross-merchant isolation for merchant personas and log blocked attempts."""
    if role in ("merchant_accountant", "merchant_owner") and scoped_merchant and scoped_merchant != merchant_id:
        record_audit_event(
            merchant_id=scoped_merchant,
            actor=actor,
            action="cross_tenant_blocked",
            source_record_ids=[merchant_id],
            payload={
                "attempted_merchant_id": merchant_id,
                "scoped_merchant_id": scoped_merchant,
                "role": role,
                "http_status": 403,
            },
            db_path=db_path,
        )
        raise HTTPException(
            status_code=403,
            detail=(
                f"Chặn truy cập chéo (HTTP 403): Tài khoản {ROLE_MAP.get(role, {}).get('label_vi', role)} "
                f"thuộc cửa hàng {scoped_merchant} không được phép xem dữ liệu của cửa hàng {merchant_id}."
            ),
        )


def _enrich_approval_case(case: dict[str, Any], engine: OfficialDatasetEngine) -> dict[str, Any]:
    oid = case["order_id"]
    rec = engine.reconciled_by_oid.get(oid)
    out = dict(case)
    if rec:
        out["root_cause_code"] = rec["root_cause_code"]
        out["root_cause_name_vi"] = rec["root_cause_name_vi"]
        out["default_owner_vi"] = rec["default_owner_vi"]
        out["provider_code"] = rec["provider_code"]
        out["channel_group_vi"] = rec["channel_group_vi"]
        out["open_exposure_vnd"] = rec["open_exposure_vnd"]
        out["contractual_net_vnd"] = rec["contractual_net_vnd"]
        out["actual_received_vnd"] = rec["actual_received_vnd"]
        out["is_customer_money"] = rec["is_customer_money"]
        out["is_book_change"] = rec["is_book_change"]
    return out


class V2InvestigateBody(BaseModel):
    create_proposal: bool = False
    actor: Optional[str] = None
    question: str = ""


class V2DecideBody(BaseModel):
    decision: Literal["approve", "reject"] = "approve"
    approver_name: Optional[str] = None
    note: str = ""


class V2CloseBody(BaseModel):
    proof_ref: str = ""
    actor: Optional[str] = None


class V2ConsentBody(BaseModel):
    scope: ConsentScope
    granted: bool
    actor: Optional[str] = None


@router.get("/system/overview")
def v2_system_overview(request: Request) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    _seed_initial_v2_approvals(db_path, engine)

    total_exceptions = sum(1 for o in engine.reconciled_by_oid.values() if o["is_exception"])
    total_gmv = sum(o["gmv_vnd"] for o in engine.reconciled_by_oid.values())
    total_exposure = sum(abs(o["open_exposure_vnd"]) for o in engine.reconciled_by_oid.values() if o["is_exception"])
    total_aml = sum(s["aml_alert_count"] for s in engine.merchant_summaries.values())
    return {
        "as_of_date": engine.as_of_date.isoformat(),
        "total_merchants": len(engine.merchants),
        "total_orders": len(engine.reconciled_by_oid),
        "total_exceptions": total_exceptions,
        "total_clean_orders": len(engine.reconciled_by_oid) - total_exceptions,
        "total_gmv_vnd": total_gmv,
        "total_open_exposure_vnd": total_exposure,
        "total_aml_alerts": total_aml,
        "active_root_causes": sum(1 for c in engine.root_cause_counts.values() if c > 0),
        "total_root_causes": len(engine.root_causes),
        "practice_matched": engine.practice_verification["matched"],
        "practice_total": engine.practice_verification["total"],
        "cod_delivered_checked": engine.cod_delivered_checked,
        "compute_ms": engine.compute_ms,
        "root_causes": [
            {
                "code": code,
                "name_vi": meta["name_vi"],
                "priority": PRIORITY_RANK.get(
                    "P0" if code in ("DUPLICATE_CAPTURE", "CANCEL_NOT_REFUNDED", "REFUND_NOT_SYNCED") else "P4",
                    4,
                ),
                "is_exception": int(meta["is_exception"]) == 1,
                "count": engine.root_cause_counts.get(code, 0),
            }
            for code, meta in engine.root_causes.items()
        ],
    }


@router.get("/roles")
def v2_roles(request: Request) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    merchants = sorted(
        engine.merchant_summaries.values(),
        key=lambda x: (
            0 if x["merchant_id"] == "MCH-018" else (1 if x["merchant_id"] == "MCH-011" else 2),
            x["merchant_id"],
        ),
    )
    return {
        "roles": DEMO_ROLES,
        "merchants": [
            {
                "merchant_id": m["merchant_id"],
                "merchant_name": m["merchant_name"],
                "industry_name": m["industry_name"],
                "city": m["city"],
                "exception_orders": m["exception_orders"],
                "open_exposure_abs_vnd": m["open_exposure_abs_vnd"],
            }
            for m in merchants
        ],
    }


@router.get("/portfolio")
def v2_portfolio(
    request: Request,
    x_revguard_role: str = Header(default="bank_rm"),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    _seed_initial_v2_approvals(db_path, engine)

    if x_revguard_role not in ("bank_rm", "ops_auditor"):
        raise HTTPException(
            status_code=403,
            detail="Chỉ Chuyên viên QHKH VPBank hoặc Kiểm toán nội bộ mới có quyền xem danh mục 40 cửa hàng.",
        )

    channel_agg: dict[str, dict[str, Any]] = {}
    portfolio_rows: list[dict[str, Any]] = []
    aml_feed: list[dict[str, Any]] = []
    unlocked_count = 0

    for mid in sorted(engine.merchant_summaries.keys()):
        s = engine.merchant_summaries[mid]
        lending_granted = is_consent_granted(
            mid, ConsentScope.SME_LENDING_VERIFIED_REVENUE, db_path=db_path
        )
        if lending_granted:
            unlocked_count += 1

        for ch in s["channels_6"]:
            k = ch["key"]
            if k not in channel_agg:
                channel_agg[k] = {
                    "key": k,
                    "label": ch["label"],
                    "orders": 0,
                    "gmv_vnd": 0,
                    "expected_vnd": 0,
                    "leakage_vnd": 0,
                    "exceptions": 0,
                }
            channel_agg[k]["orders"] += ch["orders"]
            channel_agg[k]["gmv_vnd"] += ch["gmv_vnd"]
            channel_agg[k]["expected_vnd"] += ch["expected_vnd"]
            channel_agg[k]["leakage_vnd"] += ch["leakage_vnd"]
            channel_agg[k]["exceptions"] += ch["exceptions"]

        for ns in s["non_sales_lines"]:
            if ns["category"] in ("OWNER_TOPUP", "UNIDENTIFIED_TRANSFER"):
                aml_feed.append(ns)

        row: dict[str, Any] = {
            "merchant_id": mid,
            "merchant_name": s["merchant_name"],
            "industry_name": s["industry_name"],
            "business_type_vi": s["business_type_vi"],
            "city": s["city"],
            "bank_name": s["bank_name"],
            "account_masked": s["account_masked"],
            "total_orders": s["total_orders"],
            "exception_orders": s["exception_orders"],
            "match_rate_pct": s["match_rate_pct"],
            "gmv_vnd": s["gmv_vnd"],
            "expected_net_vnd": s["expected_net_vnd"],
            "open_exposure_abs_vnd": s["open_exposure_abs_vnd"],
            "p0_count": s["p0_count"],
            "p1_count": s["p1_count"],
            "aml_alert_count": s["aml_alert_count"],
            "fraud_flags": s["fraud_flags"],
            "vpbank_fit": s["vpbank_fit"],
            "sme_lending_locked": not lending_granted,
        }
        if lending_granted:
            row["verified_revenue_for_lending_vnd"] = s["verified_revenue_vnd"]
        portfolio_rows.append(row)

    portfolio_rows.sort(
        key=lambda x: (
            0 if x["merchant_id"] == "MCH-018" else (1 if x["merchant_id"] == "MCH-011" else 2),
            -x["open_exposure_abs_vnd"],
        )
    )
    aml_feed.sort(key=lambda x: (-abs(x["amount_vnd"]), x["booking_date"]))

    return {
        "as_of_date": engine.as_of_date.isoformat(),
        "total_merchants": len(portfolio_rows),
        "unlocked_sme_count": unlocked_count,
        "total_orders": sum(r["total_orders"] for r in portfolio_rows),
        "total_exceptions": sum(r["exception_orders"] for r in portfolio_rows),
        "total_gmv_vnd": sum(r["gmv_vnd"] for r in portfolio_rows),
        "total_expected_net_vnd": sum(r["expected_net_vnd"] for r in portfolio_rows),
        "total_open_exposure_vnd": sum(r["open_exposure_abs_vnd"] for r in portfolio_rows),
        "total_aml_alerts": len(aml_feed),
        "channels_6": list(channel_agg.values()),
        "aml_feed": aml_feed[:30],
        "merchants": portfolio_rows,
    }


@router.get("/merchants/{merchant_id}/workspace")
def v2_merchant_workspace(
    merchant_id: str,
    request: Request,
    only_exceptions: bool = Query(default=False),
    priority: Optional[str] = Query(default=None),
    root_cause: Optional[str] = Query(default=None),
    channel_group: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    if merchant_id not in engine.merchants:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy cửa hàng {merchant_id}.")

    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    _seed_initial_v2_approvals(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role)
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    summary = engine.merchant_summaries[merchant_id]
    all_orders = engine.reconciled_by_merchant[merchant_id]

    # Aging & root-cause counters
    aging = {
        "0-7d": {"count": 0, "exposure_vnd": 0},
        "8-30d": {"count": 0, "exposure_vnd": 0},
        "31-60d": {"count": 0, "exposure_vnd": 0},
        "60d+": {"count": 0, "exposure_vnd": 0},
    }
    rc_summary: dict[str, dict[str, Any]] = {}
    for o in all_orders:
        if o["is_exception"]:
            b = o["aging_bucket"]
            if b in aging:
                aging[b]["count"] += 1
                aging[b]["exposure_vnd"] += abs(o["open_exposure_vnd"])
            rc = o["root_cause_code"]
            rc_summary.setdefault(
                rc,
                {
                    "code": rc,
                    "name_vi": o["root_cause_name_vi"],
                    "priority": o["priority"],
                    "count": 0,
                    "exposure_vnd": 0,
                },
            )
            rc_summary[rc]["count"] += 1
            rc_summary[rc]["exposure_vnd"] += abs(o["open_exposure_vnd"])

    # Filter queue
    filtered = list(all_orders)
    if only_exceptions:
        filtered = [o for o in filtered if o["is_exception"]]
    if priority:
        filtered = [o for o in filtered if o["priority"] == priority.upper()]
    if root_cause:
        filtered = [o for o in filtered if o["root_cause_code"] == root_cause.upper()]
    if channel_group:
        filtered = [o for o in filtered if o["channel_group"] == channel_group]
    if q:
        ql = q.strip().lower()
        filtered = [
            o
            for o in filtered
            if ql in o["order_id"].lower()
            or ql in o["channel_order_ref"].lower()
            or ql in o["provider_code"].lower()
            or ql in o["root_cause_name_vi"].lower()
        ]

    filtered.sort(
        key=lambda o: (
            0 if o["is_exception"] else 1,
            PRIORITY_RANK[o["priority"]],
            -abs(o["open_exposure_vnd"]),
            -o["overdue_days"],
            o["order_id"],
        )
    )

    consents = [c.model_dump(mode="json") for c in get_consents(merchant_id, db_path=db_path)]
    lending_granted = is_consent_granted(
        merchant_id, ConsentScope.SME_LENDING_VERIFIED_REVENUE, db_path=db_path
    )
    approvals = [
        _enrich_approval_case(c, engine)
        for c in list_approval_cases(merchant_id, db_path=db_path)
    ]

    return {
        "as_of_date": engine.as_of_date.isoformat(),
        "merchant": {
            "merchant_id": summary["merchant_id"],
            "merchant_name": summary["merchant_name"],
            "legal_name": summary["legal_name"],
            "industry_name": summary["industry_name"],
            "business_type_vi": summary["business_type_vi"],
            "city": summary["city"],
            "district": summary["district"],
            "bank_name": summary["bank_name"],
            "account_masked": summary["account_masked"],
            "vat_registered": summary["vat_registered"],
            "channels_raw": summary["channels_raw"],
        },
        "kpis": {
            "total_orders": summary["total_orders"],
            "matched_orders": summary["matched_orders"],
            "exception_orders": summary["exception_orders"],
            "match_rate_pct": summary["match_rate_pct"],
            "gmv_vnd": summary["gmv_vnd"],
            "expected_net_vnd": summary["expected_net_vnd"],
            "actual_received_vnd": summary["actual_received_vnd"],
            "open_exposure_abs_vnd": summary["open_exposure_abs_vnd"],
            "open_exposure_signed_vnd": summary["open_exposure_signed_vnd"],
            "p0_count": summary["p0_count"],
            "p1_count": summary["p1_count"],
            "pending_approvals": sum(
                1 for a in approvals if a["status"] in ("PENDING", "AWAITING_SECOND_APPROVER")
            ),
            "aml_alert_count": summary["aml_alert_count"],
            "period_adjustments_vnd": summary["period_adjustments_vnd"],
        },
        "sme_lending": {
            "locked": not lending_granted,
            "verified_revenue_vnd": summary["verified_revenue_vnd"] if lending_granted else None,
        },
        "channels_6": summary["channels_6"],
        "aging": aging,
        "root_cause_breakdown": sorted(
            rc_summary.values(), key=lambda x: (PRIORITY_RANK[x["priority"]], -x["exposure_vnd"])
        ),
        "fraud_flags": summary["fraud_flags"],
        "vpbank_fit": summary["vpbank_fit"],
        "non_sales_lines": summary["non_sales_lines"],
        "period_adjustments": summary.get("period_adjustments", []),
        "consents": consents,
        "approvals_count": len(approvals),
        "orders": filtered,
    }


@router.get("/merchants/{merchant_id}/orders/{order_id}")
def v2_order_detail(
    merchant_id: str,
    order_id: str,
    request: Request,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role)
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    try:
        detail = engine.get_order_detail(merchant_id, order_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    existing_approvals = [
        _enrich_approval_case(c, engine)
        for c in list_approval_cases(merchant_id, db_path=db_path)
        if c["order_id"] == order_id
    ]
    detail["existing_approvals"] = existing_approvals
    return detail


def _maybe_enhance_with_live_llm(inv: dict[str, Any], question: str) -> dict[str, Any]:
    """Use live LLM (AI Gateway / OpenAI / Gemini) when configured, validated by post-LLM citation guard."""
    import os
    import httpx

    if inv.get("abstained"):
        return inv

    gw_key = os.environ.get("AI_GATEWAY_API_KEY", "").strip()
    oa_key = os.environ.get("OPENAI_API_KEY", "").strip()
    gm_key = os.environ.get("GEMINI_API_KEY", "").strip()

    if gw_key:
        url, key, model = "https://ai-gateway.vercel.sh/v1/chat/completions", gw_key, os.environ.get("REVGUARD_LLM_MODEL", "openai/gpt-4o-mini")
    elif oa_key:
        url, key, model = "https://api.openai.com/v1/chat/completions", oa_key, os.environ.get("REVGUARD_LLM_MODEL", "gpt-4o-mini")
    elif gm_key:
        url, key, model = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", gm_key, os.environ.get("REVGUARD_LLM_MODEL", "gemini-2.0-flash")
    else:
        return inv

    allowed_ids = set(inv.get("cited_evidence_ids") or []) | {inv["order_id"]}
    sys_prompt = (
        "Bạn là trợ lý đối soát tiền hàng cho chủ cửa hàng Việt Nam. "
        "Viết tiếng Việt đời thường, ngắn gọn (tối đa 4 câu), tuyệt đối không dùng thuật ngữ IT phức tạp. "
        "CHỈ được dùng đúng các con số VND và mã chứng từ có sẵn trong dữ liệu cung cấp, cấm tự cộng trừ hay bịa mã mới."
    )
    user_prompt = (
        f"Dữ liệu đã kiểm chứng (đã che thông tin cá nhân): đơn {inv['order_id']}, tình trạng '{inv['root_cause_name_vi']}', "
        f"phải thu {inv['contractual_net_vnd']}đ, thực nhận {inv['actual_received_vnd']}đ, chênh lệch {inv['open_exposure_vnd']}đ, "
        f"chứng từ hợp lệ: {', '.join(inv.get('cited_evidence_ids') or [])}. "
        f"Ghi chú nền: {inv['explanation_vi']}\n"
        f"Câu hỏi của chủ quán: {question or 'Giải thích dễ hiểu chuyện gì đang xảy ra và tôi nên làm gì tiếp theo?'}"
    )
    try:
        resp = httpx.post(
            url,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "temperature": 0.1,
                "max_tokens": 280,
                "messages": [
                    {"role": "system", "content": sys_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=7.0,
        )
        if resp.status_code == 200:
            text = (resp.json().get("choices", [{}])[0].get("message", {}).get("content") or "").strip()
            # Post-LLM citation & anti-hallucination guard
            if text and any(cid in text for cid in allowed_ids):
                inv = dict(inv)
                inv["explanation_vi"] = text
                inv["ai_mode"] = "live_llm"
    except Exception:
        pass
    return inv


@router.post("/merchants/{merchant_id}/orders/{order_id}/investigate")
def v2_investigate_order(
    merchant_id: str,
    order_id: str,
    request: Request,
    body: Optional[V2InvestigateBody] = None,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    req = body or V2InvestigateBody()
    actor = _resolve_actor(req.actor or x_revguard_actor, x_revguard_role, "agent:revguard")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    try:
        inv = engine.investigate_order_with_trace(
            merchant_id, order_id, actor=actor, question=req.question
        )
        inv = _maybe_enhance_with_live_llm(inv, req.question)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    approval_case = None
    if req.create_proposal and not inv["abstained"]:
        if x_revguard_role == "bank_rm":
            raise HTTPException(
                status_code=403,
                detail="Chuyên viên ngân hàng không được tạo đề xuất chi tiền/sửa sổ hộ cửa hàng.",
            )
        approval_case = _enrich_approval_case(
            _persist_proposal_as_approval(db_path, engine, inv, actor=actor),
            engine,
        )

    record_audit_event(
        merchant_id=merchant_id,
        order_id=order_id,
        actor=actor,
        action="ai_order_investigated",
        rule_version=inv["rule_version"],
        source_record_ids=inv["cited_evidence_ids"],
        payload={
            "root_cause_code": inv["root_cause_code"],
            "root_cause_name_vi": inv["root_cause_name_vi"],
            "priority": inv["priority"],
            "open_exposure_vnd": inv["open_exposure_vnd"],
            "readonly_tools_used": inv["readonly_tools_used"],
            "pii_masked": True,
            "approval_created": approval_case["approval_id"] if approval_case else None,
        },
        db_path=db_path,
    )
    return {
        "investigation": inv,
        "approval": approval_case,
    }


@router.get("/merchants/{merchant_id}/approvals")
def v2_list_approvals(
    merchant_id: str,
    request: Request,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    _seed_initial_v2_approvals(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role)
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    cases = [
        _enrich_approval_case(c, engine)
        for c in list_approval_cases(merchant_id, db_path=db_path)
    ]
    return {"merchant_id": merchant_id, "count": len(cases), "approvals": cases}


@router.post("/merchants/{merchant_id}/approvals/{approval_id}/decide")
def v2_decide_approval(
    merchant_id: str,
    approval_id: str,
    body: V2DecideBody,
    request: Request,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    approver = _resolve_actor(body.approver_name or x_revguard_actor, x_revguard_role, "")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, approver)

    if x_revguard_role in ("bank_rm", "ops_auditor"):
        raise HTTPException(
            status_code=403,
            detail="Vai trò hiện tại chỉ có quyền xem/giám sát, không có thẩm quyền phê duyệt đề xuất của cửa hàng.",
        )

    try:
        record = submit_approval(
            approval_id,
            approver,
            decision=body.decision,
            note=body.note,
            merchant_id=merchant_id,
            db_path=db_path,
        )
    except RejectReasonRequiredError as exc:
        raise HTTPException(status_code=400, detail="Vui lòng nhập lý do từ chối đề xuất.") from exc
    except ApprovalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except MakerCheckerError as exc:
        raise HTTPException(
            status_code=409,
            detail=f"Vi phạm kiểm soát 2 cấp (Maker-Checker): {exc}",
        ) from exc

    cases = list_approval_cases(merchant_id, db_path=db_path)
    enriched = next((_enrich_approval_case(c, engine) for c in cases if c["approval_id"] == approval_id), record.model_dump(mode="json"))
    return {"approval": enriched}


@router.post("/merchants/{merchant_id}/approvals/{approval_id}/close")
def v2_close_approval(
    merchant_id: str,
    approval_id: str,
    body: V2CloseBody,
    request: Request,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(body.actor or x_revguard_actor, x_revguard_role, "ops")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    if x_revguard_role in ("bank_rm", "ops_auditor"):
        raise HTTPException(
            status_code=403,
            detail="Chỉ Kế toán hoặc Chủ cửa hàng mới có quyền đóng hồ sơ sau khi có mã chứng từ thực hiện.",
        )

    try:
        record = close_approval(
            approval_id,
            body.proof_ref,
            actor=actor,
            merchant_id=merchant_id,
            db_path=db_path,
        )
    except ProofRequiredError as exc:
        raise HTTPException(
            status_code=400,
            detail="Bắt buộc nhập mã chứng từ thực hiện (VD: UNC-2026-0091) trước khi đóng hồ sơ.",
        ) from exc
    except ApprovalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except MakerCheckerError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    cases = list_approval_cases(merchant_id, db_path=db_path)
    enriched = next((_enrich_approval_case(c, engine) for c in cases if c["approval_id"] == approval_id), record.model_dump(mode="json"))
    return {"approval": enriched}


@router.get("/merchants/{merchant_id}/consent")
def v2_get_consent(
    merchant_id: str,
    request: Request,
    x_revguard_role: str = Header(default="merchant_owner"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    if merchant_id not in engine.merchants:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy cửa hàng {merchant_id}.")
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role)
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    consents = [c.model_dump(mode="json") for c in get_consents(merchant_id, db_path=db_path)]
    return {
        "merchant_id": merchant_id,
        "can_modify": x_revguard_role == "merchant_owner",
        "consents": consents,
    }


@router.post("/merchants/{merchant_id}/consent")
def v2_set_consent(
    merchant_id: str,
    body: V2ConsentBody,
    request: Request,
    x_revguard_role: str = Header(default="merchant_owner"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    if merchant_id not in engine.merchants:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy cửa hàng {merchant_id}.")
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(body.actor or x_revguard_actor, x_revguard_role, "owner")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    if x_revguard_role != "merchant_owner":
        record_audit_event(
            merchant_id=merchant_id,
            actor=actor,
            action="consent_modify_denied",
            source_record_ids=[body.scope.value],
            payload={"role": x_revguard_role, "scope": body.scope.value, "attempted_granted": body.granted},
            db_path=db_path,
        )
        raise HTTPException(
            status_code=403,
            detail="Từ chối thao tác (HTTP 403): Chỉ Chủ cửa hàng mới có quyền bật hoặc thu hồi đồng ý chia sẻ dữ liệu vay SME.",
        )

    rec = set_consent(merchant_id, body.scope, body.granted, actor, db_path=db_path)
    return {
        "merchant_id": merchant_id,
        "consent": rec.model_dump(mode="json"),
    }


@router.get("/merchants/{merchant_id}/audit")
def v2_get_audit(
    merchant_id: str,
    request: Request,
    order_id: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    x_revguard_role: str = Header(default="ops_auditor"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    if merchant_id not in engine.merchants:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy cửa hàng {merchant_id}.")
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role, "auditor")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    events = list_audit_events(merchant_id, order_id=order_id, limit=limit, db_path=db_path)
    return {"merchant_id": merchant_id, "count": len(events), "events": events}


@router.get("/merchants/{merchant_id}/orders/{order_id}/evidence-pack")
def v2_evidence_pack(
    merchant_id: str,
    order_id: str,
    request: Request,
    x_revguard_role: str = Header(default="ops_auditor"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role, "auditor")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    try:
        detail = engine.get_order_detail(merchant_id, order_id)
        inv = engine.investigate_order_with_trace(merchant_id, order_id, actor=actor)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    approvals = [
        _enrich_approval_case(c, engine)
        for c in list_approval_cases(merchant_id, db_path=db_path)
        if c["order_id"] == order_id
    ]
    audit = list_audit_events(merchant_id, order_id=order_id, limit=50, db_path=db_path)
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "schema": "revguard-evidence-pack-v2",
        "pii_compliance": "Masked per Decree 13/2023/ND-CP",
        "merchant_id": merchant_id,
        "order_id": order_id,
        "summary": detail["summary"],
        "money_timeline": detail["money_timeline"],
        "contract": detail["contract"],
        "payments": detail["payments"],
        "settlements": detail["settlements"],
        "bank_lines": detail["bank_lines"],
        "ai_investigation": inv,
        "approvals": approvals,
        "audit_trail": audit,
    }


@router.post("/merchants/{merchant_id}/upload")
async def v2_upload_file(
    merchant_id: str,
    request: Request,
    x_revguard_role: str = Header(default="merchant_accountant"),
    x_revguard_merchant: Optional[str] = Header(default=None),
    x_revguard_actor: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    engine = get_official_engine()
    if merchant_id not in engine.merchants:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy cửa hàng {merchant_id}.")
    db_path = _get_db_path(request)
    _ensure_official_merchants_synced(db_path, engine)
    actor = _resolve_actor(x_revguard_actor, x_revguard_role, "accountant")
    _enforce_tenant_scope(merchant_id, x_revguard_role, x_revguard_merchant, db_path, actor)

    if x_revguard_role in ("bank_rm", "ops_auditor"):
        raise HTTPException(
            status_code=403,
            detail="Chỉ Kế toán hoặc Chủ cửa hàng mới có quyền tải bảng kê đơn hàng lên hệ thống.",
        )

    # Reuse multipart / raw extractor from api.main
    from api.main import _extract_uploaded_file

    filename, content = await _extract_uploaded_file(request)
    suffix = Path(filename).suffix.lower()
    if suffix not in (".csv", ".xlsx", ".xlsm"):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ định dạng tệp .csv hoặc .xlsx.")

    adapter = FileUploadAdapter()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)
    try:
        parsed = adapter.parse_file(tmp_path, merchant_id=merchant_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Không đọc được bảng kê: {exc}") from exc
    finally:
        tmp_path.unlink(missing_ok=True)

    # Run instant deterministic contract fee estimate on uploaded orders
    fee_bps_by_channel = {
        "cash": 0,
        "vietqr": 0,
        "card": 165,
        "ewallet": 150,
        "cod": 200,
        "marketplace": 850,
    }
    preview_rows: list[dict[str, Any]] = []
    for o in parsed:
        bps = fee_bps_by_channel.get(o.channel.value, 150)
        est_fee = round_bps_vnd(int(o.order_value_vnd), bps)
        est_net = int(o.order_value_vnd) - est_fee
        preview_rows.append(
            {
                "order_id": o.order_id,
                "channel": o.channel.value,
                "provider_name": o.provider_name,
                "order_timestamp": o.order_timestamp.isoformat()[:16].replace("T", " "),
                "order_value_vnd": int(o.order_value_vnd),
                "estimated_fee_bps": bps,
                "estimated_fee_vnd": est_fee,
                "estimated_net_vnd": est_net,
                "status": "Đã nạp & chuẩn hóa mã đơn",
            }
        )

    record_audit_event(
        merchant_id=merchant_id,
        actor=actor,
        action="file_ingested",
        source_record_ids=[o.order_id for o in parsed],
        payload={
            "filename": Path(filename).name,
            "ingested_count": len(parsed),
            "total_value_vnd": sum(r["order_value_vnd"] for r in preview_rows),
        },
        db_path=db_path,
    )

    return {
        "merchant_id": merchant_id,
        "filename": Path(filename).name,
        "ingested_count": len(preview_rows),
        "total_value_vnd": sum(r["order_value_vnd"] for r in preview_rows),
        "total_estimated_net_vnd": sum(r["estimated_net_vnd"] for r in preview_rows),
        "rows": preview_rows,
    }
