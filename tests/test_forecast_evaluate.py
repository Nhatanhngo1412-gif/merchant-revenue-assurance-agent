"""Comprehensive deterministic tests for US-04 (forecast/) and US-05 (evaluate/)."""

from __future__ import annotations

import ast
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest

from analyze.identity_graph import build_evidence_graph
from analyze.tenant_guard import ScopedRepository, TenantContext
from data.schemas import (
    BankTxnRecord,
    CarrierCODRecord,
    ContractRule,
    EvidenceGraph,
    ExceptionCode,
    OrderRecord,
    PaymentChannel,
    PaymentRecord,
    Priority,
    SettlementRecord,
)
from data.seed import SANDBOX_AS_OF_DATE, seed_database
from evaluate import (
    compute_actual_received_vnd,
    compute_gap_vnd,
    compute_overdue_days,
    evaluate_order,
)
from evaluate.reconciler import evaluate_order as evaluate_order_from_reconciler
from forecast import (
    VN_HOLIDAYS_2026,
    add_business_days_vn,
    compute_btc_order_payout,
    compute_forecast,
    evaluate_btc_practice_set,
    is_after_cutoff,
    is_business_day,
    round_bps_vnd,
)


ROOT_DIR = Path(__file__).resolve().parent.parent
SAMPLES_DIR = ROOT_DIR / "data" / "samples"
EVAL_CASES_PATH = Path(__file__).resolve().parent / "eval_cases.json"
FORBIDDEN_IMPORTS = {"openai", "anthropic", "httpx", "requests", "urllib", "aiohttp"}


def _find_official_btc_dataset() -> Path | None:
    candidates: list[Path] = []
    env_dir = os.environ.get("BTC_DATASET_DIR")
    if env_dir:
        candidates.append(Path(env_dir))
    candidates.append(ROOT_DIR / "dataset")
    candidates.append(
        Path(r"C:\Users\Administrator\Downloads\H4B S1_Round 2_Topic 2_dataset\ai-merchant-revenue-assurance")
    )
    for cand in candidates:
        if (cand / "data" / "revenue_assurance.sqlite").exists() and (
            cand / "practice_set" / "practice_t2_payouts.csv"
        ).exists():
            return cand
    return None


