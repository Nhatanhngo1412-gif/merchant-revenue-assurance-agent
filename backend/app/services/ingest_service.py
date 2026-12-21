"""Pure-Python CSV & XLSX batch upload ingestion and live integer-VND reconciliation service.

Uses Python standard library `csv`, `zipfile`, and `xml.etree.ElementTree` (0 native C-extensions)
so `.csv` and `.xlsx` uploads work identically in Cloudflare Python Workers, Docker, and Windows.
"""

from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
import re
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import UTC, date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any
from uuid import uuid4
from xml.etree import ElementTree as ET

from app.config.settings import get_settings
from app.core.exceptions import DomainValidationError, ResourceNotFoundError, RolePermissionError
from app.models.base import ActorContext
from app.services.base_service import BaseService
from app.services.contract_math import (
    add_business_days_vn,
    as_int_vnd,
    btc_base_date,
    mask_name,
    mask_phone,
    round_bps_vnd,
)
from app.services.dataset_compiler import (
    OfficialDatasetCompiler,
    get_compiled_dataset,
    persist_compiled_bundle,
)
from app.services.workspace_service import WorkspaceService

_HEADER_ALIASES: dict[str, str] = {
    "order_id": "order_id",
    "ma_don": "order_id",
    "mã_đơn": "order_id",
    "channel": "channel",
    "kenh": "channel",
    "kênh": "channel",
    "provider": "provider_code",
    "provider_code": "provider_code",
    "provider_name": "provider_code",
    "doi_tac": "provider_code",
    "đối_tác": "provider_code",
    "external_ref": "channel_order_ref",
    "order_ref_external": "channel_order_ref",
    "channel_order_ref": "channel_order_ref",
    "ma_tham_chieu": "channel_order_ref",
    "order_timestamp": "order_time",
    "order_time": "order_time",
    "ngay_don": "order_time",
    "ngày_đơn": "order_time",
    "date": "order_time",
    "order_value_vnd": "customer_payable_vnd",
    "customer_payable_vnd": "customer_payable_vnd",
    "so_tien": "customer_payable_vnd",
    "số_tiền": "customer_payable_vnd",
    "amount": "customer_payable_vnd",
    "actual_received_vnd": "actual_received_vnd",
    "thuc_nhan": "actual_received_vnd",
    "thực_nhận": "actual_received_vnd",
    "buyer_shipping_vnd": "shipping_customer_vnd",
    "phi_ship": "shipping_customer_vnd",
}

_CHANNEL_MAP: dict[str, tuple[str, str, str, int, int, int]] = {
    # key -> (channel_code, method_code, channel_group, fee_bps, fixed_fee_vnd, sla_days)
    "cod": ("WEB", "COD", "cod", 150, 11000, 5),
    "vietqr": ("POS", "VIETQR", "vietqr_transfer", 0, 0, 1),
    "qr": ("POS", "VIETQR", "vietqr_transfer", 0, 0, 1),
    "card": ("POS", "CARD", "card", 160, 0, 2),
    "pos": ("POS", "CARD", "card", 160, 0, 2),
    "ewallet": ("WEB", "EWALLET", "ewallet", 150, 0, 2),
    "marketplace": ("SHOPEE", "ESCROW", "marketplace", 450, 0, 3),
    "shopee": ("SHOPEE", "ESCROW", "marketplace", 450, 0, 3),
    "cash": ("POS", "CASH", "cash", 0, 0, 0),
}

_CHANNEL_GROUP_VI: dict[str, str] = {
    "cash": "Tiền mặt tại quầy",
    "vietqr_transfer": "VietQR & Chuyển khoản",
    "card": "Thẻ (POS & Web)",
    "ewallet": "Ví điện tử & QR cổng",
    "cod": "COD (Giao vận)",
    "marketplace": "Sàn TMĐT & Giao đồ ăn",
}

_BTC_CSV_TO_TABLE: dict[str, str] = {
    "merchants.csv": "merchants",
    "sales_orders.csv": "sales_orders",
    "order_lines.csv": "order_lines",
    "payments.csv": "payments",
    "refunds.csv": "refunds",
    "cod_shipments.csv": "cod_shipments",
    "settlements.csv": "settlements",
    "settlement_lines.csv": "settlement_lines",
    "bank_accounts.csv": "bank_accounts",
    "bank_statement.csv": "bank_statement",
    "ar_subledger.csv": "ar_subledger",
    "gl_journal.csv": "gl_journal",
    "cash_drawer_daily.csv": "cash_drawer_daily",
    "ops_tickets.csv": "ops_tickets",
    "merchant_provider_contracts.csv": "merchant_provider_contracts",
    "root_causes.csv": "root_causes",
    "sla_policies.csv": "sla_policies",
    "chart_of_accounts.csv": "chart_of_accounts",
}


