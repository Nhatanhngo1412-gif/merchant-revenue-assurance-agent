"""RevGuard FastAPI application — US-08 base + US-10 Approval Decisions & Audit Log Console.

Run locally:
    uvicorn api.main:app --reload
    Open UI: http://127.0.0.1:8000/ (redirects to /ui/)
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date
from email import policy
from email.parser import BytesParser
from pathlib import Path
import tempfile
from typing import Any, Literal, Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent.orchestrator import (
    analyze_order_pipeline,
    evaluate_merchant_orders,
    investigate_order,
)
from agent.tools import READONLY_TOOL_ALLOWLIST
from analyze.tenant_guard import ScopedRepository, TenantContext, TenantIsolationError
from api.approval import (
    ApprovalNotFoundError,
    MakerCheckerError,
    ProofRequiredError,
    RejectReasonRequiredError,
    close_approval,
    create_approval,
    get_approval_case,
    list_approval_cases,
    submit_approval,
)
from api.audit import list_audit_events, record_audit_event
from api.consent import get_consents, is_consent_granted, set_consent
from api.v2_routes import router as v2_router
from data.adapters import FileUploadAdapter
from data.database import get_connection, init_db, resolve_db_path
from data.schemas import ConsentScope, ExceptionCode, PaymentChannel, Priority
from data.seed import SANDBOX_AS_OF_DATE
from prompt.templates import PROMPT_VERSION
from recommend.evidence_pack import build_evidence_pack
from recommend.merchant_health import build_merchant_health_report
from recommend.vpbank_fit import (
    VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
    recommend_vpbank_products,
)

UI_DIR = Path(__file__).resolve().parent.parent / "ui"

PRIORITY_SORT_ORDER: dict[Priority, int] = {
    Priority.P0: 0,
    Priority.P1: 1,
    Priority.P2: 2,
    Priority.P3: 3,
    Priority.P4: 4,
}


def _db_path() -> Path:
    configured = getattr(app.state, "db_path", None)
    return Path(configured) if configured is not None else resolve_db_path()


def _build_repo(merchant_id: str, actor: str = "api") -> ScopedRepository:
    return ScopedRepository(
        TenantContext(merchant_id=merchant_id, actor=actor, role="merchant"),
        db_path=_db_path(),
    )


def _require_merchant(merchant_id: str) -> dict[str, Any]:
    conn = get_connection(_db_path())
    try:
        row = conn.execute(
            "SELECT * FROM merchants WHERE merchant_id = ?",
            (merchant_id,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Merchant '{merchant_id}' not found.")
    return dict(row)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db(_db_path())
    yield


app = FastAPI(
    title="RevGuard — AI Merchant Revenue Assurance Agent",
    version="1.0.0",
    lifespan=lifespan,
)

# Enable CORS for ui/ (Next.js / Vite / static HTML demo)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

if UI_DIR.is_dir():
    app.mount("/ui", StaticFiles(directory=str(UI_DIR), html=True), name="ui")

app.include_router(v2_router)


@app.get("/", include_in_schema=False)
def root_redirect() -> RedirectResponse:
    return RedirectResponse(url="/ui/")


class InvestigateRequest(BaseModel):
    use_llm: bool = True
    as_of_date: Optional[date] = None
    actor: str = "agent:revguard"


class ApproveRequest(BaseModel):
    approver_name: Optional[str] = None
    approver: Optional[str] = None
    decision: Literal["approve", "reject"] = "approve"
    note: str = ""

    def resolved_approver_name(self) -> str:
        return (self.approver_name or self.approver or "").strip()


class CloseApprovalRequest(BaseModel):
    proof_ref: Optional[str] = None
    actor: str = "ops:closer"


class ConsentUpdateRequest(BaseModel):
    scope: ConsentScope
    granted: bool
    actor: str = Field(min_length=1)


def _aging_bucket(overdue_days: int) -> str:
    if overdue_days <= 7:
        return "0-7d"
    if overdue_days <= 30:
        return "8-30d"
    if overdue_days <= 60:
        return "31-60d"
    return "60d+"


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "revguard-api",
        "readonly_tools_count": len(READONLY_TOOL_ALLOWLIST),
        "readonly_tools": list(READONLY_TOOL_ALLOWLIST.keys()),
        "prompt_version": PROMPT_VERSION,
        "db_path": str(_db_path()),
    }


@app.get("/merchants")
def list_merchants() -> dict[str, Any]:
    """Lightweight merchant directory for the UI selector (no amounts or buyer PII)."""
    conn = get_connection(_db_path())
    try:
        rows = conn.execute(
            "SELECT merchant_id, merchant_name, business_type, archetype FROM merchants "
            "ORDER BY CASE merchant_id WHEN 'MCH-018' THEN 0 WHEN 'MCH-011' THEN 1 ELSE 2 END, "
            "merchant_id ASC"
        ).fetchall()
    finally:
        conn.close()
    return {
        "count": len(rows),
        "merchants": [dict(r) for r in rows],
    }


@app.get("/merchants/{merchant_id}/advisory")
def get_merchant_advisory(
    merchant_id: str,
    as_of: Optional[date] = Query(default=None),
) -> dict[str, Any]:
    """US-09 (FR-08, TC-08a): merchant health report by channel/provider + VPBank advisory."""
    _require_merchant(merchant_id)
    repo = _build_repo(merchant_id, actor="api:advisory")
    try:
        return build_merchant_health_report(repo, as_of_date=as_of)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/merchants/{merchant_id}/dashboard")
def get_merchant_dashboard(
    merchant_id: str,
    as_of: Optional[date] = Query(default=None),
) -> dict[str, Any]:
    merchant = _require_merchant(merchant_id)
    as_of_date = as_of or SANDBOX_AS_OF_DATE
    repo = _build_repo(merchant_id, actor="api:dashboard")
    evaluated = evaluate_merchant_orders(repo, as_of_date=as_of_date)

    expected_total = 0
    received_total = 0
    open_exposure_total = 0
    matched_orders = 0
    exception_orders = 0

    exposure_by_aging: dict[str, dict[str, int]] = {
        "0-7d": {"count": 0, "exposure_vnd": 0},
        "8-30d": {"count": 0, "exposure_vnd": 0},
        "31-60d": {"count": 0, "exposure_vnd": 0},
        "60d+": {"count": 0, "exposure_vnd": 0},
    }
    exposure_by_reason: dict[str, dict[str, int]] = {
        code.value: {"count": 0, "exposure_vnd": 0}
        for code in ExceptionCode
        if code != ExceptionCode.NO_ACTION_WAIT
    }
    channel_mix: dict[str, dict[str, Any]] = {
        ch.value: {"order_count": 0, "gmv_vnd": 0, "share_pct": 0.0}
        for ch in PaymentChannel
    }
    action_queue: list[dict[str, Any]] = []
    total_gmv = 0

    for order, forecast, ev in evaluated:
        expected_total += int(ev.expected_net_vnd)
        received_total += int(ev.actual_received_vnd)
        total_gmv += int(order.order_value_vnd)

        ch_key = order.channel.value
        channel_mix[ch_key]["order_count"] += 1
        channel_mix[ch_key]["gmv_vnd"] += int(order.order_value_vnd)

        if ev.exception_code == ExceptionCode.NO_ACTION_WAIT:
            matched_orders += 1
        else:
            exception_orders += 1
            open_exposure_total += int(ev.open_exposure_vnd)
            bucket = _aging_bucket(ev.overdue_days)
            exposure_by_aging[bucket]["count"] += 1
            exposure_by_aging[bucket]["exposure_vnd"] += int(ev.open_exposure_vnd)

            reason_key = ev.exception_code.value
            exposure_by_reason.setdefault(reason_key, {"count": 0, "exposure_vnd": 0})
            exposure_by_reason[reason_key]["count"] += 1
            exposure_by_reason[reason_key]["exposure_vnd"] += int(ev.open_exposure_vnd)

            action_queue.append(
                {
                    "order_id": order.order_id,
                    "channel": order.channel.value,
                    "provider_name": order.provider_name,
                    "exception_code": ev.exception_code.value,
                    "priority": ev.priority.value,
                    "expected_net_vnd": int(ev.expected_net_vnd),
                    "actual_received_vnd": int(ev.actual_received_vnd),
                    "open_exposure_vnd": int(ev.open_exposure_vnd),
                    "overdue_days": ev.overdue_days,
                    "expected_payout_date": forecast.expected_payout_date.isoformat(),
                    "requires_two_approvers": ev.requires_two_approvers,
                    "is_customer_money": ev.is_customer_money,
                    "is_book_change": ev.is_book_change,
                }
            )

    for ch_stats in channel_mix.values():
        ch_stats["share_pct"] = (
            round(ch_stats["gmv_vnd"] * 100.0 / total_gmv, 2) if total_gmv > 0 else 0.0
        )

    # Sort Action Queue with P0 first, then P1..P4, then highest exposure & overdue days
    action_queue.sort(
        key=lambda item: (
            PRIORITY_SORT_ORDER[Priority(item["priority"])],
            -item["open_exposure_vnd"],
            -item["overdue_days"],
            item["order_id"],
        )
    )

    total_orders = len(evaluated)
    match_rate_pct = round(matched_orders * 100.0 / total_orders, 2) if total_orders > 0 else 0.0

    return {
        "merchant_id": merchant_id,
        "merchant_name": merchant["merchant_name"],
        "archetype": merchant["archetype"],
        "as_of_date": as_of_date.isoformat(),
        "kpis": {
            "expected_vnd": int(expected_total),
            "received_vnd": int(received_total),
            "net_gap_vnd": int(expected_total - received_total),
            "match_rate_pct": match_rate_pct,
            "open_exposure_vnd": int(open_exposure_total),
            "total_orders": total_orders,
            "matched_orders": matched_orders,
            "exception_orders": exception_orders,
        },
        "open_exposure_by_aging": exposure_by_aging,
        "open_exposure_by_reason": exposure_by_reason,
        "channel_mix": channel_mix,
        "action_queue": action_queue,
    }


@app.get("/merchants/{merchant_id}/orders/{order_id}")
def get_order_detail(
    merchant_id: str,
    order_id: str,
    as_of: Optional[date] = Query(default=None),
) -> dict[str, Any]:
    repo = _build_repo(merchant_id, actor="api:order-detail")
    try:
        graph, forecast, evaluation = analyze_order_pipeline(repo, order_id, as_of_date=as_of)
    except TenantIsolationError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pack = build_evidence_pack(repo, order_id, forecast=forecast, evaluation=evaluation, as_of_date=as_of)
    return {
        "merchant_id": merchant_id,
        "order_id": order_id,
        "evidence_graph": graph.model_dump(mode="json"),
        "contract_forecast": forecast.model_dump(mode="json"),
        "evaluation_result": evaluation.model_dump(mode="json"),
        "evidence_pack": pack,
    }


@app.post("/merchants/{merchant_id}/orders/{order_id}/investigate")
def investigate_merchant_order(
    merchant_id: str,
    order_id: str,
    body: Optional[InvestigateRequest] = None,
) -> dict[str, Any]:
    req = body or InvestigateRequest()
    repo = _build_repo(merchant_id, actor=req.actor)
    try:
        proposal = investigate_order(
            repo,
            order_id,
            use_llm=req.use_llm,
            as_of_date=req.as_of_date,
        )
    except TenantIsolationError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    approval = create_approval(proposal, actor=req.actor, db_path=_db_path())
    evidence_pack = build_evidence_pack(repo, order_id, as_of_date=req.as_of_date)
    record_audit_event(
        merchant_id=merchant_id,
        order_id=order_id,
        actor=req.actor,
        action="order_investigated",
        rule_version=proposal.rule_version,
        source_record_ids=proposal.source_record_ids,
        payload={
            "proposal_id": proposal.proposal_id,
            "approval_id": approval.approval_id,
            "exception_code": proposal.exception_code.value,
            "priority": proposal.priority.value,
            "amount_at_stake_vnd": proposal.amount_at_stake_vnd,
            "confidence": proposal.confidence,
            "prompt_version": PROMPT_VERSION,
        },
        db_path=_db_path(),
    )
    return {
        "proposal": proposal.model_dump(mode="json"),
        "approval": approval.model_dump(mode="json"),
        "evidence_pack": evidence_pack,
    }


@app.get("/merchants/{merchant_id}/approvals")
def list_merchant_approvals(merchant_id: str) -> dict[str, Any]:
    """US-10 (FR-09): list enriched approval cases with proposal snapshot and decision history."""
    _require_merchant(merchant_id)
    cases = list_approval_cases(merchant_id, db_path=_db_path())
    return {
        "merchant_id": merchant_id,
        "count": len(cases),
        "approvals": cases,
    }


@app.get("/merchants/{merchant_id}/approvals/{approval_id}")
def get_merchant_approval(merchant_id: str, approval_id: str) -> dict[str, Any]:
    """US-10: load one approval case (proposal + order + immutable decision history)."""
    _require_merchant(merchant_id)
    try:
        return get_approval_case(approval_id, merchant_id=merchant_id, db_path=_db_path())
    except TenantIsolationError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ApprovalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/merchants/{merchant_id}/approvals/{approval_id}/approve")
def approve_merchant_case(
    merchant_id: str,
    approval_id: str,
    body: ApproveRequest,
) -> dict[str, Any]:
    approver_name = body.resolved_approver_name()
    if not approver_name:
        raise HTTPException(status_code=400, detail="approver_name is required.")
    try:
        record = submit_approval(
            approval_id,
            approver_name,
            decision=body.decision,
            note=body.note,
            merchant_id=merchant_id,
            db_path=_db_path(),
        )
    except RejectReasonRequiredError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TenantIsolationError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ApprovalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except MakerCheckerError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"approval": record.model_dump(mode="json")}


@app.post("/merchants/{merchant_id}/approvals/{approval_id}/close")
def close_merchant_case(
    merchant_id: str,
    approval_id: str,
    body: CloseApprovalRequest,
) -> dict[str, Any]:
    try:
        record = close_approval(
            approval_id,
            body.proof_ref,
            actor=body.actor,
            merchant_id=merchant_id,
            db_path=_db_path(),
        )
    except TenantIsolationError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ApprovalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProofRequiredError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except MakerCheckerError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"approval": record.model_dump(mode="json")}


@app.get("/merchants/{merchant_id}/audit")
def get_merchant_audit(
    merchant_id: str,
    order_id: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    events = list_audit_events(merchant_id, order_id=order_id, limit=limit, db_path=_db_path())
    return {
        "merchant_id": merchant_id,
        "order_id": order_id,
        "count": len(events),
        "events": events,
    }


@app.get("/merchants/{merchant_id}/consent")
def get_merchant_consent(merchant_id: str) -> dict[str, Any]:
    try:
        consents = get_consents(merchant_id, db_path=_db_path())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {
        "merchant_id": merchant_id,
        "consents": [c.model_dump(mode="json") for c in consents],
    }


@app.post("/merchants/{merchant_id}/consent")
def update_merchant_consent(merchant_id: str, body: ConsentUpdateRequest) -> dict[str, Any]:
    try:
        record = set_consent(
            merchant_id,
            body.scope,
            body.granted,
            body.actor,
            db_path=_db_path(),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "merchant_id": merchant_id,
        "consent": record.model_dump(mode="json"),
    }


@app.get("/rm/portfolio")
def get_rm_portfolio(as_of: Optional[date] = Query(default=None)) -> dict[str, Any]:
    """Return all 40 merchants + VPBank Product Fit with strict Consent Gate for SME Lending."""
    db_path = _db_path()
    conn = get_connection(db_path)
    try:
        merchants = conn.execute(
            "SELECT merchant_id, merchant_name, business_type, archetype, staff_count, "
            "monthly_gmv_vnd, vpbank_account_masked FROM merchants ORDER BY merchant_id ASC"
        ).fetchall()
    finally:
        conn.close()

    portfolio: list[dict[str, Any]] = []
    for row in merchants:
        mid = row["merchant_id"]
        repo = _build_repo(mid, actor="api:rm-portfolio")
        vpbank_fit = recommend_vpbank_products(repo, as_of_date=as_of)
        lending_granted = is_consent_granted(
            mid,
            ConsentScope.SME_LENDING_VERIFIED_REVENUE,
            db_path=db_path,
        )

        entry: dict[str, Any] = {
            "merchant_id": mid,
            "merchant_name": row["merchant_name"],
            "business_type": row["business_type"],
            "archetype": row["archetype"],
            "staff_count": int(row["staff_count"]),
            "vpbank_account_masked": row["vpbank_account_masked"],
            "vpbank_fit": vpbank_fit,
            "locked": not lending_granted,
        }
        if lending_granted:
            verified_rev = int(row["monthly_gmv_vnd"])
            if vpbank_fit.get("leakage_summary"):
                verified_rev = max(
                    0,
                    int(row["monthly_gmv_vnd"]) - int(vpbank_fit["leakage_summary"].get("leakage_vnd", 0)),
                )
            entry["verified_revenue_for_lending"] = verified_rev
        portfolio.append(entry)

    return {
        "total_merchants": len(portfolio),
        "fee_schedule_effective_from": VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
        "merchants": portfolio,
    }


async def _extract_uploaded_file(request: Request) -> tuple[str, bytes]:
    """Extract (filename, content_bytes) from multipart/form-data (with stdlib fallback) or raw body."""
    content_type = request.headers.get("content-type", "")
    if content_type.lower().startswith("multipart/form-data"):
        try:
            form = await request.form()
            for _, value in form.multi_items():
                if hasattr(value, "filename") and hasattr(value, "read"):
                    filename = str(getattr(value, "filename") or "")
                    content = await value.read()
                    if filename:
                        return filename, bytes(content)
        except (RuntimeError, AssertionError):
            # Graceful stdlib fallback when python-multipart is not installed (e.g. minimal CI env)
            raw_body = await request.body()
            header_prefix = (
                f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n"
            ).encode("latin-1")
            message = BytesParser(policy=policy.default).parsebytes(header_prefix + raw_body)
            for part in message.iter_parts():
                filename = part.get_filename()
                if filename:
                    payload = part.get_payload(decode=True)
                    return filename, bytes(payload or b"")
        raise HTTPException(status_code=400, detail="Multipart request missing uploaded file.")

    filename = request.query_params.get("filename") or request.headers.get("x-filename") or ""
    raw_body = await request.body()
    if not filename or not raw_body:
        raise HTTPException(
            status_code=400,
            detail="Expected multipart/form-data upload or raw body with filename.",
        )
    return filename, raw_body


@app.post("/merchants/{merchant_id}/ingest/upload")
async def upload_merchant_file(merchant_id: str, request: Request) -> dict[str, Any]:
    """Ingest merchant .csv or .xlsx orders via FileUploadAdapter."""
    _require_merchant(merchant_id)
    filename, content = await _extract_uploaded_file(request)
    suffix = Path(filename).suffix.lower()
    if suffix not in (".csv", ".xlsx", ".xlsm"):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported upload format '{suffix}' (expected .csv or .xlsx).",
        )

    adapter = FileUploadAdapter()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)

    try:
        parsed_orders = adapter.parse_file(tmp_path, merchant_id=merchant_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse upload: {exc}") from exc
    finally:
        tmp_path.unlink(missing_ok=True)

    conn = get_connection(_db_path())
    try:
        for order in parsed_orders:
            conn.execute(
                "INSERT OR REPLACE INTO orders (order_id, merchant_id, channel, provider_name, "
                "order_ref_external, order_timestamp, order_value_vnd, buyer_shipping_vnd, "
                "platform_subsidy_vnd, status, buyer_name, buyer_phone, buyer_address, buyer_account) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    order.order_id,
                    merchant_id,
                    order.channel.value,
                    order.provider_name,
                    order.order_ref_external,
                    order.order_timestamp.isoformat(),
                    int(order.order_value_vnd),
                    int(order.buyer_shipping_vnd),
                    int(order.platform_subsidy_vnd),
                    order.status,
                    order.buyer_name,
                    order.buyer_phone,
                    order.buyer_address,
                    order.buyer_account,
                ),
            )
        record_audit_event(
            merchant_id=merchant_id,
            actor="api:ingest-upload",
            action="file_ingested",
            source_record_ids=[o.order_id for o in parsed_orders],
            payload={
                "filename": Path(filename).name,
                "ingested_count": len(parsed_orders),
            },
            conn=conn,
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "merchant_id": merchant_id,
        "filename": Path(filename).name,
        "ingested_count": len(parsed_orders),
        "order_ids": [o.order_id for o in parsed_orders],
    }