class TestForecastAndEvaluate(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "forecast_evaluate_test.db"
        seed_database(db_path=cls.db_path, reset=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def _repo(self, merchant_id: str) -> ScopedRepository:
        return ScopedRepository(TenantContext(merchant_id=merchant_id), db_path=self.db_path)

    def test_zero_float_and_zero_llm_in_forecast_and_evaluate(self) -> None:
        """Static AST check: 0% float, 0% banker's round(), 0% LLM/network imports."""
        for folder in ("forecast", "evaluate"):
            for py_file in (ROOT_DIR / folder).glob("*.py"):
                tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
                for node in ast.walk(tree):
                    if isinstance(node, ast.Constant) and isinstance(node.value, float):
                        self.fail(f"Float literal {node.value!r} forbidden in {py_file}")
                    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                        if node.func.id in ("float", "round"):
                            self.fail(f"Call to {node.func.id}() forbidden in {py_file}")
                    if isinstance(node, ast.Import):
                        for alias in node.names:
                            top = alias.name.split(".")[0]
                            self.assertNotIn(top, FORBIDDEN_IMPORTS, f"Forbidden import {top} in {py_file}")
                    if isinstance(node, ast.ImportFrom) and node.module:
                        top = node.module.split(".")[0]
                        self.assertNotIn(top, FORBIDDEN_IMPORTS, f"Forbidden import {top} in {py_file}")

    def test_vn_holidays_and_business_calendar(self) -> None:
        for required_holiday in (
            date(2026, 1, 1),
            date(2026, 4, 30),
            date(2026, 5, 1),
            date(2026, 9, 2),
        ):
            self.assertIn(required_holiday, VN_HOLIDAYS_2026)
            self.assertFalse(is_business_day(required_holiday))

        # Weekend checks
        self.assertFalse(is_business_day(date(2026, 12, 5)))  # Saturday
        self.assertFalse(is_business_day(date(2026, 12, 6)))  # Sunday
        self.assertTrue(is_business_day(date(2026, 12, 7)))   # Monday

        # Holiday jump: 2026-04-29 + 1 business day skips 04-30, 05-01, Sat 05-02, Sun 05-03 -> 05-04
        self.assertEqual(add_business_days_vn(date(2026, 4, 29), 1), date(2026, 5, 4))

        # BTC reconciliation-rules.md policy: only 2026-09-02 is National Day holiday;
        # 2026-09-03 MUST remain a working day (ORD-00047 on 02/09 + 7 BD = 14/09, ORD-00011 on 01/09 + 7 BD = 11/09)
        self.assertFalse(is_business_day(date(2026, 9, 2)))
        self.assertTrue(is_business_day(date(2026, 9, 3)))
        self.assertEqual(add_business_days_vn(date(2026, 9, 2), 7), date(2026, 9, 14))
        self.assertEqual(add_business_days_vn(date(2026, 9, 1), 7), date(2026, 9, 11))

        # Cut-off checks (ORD-02186: 18:45 > 17:00, exact second boundary)
        self.assertTrue(is_after_cutoff(datetime(2026, 12, 1, 18, 45), 17, 0))
        self.assertTrue(is_after_cutoff(datetime(2026, 12, 1, 17, 0, 1), 17, 0))
        self.assertFalse(is_after_cutoff(datetime(2026, 12, 1, 17, 0, 0), 17, 0))
        self.assertEqual(
            add_business_days_vn(date(2026, 12, 1), 1, after_cutoff=True),
            date(2026, 12, 3),
        )

    def test_decimal_round_half_up_and_strict_int_guards(self) -> None:
        # Exhaustive proof: integer round_bps_vnd == Decimal ROUND_HALF_UP for ALL 10,000 remainders (0..9999)
        ten_k = Decimal(10_000)
        for amt in range(10_000):
            expected_pos = int((Decimal(amt) / ten_k).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            self.assertEqual(round_bps_vnd(amt, 1), expected_pos, f"Mismatch at +{amt}")
            expected_neg = int((Decimal(-amt) / ten_k).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            self.assertEqual(round_bps_vnd(-amt, 1), expected_neg, f"Mismatch at -{amt}")

        # 10,500 * 150 / 10,000 = 157.5 -> ROUND_HALF_UP => 158
        self.assertEqual(round_bps_vnd(10_500, 150), 158)
        with self.assertRaises(TypeError):
            round_bps_vnd(10_500.0, 150)  # type: ignore[arg-type]
        with self.assertRaises(TypeError):
            round_bps_vnd(True, 150)  # type: ignore[arg-type]

        order = OrderRecord(
            order_id="ORD-TEST-ROUND",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.EWALLET,
            provider_name="MoMo-Mock",
            order_ref_external="EXT-ROUND",
            order_timestamp=datetime(2026, 11, 18, 10, 0),
            order_value_vnd=10_500,
            buyer_shipping_vnd=0,
            platform_subsidy_vnd=5_000,
        )
        rule = ContractRule(
            rule_id="RULE-TEST",
            rule_version="v1.0",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.EWALLET,
            provider_name="MoMo-Mock",
            fee_bps=150,
            fixed_fee_vnd=1_000,
            vat_on_fee_bps=1000,  # 10% on (158 + 1000 = 1158) -> 115.8 -> 116
            cutoff_hour=17,
            cutoff_minute=0,
            sla_business_days=1,
            grace_days=1,
            clause_ref="test clause",
            effective_from=date(2026, 8, 1),
        )
        graph = EvidenceGraph(
            merchant_id="MCH-TEST",
            order_id="ORD-TEST-ROUND",
            order=order,
            contract=rule,
        )
        fc = compute_forecast(graph)
        self.assertIs(type(fc.gross_vnd), int)
        self.assertIs(type(fc.expected_fees_vnd), int)
        self.assertIs(type(fc.expected_net_vnd), int)
        self.assertEqual(fc.gross_vnd, 15_500)
        self.assertEqual(fc.expected_fees_vnd, 1_274)  # 158 + 1000 + 116
        self.assertEqual(fc.expected_net_vnd, 14_226)
        self.assertEqual(fc.expected_payout_date, date(2026, 11, 19))
        self.assertEqual(fc.grace_until_date, date(2026, 11, 20))

    def test_five_hero_orders_match_expected_json(self) -> None:
        hero_cases = [
            ("MCH-018", "ORD-00047", 2_413_250),
            ("MCH-011", "ORD-00373", 1_890_000),
            ("MCH-018", "ORD-02186", 0),
            ("MCH-018", "ORD-00412", 182_400),
            ("MCH-018", "ORD-00509", 0),
        ]
        for merchant_id, order_id, expected_exposure in hero_cases:
            expected = json.loads((SAMPLES_DIR / order_id / "expected.json").read_text(encoding="utf-8"))
            repo = self._repo(merchant_id)
            graph = build_evidence_graph(repo, order_id)
            forecast = compute_forecast(graph)
            evaluation = evaluate_order(graph, forecast, as_of_date=SANDBOX_AS_OF_DATE)

            # Verify reconciler re-export + explicit None as_of_date compatibility (US-06 orchestrator)
            eval_via_reconciler = evaluate_order_from_reconciler(graph, forecast, None)
            self.assertEqual(eval_via_reconciler, evaluation)

            self.assertEqual(evaluation.exception_code.value, expected["exception_code"], order_id)
            self.assertEqual(evaluation.priority.value, expected["priority"], order_id)
            self.assertEqual(evaluation.expected_net_vnd, expected["expected_net_vnd"], order_id)
            self.assertEqual(evaluation.actual_received_vnd, expected["actual_received_vnd"], order_id)
            self.assertEqual(forecast.expected_payout_date.isoformat(), expected["expected_payout_date"], order_id)
            self.assertEqual(evaluation.overdue_days, expected["overdue_days"], order_id)
            self.assertEqual(evaluation.requires_two_approvers, expected["requires_two_approvers"], order_id)
            self.assertEqual(evaluation.open_exposure_vnd, expected_exposure, order_id)

        # Explicitly verify ORD-00047 exact COD math from spec
        g47 = build_evidence_graph(self._repo("MCH-018"), "ORD-00047")
        f47 = compute_forecast(g47)
        self.assertEqual(f47.gross_vnd, 2_485_000)
        self.assertEqual(f47.expected_fees_vnd, 71_750)
        self.assertEqual(f47.expected_net_vnd, 2_413_250)

    def test_maker_checker_threshold_and_short_payout_abstain(self) -> None:
        rule = ContractRule(
            rule_id="RULE-TEST-CARD",
            rule_version="v1.0",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.CARD,
            provider_name="CardGate-Legacy",
            fee_bps=0,
            cutoff_hour=17,
            cutoff_minute=0,
            sla_business_days=1,
            grace_days=1,
            clause_ref="card clause",
            effective_from=date(2026, 8, 1),
        )

        # Boundary: exactly 1,000,000 VND -> 1 approver; 1,000,001 VND -> 2 approvers
        for amount_vnd, expected_two in ((1_000_000, False), (1_000_001, True)):
            order = OrderRecord(
                order_id=f"ORD-BOUND-{amount_vnd}",
                merchant_id="MCH-TEST",
                channel=PaymentChannel.CARD,
                provider_name="CardGate-Legacy",
                order_ref_external=f"EXT-{amount_vnd}",
                order_timestamp=datetime(2026, 11, 10, 10, 0),
                order_value_vnd=amount_vnd,
            )
            graph = EvidenceGraph(
                merchant_id="MCH-TEST",
                order_id=order.order_id,
                order=order,
                contract=rule,
                payments=[
                    PaymentRecord(
                        payment_id=f"PAY-{amount_vnd}",
                        merchant_id="MCH-TEST",
                        order_id=order.order_id,
                        external_ref=order.order_ref_external,
                        channel=PaymentChannel.CARD,
                        provider_name="CardGate-Legacy",
                        captured_vnd=amount_vnd,
                        payment_timestamp=datetime(2026, 11, 10, 10, 0),
                    )
                ],
                settlements=[
                    SettlementRecord(
                        settlement_id=f"SET-{amount_vnd}",
                        batch_id="BATCH-BOUND",
                        merchant_id="MCH-TEST",
                        order_id=order.order_id,
                        external_ref=order.order_ref_external,
                        provider_name="CardGate-Legacy",
                        gross_vnd=amount_vnd,
                        fee_charged_vnd=0,
                        net_settled_vnd=amount_vnd,
                        settlement_date=date(2026, 11, 11),
                    )
                ],
            )
            fc = compute_forecast(graph)
            ev = evaluate_order(graph, fc, as_of_date=SANDBOX_AS_OF_DATE)
            self.assertEqual(ev.exception_code, ExceptionCode.SHORT_PAYOUT)
            self.assertEqual(ev.priority, Priority.P2)
            self.assertEqual(ev.open_exposure_vnd, amount_vnd)
            self.assertEqual(ev.requires_two_approvers, expected_two)

        # Missing contract -> ABSTAIN_MISSING_EVIDENCE
        missing_order = OrderRecord(
            order_id="ORD-NO-CTR",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.CARD,
            provider_name="CardGate-Legacy",
            order_ref_external="EXT-NO-CTR",
            order_timestamp=datetime(2026, 11, 10, 10, 0),
            order_value_vnd=500_000,
        )
        missing_graph = EvidenceGraph(
            merchant_id="MCH-TEST",
            order_id="ORD-NO-CTR",
            order=missing_order,
            contract=None,
        )
        fc_missing = compute_forecast(missing_graph)
        ev_missing = evaluate_order(missing_graph, fc_missing, as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(ev_missing.exception_code, ExceptionCode.ABSTAIN_MISSING_EVIDENCE)
        self.assertEqual(compute_actual_received_vnd(missing_graph), 0)
        self.assertEqual(compute_gap_vnd(0, 500_000), -500_000)
        self.assertEqual(compute_overdue_days(date(2026, 12, 2), date(2026, 11, 11)), 21)

    def test_adversarial_edge_cases_fuzzy_dedup_unsigned_pod_and_chargeback(self) -> None:
        # 1. Fuzzy bank collision deduplication on real ORD-00727 (MCH-013) in seeded DB
        repo_13 = self._repo("MCH-013")
        g727 = build_evidence_graph(repo_13, "ORD-00727")
        f727 = compute_forecast(g727)
        e727 = evaluate_order(g727, f727, as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(e727.actual_received_vnd, f727.expected_net_vnd)
        self.assertEqual(e727.gap_vnd, 0)
        self.assertEqual(e727.exception_code, ExceptionCode.NO_ACTION_WAIT)

        # 2. Unsigned COD POD past grace -> ABSTAIN_MISSING_EVIDENCE (not false COD_NOT_REMITTED/SHORT_PAYOUT)
        cod_rule = ContractRule(
            rule_id="RULE-COD-TEST",
            rule_version="v1.0",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.COD,
            provider_name="GHN-Mock",
            fee_bps=150,
            cutoff_hour=17,
            cutoff_minute=0,
            sla_business_days=7,
            grace_days=1,
            clause_ref="cod clause",
            effective_from=date(2026, 8, 1),
        )
        cod_order = OrderRecord(
            order_id="ORD-NOPOD",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.COD,
            provider_name="GHN-Mock",
            order_ref_external="EXT-NOPOD",
            order_timestamp=datetime(2026, 10, 1, 10, 0),
            order_value_vnd=1_000_000,
            buyer_shipping_vnd=30_000,
        )
        cod_graph = EvidenceGraph(
            merchant_id="MCH-TEST",
            order_id="ORD-NOPOD",
            order=cod_order,
            contract=cod_rule,
            carrier_cod=CarrierCODRecord(
                cod_id="COD-NOPOD",
                waybill_id="WB-NOPOD",
                merchant_id="MCH-TEST",
                order_id="ORD-NOPOD",
                external_ref="EXT-NOPOD",
                carrier_name="GHN-Mock",
                cod_amount_vnd=1_030_000,
                carrier_fee_vnd=15_000,
                shipping_cost_vnd=30_000,
                pod_signed=False,
                remitted_vnd=0,
            ),
        )
        fc_nopod = compute_forecast(cod_graph)
        ev_nopod = evaluate_order(cod_graph, fc_nopod, as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(ev_nopod.exception_code, ExceptionCode.ABSTAIN_MISSING_EVIDENCE)
        self.assertEqual(ev_nopod.open_exposure_vnd, 0)

        # 3. Negative bank debit (chargeback/reversal) even within grace -> SHORT_PAYOUT (never NO_ACTION_WAIT)
        card_rule = ContractRule(
            rule_id="RULE-CARD-TEST",
            rule_version="v1.0",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.CARD,
            provider_name="CardGate-Legacy",
            fee_bps=0,
            cutoff_hour=17,
            cutoff_minute=0,
            sla_business_days=1,
            grace_days=1,
            clause_ref="card clause",
            effective_from=date(2026, 8, 1),
        )
        cb_order = OrderRecord(
            order_id="ORD-CB",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.CARD,
            provider_name="CardGate-Legacy",
            order_ref_external="EXT-CB",
            order_timestamp=datetime(2026, 12, 1, 10, 0),
            order_value_vnd=500_000,
        )
        cb_graph = EvidenceGraph(
            merchant_id="MCH-TEST",
            order_id="ORD-CB",
            order=cb_order,
            contract=card_rule,
            payments=[
                PaymentRecord(
                    payment_id="PAY-CB",
                    merchant_id="MCH-TEST",
                    order_id="ORD-CB",
                    external_ref="EXT-CB",
                    channel=PaymentChannel.CARD,
                    provider_name="CardGate-Legacy",
                    captured_vnd=500_000,
                    payment_timestamp=datetime(2026, 12, 1, 10, 0),
                )
            ],
            bank_txns=[
                BankTxnRecord(
                    bank_txn_id="BNK-CB",
                    merchant_id="MCH-TEST",
                    txn_date=date(2026, 12, 2),
                    amount_vnd=-500_000,
                    memo="CHARGEBACK ORD-CB",
                    counterparty="CardGate-Legacy",
                    account_masked="VPB-****1001",
                )
            ],
        )
        fc_cb = compute_forecast(cb_graph)
        ev_cb = evaluate_order(cb_graph, fc_cb, as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(ev_cb.exception_code, ExceptionCode.SHORT_PAYOUT)
        self.assertEqual(ev_cb.open_exposure_vnd, 1_000_000)

        # 4. Zero-value promo order -> clean NO_ACTION_WAIT with 0 exposure
        zero_order = OrderRecord(
            order_id="ORD-ZERO",
            merchant_id="MCH-TEST",
            channel=PaymentChannel.VIETQR,
            provider_name="VietQR-Mock",
            order_ref_external="EXT-ZERO",
            order_timestamp=datetime(2026, 12, 1, 10, 0),
            order_value_vnd=0,
        )
        zero_graph = EvidenceGraph(
            merchant_id="MCH-TEST",
            order_id="ORD-ZERO",
            order=zero_order,
            contract=card_rule,
        )
        fc_zero = compute_forecast(zero_graph)
        ev_zero = evaluate_order(zero_graph, fc_zero, as_of_date=SANDBOX_AS_OF_DATE)
        self.assertEqual(fc_zero.expected_net_vnd, 0)
        self.assertEqual(ev_zero.exception_code, ExceptionCode.NO_ACTION_WAIT)
        self.assertEqual(ev_zero.open_exposure_vnd, 0)

    def test_fifty_practice_orders_and_nfr_performance(self) -> None:
        if EVAL_CASES_PATH.exists():
            raw_cases = json.loads(EVAL_CASES_PATH.read_text(encoding="utf-8"))
            cases = raw_cases["cases"] if isinstance(raw_cases, dict) and "cases" in raw_cases else raw_cases
            self.assertGreaterEqual(len(cases), 50)
            for case in cases[:50]:
                repo = self._repo(case["merchant_id"])
                graph = build_evidence_graph(repo, case["order_id"])
                forecast = compute_forecast(graph)
                evaluation = evaluate_order(graph, forecast, as_of_date=SANDBOX_AS_OF_DATE)
                if "expected_net_vnd" in case:
                    self.assertEqual(evaluation.expected_net_vnd, case["expected_net_vnd"], case["order_id"])
                if "expected_payout_date" in case:
                    self.assertEqual(
                        forecast.expected_payout_date.isoformat(),
                        case["expected_payout_date"],
                        case["order_id"],
                    )
                if "exception_code" in case:
                    self.assertEqual(evaluation.exception_code.value, case["exception_code"], case["order_id"])
            return

        # Verify 120 seeded orders (MCH-018 + MCH-011) well within NFR-01 SLA
        t0 = time.perf_counter()
        checked = 0
        for mid in ("MCH-018", "MCH-011"):
            repo = self._repo(mid)
            for order in repo.list_orders():
                graph = build_evidence_graph(repo, order.order_id)
                forecast = compute_forecast(graph)
                evaluation = evaluate_order(graph, forecast, as_of_date=SANDBOX_AS_OF_DATE)
                self.assertIs(type(forecast.expected_net_vnd), int)
                self.assertIs(type(evaluation.open_exposure_vnd), int)
                if graph.contract and graph.contract.sla_business_days > 0:
                    self.assertTrue(is_business_day(forecast.expected_payout_date), order.order_id)
                self.assertGreaterEqual(forecast.grace_until_date, forecast.expected_payout_date)
                checked += 1
        elapsed = time.perf_counter() - t0
        self.assertEqual(checked, 120)
        self.assertLess(elapsed, 5.0, f"120-order scan too slow: {elapsed:.2f}s")

    def test_official_btc_practice_set_50_of_50_and_3_demo_orders(self) -> None:
        btc_dir = _find_official_btc_dataset()
        if btc_dir is None:
            self.skipTest("Official BTC dataset (US-13) not present in this checkout")

        summary = evaluate_btc_practice_set(btc_dir)
        self.assertEqual(summary["total"], 50)
        self.assertEqual(summary["matched"], 50, f"Mismatches: {summary['mismatches']}")

        # Verify the 3 mandatory BTC demo orders directly against official SQLite
        conn = sqlite3.connect(btc_dir / "data" / "revenue_assurance.sqlite")
        conn.row_factory = sqlite3.Row
        try:
            expected_demos = {
                "ORD-00047": (418_460, date(2026, 9, 14)),
                "ORD-00373": (922_807, date(2026, 9, 15)),
                "ORD-02186": (120_990, date(2026, 12, 2)),
            }
            for oid, (exp_net, exp_date) in expected_demos.items():
                order = dict(conn.execute("SELECT * FROM sales_orders WHERE order_id=?", (oid,)).fetchone())
                pays = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT * FROM payments WHERE order_id=? OR provider_order_ref=?",
                        (oid, (order.get("channel_order_ref") or "").strip()),
                    )
                ]
                ctrs = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT * FROM merchant_provider_contracts WHERE merchant_id=?",
                        (order["merchant_id"],),
                    )
                ]
                got_net, got_date = compute_btc_order_payout(order, pays, ctrs)
                self.assertEqual((got_net, got_date), (exp_net, exp_date), oid)
        finally:
            conn.close()
