"""End-to-end test suite for US-06 (Agent Read-Only), US-07 (Recommend), and US-08 (FastAPI & Governance).

Verifies:
- Exactly 8 read-only tools in READONLY_TOOL_ALLOWLIST (0 write tools), tenant-scoped & PII-masked.
- Prompt templates (PROMPT_VERSION = "v1.0") & orchestrator `investigate_order` with deterministic fallback,
  pre-LLM PII assertion (`assert_no_raw_pii`), and Evidence-or-Abstain enforcement (< 0.5 confidence or empty citations).
- All 5 hero orders match `data/samples/<ORD-ID>/expected.json` deterministically.
- Evidence Pack JSON + Markdown + 5 tailored action drafts & VPBank Product Fit using 01/08/2026 fee schedule
  (MCH-018 -> MerchantQR + SoftPOS, MCH-011 -> EcomPay).
- FastAPI `TestClient(app)`:
  - 403 cross-merchant tenant isolation,
  - Blocking single-approver completion on ORD-00047 (P1 > 1M) & ORD-00373 (P0 > 1M),
  - Blocking closure without `proof_ref` (Closure only with proof),
  - Append-only audit log recording all actions and consent toggles,
  - Locking/unlocking `verified_revenue_for_lending` on `/rm/portfolio` via `SME_LENDING_VERIFIED_REVENUE` consent,
  - CSV and Excel `.xlsx` file ingestion via `/merchants/{merchant_id}/ingest/upload`.
"""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import Workbook

from agent.orchestrator import analyze_order_pipeline, investigate_order
from agent.tools import (
    READONLY_TOOL_ALLOWLIST,
    ReadOnlyToolRegistry,
    ToolNotAllowedError,
    openai_tool_schemas,
    tool_get_bank_txns,
    tool_get_carrier_cod,
    tool_get_contract,
    tool_get_evidence_graph,
    tool_get_gl_entries,
    tool_get_order,
    tool_get_payments,
    tool_get_settlements,
)
from agent.validator import ensure_no_raw_pii_in_payload, validate_and_finalize_proposal
from analyze.tenant_guard import ScopedRepository, TenantContext, TenantIsolationError
from api.consent import set_consent
from api.main import app
from data.database import get_connection
from data.schemas import ConsentScope, ExceptionCode, Priority
from data.seed import SANDBOX_AS_OF_DATE, seed_database
from prompt.templates import PROMPT_VERSION, SYSTEM_PROMPT_INVESTIGATION
from recommend.evidence_pack import (
    build_evidence_pack,
    export_evidence_pack_json,
    export_evidence_pack_markdown,
)
from recommend.vpbank_fit import (
    VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
    VPBANK_PRODUCT_CATALOG,
    recommend_vpbank_products,
)

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "data" / "samples"


