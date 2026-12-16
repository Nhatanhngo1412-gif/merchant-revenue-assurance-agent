"""Sprint 2 end-to-end verification for the 2,400-order / 22-root-cause platform and RBAC APIs."""

from __future__ import annotations

from pathlib import Path
import tempfile
import unittest
from urllib.parse import quote

from fastapi.testclient import TestClient

from api.main import app
from evaluate.btc_engine import get_official_engine


class TestSprint2PlatformV2(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "v2_test.db"
        app.state.db_path = self.db_path
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.state.db_path = None
        self._tmp.cleanup()

    def test_official_engine_reconciles_2400_orders_and_all_22_root_causes(self) -> None:
        eng = get_official_engine()
        self.assertEqual(len(eng.merchants), 40)
        self.assertEqual(len(eng.reconciled_by_oid), 2400)
        self.assertEqual(eng.practice_verification["matched"], 50)
        self.assertEqual(eng.practice_verification["total"], 50)
        self.assertEqual(eng.cod_delivered_checked, 145)
        active_codes = [c for c, cnt in eng.root_cause_counts.items() if cnt > 0]
        self.assertEqual(len(active_codes), 22)

        # Verify hero orders from official dataset
        ord47 = eng.reconciled_by_oid["ORD-00047"]
        self.assertEqual(ord47["root_cause_code"], "COD_NOT_REMITTED")
        self.assertEqual(ord47["contractual_net_vnd"], 418460)
        self.assertEqual(ord47["open_exposure_vnd"], 418460)
        self.assertEqual(ord47["expected_payout_date"], "2026-09-14")

        ord373 = eng.reconciled_by_oid["ORD-00373"]
        self.assertEqual(ord373["root_cause_code"], "DUPLICATE_CAPTURE")
        self.assertEqual(ord373["priority"], "P0")
        self.assertEqual(ord373["open_exposure_vnd"], -922807)
        self.assertTrue(ord373["requires_two_approvers"])

        ord2186 = eng.reconciled_by_oid["ORD-02186"]
        self.assertEqual(ord2186["root_cause_code"], "IN_TRANSIT")
        self.assertFalse(ord2186["is_exception"])
        self.assertEqual(ord2186["open_exposure_vnd"], 0)

    def test_aml_non_sales_classification_on_mch_018(self) -> None:
        resp = self.client.get(
            "/v2/merchants/MCH-018/workspace",
            headers={"X-RevGuard-Role": "merchant_accountant", "X-RevGuard-Merchant": "MCH-018"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["merchant"]["merchant_name"], "Organic Góc Bếp")
        topups = [n for n in data["non_sales_lines"] if n["category"] == "OWNER_TOPUP"]
        self.assertEqual(len(topups), 1)
        self.assertEqual(topups[0]["amount_vnd"], 80_000_000)

    def test_rbac_blocks_cross_tenant_and_bank_rm_consent_modification(self) -> None:
        # Merchant accountant cannot view another merchant -> 403
        r_cross = self.client.get(
            "/v2/merchants/MCH-011/workspace",
            headers={
                "X-RevGuard-Role": "merchant_accountant",
                "X-RevGuard-Merchant": "MCH-018",
                "X-RevGuard-Actor": quote("Nguyễn Lan Anh"),
            },
        )
        self.assertEqual(r_cross.status_code, 403)

        # Verify blocked attempt was recorded in immutable audit_log
        r_audit = self.client.get(
            "/v2/merchants/MCH-018/audit",
            headers={"X-RevGuard-Role": "ops_auditor"},
        )
        self.assertEqual(r_audit.status_code, 200)
        actions = [e["action"] for e in r_audit.json()["events"]]
        self.assertIn("cross_tenant_blocked", actions)

        # Bank RM CANNOT toggle Merchant SME Lending Consent -> 403
        r_rm_consent = self.client.post(
            "/v2/merchants/MCH-018/consent",
            json={"scope": "SME_LENDING_VERIFIED_REVENUE", "granted": True},
            headers={"X-RevGuard-Role": "bank_rm"},
        )
        self.assertEqual(r_rm_consent.status_code, 403)

        # Merchant Owner CAN toggle Consent and unlock Verified Revenue for Bank RM
        p_before = self.client.get("/v2/portfolio", headers={"X-RevGuard-Role": "bank_rm"}).json()
        m18_b = next(m for m in p_before["merchants"] if m["merchant_id"] == "MCH-018")
        self.assertTrue(m18_b["sme_lending_locked"])
        self.assertNotIn("verified_revenue_for_lending_vnd", m18_b)

        r_owner = self.client.post(
            "/v2/merchants/MCH-018/consent",
            json={"scope": "SME_LENDING_VERIFIED_REVENUE", "granted": True},
            headers={"X-RevGuard-Role": "merchant_owner", "X-RevGuard-Merchant": "MCH-018"},
        )
        self.assertEqual(r_owner.status_code, 200)

        p_after = self.client.get("/v2/portfolio", headers={"X-RevGuard-Role": "bank_rm"}).json()
        m18_a = next(m for m in p_after["merchants"] if m["merchant_id"] == "MCH-018")
        self.assertFalse(m18_a["sme_lending_locked"])
        self.assertGreater(m18_a["verified_revenue_for_lending_vnd"], 0)

    def test_ai_investigation_trace_and_maker_checker_lifecycle(self) -> None:
        r_inv = self.client.post(
            "/v2/merchants/MCH-011/orders/ORD-00373/investigate",
            json={"create_proposal": True},
            headers={"X-RevGuard-Role": "merchant_accountant", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(r_inv.status_code, 200)
        body = r_inv.json()
        self.assertEqual(body["investigation"]["readonly_tools_used"], 8)
        self.assertTrue(body["investigation"]["pii_masked"])
        self.assertGreaterEqual(len(body["investigation"]["cited_evidence_ids"]), 1)

        aid = body["approval"]["approval_id"]
        # L1 approve by Accountant
        d1 = self.client.post(
            f"/v2/merchants/MCH-011/approvals/{aid}/decide",
            json={"decision": "approve", "approver_name": "Nguyễn Lan Anh"},
            headers={"X-RevGuard-Role": "merchant_accountant", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(d1.status_code, 200)
        self.assertEqual(d1.json()["approval"]["status"], "AWAITING_SECOND_APPROVER")

        # Self-approval L2 MUST fail with HTTP 409
        d2_self = self.client.post(
            f"/v2/merchants/MCH-011/approvals/{aid}/decide",
            json={"decision": "approve", "approver_name": "Nguyễn Lan Anh"},
            headers={"X-RevGuard-Role": "merchant_owner", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(d2_self.status_code, 409)

        # Distinct L2 Owner approves -> APPROVED -> close with proof_ref -> CLOSED
        d2 = self.client.post(
            f"/v2/merchants/MCH-011/approvals/{aid}/decide",
            json={"decision": "approve", "approver_name": "Trần Minh Quân"},
            headers={"X-RevGuard-Role": "merchant_owner", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(d2.status_code, 200)
        self.assertEqual(d2.json()["approval"]["status"], "APPROVED")

        cl_empty = self.client.post(
            f"/v2/merchants/MCH-011/approvals/{aid}/close",
            json={"proof_ref": ""},
            headers={"X-RevGuard-Role": "merchant_owner", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(cl_empty.status_code, 400)

        cl_ok = self.client.post(
            f"/v2/merchants/MCH-011/approvals/{aid}/close",
            json={"proof_ref": "UNC-VPB-2026-0373"},
            headers={"X-RevGuard-Role": "merchant_owner", "X-RevGuard-Merchant": "MCH-011"},
        )
        self.assertEqual(cl_ok.status_code, 200)
        self.assertEqual(cl_ok.json()["approval"]["status"], "CLOSED")

    def test_btc_full_coverage_vat_market_compare_tickets_and_claim_draft(self) -> None:
        eng = get_official_engine()
        # 1. Market-first vs closest VPBank comparison & 07/12/2026 source date
        ws18 = self.client.get(
            "/v2/merchants/MCH-018/workspace",
            headers={"X-RevGuard-Role": "merchant_accountant", "X-RevGuard-Merchant": "MCH-018"},
        ).json()
        self.assertTrue(any(r.get("is_market_first") for r in ws18["vpbank_fit"]))
        self.assertTrue(any("07/12/2026" in (r.get("fee_note") or "") for r in ws18["vpbank_fit"]))
        self.assertIn("period_adjustments", ws18)

        # 2. Integer VAT calculation on VAT-registered orders matches official formula
        vat_orders = [o for o in eng.reconciled_by_oid.values() if o["vat_registered"] and o["vat_rate_bps"] > 0]
        self.assertGreater(len(vat_orders), 0)
        sample_vat = vat_orders[0]
        expected_vat = (sample_vat["vat_base_vnd"] * sample_vat["vat_rate_bps"]) // (
            10000 + sample_vat["vat_rate_bps"]
        )
        self.assertEqual(sample_vat["vat_amount_vnd"], expected_vat)

        # 3. Ready-to-copy claim draft & question-aware AI response on ORD-00047
        r_qa = self.client.post(
            "/v2/merchants/MCH-018/orders/ORD-00047/investigate",
            json={"create_proposal": False, "question": "Soạn giúp tôi tin nhắn đòi tiền cho đơn này"},
            headers={"X-RevGuard-Role": "merchant_accountant", "X-RevGuard-Merchant": "MCH-018"},
        )
        self.assertEqual(r_qa.status_code, 200)
        inv = r_qa.json()["investigation"]
        self.assertIn("418.460đ", inv["claim_draft_vi"])
        self.assertIn("ORD-00047", inv["claim_draft_vi"])


if __name__ == "__main__":
    unittest.main()