@lru_cache(maxsize=4)
def _load_reference_contracts(dataset_dir_str: str) -> list[dict[str, str]]:
    csv_path = Path(dataset_dir_str) / "reference" / "merchant_provider_contracts.csv"
    if not csv_path.is_file():
        return []
    with csv_path.open(encoding="utf-8-sig") as fh:
        return list(csv.DictReader(fh))


def _lookup_real_contract(
    merchant_id: str,
    provider_code: str,
    method_code: str,
    tx_date_iso: str,
) -> dict[str, Any] | None:
    """Resolve active contract fee/SLA from reference/merchant_provider_contracts.csv."""
    contracts = _load_reference_contracts(str(get_settings().resolved_dataset_dir()))
    prov_upper = provider_code.strip().upper()
    method_aliases = {method_code.upper()}
    if method_code.upper() == "EWALLET":
        method_aliases.add("QR_GATEWAY")
    matches: list[dict[str, str]] = []
    for row in contracts:
        if row.get("merchant_id") != merchant_id:
            continue
        if (row.get("provider_code") or "").strip().upper() != prov_upper:
            continue
        if (row.get("method_code") or "").strip().upper() not in method_aliases:
            continue
        eff_from = (row.get("effective_from") or "0000-01-01").strip()
        eff_to = (row.get("effective_to") or "9999-12-31").strip()
        if eff_from <= tx_date_iso <= eff_to:
            matches.append(row)
    if not matches:
        return None
    dom = [m for m in matches if "DOM" in (m.get("rail_code") or "").upper()]
    chosen = dom[0] if dom else matches[0]
    return {
        "contract_id": chosen["contract_id"],
        "percent_bps": int(chosen.get("percent_bps") or 0),
        "fixed_fee_vnd": int(chosen.get("fixed_fee_vnd") or 0),
        "sla_days": int(chosen.get("payout_sla_business_days") or 0),
        "cutoff_hour": int(chosen.get("cutoff_hour") or 17),
    }


def _parse_xlsx_bytes(raw_bytes: bytes) -> list[dict[str, Any]]:
    """Zero-dependency pure-Python .xlsx worksheet reader using stdlib zipfile + ElementTree."""
    ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            shared_strings: list[str] = []
            if "xl/sharedStrings.xml" in zf.namelist():
                ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in ss_root.findall("main:si", ns):
                    texts = [t.text or "" for t in si.findall(".//main:t", ns)]
                    shared_strings.append("".join(texts))

            sheet_names = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            if not sheet_names:
                raise DomainValidationError("File .xlsx không chứa worksheet dữ liệu hợp lệ.")
            ws_root = ET.fromstring(zf.read(sheet_names[0]))
    except zipfile.BadZipFile as exc:
        raise DomainValidationError("Tệp tải lên không phải định dạng Excel (.xlsx) hợp lệ.") from exc

    matrix: list[list[str]] = []
    for row_el in ws_root.findall(".//main:sheetData/main:row", ns):
        row_vals: list[str] = []
        for c_el in row_el.findall("main:c", ns):
            c_type = c_el.attrib.get("t", "")
            v_el = c_el.find("main:v", ns)
            is_el = c_el.find("main:is", ns)
            if c_type == "s" and v_el is not None and v_el.text is not None:
                idx = int(v_el.text)
                row_vals.append(shared_strings[idx] if 0 <= idx < len(shared_strings) else "")
            elif c_type == "inlineStr" and is_el is not None:
                row_vals.append("".join(t.text or "" for t in is_el.findall(".//main:t", ns)))
            elif v_el is not None and v_el.text is not None:
                row_vals.append(v_el.text)
            else:
                row_vals.append("")
        if any(cell.strip() for cell in row_vals):
            matrix.append(row_vals)

    if len(matrix) < 2:
        return []
    headers = [h.strip() for h in matrix[0]]
    return [dict(zip(headers, r, strict=False)) for r in matrix[1:]]


def _parse_iso_dt(raw: Any) -> datetime:
    text = str(raw or "2026-11-25 10:00:00").strip()
    for fmt in (
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d",
        "%d/%m/%Y %H:%M",
        "%d/%m/%Y",
    ):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return datetime.fromisoformat(text)