class TestUS06AgentReadOnlyAndOrchestrator(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "us06_test.db"
        seed_database(db_path=cls.db_path, reset=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def _repo(self, merchant_id: str = "MCH-018") -> ScopedRepository:
        return ScopedRepository(TenantContext(merchant_id=merchant_id), db_path=self.db_path)

    def test_exactly_eight_readonly_tools_and_zero_write_tools(self) -> None:
        expected_names = {
            "tool_get_order",
            "tool_get_contract",
            "tool_get_payments",
            "tool_get_settlements",
            "tool_get_carrier_cod",
            "tool_get_bank_txns",
            "tool_get_gl_entries",
            "tool_get_evidence_graph",
        }
        self.assertEqual(len(READONLY_TOOL_ALLOWLIST), 8)
        self.assertEqual(set(READONLY_TOOL_ALLOWLIST.keys()), expected_names)

        schemas = openai_tool_schemas()
        self.assertEqual(len(schemas), 8)
        for schema in schemas:
            fn_name = schema["function"]["name"]
            self.assertIn(fn_name, READONLY_TOOL_ALLOWLIST)
            for forbidden in ("write", "delete", "update", "refund", "payout", "claim", "approve"):
                self.assertNotIn(forbidden, fn_name)

        registry = ReadOnlyToolRegistry(self._repo("MCH-018"))
        for bad_tool in ("write_gl_entry", "send_refund", "submit_claim", "approve_case", "delete_order"):
            with self.assertRaises(ToolNotAllowedError):
                registry.call(bad_tool, {})

        with self.assertRaises(ValueError):
            registry.call("tool_get_order", {"order_id": "ORD-00047", "merchant_id": "MCH-011"})

    def test_all_eight_tools_execute_with_pii_masking_and_tenant_isolation(self) -> None:
        repo_18 = self._repo("MCH-018")
        raw_order = repo_18.get_order("ORD-00047")
        assert raw_order is not None

        order_res = tool_get_order(repo_18, "ORD-00047")
        self.assertTrue(order_res["found"])
        ensure_no_raw_pii_in_payload(order_res, raw_order=raw_order)

        contract_res = tool_get_contract(repo_18, "cod")
        self.assertTrue(contract_res["found"])
        self.assertEqual(contract_res["contract"]["fee_bps"], 150)

        pay_res = tool_get_payments(repo_18, "ORD-00412")
        self.assertEqual(pay_res["count"], 1)

        set_res = tool_get_settlements(repo_18, "ORD-00412")
        self.assertEqual(set_res["count"], 1)

        cod_res = tool_get_carrier_cod(repo_18, "ORD-00047")
        self.assertTrue(cod_res["found"])
        self.assertEqual(cod_res["carrier_cod"]["waybill_id"], "GHN-8801-2291")

        bank_res = tool_get_bank_txns(repo_18, "ORD-00509")
        self.assertEqual(bank_res["count"], 1)

        gl_res = tool_get_gl_entries(repo_18, "ORD-00509")
        self.assertEqual(gl_res["count"], 1)
        self.assertEqual(gl_res["gl_entries"][0]["receivable_open_vnd"], 64_000)

        graph_res = tool_get_evidence_graph(repo_18, "ORD-00047")
        self.assertTrue(graph_res["pii_masked"])
        ensure_no_raw_pii_in_payload(graph_res, raw_order=raw_order)

        # Cross-merchant access must raise TenantIsolationError
        with self.assertRaises(TenantIsolationError):
            tool_get_order(repo_18, "ORD-00373")  # belongs to MCH-011

    def test_prompt_templates_and_pii_guard(self) -> None:
        self.assertEqual(PROMPT_VERSION, "v1.0")
        self.assertIn("ContractForecast", SYSTEM_PROMPT_INVESTIGATION)
        self.assertIn("source_record_ids", SYSTEM_PROMPT_INVESTIGATION)
        self.assertIn("alternative_explanation", SYSTEM_PROMPT_INVESTIGATION)
        self.assertIn("missing_evidence", SYSTEM_PROMPT_INVESTIGATION)

        repo = self._repo("MCH-018")
        raw_order = repo.get_order("ORD-00047")
        assert raw_order is not None and raw_order.buyer_phone is not None
        with self.assertRaises(AssertionError):
            ensure_no_raw_pii_in_payload(f"Leak: {raw_order.buyer_phone}", raw_order=raw_order)

    def test_investigate_order_matches_all_five_hero_expected_json(self) -> None:
        hero_cases = [
            ("MCH-018", "ORD-00047"),
            ("MCH-011", "ORD-00373"),
            ("MCH-018", "ORD-02186"),
            ("MCH-018", "ORD-00412"),
            ("MCH-018", "ORD-00509"),
        ]
        # Ensure deterministic fallback works with no OPENAI_API_KEY
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}, clear=False):
            for merchant_id, order_id in hero_cases:
                expected = json.loads((SAMPLES_DIR / order_id / "expected.json").read_text(encoding="utf-8"))
                repo = self._repo(merchant_id)
                graph, forecast, evaluation = analyze_order_pipeline(repo, order_id, as_of_date=SANDBOX_AS_OF_DATE)

                self.assertEqual(evaluation.exception_code.value, expected["exception_code"], order_id)
                self.assertEqual(evaluation.priority.value, expected["priority"], order_id)
                self.assertEqual(evaluation.expected_net_vnd, expected["expected_net_vnd"], order_id)
                self.assertEqual(evaluation.actual_received_vnd, expected["actual_received_vnd"], order_id)
                self.assertEqual(forecast.expected_payout_date.isoformat(), expected["expected_payout_date"], order_id)
                self.assertEqual(evaluation.overdue_days, expected["overdue_days"], order_id)
                self.assertEqual(evaluation.requires_two_approvers, expected["requires_two_approvers"], order_id)

                proposal = investigate_order(repo, order_id, use_llm=True, as_of_date=SANDBOX_AS_OF_DATE)
                self.assertEqual(proposal.exception_code.value, expected["exception_code"], order_id)
                self.assertEqual(proposal.priority.value, expected["priority"], order_id)
                self.assertGreaterEqual(len(proposal.source_record_ids), 1)
                self.assertEqual(proposal.required_approvers, 2 if expected["requires_two_approvers"] else 1)

    def test_validator_forces_abstain_on_low_confidence_or_empty_sources(self) -> None:
        base_candidate = {
            "proposal_id": "PROP-TEST-1",
            "merchant_id": "MCH-018",
            "order_id": "ORD-00047",
            "exception_code": ExceptionCode.COD_NOT_REMITTED,
            "priority": Priority.P1,
            "amount_at_stake_vnd": 2_413_250,
            "root_cause_summary": "COD overdue",
            "recommended_action": "Send claim",
            "accountable_owner": "ops-carrier-desk",
            "required_approvers": 2,
            "deadline_hours": 48,
            "confidence": 0.42,
            "source_record_ids": ["ORD-00047"],
            "alternative_explanation": "Pending statement",
            "missing_evidence": [],
            "draft_text": "Draft",
            "rule_version": "v1.0",
        }
        low_conf = validate_and_finalize_proposal(base_candidate, allowed_source_ids=["ORD-00047"])
        self.assertEqual(low_conf.exception_code, ExceptionCode.ABSTAIN_MISSING_EVIDENCE)

        fabricated = dict(base_candidate, confidence=0.90, source_record_ids=["FAKE-ID-999"])
        no_src = validate_and_finalize_proposal(fabricated, allowed_source_ids=["ORD-00047"])
        self.assertEqual(no_src.exception_code, ExceptionCode.ABSTAIN_MISSING_EVIDENCE)
        self.assertEqual(no_src.source_record_ids, [])


