"""US-09 — Merchant Health Overview & VPBank Channel Advisory tests (FR-08, TC-08a).

Covers:
- Channel-level (`channel_code`) and provider-level (`provider_code`) breakdowns for MCH-018 & MCH-011.
- VPBank channel recommendations (MerchantQR, POS/SmartPOS, SoftPOS, EcomPay) with transparent
  published-fee vs. illustrative-assumption notes.
- Consent Gate for VPBANK_PRODUCT_FIT and SME_LENDING_VERIFIED_REVENUE.
- Tenant-safe static demo UI served at /ui/ (redirect from /).
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from api.main import app
from data.schemas import PaymentChannel
from data.seed import seed_database
from recommend.merchant_health import normalize_provider_code
from recommend.vpbank_fit import VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM, VPBANK_PRODUCT_CATALOG


class TestUS09MerchantHealthAdvisory(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "us09_test.db"
        seed_database(db_path=self.db_path, reset=True)
        app.state.db_path = self.db_path
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.state.db_path = None
        self._tmp.cleanup()

    def test_tc08a_breakdown_by_channel_and_provider_for_both_hero_merchants(self) -> None:
        channel_codes = {ch.value for ch in PaymentChannel}
        expected_risk = {
            "MCH-018": ("cod", "GHN"),
            "MCH-011": ("card", "ECOMPAY"),
        }

        for merchant_id, (risk_channel, risk_provider) in expected_risk.items():
            resp = self.client.get(f"/merchants/{merchant_id}/advisory")
            self.assertEqual(resp.status_code, 200, resp.text)
            report = resp.json()

            self.assertEqual(report["merchant"]["merchant_id"], merchant_id)
            self.assertEqual(report["merchant"]["currency"], "VND")
            self.assertIn("as_of_date", report["merchant"])
            totals = report["totals"]

            # Channel breakdown covers all 6 canonical channels and reconciles to merchant totals.
            by_channel = report["by_channel"]
            self.assertEqual({row["channel_code"] for row in by_channel}, channel_codes)
            self.assertEqual(sum(r["order_count"] for r in by_channel), totals["order_count"])
            self.assertEqual(sum(r["gmv_vnd"] for r in by_channel), totals["gmv_vnd"])
            self.assertEqual(sum(r["exception_count"] for r in by_channel), totals["exception_count"])
            self.assertEqual(sum(r["open_exposure_vnd"] for r in by_channel), totals["open_exposure_vnd"])
            self.assertEqual(sum(r["shortfall_vnd"] for r in by_channel), totals["shortfall_vnd"])
            self.assertEqual(sum(r["overage_vnd"] for r in by_channel), totals["overage_vnd"])
            self.assertEqual(
                totals["open_exposure_vnd"],
                totals["shortfall_vnd"] - totals["overage_vnd"],
            )
            for row in by_channel:
                self.assertIn("channel_label", row)
                self.assertIn("exception_rate_pct", row)
                self.assertIn(row["risk_level"], {"low", "medium", "high"})
                self.assertIsInstance(row["share_pct"], float)

            # Provider breakdown reconciles to merchant totals and carries channel_code + provider_code.
            by_provider = report["by_provider"]
            self.assertGreater(len(by_provider), 0)
            self.assertEqual(sum(r["order_count"] for r in by_provider), totals["order_count"])
            self.assertEqual(sum(r["gmv_vnd"] for r in by_provider), totals["gmv_vnd"])
            self.assertEqual(sum(r["exception_count"] for r in by_provider), totals["exception_count"])
            self.assertEqual(sum(r["open_exposure_vnd"] for r in by_provider), totals["open_exposure_vnd"])
            channel_label_by_code = {r["channel_code"]: r["channel_label"] for r in by_channel}
            for row in by_provider:
                self.assertIn(row["channel_code"], channel_codes)
                self.assertTrue(row["provider_code"])
                self.assertTrue(row["provider_name"])
                self.assertEqual(row["channel_label"], channel_label_by_code[row["channel_code"]])

            # Highest-risk leaders.
            risk = report["risk_summary"]
            self.assertEqual(risk["highest_risk_channel"]["channel_code"], risk_channel)
            self.assertEqual(risk["highest_risk_provider"]["provider_code"], risk_provider)
            self.assertEqual(risk["highest_risk_provider"]["channel_code"], risk_channel)

            # No buyer PII or cross-tenant identifiers leak in the report payload.
            serialized = json.dumps(report, ensure_ascii=False)
            for forbidden in ("buyer_name", "buyer_phone", "buyer_address", "buyer_account"):
                self.assertNotIn(forbidden, serialized)

        # Specific provider codes for the two demo merchants.
        report_18 = self.client.get("/merchants/MCH-018/advisory").json()
        provider_codes_18 = {p["provider_code"] for p in report_18["by_provider"]}
        self.assertIn("GHN", provider_codes_18)
        self.assertIn("CARDGATE", provider_codes_18)
        self.assertIn("POS_CASH", provider_codes_18)

        report_11 = self.client.get("/merchants/MCH-011/advisory").json()
        provider_codes_11 = {p["provider_code"] for p in report_11["by_provider"]}
        self.assertIn("ECOMPAY", provider_codes_11)
        self.assertIn("SHOPEE", provider_codes_11)

        # Unknown merchant -> 404.
        self.assertEqual(self.client.get("/merchants/MCH-999/advisory").status_code, 404)

    def test_tc08a_vpbank_recommendations_with_assumption_notes(self) -> None:
        self.assertEqual(VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM, "2026-08-01")

        report_18 = self.client.get("/merchants/MCH-018/advisory").json()
        advisory_18 = report_18["advisory"]
        self.assertEqual(advisory_18["status"], "OK")
        self.assertTrue(advisory_18["consent_granted"])
        self.assertEqual(
            advisory_18["recommended_product_names"][:2],
            ["MerchantQR", "SoftPOS"],
        )

        # Published fee schedule is separated from illustrative assumptions.
        self.assertIn("01/08/2026", advisory_18["published_fee_schedule"])
        self.assertIn("0,7%", advisory_18["published_fee_schedule"])
        self.assertIn("MerchantQR", advisory_18["published_fee_schedule"])
        self.assertEqual(advisory_18["fee_schedule_effective_from"], "2026-08-01")
        self.assertGreaterEqual(len(advisory_18["assumption_notes"]), 2)
        assumptions_text = " ".join(advisory_18["assumption_notes"]).lower()
        self.assertIn("giả định minh họa", assumptions_text)
        self.assertIn("vpbank", assumptions_text)
        self.assertIn("26/11/2026", assumptions_text)

        for product in advisory_18["recommended_products"]:
            self.assertEqual(product["fee_basis"], "published_fee_schedule")
            self.assertIn("01/08/2026", product["fee_basis_label"])
            self.assertTrue(product["published_fee_detail"])
            self.assertIn("giả định", product["assumption_note"].lower())
            self.assertIn(product["product_code"], VPBANK_PRODUCT_CATALOG)

        primary_18 = advisory_18["primary_recommendation"]
        self.assertIn("MerchantQR", primary_18["summary"])
        self.assertIn("01/08/2026", primary_18["summary"])
        self.assertGreaterEqual(len(primary_18["key_reasons"]), 3)

        # Every active channel maps to a concrete VPBank product with rationale + assumption note.
        active_channels_18 = {
            row["channel_code"] for row in report_18["by_channel"] if row["order_count"] > 0
        }
        channel_recs_18 = {item["channel_code"]: item for item in advisory_18["channel_recommendations"]}
        self.assertEqual(set(channel_recs_18.keys()), active_channels_18)
        for item in channel_recs_18.values():
            self.assertIn(item["primary_product_code"], VPBANK_PRODUCT_CATALOG)
            self.assertTrue(item["recommended_flow"])
            self.assertTrue(item["rationale"])
            self.assertIn("giả định", item["assumption_note"].lower())
            self.assertIsInstance(item["in_merchant_plan"], bool)
        self.assertEqual(channel_recs_18["cod"]["primary_product_code"], "MerchantQR")
        self.assertEqual(channel_recs_18["card"]["primary_product_code"], "SoftPOS")
        self.assertEqual(channel_recs_18["cash"]["primary_product_code"], "MerchantQR")

        # Online merchant MCH-011 -> EcomPay priority, with nearest VPBank alternative noted.
        report_11 = self.client.get("/merchants/MCH-011/advisory").json()
        advisory_11 = report_11["advisory"]
        self.assertEqual(advisory_11["status"], "OK")
        self.assertIn("EcomPay", advisory_11["recommended_product_names"])
        self.assertIn("EcomPay", advisory_11["primary_recommendation"]["summary"])
        self.assertIn("MerchantQR", advisory_11["non_vpbank_alternative_note"])
        self.assertIn("EcomPay", advisory_11["non_vpbank_alternative_note"])
        self.assertIn("giả định", advisory_11["non_vpbank_alternative_note"].lower())

        channel_recs_11 = {item["channel_code"]: item for item in advisory_11["channel_recommendations"]}
        self.assertEqual(channel_recs_11["cod"]["primary_product_code"], "EcomPay")
        self.assertEqual(channel_recs_11["marketplace"]["primary_product_code"], "EcomPay")
        self.assertTrue(channel_recs_11["cod"]["in_merchant_plan"])
        # Card channel still maps to SoftPOS (nearest VPBank product) while overall plan is EcomPay.
        self.assertEqual(channel_recs_11["card"]["primary_product_code"], "SoftPOS")
        self.assertFalse(channel_recs_11["card"]["in_merchant_plan"])
        self.assertEqual(channel_recs_11["card"]["plan_match_product_code"], "EcomPay")

    def test_tc08a_consent_gate_for_vpbank_product_fit_and_sme_lending(self) -> None:
        # Default: VPBANK_PRODUCT_FIT on, SME_LENDING_VERIFIED_REVENUE locked.
        r0 = self.client.get("/merchants/MCH-018/advisory")
        self.assertEqual(r0.status_code, 200)
        d0 = r0.json()
        self.assertTrue(d0["advisory"]["consent_granted"])
        self.assertTrue(d0["lending_consent"]["locked"])
        self.assertFalse(d0["lending_consent"]["granted"])
        self.assertNotIn("verified_revenue_for_lending", d0["lending_consent"])

        # Grant SME Lending consent -> verified revenue unlocks (same formula as /rm/portfolio).
        r_grant = self.client.post(
            "/merchants/MCH-018/consent",
            json={
                "scope": "SME_LENDING_VERIFIED_REVENUE",
                "granted": True,
                "actor": "Tran Minh Anh",
            },
        )
        self.assertEqual(r_grant.status_code, 200)
        d1 = self.client.get("/merchants/MCH-018/advisory").json()
        self.assertFalse(d1["lending_consent"]["locked"])
        self.assertTrue(d1["lending_consent"]["granted"])
        expected_verified = max(
            0,
            d1["merchant"]["monthly_gmv_vnd"]
            - int(d1["advisory"]["leakage_summary"].get("leakage_vnd", 0)),
        )
        self.assertEqual(d1["lending_consent"]["verified_revenue_for_lending"], expected_verified)

        # Revoke -> locks again and hides the verified revenue field.
        r_revoke = self.client.post(
            "/merchants/MCH-018/consent",
            json={
                "scope": "SME_LENDING_VERIFIED_REVENUE",
                "granted": False,
                "actor": "Tran Minh Anh",
            },
        )
        self.assertEqual(r_revoke.status_code, 200)
        d2 = self.client.get("/merchants/MCH-018/advisory").json()
        self.assertTrue(d2["lending_consent"]["locked"])
        self.assertNotIn("verified_revenue_for_lending", d2["lending_consent"])

        # Disable VPBANK_PRODUCT_FIT -> advisory blocked, no products/channel plan, health data still shown.
        r_off = self.client.post(
            "/merchants/MCH-018/consent",
            json={"scope": "VPBANK_PRODUCT_FIT", "granted": False, "actor": "Tran Minh Anh"},
        )
        self.assertEqual(r_off.status_code, 200)
        d3 = self.client.get("/merchants/MCH-018/advisory").json()
        self.assertEqual(d3["advisory"]["status"], "BLOCKED_CONSENT_MISSING")
        self.assertFalse(d3["advisory"]["consent_granted"])
        self.assertEqual(d3["advisory"]["recommended_products"], [])
        self.assertEqual(d3["advisory"]["recommended_product_names"], [])
        self.assertIn("consent", d3["advisory"]["primary_recommendation"]["summary"].lower())
        self.assertEqual(d3["totals"]["order_count"], 60)
        self.assertTrue(d3["advisory"]["channel_recommendations"])
        for item in d3["advisory"]["channel_recommendations"]:
            self.assertFalse(item["in_merchant_plan"])
            self.assertIsNone(item["plan_match_product_code"])

        # Re-enable VPBANK_PRODUCT_FIT -> recommendations return.
        self.client.post(
            "/merchants/MCH-018/consent",
            json={"scope": "VPBANK_PRODUCT_FIT", "granted": True, "actor": "Tran Minh Anh"},
        )
        d4 = self.client.get("/merchants/MCH-018/advisory").json()
        self.assertEqual(d4["advisory"]["status"], "OK")
        self.assertIn("MerchantQR", d4["advisory"]["recommended_product_names"])

        # Consent changes are audited.
        audit_actions = [
            e["action"] for e in self.client.get("/merchants/MCH-018/audit").json()["events"]
        ]
        self.assertIn("consent_granted", audit_actions)
        self.assertIn("consent_revoked", audit_actions)

    def test_tc08a_merchant_directory_and_static_ui_served(self) -> None:
        # Provider-code normalization helper.
        self.assertEqual(normalize_provider_code("GHN-Mock"), "GHN")
        self.assertEqual(normalize_provider_code("CardGate-Legacy"), "CARDGATE")
        self.assertEqual(normalize_provider_code("EcomPay-Mock"), "ECOMPAY")
        self.assertEqual(normalize_provider_code("POS-Cash"), "POS_CASH")
        self.assertEqual(normalize_provider_code("VietQR-Mock"), "VIETQR")

        # Merchant directory is minimal (no amounts / bank account) and hero merchants come first.
        r_dir = self.client.get("/merchants")
        self.assertEqual(r_dir.status_code, 200)
        directory = r_dir.json()
        self.assertEqual(directory["count"], 40)
        self.assertEqual(
            [m["merchant_id"] for m in directory["merchants"][:2]],
            ["MCH-018", "MCH-011"],
        )
        for item in directory["merchants"]:
            self.assertEqual(
                set(item.keys()),
                {"merchant_id", "merchant_name", "business_type", "archetype"},
            )

        # Root redirects to static UI; HTML + JS + CSS are served.
        r_root = self.client.get("/", follow_redirects=False)
        self.assertEqual(r_root.status_code, 307)
        self.assertEqual(r_root.headers.get("location"), "/ui/")

        r_html = self.client.get("/ui/")
        self.assertEqual(r_html.status_code, 200)
        self.assertIn("text/html", r_html.headers.get("content-type", ""))
        self.assertIn("Tổng quan sức khỏe cửa hàng", r_html.text)
        self.assertIn("Tư vấn kênh VPBank", r_html.text)
        self.assertIn("app.js", r_html.text)

        r_js = self.client.get("/ui/app.js")
        self.assertEqual(r_js.status_code, 200)
        self.assertIn("/advisory", r_js.text)
        self.assertIn("channel_code", r_js.text)
        self.assertIn("giả định", r_js.text.lower())

        r_css = self.client.get("/ui/styles.css")
        self.assertEqual(r_css.status_code, 200)
        self.assertIn("text/css", r_css.headers.get("content-type", ""))


if __name__ == "__main__":
    unittest.main()