class IngestService(BaseService):
    """Ingests merchant CSV/XLSX files and runs immediate integer-VND reconciliation."""

    SAMPLE_CSV: str = (
        "order_id,channel,provider,external_ref,order_timestamp,order_value_vnd,actual_received_vnd\n"
        "ORD-UPL-901,cod,GHTK,GHTK-901,2026-11-10 14:20:00,650000,0\n"
        "ORD-UPL-902,cod,GHTK,GHTK-902,2026-12-01 18:40:00,420000,0\n"
        "ORD-UPL-903,card,VPBANK_POS,POS-903,2026-11-20 11:15:00,1250000,1205000\n"
    )

    SAMPLE_XLSX_HEADERS: tuple[str, ...] = (
        "order_id",
        "channel",
        "provider",
        "external_ref",
        "order_timestamp",
        "order_value_vnd",
        "actual_received_vnd",
    )

    SAMPLE_XLSX_ROWS: tuple[tuple[str | int, ...], ...] = (
        ("ORD-XLSX-901", "cod", "GHTK", "GHTK-901", "2026-11-10 14:20:00", 650000, 0),
        ("ORD-XLSX-902", "cod", "GHTK", "GHTK-902", "2026-12-01 18:40:00", 420000, 0),
        ("ORD-XLSX-903", "card", "ONEPAY", "POS-903", "2026-11-20 11:15:00", 1250000, 1203000),
        ("ORD-XLSX-904", "ewallet", "VNPAY", "VNPAY-904", "2026-11-18 09:30:00", 1450000, 2874480),
        ("ORD-XLSX-905", "vietqr", "VIETQR", "QR-905", "2026-11-25 10:15:00", 320000, 320000),
    )

    @classmethod
    def build_sample_xlsx_bytes(cls) -> bytes:
        """Build a valid multi-scenario OpenXML .xlsx workbook with zero external dependencies."""

        def _esc(val: str) -> str:
            return (
                val.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
            )

        def _col_letter(idx: int) -> str:
            return chr(ord("A") + idx)

        rows_xml: list[str] = []
        all_rows: list[tuple[str | int, ...]] = [cls.SAMPLE_XLSX_HEADERS, *cls.SAMPLE_XLSX_ROWS]
        for r_idx, row in enumerate(all_rows, start=1):
            cells: list[str] = []
            for c_idx, val in enumerate(row):
                ref = f"{_col_letter(c_idx)}{r_idx}"
                if isinstance(val, int):
                    cells.append(f'<c r="{ref}"><v>{val}</v></c>')
                else:
                    cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{_esc(str(val))}</t></is></c>')
            rows_xml.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f"<sheetData>{''.join(rows_xml)}</sheetData>"
            "</worksheet>"
        )
        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            "</Types>"
        )
        root_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>"
        )
        workbook_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="RevGuard_Sample" sheetId="1" r:id="rId1"/></sheets>'
            "</workbook>"
        )
        wb_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            "</Relationships>"
        )

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("[Content_Types].xml", content_types)
            zf.writestr("_rels/.rels", root_rels)
            zf.writestr("xl/workbook.xml", workbook_xml)
            zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
            zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
        return buf.getvalue()

    async def ingest_file(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        filename: str,
        raw_bytes: bytes,
    ) -> dict[str, Any]:
        await self.reconciliation.enforce_tenant_scope(actor, merchant_id)
        if not actor.permissions.get("can_upload"):
            raise RolePermissionError("Vai trò hiện tại không có quyền tải lên tệp giao dịch.")

        merchant_summary = await self.merchants.get_merchant_summary(merchant_id)
        if merchant_summary is None:
            raise ResourceNotFoundError(f"Không tìm thấy cửa hàng '{merchant_id}'.")

        lower_name = (filename or "upload.csv").strip().lower()
        if lower_name.endswith(".csv"):
            text = raw_bytes.decode("utf-8-sig")
            raw_rows = list(csv.DictReader(io.StringIO(text)))
        elif lower_name.endswith((".xlsx", ".xlsm")):
            raw_rows = _parse_xlsx_bytes(raw_bytes)
        else:
            raise DomainValidationError("Chỉ hỗ trợ định dạng tệp .csv hoặc .xlsx.")

        if not raw_rows:
            raise DomainValidationError("Tệp tải lên không có dòng dữ liệu giao dịch nào.")

        as_of = date(2026, 12, 2)
        ingested_summaries: list[dict[str, Any]] = []
        total_exposure = 0

        for idx, row in enumerate(raw_rows, start=1):
            mapped: dict[str, Any] = {}
            for k, v in row.items():
                if not k:
                    continue
                norm_k = re.sub(r"[\s\-]+", "_", str(k).strip().lower())
                alias = _HEADER_ALIASES.get(norm_k)
                if alias:
                    mapped[alias] = v

            oid = str(mapped.get("order_id") or f"ORD-UPL-{uuid4().hex[:5].upper()}").strip()
            ch_raw = str(mapped.get("channel") or "cod").strip().lower()
            ch_code, method_code, ch_group, fee_bps, fixed_fee, sla_days = _CHANNEL_MAP.get(
                ch_raw, _CHANNEL_MAP["cod"]
            )
            provider = str(mapped.get("provider_code") or method_code).strip().upper()
            ext_ref = str(mapped.get("channel_order_ref") or f"UPL-{oid}").strip()
            ts = _parse_iso_dt(mapped.get("order_time"))
            payable = as_int_vnd(mapped.get("customer_payable_vnd") or 0)
            if payable <= 0:
                raise DomainValidationError(f"Dòng {idx} ({oid}): giá trị đơn hàng phải > 0 VND.")

            has_actual_col = (
                "actual_received_vnd" in mapped and str(mapped["actual_received_vnd"]).strip() != ""
            )
            actual_vnd = as_int_vnd(mapped["actual_received_vnd"]) if has_actual_col else 0

            real_contract = _lookup_real_contract(merchant_id, provider, method_code, ts.date().isoformat())
            eff_fee_bps = real_contract["percent_bps"] if real_contract else fee_bps
            eff_fixed_fee = real_contract["fixed_fee_vnd"] if real_contract else fixed_fee
            eff_sla_days = real_contract["sla_days"] if real_contract else sla_days
            eff_cutoff_hour = real_contract["cutoff_hour"] if real_contract else 17

            fee_vnd = round_bps_vnd(payable, eff_fee_bps) + eff_fixed_fee
            expected_net = payable - fee_vnd
            base_d = btc_base_date(ts, eff_cutoff_hour)
            exp_date = add_business_days_vn(base_d, eff_sla_days)
            grace_date = add_business_days_vn(exp_date, 1)

            in_grace = as_of <= grace_date
            overdue_days = max(0, (as_of - grace_date).days) if not in_grace else 0

            if actual_vnd == expected_net:
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "NONE",
                    "Khớp đầy đủ theo hợp đồng",
                    "P4",
                    False,
                    0,
                )
            elif actual_vnd == 0 and in_grace:
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "IN_TRANSIT",
                    f"Trong hạn quyết toán SLA / sau giờ cut-off {eff_cutoff_hour:02d}:00",
                    "P4",
                    False,
                    0,
                )
            elif actual_vnd == 0 and method_code == "COD":
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "COD_NOT_REMITTED",
                    "Quá hạn nộp tiền thu hộ COD",
                    "P1",
                    True,
                    expected_net,
                )
            elif actual_vnd == 0:
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "SETTLEMENT_LATE",
                    "Đối tác chậm quyết toán quá hạn SLA",
                    "P2",
                    True,
                    expected_net,
                )
            elif actual_vnd < expected_net:
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "FEE_OVERCHARGE",
                    "Thu phí vượt biểu phí hợp đồng",
                    "P2",
                    True,
                    expected_net - actual_vnd,
                )
            else:
                rc_code, rc_vi, prio, is_exc, exposure = (
                    "DUPLICATE_CAPTURE",
                    "Thu trùng giao dịch / giữ thừa tiền khách",
                    "P0",
                    True,
                    expected_net - actual_vnd,
                )

            req_two = bool(abs(exposure) > 1_000_000 or prio == "P0")
            contract_id = real_contract["contract_id"] if real_contract else f"CTR-UPL-{method_code}"
            pay_id = f"PAY-UPL-{oid[-5:]}"
            shp_id = f"SHP-UPL-{oid[-5:]}" if method_code == "COD" else None
            bnk_id = f"BNK-UPL-{oid[-5:]}" if actual_vnd > 0 else None
            ev_ids = [oid, contract_id, pay_id]
            if shp_id:
                ev_ids.append(shp_id)
            if bnk_id:
                ev_ids.append(bnk_id)

            vat_registered = bool(merchant_summary["vat_registered"])
            vat_rate_bps = 800 if vat_registered else 0
            vat_amount = (payable * vat_rate_bps + 5400) // (10000 + vat_rate_bps) if vat_registered else 0

            summary = {
                "order_id": oid,
                "merchant_id": merchant_id,
                "merchant_name": merchant_summary["merchant_name"],
                "channel_code": ch_code,
                "channel_group": ch_group,
                "channel_group_vi": _CHANNEL_GROUP_VI[ch_group],
                "method_code": method_code,
                "provider_code": provider,
                "channel_order_ref": ext_ref,
                "order_time": ts.isoformat(),
                "fulfillment_status": "delivered",
                "oms_payment_status": "paid",
                "gmv_vnd": payable,
                "customer_payable_vnd": payable,
                "contractual_net_vnd": expected_net,
                "actual_received_vnd": actual_vnd,
                "open_exposure_vnd": exposure,
                "vat_registered": vat_registered,
                "vat_rate_bps": vat_rate_bps,
                "vat_base_vnd": payable if vat_registered else 0,
                "vat_amount_vnd": vat_amount,
                "expected_payout_date": exp_date.isoformat(),
                "grace_limit_date": grace_date.isoformat(),
                "overdue_days": overdue_days,
                "aging_bucket": "0-7d"
                if is_exc and overdue_days <= 7
                else ("31-60d" if is_exc else "clean"),
                "root_cause_code": rc_code,
                "root_cause_name_vi": rc_vi,
                "root_cause_definition_vi": f"Đối soát lô tải lên từ tệp {filename}.",
                "default_action_vi": "Không mở khiếu nại, chờ hết hạn SLA"
                if not is_exc
                else "Đối chiếu chứng từ với đối tác thu hộ",
                "loss_stage": "settlement" if is_exc else "none",
                "default_owner": "merchant_finance",
                "default_owner_vi": "Kế toán cửa hàng",
                "is_exception": is_exc,
                "priority": prio,
                "is_customer_money": prio == "P0",
                "is_book_change": False,
                "requires_two_approvers": req_two,
                "assumed_card_rail": False,
                "contract_id": contract_id,
                "breakdown": {
                    "seller_basis_vnd": payable,
                    "customer_payable_vnd": payable,
                    "discount_platform_vnd": 0,
                    "shipping_customer_vnd": 0,
                    "shipping_merchant_vnd": 0,
                    "processing_fee_vnd": fee_vnd,
                    "commission_vnd": 0,
                    "withholding_vnd": 0,
                    "contractual_net_vnd": expected_net,
                },
                "evidence_ids": ev_ids,
                "transfer_candidates": [],
                "buyer_masked": {
                    "name": mask_name("Khách tải lên"),
                    "phone": mask_phone("0900001234"),
                    "city": merchant_summary["city"],
                },
            }
            detail = {
                "summary": summary,
                "money_timeline": [
                    {
                        "step": 1,
                        "title": "Đơn hàng tải lên",
                        "status": "ok",
                        "amount_vnd": payable,
                        "detail": f"{ch_code} · {ext_ref}",
                    },
                    {
                        "step": 2,
                        "title": "Cổng / Đối tác",
                        "status": "ok",
                        "amount_vnd": payable,
                        "detail": f"{provider} ({pay_id})",
                    },
                    {
                        "step": 3,
                        "title": "Quyết toán kỳ vọng",
                        "status": "danger" if is_exc else "info",
                        "amount_vnd": actual_vnd,
                        "detail": f"Hạn {exp_date.isoformat()} (cut-off {eff_cutoff_hour:02d}:00)",
                    },
                    {
                        "step": 4,
                        "title": "Sao kê thực nhận",
                        "status": "danger" if is_exc else "ok",
                        "amount_vnd": actual_vnd,
                        "detail": f"Thực nhận {actual_vnd:,} VND",
                    },
                    {
                        "step": 5,
                        "title": "Sổ kế toán",
                        "status": "ok",
                        "amount_vnd": 0,
                        "detail": f"Tệp nguồn: {filename}",
                    },
                ],
                "items": [
                    {
                        "sku": "SKU-UPLOAD",
                        "product_name": f"Đơn nhập từ {filename}",
                        "qty": 1,
                        "unit_price_vnd": payable,
                        "line_amount_vnd": payable,
                    }
                ],
                "contract": {
                    "contract_id": contract_id,
                    "provider_code": provider,
                    "method_code": method_code,
                    "percent_bps": eff_fee_bps,
                    "fixed_fee_vnd": eff_fixed_fee,
                    "cutoff_hour": eff_cutoff_hour,
                    "sla_business_days": eff_sla_days,
                },
                "payments": [
                    {
                        "payment_id": pay_id,
                        "provider_code": provider,
                        "method_code": method_code,
                        "provider_txn_id": ext_ref,
                        "provider_order_ref": ext_ref,
                        "status": "success",
                        "amount_vnd": payable,
                        "fee_vnd": fee_vnd,
                        "net_vnd": expected_net,
                        "completed_at": ts.isoformat(),
                        "payer_masked": mask_name("Khách lẻ"),
                    }
                ],
                "settlements": [],
                "settlement_lines": [],
                "bank_lines": (
                    [
                        {
                            "statement_line_id": bnk_id,
                            "booking_date": exp_date.isoformat(),
                            "amount_vnd": actual_vnd,
                            "direction": "credit",
                            "end_to_end_id": ext_ref,
                            "description": f"Ghi có {provider} · {oid} (tệp {filename})",
                        }
                    ]
                    if bnk_id
                    else []
                ),
                "cod_shipment": (
                    {
                        "shipment_id": shp_id,
                        "carrier_code": provider,
                        "waybill_no": ext_ref,
                        "delivery_status": "delivered",
                        "cod_amount_vnd": payable,
                        "expected_remit_date": exp_date.isoformat(),
                        "remit_status": "remitted" if actual_vnd >= expected_net else "pending",
                    }
                    if shp_id
                    else None
                ),
                "refunds": [],
                "cash_shortage": None,
                "ar_subledger": {"open_ar_vnd": exposure},
                "gl_entries": [],
                "ops_tickets": [],
                "mapping_issue": None,
            }

            await self.reconciliation.upsert_order(summary, detail)
            ingested_summaries.append(summary)
            total_exposure += abs(exposure)

        batch_id = f"BAT-{uuid4().hex[:8].upper()}"
        now = datetime.now(UTC).isoformat()
        await self.db.execute(
            "INSERT INTO ingested_batches (batch_id, merchant_id, filename, row_count, "
            "total_exposure_vnd, orders_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (
                batch_id,
                merchant_id,
                filename,
                len(ingested_summaries),
                total_exposure,
                json.dumps(ingested_summaries, ensure_ascii=False),
                actor.actor_name,
                now,
            ),
        )
        await self.audit.append_event(
            merchant_id=merchant_id,
            actor=actor.actor_name,
            action="batch_file_ingested",
            rule_version="btc-v2.1-int-vnd",
            source_record_ids=[batch_id] + [s["order_id"] for s in ingested_summaries[:10]],
            payload={
                "batch_id": batch_id,
                "filename": filename,
                "row_count": len(ingested_summaries),
                "exception_count": sum(1 for s in ingested_summaries if s["is_exception"]),
                "total_exposure_vnd": total_exposure,
            },
        )
        return {
            "batch_id": batch_id,
            "merchant_id": merchant_id,
            "filename": filename,
            "ingested_count": len(ingested_summaries),
            "exception_count": sum(1 for s in ingested_summaries if s["is_exception"]),
            "clean_or_wait_count": sum(1 for s in ingested_summaries if not s["is_exception"]),
            "total_exposure_vnd": total_exposure,
            "orders": ingested_summaries,
        }

    async def clear_uploaded_orders(self, *, actor: ActorContext, merchant_id: str) -> dict[str, Any]:
        """Remove single-file trial uploads for this merchant without touching official BTC rows."""
        await self.reconciliation.enforce_tenant_scope(actor, merchant_id)
        if not actor.permissions.get("can_upload"):
            raise RolePermissionError("Vai trò hiện tại không có quyền dọn lô tải thử.")

        before = await self.db.fetch_one(
            "SELECT COUNT(*) AS cnt FROM reconciled_orders WHERE merchant_id = ? "
            "AND (order_id LIKE 'ORD-UPL-%' OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%')",
            (merchant_id,),
        )
        removed = int((before or {}).get("cnt") or 0)
        if removed > 0:
            await self.db.execute(
                "DELETE FROM reconciled_orders WHERE merchant_id = ? "
                "AND (order_id LIKE 'ORD-UPL-%' OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%')",
                (merchant_id,),
            )
            await self.audit.append_event(
                merchant_id=merchant_id,
                actor=actor.actor_name,
                action="uploaded_trial_orders_cleared",
                rule_version="btc-v2.1-int-vnd",
                source_record_ids=[merchant_id],
                payload={"removed_count": removed},
            )
        return {"merchant_id": merchant_id, "removed_count": removed}

    async def ingest_btc_bundle(
        self,
        *,
        actor: ActorContext,
        merchant_id: str,
        uploaded_files: list[tuple[str, bytes]],
    ) -> dict[str, Any]:
        """Compile a real uploaded BTC dataset folder (multiple .csv files and/or revenue_assurance.sqlite)."""
        await self.reconciliation.enforce_tenant_scope(actor, merchant_id)
        if not actor.permissions.get("can_upload"):
            raise RolePermissionError("Vai trò hiện tại không có quyền nạp bộ dữ liệu BTC.")
        if not uploaded_files:
            raise DomainValidationError("Vui lòng chọn thư mục dữ liệu BTC hoặc các file .csv / .sqlite.")

        csv_uploads: dict[str, tuple[str, bytes]] = {}
        sqlite_bytes: bytes | None = None
        received_names: list[str] = []

        for raw_name, content in uploaded_files:
            base_name = Path(raw_name.replace("\\", "/")).name.strip()
            lower = base_name.lower()
            if lower.endswith(".csv.gz") or (lower.endswith(".gz") and content[:2] == b"\x1f\x8b"):
                try:
                    decompressed = gzip.decompress(content)
                except OSError as exc:
                    raise DomainValidationError(f"Không giải nén được tệp '{base_name}'.") from exc
                if len(decompressed) > 30 * 1024 * 1024:
                    raise DomainValidationError(f"Tệp '{base_name}' sau giải nén vượt quá giới hạn 30 MB.")
                base_name = base_name[:-3] if base_name.lower().endswith(".gz") else base_name
                lower = base_name.lower()
                content = decompressed
            if lower.endswith(".sqlite") or lower.endswith(".db"):
                if not content.startswith(b"SQLite format 3\x00"):
                    raise DomainValidationError(f"File '{base_name}' không phải định dạng SQLite hợp lệ.")
                sqlite_bytes = content
                received_names.append(base_name)
            elif lower in _BTC_CSV_TO_TABLE:
                csv_uploads[lower] = (base_name, content)
                received_names.append(base_name)

        if sqlite_bytes is None and "sales_orders.csv" not in csv_uploads:
            raise DomainValidationError(
                "Chưa thấy file 'sales_orders.csv' hoặc 'revenue_assurance.sqlite' trong thư mục vừa chọn. "
                "Hãy chọn đúng thư mục dữ liệu BTC (chứa thư mục data/ và reference/)."
            )

        base_dataset_dir = get_settings().resolved_dataset_dir()
        base_sqlite = base_dataset_dir / "data" / "revenue_assurance.sqlite"
        file_stats: list[dict[str, Any]] = []

        # SHA-256 fast path: if uploaded CSVs match the official bundled dataset byte-for-byte,
        # verify every file's row count genuinely and reuse the cached compilation instead of
        # rewriting 15 MB of JSON onto serverless /tmp disk (~25x faster on Vercel).
        all_match_bundled = sqlite_bytes is None and bool(csv_uploads)
        if all_match_bundled:
            for lower_name, (_orig_name, raw_csv) in csv_uploads.items():
                bundled_candidate = base_dataset_dir / "data" / lower_name
                if not bundled_candidate.is_file():
                    bundled_candidate = base_dataset_dir / "reference" / lower_name
                if not bundled_candidate.is_file():
                    all_match_bundled = False
                    break
                if (
                    hashlib.sha256(raw_csv).digest()
                    != hashlib.sha256(bundled_candidate.read_bytes()).digest()
                ):
                    all_match_bundled = False
                    break

        existing_cnt_row = (
            await self.db.fetch_one("SELECT COUNT(*) AS cnt FROM merchants") if all_match_bundled else None
        )
        can_use_fast_path = (
            all_match_bundled and existing_cnt_row is not None and int(existing_cnt_row["cnt"]) >= 40
        )

        if can_use_fast_path:
            for lower_name, (orig_name, raw_csv) in sorted(csv_uploads.items()):
                table_name = _BTC_CSV_TO_TABLE[lower_name]
                line_cnt = max(0, len(raw_csv.decode("utf-8-sig").splitlines()) - 1)
                file_stats.append({"filename": orig_name, "table": table_name, "rows": line_cnt})
            await self.db.execute(
                "DELETE FROM reconciled_orders WHERE order_id LIKE 'ORD-UPL-%' "
                "OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%'"
            )
            compiler = get_compiled_dataset(str(base_dataset_dir.resolve()))
        else:
            with tempfile.TemporaryDirectory(prefix="revguard_btc_") as tmp_dir:
                tmp_root = Path(tmp_dir)
                tmp_data = tmp_root / "data"
                tmp_data.mkdir(parents=True, exist_ok=True)
                target_sqlite = tmp_data / "revenue_assurance.sqlite"

                if sqlite_bytes is not None:
                    target_sqlite.write_bytes(sqlite_bytes)
                elif base_sqlite.is_file():
                    shutil.copy2(base_sqlite, target_sqlite)
                else:
                    raise DomainValidationError("Thiếu tệp cơ sở tham chiếu biểu phí để biên dịch CSV.")

                if csv_uploads:
                    conn = sqlite3.connect(str(target_sqlite))
                    try:
                        conn.execute("PRAGMA synchronous = OFF")
                        conn.execute("PRAGMA journal_mode = MEMORY")
                        conn.execute("PRAGMA temp_store = MEMORY")
                        existing_tables = {
                            r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
                        }
                        for lower_name, (orig_name, raw_csv) in sorted(csv_uploads.items()):
                            table_name = _BTC_CSV_TO_TABLE[lower_name]
                            if table_name not in existing_tables:
                                continue
                            text = raw_csv.decode("utf-8-sig")
                            csv_iter = csv.reader(io.StringIO(text))
                            headers = next(csv_iter, None)
                            if not headers:
                                continue
                            cols_info = conn.execute(f'PRAGMA table_info("{table_name}")').fetchall()
                            table_cols = {c[1] for c in cols_info}
                            int_cols = {c[1] for c in cols_info if "INT" in (c[2] or "").upper()}
                            keep_pairs = [
                                (idx, col) for idx, col in enumerate(headers) if col in table_cols
                            ]
                            if not keep_pairs:
                                continue
                            csv_cols = [col for _, col in keep_pairs]
                            conn.execute(f'DELETE FROM "{table_name}"')
                            placeholders = ",".join("?" for _ in csv_cols)
                            col_list = ",".join(f'"{c}"' for c in csv_cols)
                            params: list[tuple[Any, ...]] = []
                            row_count = 0
                            for raw_row in csv_iter:
                                if not raw_row:
                                    continue
                                row_count += 1
                                row_len = len(raw_row)
                                vals: list[Any] = []
                                for idx, col in keep_pairs:
                                    v = raw_row[idx] if idx < row_len else ""
                                    if v == "":
                                        vals.append(None)
                                    elif col in int_cols:
                                        try:
                                            vals.append(int(v))
                                        except ValueError:
                                            vals.append(v)
                                    else:
                                        vals.append(v)
                                params.append(tuple(vals))
                            if params:
                                conn.executemany(
                                    f'INSERT INTO "{table_name}" ({col_list}) VALUES ({placeholders})',
                                    params,
                                )
                            file_stats.append(
                                {"filename": orig_name, "table": table_name, "rows": row_count}
                            )
                        conn.commit()
                    finally:
                        conn.close()
                else:
                    conn = sqlite3.connect(str(target_sqlite))
                    try:
                        for tbl in (
                            "merchants",
                            "sales_orders",
                            "payments",
                            "cod_shipments",
                            "settlements",
                            "bank_statement",
                            "gl_journal",
                        ):
                            cnt = conn.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0]
                            file_stats.append({"filename": f"{tbl}.csv", "table": tbl, "rows": int(cnt)})
                    finally:
                        conn.close()

                compiler = OfficialDatasetCompiler(tmp_root, verify_practice=False)
                await persist_compiled_bundle(self.db, compiler)

        batch_id = f"BTC-{uuid4().hex[:8].upper()}"
        total_orders = len(compiler.reconciled_by_oid)
        total_exceptions = sum(1 for r in compiler.reconciled_by_oid.values() if r["is_exception"])
        await self.audit.append_event(
            merchant_id=merchant_id,
            actor=actor.actor_name,
            action="btc_bundle_ingested",
            rule_version="btc-v2.1-int-vnd",
            source_record_ids=[batch_id, *received_names[:10]],
            payload={
                "batch_id": batch_id,
                "file_count": len(received_names),
                "total_merchants": len(compiler.merchant_summaries),
                "total_orders": total_orders,
                "total_exceptions": total_exceptions,
            },
        )

        workspace = await WorkspaceService(self.db).get_merchant_workspace(
            actor=actor,
            merchant_id=merchant_id,
        )
        return {
            "batch_id": batch_id,
            "mode": "btc_bundle",
            "files_received": sorted(set(received_names)),
            "file_stats": file_stats,
            "total_merchants": len(compiler.merchant_summaries),
            "total_orders": total_orders,
            "total_exceptions": total_exceptions,
            "merchant_id": merchant_id,
            "workspace": workspace,
        }
