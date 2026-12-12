"""Layer 05 Channel Adapters: sandbox mocks with latency/failure simulation + CSV/Excel upload (US-02)."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
import random
import re
import sqlite3
import time
from typing import Any, Optional, Protocol

from openpyxl import load_workbook

from data.database import get_connection
from data.schemas import OrderRecord, PaymentChannel


class AdapterUnavailableError(RuntimeError):
    """Raised when a simulated upstream partner adapter fails or times out."""


@dataclass
class SimulationConfig:
    """Configurable latency and failure injection for sandbox testing."""

    latency_ms: int = 0
    failure_rate: float = 0.0
    rng_seed: Optional[int] = None


class ChannelAdapter(Protocol):
    source_name: str

    def fetch_records(self, merchant_id: str) -> list[dict[str, Any]]:
        ...


class _BaseMockAdapter:
    """Base SQLite-backed mock adapter sharing identical interface with future live APIs."""

    source_name: str = "base"
    table_name: str = ""

    def __init__(
        self,
        db_path: Optional[Path | str] = None,
        sim: Optional[SimulationConfig] = None,
    ) -> None:
        self.db_path = db_path
        self.sim = sim or SimulationConfig()
        self._rng = random.Random(self.sim.rng_seed)

    def _simulate_network(self) -> None:
        if self.sim.latency_ms > 0:
            time.sleep(self.sim.latency_ms / 1000.0)
        if self.sim.failure_rate > 0.0 and self._rng.random() < self.sim.failure_rate:
            raise AdapterUnavailableError(
                f"Simulated upstream failure on adapter '{self.source_name}'."
            )

    def fetch_records(self, merchant_id: str) -> list[dict[str, Any]]:
        self._simulate_network()
        conn: sqlite3.Connection = get_connection(self.db_path)
        try:
            rows = conn.execute(
                f"SELECT * FROM {self.table_name} WHERE merchant_id = ?",
                (merchant_id,),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


class MockPOSAdapter(_BaseMockAdapter):
    source_name = "pos_sales_sw"
    table_name = "orders"


class MockMarketplaceAdapter(_BaseMockAdapter):
    source_name = "marketplace_settlements"
    table_name = "settlements"


class MockCarrierCODAdapter(_BaseMockAdapter):
    source_name = "carrier_cod"
    table_name = "carrier_cod"


class MockBankGLAdapter(_BaseMockAdapter):
    source_name = "bank_and_gl"
    table_name = "bank_txns"

    def fetch_gl_entries(self, merchant_id: str) -> list[dict[str, Any]]:
        self._simulate_network()
        conn = get_connection(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM gl_entries WHERE merchant_id = ?",
                (merchant_id,),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


# Flexible header normalization for household merchant CSV/Excel uploads
_HEADER_ALIASES: dict[str, str] = {
    "order_id": "order_id",
    "ma_don": "order_id",
    "mã_đơn": "order_id",
    "channel": "channel",
    "kenh": "channel",
    "kênh": "channel",
    "provider": "provider_name",
    "provider_name": "provider_name",
    "nha_cung_cap": "provider_name",
    "doi_tac": "provider_name",
    "external_ref": "order_ref_external",
    "order_ref_external": "order_ref_external",
    "ma_tham_chieu": "order_ref_external",
    "order_timestamp": "order_timestamp",
    "ngay_don": "order_timestamp",
    "ngày_đơn": "order_timestamp",
    "ngay": "order_timestamp",
    "ngày": "order_timestamp",
    "date": "order_timestamp",
    "order_value_vnd": "order_value_vnd",
    "so_tien": "order_value_vnd",
    "số_tiền": "order_value_vnd",
    "gia_tri": "order_value_vnd",
    "giá_trị": "order_value_vnd",
    "amount": "order_value_vnd",
    "buyer_shipping_vnd": "buyer_shipping_vnd",
    "phi_ship": "buyer_shipping_vnd",
    "phí_ship": "buyer_shipping_vnd",
}

_CHANNEL_ALIASES: dict[str, PaymentChannel] = {
    "cash": PaymentChannel.CASH,
    "tien_mat": PaymentChannel.CASH,
    "tiền mặt": PaymentChannel.CASH,
    "vietqr": PaymentChannel.VIETQR,
    "qr": PaymentChannel.VIETQR,
    "merchantqr": PaymentChannel.VIETQR,
    "card": PaymentChannel.CARD,
    "pos": PaymentChannel.CARD,
    "the": PaymentChannel.CARD,
    "thẻ": PaymentChannel.CARD,
    "ewallet": PaymentChannel.EWALLET,
    "e-wallet": PaymentChannel.EWALLET,
    "vi": PaymentChannel.EWALLET,
    "cod": PaymentChannel.COD,
    "marketplace": PaymentChannel.MARKETPLACE,
    "san": PaymentChannel.MARKETPLACE,
    "shopee": PaymentChannel.MARKETPLACE,
    "tiktok": PaymentChannel.MARKETPLACE,
}


def _parse_int_vnd(value: Any) -> int:
    if value is None or value == "":
        return 0
    if isinstance(value, bool):
        raise ValueError("Boolean is not a valid VND integer amount.")
    if isinstance(value, int):
        return value
    cleaned = str(value).strip().replace(",", "").replace(".", "").replace("VND", "").replace("đ", "").strip()
    return int(cleaned)


def _parse_timestamp(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value
    text = str(value).strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d", "%d/%m/%Y %H:%M", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return datetime.fromisoformat(text)


class FileUploadAdapter:
    """Ingests merchant CSV or Excel (.xlsx) exports into canonical OrderRecord objects."""

    def parse_file(self, file_path: Path | str, merchant_id: str) -> list[OrderRecord]:
        path = Path(file_path)
        suffix = path.suffix.lower()
        if suffix == ".csv":
            raw_rows = self._read_csv(path)
        elif suffix in (".xlsx", ".xlsm"):
            raw_rows = self._read_xlsx(path)
        else:
            raise ValueError(f"Unsupported upload format: {suffix} (expected .csv or .xlsx)")
        return [self._normalize_order_row(row, merchant_id) for row in raw_rows if any(row.values())]

    @staticmethod
    def _read_csv(path: Path) -> list[dict[str, Any]]:
        with path.open("r", encoding="utf-8-sig", newline="") as fh:
            return list(csv.DictReader(fh))

    @staticmethod
    def _read_xlsx(path: Path) -> list[dict[str, Any]]:
        wb = load_workbook(filename=str(path), read_only=True, data_only=True)
        try:
            ws = wb.active
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                return []
            headers = [str(h).strip() if h is not None else "" for h in rows[0]]
            result: list[dict[str, Any]] = []
            for data_row in rows[1:]:
                result.append(dict(zip(headers, data_row)))
            return result
        finally:
            wb.close()

    @staticmethod
    def _normalize_order_row(raw: dict[str, Any], merchant_id: str) -> OrderRecord:
        mapped: dict[str, Any] = {}
        for k, v in raw.items():
            if not k:
                continue
            norm_k = re.sub(r"[\s\-]+", "_", str(k).strip().lower())
            key = _HEADER_ALIASES.get(norm_k)
            if key:
                mapped[key] = v

        raw_channel = str(mapped.get("channel", "cod")).strip().lower()
        channel = _CHANNEL_ALIASES.get(raw_channel, PaymentChannel.COD)
        order_id = str(mapped["order_id"]).strip()
        return OrderRecord(
            order_id=order_id,
            merchant_id=merchant_id,
            channel=channel,
            provider_name=str(mapped.get("provider_name") or channel.value.upper()).strip(),
            order_ref_external=str(mapped.get("order_ref_external") or f"EXT-{order_id}").strip(),
            order_timestamp=_parse_timestamp(mapped["order_timestamp"]),
            order_value_vnd=_parse_int_vnd(mapped["order_value_vnd"]),
            buyer_shipping_vnd=_parse_int_vnd(mapped.get("buyer_shipping_vnd", 0)),
        )
