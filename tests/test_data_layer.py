"""Database, adapter, seed, and append-only audit tests (US-02)."""

import csv
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from openpyxl import Workbook

from data.adapters import (
    AdapterUnavailableError,
    FileUploadAdapter,
    MockCarrierCODAdapter,
    MockPOSAdapter,
    SimulationConfig,
)
from data.database import get_connection
from data.seed import seed_database


class TestDataLayer(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self.db_path = self.tmp_dir / "test_app.db"
        self.samples_dir = self.tmp_dir / "samples"
        self.counts = seed_database(
            db_path=self.db_path,
            reset=True,
            export_samples_dir=self.samples_dir,
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_exact_sandbox_scale_and_hero_orders(self) -> None:
        self.assertEqual(self.counts["merchants"], 40)
        self.assertEqual(self.counts["orders"], 2400)

        conn = get_connection(self.db_path)
        try:
            hero_ids = ["ORD-00047", "ORD-00373", "ORD-02186", "ORD-00412", "ORD-00509"]
            rows = conn.execute(
                f"SELECT order_id, merchant_id, order_value_vnd FROM orders WHERE order_id IN ({','.join('?' for _ in hero_ids)})",
                hero_ids,
            ).fetchall()
            found = {r["order_id"]: (r["merchant_id"], r["order_value_vnd"]) for r in rows}
            self.assertEqual(found["ORD-00047"], ("MCH-018", 2_450_000))
            self.assertEqual(found["ORD-00373"], ("MCH-011", 1_890_000))
            self.assertEqual(found["ORD-02186"], ("MCH-018", 920_000))
            self.assertEqual(found["ORD-00412"], ("MCH-018", 7_600_000))
            self.assertEqual(found["ORD-00509"], ("MCH-018", 64_000))
        finally:
            conn.close()

    def test_exported_samples_exist_and_have_no_raw_pii(self) -> None:
        for oid in ["ORD-00047", "ORD-00373", "ORD-02186", "ORD-00412", "ORD-00509"]:
            inp = json.loads((self.samples_dir / oid / "input.json").read_text(encoding="utf-8"))
            exp = json.loads((self.samples_dir / oid / "expected.json").read_text(encoding="utf-8"))
            self.assertEqual(inp["order_id"], oid)
            self.assertEqual(exp["order_id"], oid)
            self.assertIn("***", inp["buyer_name_masked"])
            self.assertIn("******", inp["buyer_phone_masked"])
            self.assertNotIn("buyer_address", inp)
            self.assertNotIn("buyer_account", inp)

    def test_audit_log_is_strictly_append_only(self) -> None:
        conn = get_connection(self.db_path)
        try:
            conn.execute(
                "INSERT INTO audit_log VALUES (?,?,?,?,?,?,?,?,?)",
                ("EVT-1", "MCH-018", "ORD-00047", "Trần Minh Anh", "APPROVE", "v1.0", '["ORD-00047"]', "{}", "2026-12-02T10:00:00"),
            )
            conn.commit()
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("UPDATE audit_log SET action = 'TAMPERED' WHERE event_id = 'EVT-1'")
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("DELETE FROM audit_log WHERE event_id = 'EVT-1'")
        finally:
            conn.close()

    def test_mock_adapters_fetch_and_inject_failures(self) -> None:
        pos = MockPOSAdapter(db_path=self.db_path)
        m18_orders = pos.fetch_records("MCH-018")
        self.assertEqual(len(m18_orders), 60)

        failing_cod = MockCarrierCODAdapter(
            db_path=self.db_path,
            sim=SimulationConfig(failure_rate=1.0, rng_seed=1),
        )
        with self.assertRaises(AdapterUnavailableError):
            failing_cod.fetch_records("MCH-018")

    def test_csv_and_excel_upload_adapter(self) -> None:
        adapter = FileUploadAdapter()
        csv_file = self.tmp_dir / "orders.csv"
        with csv_file.open("w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["Ma don", "Kenh", "So tien", "Ngay"])
            w.writerow(["ORD-CSV-1", "VietQR", "1,250,000", "2026-12-01 10:30"])
        csv_orders = adapter.parse_file(csv_file, merchant_id="MCH-018")
        self.assertEqual(len(csv_orders), 1)
        self.assertEqual(csv_orders[0].order_value_vnd, 1_250_000)

        xlsx_file = self.tmp_dir / "orders.xlsx"
        wb = Workbook()
        ws = wb.active
        ws.append(["Order ID", "Channel", "Amount", "Date"])
        ws.append(["ORD-XLS-1", "COD", 2450000, "2026-12-01 14:00"])
        wb.save(str(xlsx_file))
        xlsx_orders = adapter.parse_file(xlsx_file, merchant_id="MCH-018")
        self.assertEqual(len(xlsx_orders), 1)
        self.assertEqual(xlsx_orders[0].order_id, "ORD-XLS-1")
        self.assertEqual(xlsx_orders[0].order_value_vnd, 2_450_000)


if __name__ == "__main__":
    unittest.main()
