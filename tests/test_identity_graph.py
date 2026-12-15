"""Identity Graph linking tests for broken/conflicting references across channels (US-03)."""

from pathlib import Path
import tempfile
import unittest

from analyze.identity_graph import build_evidence_graph, normalize_reference
from analyze.tenant_guard import ScopedRepository, TenantContext
from data.seed import seed_database


class TestIdentityGraph(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "graph_test.db"
        seed_database(db_path=cls.db_path, reset=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def test_normalize_reference(self) -> None:
        self.assertEqual(normalize_reference("ORD-00047"), "ORD00047")
        self.assertEqual(normalize_reference("  so-2026/0910-047 "), "SO20260910047")

    def test_hero_ord_00047_links_broken_cod_fk_and_gl(self) -> None:
        repo = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        g = build_evidence_graph(repo, "ORD-00047")
        self.assertTrue(g.pii_masked)
        self.assertIsNotNone(g.carrier_cod)
        assert g.carrier_cod is not None
        self.assertIsNone(g.carrier_cod.order_id)  # Proves direct FK was broken in source data
        self.assertEqual(g.carrier_cod.waybill_id, "GHN-8801-2291")
        self.assertEqual(g.carrier_cod.remitted_vnd, 0)
        self.assertEqual(len(g.bank_txns), 0)
        self.assertEqual(len(g.gl_entries), 1)
        self.assertIn("ST-2026-1202-GHN", g.source_record_ids)

    def test_hero_ord_00373_links_conflicting_bank_memo(self) -> None:
        repo = ScopedRepository(TenantContext(merchant_id="MCH-011"), db_path=self.db_path)
        g = build_evidence_graph(repo, "ORD-00373")
        self.assertEqual(len(g.payments), 1)
        self.assertEqual(g.payments[0].refund_status, "FAILED")
        self.assertEqual(len(g.bank_txns), 1)
        self.assertEqual(g.bank_txns[0].amount_vnd, 1_890_000)

    def test_hero_ord_00509_links_fuzzy_vietnamese_bank_memo(self) -> None:
        repo = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        g = build_evidence_graph(repo, "ORD-00509")
        self.assertEqual(len(g.bank_txns), 1)
        self.assertEqual(g.bank_txns[0].amount_vnd, 63_296)
        self.assertEqual(len(g.gl_entries), 1)
        self.assertEqual(g.gl_entries[0].receivable_open_vnd, 64_000)

    def test_hero_ord_00412_and_ord_02186_linked_cleanly(self) -> None:
        repo = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        g412 = build_evidence_graph(repo, "ORD-00412")
        self.assertEqual(g412.payments[0].card_rail, "international")
        self.assertEqual(g412.settlements[0].fee_charged_vnd, 235_600)
        self.assertEqual(len(g412.bank_txns), 1)

        g2186 = build_evidence_graph(repo, "ORD-02186")
        self.assertEqual(len(g2186.payments), 1)
        self.assertEqual(len(g2186.settlements), 0)
        self.assertEqual(len(g2186.bank_txns), 0)

    def test_high_match_rate_across_merchant_orders(self) -> None:
        repo = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        orders = repo.list_orders(limit=60)
        linked = 0
        for o in orders:
            g = build_evidence_graph(repo, o.order_id)
            if len(g.edges) >= 1:
                linked += 1
        match_rate = linked / len(orders)
        self.assertGreaterEqual(match_rate, 0.95)


if __name__ == "__main__":
    unittest.main()
