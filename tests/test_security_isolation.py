"""Security & compliance gate tests: 0 cross-merchant leaks, 0 raw PII leaks (US-03)."""

import json
from pathlib import Path
import tempfile
import unittest

from analyze.identity_graph import build_evidence_graph
from analyze.pii_masker import (
    assert_no_raw_pii,
    mask_account,
    mask_address,
    mask_name,
    mask_phone,
    sanitize_payload,
    scrub_free_text,
)
from analyze.tenant_guard import ScopedRepository, TenantContext, TenantIsolationError
from data.database import get_connection
from data.seed import seed_database


class TestSecurityAndTenantIsolation(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmp.name) / "sec_test.db"
        seed_database(db_path=cls.db_path, reset=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def test_cross_merchant_order_probe_raises_tenant_isolation_error(self) -> None:
        repo_m18 = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        repo_m11 = ScopedRepository(TenantContext(merchant_id="MCH-011"), db_path=self.db_path)

        # MCH-018 cannot read ORD-00373 (belongs to MCH-011)
        with self.assertRaises(TenantIsolationError):
            repo_m18.get_order("ORD-00373")
        with self.assertRaises(TenantIsolationError):
            build_evidence_graph(repo_m18, "ORD-00373")

        # MCH-011 cannot read ORD-00047 (belongs to MCH-018)
        with self.assertRaises(TenantIsolationError):
            repo_m11.get_order("ORD-00047")
        with self.assertRaises(TenantIsolationError):
            build_evidence_graph(repo_m11, "ORD-00047")

    def test_zero_cross_merchant_leaks_across_100_probes(self) -> None:
        conn = get_connection(self.db_path)
        try:
            other_orders = conn.execute(
                "SELECT order_id FROM orders WHERE merchant_id != 'MCH-018' LIMIT 100"
            ).fetchall()
        finally:
            conn.close()

        repo_m18 = ScopedRepository(TenantContext(merchant_id="MCH-018"), db_path=self.db_path)
        leaks = 0
        for row in other_orders:
            try:
                repo_m18.get_order(row["order_id"])
                leaks += 1
            except TenantIsolationError:
                pass
        self.assertEqual(leaks, 0)

    def test_zero_raw_pii_in_evidence_graphs_across_100_orders(self) -> None:
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT order_id, merchant_id, buyer_name, buyer_phone, buyer_address, buyer_account "
                "FROM orders WHERE merchant_id IN ('MCH-018', 'MCH-011') LIMIT 100"
            ).fetchall()
        finally:
            conn.close()

        self.assertGreaterEqual(len(rows), 100)
        for row in rows:
            repo = ScopedRepository(TenantContext(merchant_id=row["merchant_id"]), db_path=self.db_path)
            graph = build_evidence_graph(repo, row["order_id"])
            serialized = json.dumps(graph.model_dump(mode="json"), ensure_ascii=False)
            assert_no_raw_pii(
                serialized,
                [row["buyer_name"], row["buyer_phone"], row["buyer_address"], row["buyer_account"]],
            )

    def test_pii_masking_helpers_and_free_text_scrubbing(self) -> None:
        self.assertEqual(mask_name("Nguyễn Văn Anh"), "Nguyễn V. ***")
        self.assertEqual(mask_phone("0912345678"), "09******78")
        self.assertEqual(mask_account("9704221234567890"), "************7890")
        self.assertTrue(mask_address("123 Nguyễn Trãi, Hà Nội").startswith("[MASKED_ADDRESS:"))

        scrubbed = scrub_free_text("CK 0912345678 STK 9704221234567890 don ORD-00047")
        self.assertNotIn("0912345678", scrubbed)
        self.assertNotIn("9704221234567890", scrubbed)
        self.assertIn("ORD-00047", scrubbed)

        payload = sanitize_payload({"buyer_name": "Lê Thị Lan", "note": "Gọi 0987654321"})
        self.assertEqual(payload["buyer_name"], "Lê T. ***")
        self.assertNotIn("0987654321", payload["note"])


if __name__ == "__main__":
    unittest.main()
