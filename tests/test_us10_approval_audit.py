"""US-10 — Approve/Reject & Audit Log tests (FR-09, BR-04, TC-09a, TC-09b).

Covers:
- Enriched approval listing/detail (proposal snapshot + order + decision history) and tenant isolation.
- TC-09a: audit_log is strictly append-only (DB triggers reject UPDATE/DELETE) and every decision
  carries actor_id, decision, comment, timestamp.
- Reject requires a non-empty reason note (HTTP 400 otherwise).
- TC-09b: full lifecycle Approve (2-layer and 1-layer), distinct second approver, Close only with proof_ref,
  and complete immutable audit history for Approve / Reject / Close.
- Static Officer console served at /ui/ (redirect from /).
"""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from fastapi.testclient import TestClient

from api.main import app
from data.database import get_connection, init_db
from data.seed import seed_database


class TestUS10ApprovalAuditUI(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "us10_test.db"
        seed_database(db_path=self.db_path, reset=True)
        app.state.db_path = self.db_path
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.state.db_path = None
        self._tmp.cleanup()

    def _investigate(self, order_id: str, merchant_id: str = "MCH-018") -> dict:
        resp = self.client.post(
            f"/merchants/{merchant_id}/orders/{order_id}/investigate",
            json={"use_llm": False},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()

    def _audit_events(self, merchant_id: str = "MCH-018", order_id: str | None = None) -> list[dict]:
        params = {"order_id": order_id} if order_id else None
        resp = self.client.get(f"/merchants/{merchant_id}/audit", params=params)
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()["events"]

    def _find_event(self, events: list[dict], action: str) -> dict:
        matches = [event for event in events if event["action"] == action]
        self.assertTrue(matches, f"Expected audit event action '{action}'")
        return matches[0]

    def test_list_approvals_enriched_with_proposal_snapshot_and_tenant_isolation(self) -> None:
        # Minimal merchant directory for the UI selector.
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

        inv_412 = self._investigate("ORD-00412")
        inv_047 = self._investigate("ORD-00047")
        self.assertEqual(inv_412["proposal"]["required_approvers"], 1)
        self.assertEqual(inv_047["proposal"]["required_approvers"], 2)
        appr_412 = inv_412["approval"]["approval_id"]
        appr_047 = inv_047["approval"]["approval_id"]

        r_list = self.client.get("/merchants/MCH-018/approvals")
        self.assertEqual(r_list.status_code, 200, r_list.text)
        body = r_list.json()
        self.assertEqual(body["merchant_id"], "MCH-018")
        self.assertEqual(body["count"], 2)
        by_id = {case["approval_id"]: case for case in body["approvals"]}
        self.assertEqual(set(by_id.keys()), {appr_412, appr_047})

        for inv in (inv_412, inv_047):
            approval_id = inv["approval"]["approval_id"]
            case = by_id[approval_id]
            self.assertEqual(case["status"], "PENDING")
            self.assertEqual(case["order_id"], inv["proposal"]["order_id"])
            self.assertEqual(case["proposal_id"], inv["proposal"]["proposal_id"])
            self.assertTrue(case["can_approve"])
            self.assertFalse(case["can_close"])
            self.assertEqual(case["approver_1"], None)
            self.assertEqual(case["approver_2"], None)

            # Proposal snapshot persisted at creation time.
            proposal = case["proposal"]
            self.assertEqual(proposal["proposal_id"], inv["proposal"]["proposal_id"])
            self.assertEqual(proposal["exception_code"], inv["proposal"]["exception_code"])
            self.assertEqual(proposal["priority"], inv["proposal"]["priority"])
            self.assertEqual(proposal["recommended_action"], inv["proposal"]["recommended_action"])
            self.assertEqual(proposal["root_cause_summary"], inv["proposal"]["root_cause_summary"])
            self.assertEqual(proposal["source_record_ids"], inv["proposal"]["source_record_ids"])
            self.assertEqual(proposal["draft_text"], inv["proposal"]["draft_text"])
            self.assertGreaterEqual(len(proposal["source_record_ids"]), 1)

            # Order summary is present without buyer PII.
            order = case["order"]
            self.assertEqual(order["order_id"], inv["proposal"]["order_id"])
            self.assertEqual(order["merchant_id"], "MCH-018")
            self.assertIn("order_value_vnd", order)
            self.assertIn("channel", order)
            self.assertIn("provider_name", order)

            # Initial decision history contains the creation event.
            self.assertEqual(len(case["decision_history"]), 1)
            created = case["decision_history"][0]
            self.assertEqual(created["action"], "approval_created")
            self.assertEqual(created["decision"], "created")
            self.assertEqual(created["approver_slot"], "created")
            self.assertTrue(created["timestamp"])
            self.assertEqual(case["latest_decision"]["event_id"], created["event_id"])

        self.assertEqual(by_id[appr_047]["required_approvers"], 2)
        self.assertEqual(by_id[appr_412]["required_approvers"], 1)
        serialized = json.dumps(body, ensure_ascii=False)
        for forbidden in ("buyer_name", "buyer_phone", "buyer_address", "buyer_account"):
            self.assertNotIn(forbidden, serialized)

        # Detail endpoint + tenant isolation.
        r_detail = self.client.get(f"/merchants/MCH-018/approvals/{appr_047}")
        self.assertEqual(r_detail.status_code, 200)
        self.assertEqual(r_detail.json()["proposal_id"], inv_047["proposal"]["proposal_id"])

        self.assertEqual(self.client.get(f"/merchants/MCH-011/approvals/{appr_047}").status_code, 403)
        self.assertEqual(self.client.get("/merchants/MCH-018/approvals/APR-UNKNOWN").status_code, 404)
        self.assertEqual(self.client.get("/merchants/MCH-999/approvals").status_code, 404)
        self.assertEqual(self.client.get("/merchants/MCH-011/approvals").json()["count"], 0)

    def test_tc09a_append_only_audit_and_reject_requires_reason_with_immutable_fields(self) -> None:
        inv = self._investigate("ORD-00047")
        approval_id = inv["approval"]["approval_id"]

        # Reject with empty / whitespace / omitted note is rejected with HTTP 400.
        for body in (
            {"approver_name": "Nguyen Van A", "decision": "reject", "note": ""},
            {"approver_name": "Nguyen Van A", "decision": "reject", "note": "   "},
            {"approver_name": "Nguyen Van A", "decision": "reject"},
        ):
            resp = self.client.post(f"/merchants/MCH-018/approvals/{approval_id}/approve", json=body)
            self.assertEqual(resp.status_code, 400, resp.text)

        # Approval stays PENDING and no rejection was logged.
        case_before = self.client.get(f"/merchants/MCH-018/approvals/{approval_id}").json()
        self.assertEqual(case_before["status"], "PENDING")
        self.assertNotIn("approval_rejected", [e["action"] for e in self._audit_events(order_id="ORD-00047")])

        reason = "Thiếu bằng chứng POD, cần đối chiếu lại với hãng vận chuyển"
        resp = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/approve",
            json={
                "approver_name": "Nguyen Van A",
                "decision": "reject",
                "note": reason,
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        rejected = resp.json()["approval"]
        self.assertEqual(rejected["status"], "REJECTED")
        self.assertEqual(rejected["approver_1"], None)
        self.assertEqual(rejected["approver_2"], None)

        # UI-facing case updates immediately with decision history.
        case = self.client.get(f"/merchants/MCH-018/approvals/{approval_id}").json()
        self.assertEqual(case["status"], "REJECTED")
        self.assertFalse(case["can_approve"])
        self.assertFalse(case["can_close"])
        self.assertEqual(len(case["decision_history"]), 2)
        latest = case["decision_history"][0]
        self.assertEqual(latest["action"], "approval_rejected")
        self.assertEqual(latest["decision"], "reject")
        self.assertEqual(latest["actor_id"], "Nguyen Van A")
        self.assertEqual(latest["comment"], reason)
        self.assertEqual(latest["approver_slot"], "reject")
        self.assertEqual(latest["status"], "REJECTED")
        self.assertEqual(latest["approval_id"], approval_id)
        parsed_ts = datetime.fromisoformat(latest["timestamp"])
        self.assertIsNotNone(parsed_ts.tzinfo)

        # Immutable audit row contains actor_id, decision, comment, timestamp.
        events = self._audit_events(order_id="ORD-00047")
        rejected_event = self._find_event(events, "approval_rejected")
        self.assertEqual(rejected_event["actor"], "Nguyen Van A")
        self.assertEqual(rejected_event["order_id"], "ORD-00047")
        self.assertIn(approval_id, rejected_event["source_record_ids"])
        payload = rejected_event["payload"]
        self.assertEqual(payload["actor_id"], "Nguyen Van A")
        self.assertEqual(payload["decision"], "reject")
        self.assertEqual(payload["comment"], reason)
        self.assertEqual(payload["approver_slot"], "reject")
        self.assertEqual(payload["status"], "REJECTED")
        self.assertEqual(payload["approval_id"], approval_id)
        self.assertEqual(payload["proposal_id"], inv["proposal"]["proposal_id"])
        event_ts = datetime.fromisoformat(payload["timestamp"])
        self.assertIsNotNone(event_ts.tzinfo)
        audit_ts = datetime.fromisoformat(rejected_event["created_at"])
        self.assertIsNotNone(audit_ts.tzinfo)

        # Terminal REJECTED cannot be approved/rejected again or closed.
        r_again = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/approve",
            json={"approver_name": "Tran Thi B", "decision": "approve", "note": "Thử duyệt lại"},
        )
        self.assertEqual(r_again.status_code, 409)
        r_reject_again = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/approve",
            json={"approver_name": "Tran Thi B", "decision": "reject", "note": "Thử từ chối lại"},
        )
        self.assertEqual(r_reject_again.status_code, 409)
        r_close = self.client.post(
            f"/merchants/MCH-018/approvals/{approval_id}/close",
            json={"proof_ref": "PROOF-SHOULD-FAIL", "actor": "Ops Lead"},
        )
        self.assertEqual(r_close.status_code, 409)

        # TC-09a: audit_log triggers reject UPDATE and DELETE at the SQLite layer.
        conn = get_connection(self.db_path)
        try:
            before = conn.execute("SELECT COUNT(*) AS c FROM audit_log").fetchone()["c"]
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute(
                    "UPDATE audit_log SET payload_json = '{}' WHERE event_id = ?",
                    (rejected_event["event_id"],),
                )
            conn.rollback()
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("DELETE FROM audit_log WHERE event_id = ?", (rejected_event["event_id"],))
            conn.rollback()
            after = conn.execute("SELECT COUNT(*) AS c FROM audit_log").fetchone()["c"]
            stored = conn.execute(
                "SELECT payload_json FROM audit_log WHERE event_id = ?",
                (rejected_event["event_id"],),
            ).fetchone()
            self.assertEqual(before, after)
            self.assertIsNotNone(stored)
            stored_payload = json.loads(stored["payload_json"])
            self.assertEqual(stored_payload["comment"], reason)
            self.assertEqual(stored_payload["decision"], "reject")
        finally:
            conn.close()

    def test_tc09b_two_level_and_single_level_approve_close_audit_fields(self) -> None:
        # ---- Two-layer approval on ORD-00047 (P1, > 1,000,000 VND) ----
        inv_47 = self._investigate("ORD-00047")
        appr_47 = inv_47["approval"]["approval_id"]
        self.assertEqual(inv_47["approval"]["required_approvers"], 2)

        note_1 = "Đã kiểm tra vận đơn, POD và điều khoản hợp đồng"
        r_a1 = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_47}/approve",
            json={"approver_name": "Nguyen Van A", "decision": "approve", "note": note_1},
        )
        self.assertEqual(r_a1.status_code, 200, r_a1.text)
        record_a1 = r_a1.json()["approval"]
        self.assertEqual(record_a1["status"], "AWAITING_SECOND_APPROVER")
        self.assertEqual(record_a1["approver_1"], "Nguyen Van A")
        self.assertIsNone(record_a1["approver_2"])

        case_a1 = self.client.get(f"/merchants/MCH-018/approvals/{appr_47}").json()
        self.assertTrue(case_a1["can_approve"])
        self.assertFalse(case_a1["can_close"])
        latest_a1 = case_a1["decision_history"][0]
        self.assertEqual(latest_a1["action"], "approval_first_approved")
        self.assertEqual(latest_a1["decision"], "approve")
        self.assertEqual(latest_a1["actor_id"], "Nguyen Van A")
        self.assertEqual(latest_a1["comment"], note_1)
        self.assertEqual(latest_a1["approver_slot"], "1/2")
        self.assertEqual(latest_a1["status"], "AWAITING_SECOND_APPROVER")

        event_a1 = self._find_event(self._audit_events(order_id="ORD-00047"), "approval_first_approved")
        self.assertEqual(event_a1["actor"], "Nguyen Van A")
        self.assertEqual(event_a1["payload"]["actor_id"], "Nguyen Van A")
        self.assertEqual(event_a1["payload"]["decision"], "approve")
        self.assertEqual(event_a1["payload"]["comment"], note_1)
        self.assertEqual(event_a1["payload"]["approver_slot"], "1/2")
        self.assertIsNotNone(datetime.fromisoformat(event_a1["payload"]["timestamp"]).tzinfo)

        # Same human (case / whitespace variant) cannot be the second approver.
        r_same = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_47}/approve",
            json={"approver_name": "  nguyen van a ", "decision": "approve", "note": "Tự duyệt lại"},
        )
        self.assertEqual(r_same.status_code, 409)
        case_still = self.client.get(f"/merchants/MCH-018/approvals/{appr_47}").json()
        self.assertEqual(case_still["status"], "AWAITING_SECOND_APPROVER")

        # Distinct second approver completes APPROVED.
        note_2 = "Đồng ý xử lý, đã hậu kiểm chứng từ"
        r_a2 = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_47}/approve",
            json={"approver_name": "Tran Thi B", "decision": "approve", "note": note_2},
        )
        self.assertEqual(r_a2.status_code, 200, r_a2.text)
        record_a2 = r_a2.json()["approval"]
        self.assertEqual(record_a2["status"], "APPROVED")
        self.assertEqual(record_a2["approver_1"], "Nguyen Van A")
        self.assertEqual(record_a2["approver_2"], "Tran Thi B")

        case_a2 = self.client.get(f"/merchants/MCH-018/approvals/{appr_47}").json()
        self.assertFalse(case_a2["can_approve"])
        self.assertTrue(case_a2["can_close"])
        latest_a2 = case_a2["decision_history"][0]
        self.assertEqual(latest_a2["action"], "approval_approved")
        self.assertEqual(latest_a2["decision"], "approve")
        self.assertEqual(latest_a2["actor_id"], "Tran Thi B")
        self.assertEqual(latest_a2["comment"], note_2)
        self.assertEqual(latest_a2["approver_slot"], "2/2")
        self.assertEqual(latest_a2["status"], "APPROVED")

        event_a2 = self._find_event(self._audit_events(order_id="ORD-00047"), "approval_approved")
        self.assertEqual(event_a2["actor"], "Tran Thi B")
        self.assertEqual(event_a2["payload"]["actor_id"], "Tran Thi B")
        self.assertEqual(event_a2["payload"]["decision"], "approve")
        self.assertEqual(event_a2["payload"]["comment"], note_2)
        self.assertEqual(event_a2["payload"]["approver_slot"], "2/2")
        self.assertIsNotNone(datetime.fromisoformat(event_a2["payload"]["timestamp"]).tzinfo)

        # Closure without proof_ref is refused (blank / whitespace / null).
        for bad_proof in ("", "   ", None):
            r_bad = self.client.post(
                f"/merchants/MCH-018/approvals/{appr_47}/close",
                json={"proof_ref": bad_proof, "actor": "Ops Lead"},
            )
            self.assertEqual(r_bad.status_code, 400)
        self.assertEqual(
            self.client.get(f"/merchants/MCH-018/approvals/{appr_47}").json()["status"],
            "APPROVED",
        )

        # Closure with proof_ref -> CLOSED and audited.
        proof_47 = "VPB-CLAIM-20261215-047"
        r_close_47 = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_47}/close",
            json={"proof_ref": proof_47, "actor": "Ops Lead"},
        )
        self.assertEqual(r_close_47.status_code, 200, r_close_47.text)
        closed_47 = r_close_47.json()["approval"]
        self.assertEqual(closed_47["status"], "CLOSED")
        self.assertEqual(closed_47["closure_proof_ref"], proof_47)

        case_closed = self.client.get(f"/merchants/MCH-018/approvals/{appr_47}").json()
        self.assertFalse(case_closed["can_close"])
        self.assertEqual(len(case_closed["decision_history"]), 4)
        latest_close = case_closed["decision_history"][0]
        self.assertEqual(latest_close["action"], "approval_closed")
        self.assertEqual(latest_close["decision"], "close")
        self.assertEqual(latest_close["actor_id"], "Ops Lead")
        self.assertEqual(latest_close["comment"], proof_47)
        self.assertEqual(latest_close["approver_slot"], "close")
        self.assertEqual(latest_close["closure_proof_ref"], proof_47)
        self.assertEqual(latest_close["status"], "CLOSED")

        events_47 = self._audit_events(order_id="ORD-00047")
        actions_47 = [e["action"] for e in events_47]
        for action in (
            "approval_created",
            "approval_first_approved",
            "approval_approved",
            "approval_closed",
        ):
            self.assertIn(action, actions_47)
        event_close = self._find_event(events_47, "approval_closed")
        self.assertEqual(event_close["actor"], "Ops Lead")
        close_payload = event_close["payload"]
        self.assertEqual(close_payload["actor_id"], "Ops Lead")
        self.assertEqual(close_payload["decision"], "close")
        self.assertEqual(close_payload["comment"], proof_47)
        self.assertEqual(close_payload["closure_proof_ref"], proof_47)
        self.assertEqual(close_payload["approver_slot"], "close")
        self.assertIsNotNone(datetime.fromisoformat(close_payload["timestamp"]).tzinfo)

        # ---- Single-layer approval on ORD-00412 (P2, 182,400 VND fee overcharge) ----
        inv_412 = self._investigate("ORD-00412")
        appr_412 = inv_412["approval"]["approval_id"]
        self.assertEqual(inv_412["approval"]["required_approvers"], 1)

        r_single = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_412}/approve",
            json={"approver_name": "Le Van C", "decision": "approve", "note": ""},
        )
        self.assertEqual(r_single.status_code, 200, r_single.text)
        single_approved = r_single.json()["approval"]
        self.assertEqual(single_approved["status"], "APPROVED")
        self.assertEqual(single_approved["approver_1"], "Le Van C")
        self.assertIsNone(single_approved["approver_2"])

        case_412 = self.client.get(f"/merchants/MCH-018/approvals/{appr_412}").json()
        self.assertTrue(case_412["can_close"])
        latest_single = case_412["decision_history"][0]
        self.assertEqual(latest_single["action"], "approval_approved")
        self.assertEqual(latest_single["decision"], "approve")
        self.assertEqual(latest_single["actor_id"], "Le Van C")
        self.assertEqual(latest_single["comment"], "")
        self.assertEqual(latest_single["approver_slot"], "1/1")
        self.assertEqual(latest_single["status"], "APPROVED")

        event_single = self._find_event(self._audit_events(order_id="ORD-00412"), "approval_approved")
        single_payload = event_single["payload"]
        self.assertEqual(single_payload["actor_id"], "Le Van C")
        self.assertEqual(single_payload["decision"], "approve")
        self.assertEqual(single_payload["comment"], "")
        self.assertEqual(single_payload["approver_slot"], "1/1")
        self.assertIsNotNone(datetime.fromisoformat(single_payload["timestamp"]).tzinfo)

        proof_412 = "BANK-REF-ORD-00412-20261215"
        r_close_412 = self.client.post(
            f"/merchants/MCH-018/approvals/{appr_412}/close",
            json={"proof_ref": proof_412, "actor": "Ops Lead"},
        )
        self.assertEqual(r_close_412.status_code, 200)
        self.assertEqual(r_close_412.json()["approval"]["status"], "CLOSED")
        self.assertEqual(r_close_412.json()["approval"]["closure_proof_ref"], proof_412)

    def test_init_db_migrates_legacy_approvals_table_with_proposal_json(self) -> None:
        legacy_db = Path(self._tmp.name) / "legacy_approvals.db"
        conn = sqlite3.connect(legacy_db)
        try:
            conn.execute(
                "CREATE TABLE approvals ("
                "approval_id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, merchant_id TEXT NOT NULL, "
                "order_id TEXT NOT NULL, required_approvers INTEGER NOT NULL, approver_1 TEXT, "
                "approver_1_at TEXT, approver_2 TEXT, approver_2_at TEXT, status TEXT NOT NULL, "
                "closure_proof_ref TEXT)"
            )
            conn.commit()
        finally:
            conn.close()

        init_db(legacy_db)
        conn = get_connection(legacy_db)
        try:
            columns = {row["name"] for row in conn.execute("PRAGMA table_info(approvals)").fetchall()}
            tables = {
                row["name"]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
        finally:
            conn.close()
        self.assertIn("proposal_json", columns)
        self.assertIn("audit_log", tables)

    def test_tc09b_ui_approval_and_audit_console_served(self) -> None:
        r_root = self.client.get("/", follow_redirects=False)
        self.assertEqual(r_root.status_code, 307)
        self.assertEqual(r_root.headers.get("location"), "/ui/")

        r_html = self.client.get("/ui/")
        self.assertEqual(r_html.status_code, 200)
        self.assertIn("text/html", r_html.headers.get("content-type", ""))
        self.assertIn("Phê duyệt / Từ chối", r_html.text)
        self.assertIn("Nhật ký kiểm toán", r_html.text)
        self.assertIn("Approve", r_html.text)
        self.assertIn("Reject", r_html.text)
        self.assertIn("app.js", r_html.text)

        r_js = self.client.get("/ui/app.js")
        self.assertEqual(r_js.status_code, 200)
        for token in ("/approvals", "/audit?limit=200", "/approve", "/close", "actor_id", "decision", "comment", "timestamp"):
            self.assertIn(token, r_js.text)

        r_css = self.client.get("/ui/styles.css")
        self.assertEqual(r_css.status_code, 200)
        self.assertIn("text/css", r_css.headers.get("content-type", ""))


if __name__ == "__main__":
    unittest.main()