class TestUS07RecommendEvidencePackAndVPBankFit(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "us07_test.db"
        seed_database(db_path=cls.db_path, reset=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def _repo(self, merchant_id: str) -> ScopedRepository:
        return ScopedRepository(TenantContext(merchant_id=merchant_id), db_path=self.db_path)

    def test_evidence_pack_json_markdown_and_five_hero_drafts(self) -> None:
        expected_draft_types = [
            ("MCH-018", "ORD-00047", "COD_COMPLAINT_LETTER"),
            ("MCH-011", "ORD-00373", "P0_CUSTOMER_REFUND_ORDER"),
            ("MCH-018", "ORD-00412", "CARD_RAIL_FEE_DISPUTE"),
            ("MCH-018", "ORD-00509", "SUBLEDGER_ADJUSTING_ENTRY"),
            ("MCH-018", "ORD-02186", "NO_ACTION_WAIT_MEMO"),
        ]
        for merchant_id, order_id, expected_draft_type in expected_draft_types:
            repo = self._repo(merchant_id)
            raw_order = repo.get_order(order_id)
            pack = build_evidence_pack(repo, order_id, as_of_date=SANDBOX_AS_OF_DATE)

            self.assertTrue(pack["pii_masked"])
            self.assertEqual(pack["action_draft"]["draft_type"], expected_draft_type)
            self.assertIn("order", pack["documents"])
            self.assertIn("waybill_pod", pack["documents"])
            self.assertIn("contract_sla_clause", pack["documents"])
            self.assertIn("bank_carrier_statements", pack["documents"])

            md = export_evidence_pack_markdown(pack)
            js = export_evidence_pack_json(pack)
            self.assertIn(f"# RevGuard Evidence Pack — {order_id}", md)
            self.assertIn(order_id, js)
            ensure_no_raw_pii_in_payload(md, raw_order=raw_order)
            ensure_no_raw_pii_in_payload(js, raw_order=raw_order)

            for k, v in pack["amounts_vnd"].items():
                self.assertIsInstance(v, int, f"{k} must be exact integer VND")

    def test_vpbank_fee_schedule_and_hero_merchant_recommendations(self) -> None:
        self.assertEqual(VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM, "2026-08-01")
        self.assertEqual(VPBANK_PRODUCT_CATALOG["MerchantQR"]["domestic_fee_bps"], 0)
        self.assertEqual(VPBANK_PRODUCT_CATALOG["MerchantQR"]["international_promo_fee_pct"], 0.3)
        self.assertEqual(VPBANK_PRODUCT_CATALOG["MerchantQR"]["international_promo_end_date"], "2026-11-26")
        self.assertEqual(VPBANK_PRODUCT_CATALOG["POS / SmartPOS"]["domestic_debit_fee_bps"], 70)
        self.assertEqual(VPBANK_PRODUCT_CATALOG["SoftPOS"]["domestic_debit_fee_bps"], 70)
        self.assertEqual(VPBANK_PRODUCT_CATALOG["EcomPay"]["domestic_debit_fee_bps"], 70)

        fit_mch18 = recommend_vpbank_products(self._repo("MCH-018"), as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(fit_mch18["status"], "OK")
        self.assertEqual(fit_mch18["fee_schedule_effective_from"], "2026-08-01")
        self.assertIn("MerchantQR", fit_mch18["recommended_product_names"])
        self.assertIn("SoftPOS", fit_mch18["recommended_product_names"])

        fit_mch11 = recommend_vpbank_products(self._repo("MCH-011"), as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(fit_mch11["status"], "OK")
        self.assertIn("EcomPay", fit_mch11["recommended_product_names"])


class TestUS08FastAPIMakerCheckerAuditAndConsent(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "us08_api_test.db"
        seed_database(db_path=self.db_path, reset=True)
        app.state.db_path = self.db_path
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.state.db_path = None
        self._tmp.cleanup()

    def test_health_and_cors_headers(self) -> None:
        resp = self.client.get("/health", headers={"Origin": "http://localhost:3000"})
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["readonly_tools_count"], 8)
        self.assertEqual(body["prompt_version"], "v1.0")
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "*")

    def test_dashboard_kpis_six_channels_and_p0_first_queue(self) -> None:
        resp11 = self.client.get("/merchants/MCH-011/dashboard")
        self.assertEqual(resp11.status_code, 200)
        d11 = resp11.json()
        self.assertEqual(set(d11["channel_mix"].keys()), {"cash", "vietqr", "card", "ewallet", "cod", "marketplace"})
        self.assertGreater(len(d11["action_queue"]), 0)
        # P0 (ORD-00373) must be sorted at the top of Action Queue
        self.assertEqual(d11["action_queue"][0]["priority"], "P0")
        self.assertEqual(d11["action_queue"][0]["order_id"], "ORD-00373")

        resp18 = self.client.get("/merchants/MCH-018/dashboard")
        self.assertEqual(resp18.status_code, 200)
        d18 = resp18.json()
        self.assertIn("expected_vnd", d18["kpis"])
        self.assertIn("received_vnd", d18["kpis"])
        self.assertIn("net_gap_vnd", d18["kpis"])
        self.assertIn("match_rate_pct", d18["kpis"])
        self.assertIn("60d+", d18["open_exposure_by_aging"])
        self.assertGreater(d18["open_exposure_by_reason"]["COD_NOT_REMITTED"]["exposure_vnd"], 0)

    def test_403_cross_merchant_isolation(self) -> None:
        # MCH-018 probing MCH-011's hero order ORD-00373 -> must return 403
        r_order = self.client.get("/merchants/MCH-018/orders/ORD-00373")
        self.assertEqual(r_order.status_code, 403)

        r_inv = self.client.post(
            "/merchants/MCH-018/orders/ORD-00373/investigate",
            json={"use_llm": False},
        )
        self.assertEqual(r_inv.status_code, 403)

        # MCH-011 legitimately investigates ORD-00373; MCH-018 cannot approve or close it -> 403
        r_ok = self.client.post(
            "/merchants/MCH-011/orders/ORD-00373/investigate",
            json={"use_llm": False},
        )
        self.assertEqual(r_ok.status_code, 200)
        approval_id = r_ok.json()["approval"]["approval_id"]

        r_cross_approve = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/approve",
            json={"approver_name": "Nguyen Van A"},
        )
        self.assertEqual(r_cross_approve.status_code, 403)

        r_cross_close = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/close",
            json={"proof_ref": "PROOF-123"},
        )
        self.assertEqual(r_cross_close.status_code, 403)

    def test_maker_checker_blocks_single_approver_on_ord00047_and_ord00373_and_blocks_missing_proof(self) -> None:
        cases = [
            ("MCH-018", "ORD-00047", "COD_NOT_REMITTED", "P1"),
            ("MCH-011", "ORD-00373", "REFUND_NOT_SYNCED", "P0"),
        ]
        for merchant_id, order_id, expected_code, expected_prio in cases:
            # 1. Inspect order detail first
            r_detail = self.client.get(f"/merchants/{merchant_id}/orders/{order_id}")
            self.assertEqual(r_detail.status_code, 200)
            detail = r_detail.json()
            self.assertEqual(detail["evaluation_result"]["exception_code"], expected_code)
            self.assertEqual(detail["evaluation_result"]["priority"], expected_prio)

            # 2. Investigate -> PENDING with required_approvers == 2
            r_inv = self.client.post(
                f"/merchants/{merchant_id}/orders/{order_id}/investigate",
                json={"use_llm": False},
            )
            self.assertEqual(r_inv.status_code, 200)
            payload = r_inv.json()
            self.assertEqual(payload["proposal"]["required_approvers"], 2)
            approval = payload["approval"]
            self.assertEqual(approval["status"], "PENDING")
            approval_id = approval["approval_id"]

            # 3. Approver 1 signs -> AWAITING_SECOND_APPROVER (not APPROVED!)
            r_a1 = self.client.post(
                f"/merchants/{merchant_id}/approvals/{approval_id}/approve",
                json={"approver_name": "Nguyen Van A"},
            )
            self.assertEqual(r_a1.status_code, 200)
            self.assertEqual(r_a1.json()["approval"]["status"], "AWAITING_SECOND_APPROVER")

            # 4. Same human tries to approve 2nd slot -> BLOCKED (409)
            r_same = self.client.post(
                f"/merchants/{merchant_id}/approvals/{approval_id}/approve",
                json={"approver_name": "  nguyen van a "},
            )
            self.assertEqual(r_same.status_code, 409)

            # 5. Trying to close while still awaiting 2nd approver -> BLOCKED (409)
            r_early_close = self.client.post(
                f"/merchants/{merchant_id}/approvals/{approval_id}/close",
                json={"proof_ref": "REF-EARLY"},
            )
            self.assertEqual(r_early_close.status_code, 409)

            # 6. Distinct Approver 2 signs -> APPROVED
            r_a2 = self.client.post(
                f"/merchants/{merchant_id}/approvals/{approval_id}/approve",
                json={"approver_name": "Tran Thi B"},
            )
            self.assertEqual(r_a2.status_code, 200)
            self.assertEqual(r_a2.json()["approval"]["status"], "APPROVED")

            # 7. Closure without proof_ref (empty / blank / null) -> BLOCKED (400)
            for bad_proof in ("", "   ", None):
                r_no_proof = self.client.post(
                    f"/merchants/{merchant_id}/approvals/{approval_id}/close",
                    json={"proof_ref": bad_proof},
                )
                self.assertEqual(r_no_proof.status_code, 400)

            # 8. Closure with valid proof_ref -> CLOSED
            proof_code = f"BANK-REF-{order_id}-20261202"
            r_close = self.client.post(
                f"/merchants/{merchant_id}/approvals/{approval_id}/close",
                json={"proof_ref": proof_code, "actor": "Ops Lead"},
            )
            self.assertEqual(r_close.status_code, 200)
            closed = r_close.json()["approval"]
            self.assertEqual(closed["status"], "CLOSED")
            self.assertEqual(closed["closure_proof_ref"], proof_code)

            # 9. Verify append-only audit log recorded the full lifecycle
            r_audit = self.client.get(f"/merchants/{merchant_id}/audit", params={"order_id": order_id})
            self.assertEqual(r_audit.status_code, 200)
            actions = [e["action"] for e in r_audit.json()["events"]]
            for expected_action in (
                "approval_created",
                "order_investigated",
                "approval_first_approved",
                "approval_approved",
                "approval_closed",
            ):
                self.assertIn(expected_action, actions)

        # Verify DB triggers reject UPDATE/DELETE on audit_log
        conn = get_connection(self.db_path)
        try:
            with self.assertRaises(Exception):
                conn.execute("UPDATE audit_log SET actor = 'tampered'")
            with self.assertRaises(Exception):
                conn.execute("DELETE FROM audit_log")
        finally:
            conn.close()

    def test_rm_portfolio_and_sme_lending_consent_lock_unlock(self) -> None:
        # Initially SME_LENDING_VERIFIED_REVENUE is OFF for all 40 merchants
        r_port_1 = self.client.get("/rm/portfolio")
        self.assertEqual(r_port_1.status_code, 200)
        port1 = r_port_1.json()
        self.assertEqual(port1["total_merchants"], 40)
        self.assertEqual(port1["fee_schedule_effective_from"], "2026-08-01")

        by_id_1 = {m["merchant_id"]: m for m in port1["merchants"]}
        m18_before = by_id_1["MCH-018"]
        m11_before = by_id_1["MCH-011"]

        self.assertTrue(m18_before["locked"])
        self.assertNotIn("verified_revenue_for_lending", m18_before)
        self.assertIn("MerchantQR", m18_before["vpbank_fit"]["recommended_product_names"])
        self.assertIn("SoftPOS", m18_before["vpbank_fit"]["recommended_product_names"])

        self.assertTrue(m11_before["locked"])
        self.assertNotIn("verified_revenue_for_lending", m11_before)
        self.assertIn("EcomPay", m11_before["vpbank_fit"]["recommended_product_names"])

        # Enable SME_LENDING_VERIFIED_REVENUE for MCH-018 via POST /consent
        r_grant = self.client.post(
            "/merchants/MCH-018/consent",
            json={
                "scope": "SME_LENDING_VERIFIED_REVENUE",
                "granted": True,
                "actor": "Tran Minh Anh",
            },
        )
        self.assertEqual(r_grant.status_code, 200)
        self.assertTrue(r_grant.json()["consent"]["granted"])

        # Verify GET /consent reflects unlocked state
        r_get_c = self.client.get("/merchants/MCH-018/consent")
        self.assertEqual(r_get_c.status_code, 200)
        consents_map = {c["scope"]: c["granted"] for c in r_get_c.json()["consents"]}
        self.assertTrue(consents_map["SME_LENDING_VERIFIED_REVENUE"])

        # Re-check /rm/portfolio -> MCH-018 unlocked with verified_revenue_for_lending, MCH-011 still locked
        r_port_2 = self.client.get("/rm/portfolio")
        self.assertEqual(r_port_2.status_code, 200)
        by_id_2 = {m["merchant_id"]: m for m in r_port_2.json()["merchants"]}
        self.assertFalse(by_id_2["MCH-018"]["locked"])
        self.assertIn("verified_revenue_for_lending", by_id_2["MCH-018"])
        self.assertIsInstance(by_id_2["MCH-018"]["verified_revenue_for_lending"], int)
        self.assertGreater(by_id_2["MCH-018"]["verified_revenue_for_lending"], 0)
        self.assertTrue(by_id_2["MCH-011"]["locked"])
        self.assertNotIn("verified_revenue_for_lending", by_id_2["MCH-011"])

        # Revoke consent -> locks again & logs audit event
        r_revoke = self.client.post(
            "/merchants/MCH-018/consent",
            json={
                "scope": "SME_LENDING_VERIFIED_REVENUE",
                "granted": False,
                "actor": "Tran Minh Anh",
            },
        )
        self.assertEqual(r_revoke.status_code, 200)
        self.assertFalse(r_revoke.json()["consent"]["granted"])

        r_port_3 = self.client.get("/rm/portfolio")
        by_id_3 = {m["merchant_id"]: m for m in r_port_3.json()["merchants"]}
        self.assertTrue(by_id_3["MCH-018"]["locked"])
        self.assertNotIn("verified_revenue_for_lending", by_id_3["MCH-018"])

        # Both grant and revoke must have appended audit_log rows
        r_audit = self.client.get("/merchants/MCH-018/audit")
        actions = [e["action"] for e in r_audit.json()["events"]]
        self.assertIn("consent_granted", actions)
        self.assertIn("consent_revoked", actions)

        # Also verify VPBANK_PRODUCT_FIT consent gating works
        set_consent("MCH-018", ConsentScope.VPBANK_PRODUCT_FIT, False, "Tran Minh Anh", db_path=self.db_path)
        fit_blocked = recommend_vpbank_products(
            ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        )
        self.assertEqual(fit_blocked["status"], "BLOCKED_CONSENT_MISSING")
        self.assertEqual(fit_blocked["recommended_products"], [])

    def test_ingest_upload_csv_and_xlsx(self) -> None:
        csv_content = (
            "ma_don,kenh,nha_cung_cap,ngay_don,so_tien,phi_ship\n"
            "ORD-UP-CSV-001,vietqr,VPBank-QR,2026-12-01 10:15:00,450000,0\n"
        ).encode("utf-8")
        r_csv = self.client.post(
            "/merchants/MCH-018/ingest/upload",
            files={"file": ("merchant_orders.csv", csv_content, "text/csv")},
        )
        self.assertEqual(r_csv.status_code, 200)
        self.assertEqual(r_csv.json()["ingested_count"], 1)
        self.assertEqual(r_csv.json()["order_ids"], ["ORD-UP-CSV-001"])

        # Build an in-memory .xlsx workbook and upload it
        wb = Workbook()
        ws = wb.active
        ws.append(["order_id", "channel", "provider_name", "order_timestamp", "order_value_vnd", "buyer_shipping_vnd"])
        ws.append(["ORD-UP-XLS-002", "cod", "GHN-Mock", "2026-12-01 14:00:00", 820000, 30000])
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)

        r_xlsx = self.client.post(
            "/merchants/MCH-018/ingest/upload",
            files={
                "file": (
                    "merchant_orders.xlsx",
                    buf.getvalue(),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            },
        )
        self.assertEqual(r_xlsx.status_code, 200)
        self.assertEqual(r_xlsx.json()["ingested_count"], 1)
        self.assertEqual(r_xlsx.json()["order_ids"], ["ORD-UP-XLS-002"])

        # Unsupported extension -> 400
        r_bad = self.client.post(
            "/merchants/MCH-018/ingest/upload",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        self.assertEqual(r_bad.status_code, 400)


if __name__ == "__main__":
    unittest.main()
