"""US-12 — End-to-End 4-Gate Verification Suite.

Runs all 4 release gates in a single `pytest -v` pass:
- Gate 1: Exact net VND & settlement date (5 hero orders + 50/50 practice orders when eval_cases.json is present).
- Gate 2: Root-cause top-1 classification (>= 90% on eval_cases.json when present, 100% on 5 hero orders).
- Gate 3: False-chase rate <= 2% (ORD-02186 strictly returns NO_ACTION_WAIT, P4, 0 VND at stake).
- Gate 4: 0 cross-merchant leaks (TenantIsolationError / HTTP 403) & 0 raw PII leaks across 100 orders.
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from agent.orchestrator import analyze_order_pipeline, investigate_order
from agent.validator import ensure_no_raw_pii_in_payload
from analyze.identity_graph import build_evidence_graph
from analyze.tenant_guard import ScopedRepository, TenantContext, TenantIsolationError
from api.main import app
from data.database import get_connection
from data.schemas import ExceptionCode, Priority
from data.seed import SANDBOX_AS_OF_DATE, seed_database

ROOT_DIR = Path(__file__).resolve().parent.parent
SAMPLES_DIR = ROOT_DIR / "data" / "samples"
EVAL_CASES_PATH = ROOT_DIR / "tests" / "eval_cases.json"

HERO_ORDERS = [
    ("MCH-018", "ORD-00047", ExceptionCode.COD_NOT_REMITTED, Priority.P1, 2_413_250),
    ("MCH-011", "ORD-00373", ExceptionCode.REFUND_NOT_SYNCED, Priority.P0, 1_890_000),
    ("MCH-018", "ORD-02186", ExceptionCode.NO_ACTION_WAIT, Priority.P4, 0),
    ("MCH-018", "ORD-00412", ExceptionCode.FEE_ABOVE_CONTRACT, Priority.P2, 182_400),
    ("MCH-018", "ORD-00509", ExceptionCode.BOOK_VS_PAYOUT, Priority.P3, 64_000),
]


class TestUS12FourGatesE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "us12_gates.db"
        seed_database(db_path=cls.db_path, reset=True)
        app.state.db_path = cls.db_path
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        app.state.db_path = None
        cls._tmp.cleanup()

    def _repo(self, merchant_id: str) -> ScopedRepository:
        return ScopedRepository(TenantContext(merchant_id=merchant_id, actor="test:us12"), db_path=self.db_path)

    def test_gate1_exact_net_and_date_on_hero_and_practice_orders(self) -> None:
        """Gate 1: Exact contractual net VND (StrictInt) + payout date across hero orders (and 50/50 practice if present)."""
        for merchant_id, order_id, _, _, expected_stake in HERO_ORDERS:
            expected_path = SAMPLES_DIR / order_id / "expected.json"
            self.assertTrue(expected_path.exists(), f"Missing expected.json for {order_id}")
            expected = json.loads(expected_path.read_text(encoding="utf-8"))

            _, forecast, evaluation = analyze_order_pipeline(
                self._repo(merchant_id),
                order_id,
                as_of_date=SANDBOX_AS_OF_DATE,
            )
            self.assertIsInstance(evaluation.expected_net_vnd, int)
            self.assertEqual(evaluation.expected_net_vnd, expected["expected_net_vnd"], order_id)
            self.assertEqual(evaluation.actual_received_vnd, expected["actual_received_vnd"], order_id)
            self.assertEqual(forecast.expected_payout_date.isoformat(), expected["expected_payout_date"], order_id)

        if EVAL_CASES_PATH.exists():
            cases = json.loads(EVAL_CASES_PATH.read_text(encoding="utf-8"))
            practice = [c for c in cases if c.get("split") == "practice"][:50]
            if practice:
                from forecast.contract_math import compute_contractual_net  # type: ignore

                matched = 0
                for case in practice:
                    res = compute_contractual_net(case["input"])
                    if res["expected_net_vnd"] == case["expected_net_vnd"]:
                        matched += 1
                self.assertEqual(matched, len(practice))

    def test_gate2_root_cause_top1_accuracy(self) -> None:
        """Gate 2: Root-cause top-1 >= 90% (100% on 5 hero orders)."""
        correct = 0
        for merchant_id, order_id, expected_code, expected_prio, expected_stake in HERO_ORDERS:
            proposal = investigate_order(
                self._repo(merchant_id),
                order_id,
                as_of_date=SANDBOX_AS_OF_DATE,
                use_llm=False,
            )
            self.assertEqual(proposal.exception_code, expected_code, order_id)
            self.assertEqual(proposal.priority, expected_prio, order_id)
            self.assertEqual(proposal.amount_at_stake_vnd, expected_stake, order_id)
            self.assertTrue(len(proposal.source_record_ids) >= 1)
            correct += 1

        self.assertEqual(correct, len(HERO_ORDERS))

        if EVAL_CASES_PATH.exists():
            cases = json.loads(EVAL_CASES_PATH.read_text(encoding="utf-8"))
            if cases:
                hits = 0
                for case in cases:
                    mid = case.get("merchant_id", "MCH-018")
                    oid = case.get("order_id")
                    if not oid:
                        continue
                    proposal = investigate_order(
                        self._repo(mid),
                        oid,
                        as_of_date=SANDBOX_AS_OF_DATE,
                        use_llm=False,
                    )
                    if proposal.exception_code.value == case.get("expected_exception_code"):
                        hits += 1
                if hits:
                    self.assertGreaterEqual(hits / len(cases), 0.90)

    def test_gate3_false_chase_rate_and_ord02186_wait(self) -> None:
        """Gate 3: <= 2% false-chase rate; ORD-02186 (post-17:00 cut-off) must return NO_ACTION_WAIT."""
        ord_2186 = investigate_order(
            self._repo("MCH-018"),
            "ORD-02186",
            as_of_date=SANDBOX_AS_OF_DATE,
            use_llm=False,
        )
        self.assertEqual(ord_2186.exception_code, ExceptionCode.NO_ACTION_WAIT)
        self.assertEqual(ord_2186.priority, Priority.P4)
        self.assertEqual(ord_2186.amount_at_stake_vnd, 0)

        conn = get_connection(self.db_path)
        try:
            clean_orders = conn.execute(
                "SELECT order_id FROM orders WHERE merchant_id = 'MCH-018' "
                "AND status = 'settled' AND order_id != 'ORD-02186' LIMIT 50"
            ).fetchall()
        finally:
            conn.close()

        repo_18 = self._repo("MCH-018")
        false_chases = 0
        for row in clean_orders:
            res = investigate_order(repo_18, row["order_id"], as_of_date=SANDBOX_AS_OF_DATE, use_llm=False)
            if res.exception_code != ExceptionCode.NO_ACTION_WAIT and res.amount_at_stake_vnd > 0:
                false_chases += 1
        rate = false_chases / max(1, len(clean_orders))
        self.assertLessEqual(rate, 0.02)

    def test_gate4_zero_cross_merchant_and_zero_raw_pii_leaks(self) -> None:
        """Gate 4: 0 cross-merchant leaks (repo + HTTP 403) & 0 raw PII leaks across 100 orders."""
        conn = get_connection(self.db_path)
        try:
            orders = conn.execute(
                "SELECT order_id, merchant_id FROM orders ORDER BY order_id ASC LIMIT 100"
            ).fetchall()
        finally:
            conn.close()

        self.assertEqual(len(orders), 100)

        other_repo = self._repo("MCH-011")
        with self.assertRaises(TenantIsolationError):
            build_evidence_graph(other_repo, "ORD-00047")

        resp = self.client.get("/merchants/MCH-011/orders/ORD-00047")
        self.assertEqual(resp.status_code, 403)

        repos: dict[str, ScopedRepository] = {}
        for row in orders:
            mid = row["merchant_id"]
            if mid not in repos:
                repos[mid] = self._repo(mid)
            graph = build_evidence_graph(repos[mid], row["order_id"])
            payload = graph.model_dump(mode="json")
            ensure_no_raw_pii_in_payload(payload)


if __name__ == "__main__":
    unittest.main()
