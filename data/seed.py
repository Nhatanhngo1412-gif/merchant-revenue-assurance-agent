"""Deterministic synthetic sandbox seeder: 40 merchants, 2,400 orders + 5 hero cases (US-02).

- Exact scale matching Project Overview Slide 10: 40 merchants, 2,400 orders (60 orders/merchant).
- Includes hero merchants MCH-018 (Tạp hóa Minh Anh) & MCH-011 (Shop An Nhiên Online) and
  hero orders ORD-00047, ORD-00373, ORD-02186, ORD-00412, ORD-00509.
- Writes PII-free sample bundles under data/samples/<ORD-ID>/{input.json,expected.json}.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
import json
from pathlib import Path
import random
from typing import Any, Optional

from data.database import get_connection, init_db, resolve_db_path
from data.schemas import ConsentScope, PaymentChannel


SANDBOX_AS_OF_DATE = date(2026, 12, 2)
TOTAL_MERCHANTS = 40
ORDERS_PER_MERCHANT = 60  # 40 * 60 = 2,400 orders exact
DEFAULT_SEED = 20261212

_FIRST_NAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Đặng", "Bùi"]
_MID_NAMES = ["Văn", "Thị", "Minh", "Hoàng", "Gia", "Thanh", "Ngọc", "Quốc", "Anh", "Thu"]
_LAST_NAMES = ["An", "Bình", "Cường", "Dung", "Hà", "Hùng", "Khánh", "Lan", "Linh", "Nam"]
_STREETS = ["Nguyễn Trãi", "Lê Lợi", "Hai Bà Trưng", "Cầu Giấy", "Lý Thường Kiệt", "Cách Mạng Tháng 8"]
_CITIES = ["Hà Nội", "TP.HCM", "Đà Nẵng", "Hải Phòng", "Cần Thơ"]

_SHOP_PREFIXES = [
    "Tạp hóa", "Cửa hàng", "Quán", "Shop", "Siêu thị mini", "Nhà thuốc", "Tiệm bánh", "Gia dụng",
]


def _fake_person(rng: random.Random) -> tuple[str, str, str, str]:
    """Generate clearly synthetic buyer PII (stored only in local gitignored SQLite for PII-masker testing)."""
    name = f"{rng.choice(_FIRST_NAMES)} {rng.choice(_MID_NAMES)} {rng.choice(_LAST_NAMES)}"
    phone = f"09{rng.randint(10, 99)}{rng.randint(100000, 999999)}"
    address = f"{rng.randint(10, 499)} {rng.choice(_STREETS)}, {rng.choice(_CITIES)}"
    account = f"9704{rng.randint(100000000000, 999999999999)}"
    return name, phone, address, account


def _mask_quick(name: str, phone: str) -> tuple[str, str]:
    parts = name.split()
    m_name = f"{parts[0]} {parts[1][0]}. ***" if len(parts) >= 2 else "Buyer ***"
    m_phone = f"{phone[:2]}******{phone[-2:]}" if len(phone) >= 4 else "******"
    return m_name, m_phone


def _contract_specs(merchant_id: str) -> list[tuple[Any, ...]]:
    """Standard versioned contract rules across 6 channels (sandbox contract terms, not VPBank fees)."""
    eff = "2026-08-01"
    return [
        (f"RULE-{merchant_id}-CASH", "v1.0", merchant_id, PaymentChannel.CASH.value, "POS-Cash", 0, 0, 0, 21, 0, 0, 0, "POS cash clause 1.1", eff),
        (f"RULE-{merchant_id}-QR", "v1.0", merchant_id, PaymentChannel.VIETQR.value, "VietQR-Mock", 0, 0, 0, 23, 59, 0, 0, "VietQR real-time clause 2.1", eff),
        (f"RULE-{merchant_id}-CARD", "v1.0", merchant_id, PaymentChannel.CARD.value, "CardGate-Legacy", 70, 0, 0, 17, 0, 1, 1, "Domestic debit 0.7% T+1 clause 3.1", eff),
        (f"RULE-{merchant_id}-EW", "v1.0", merchant_id, PaymentChannel.EWALLET.value, "MoMo-Mock", 110, 0, 0, 17, 0, 1, 1, "E-wallet 1.1% T+1 clause 3.4", eff),
        (f"RULE-{merchant_id}-COD", "v1.0", merchant_id, PaymentChannel.COD.value, "GHN-Mock", 150, 0, 0, 17, 0, 7, 1, "7 business-day COD SLA · fee 1.5% · claim clause 4.2", eff),
        (f"RULE-{merchant_id}-MKT", "v1.0", merchant_id, PaymentChannel.MARKETPLACE.value, "Shopee-Mock", 400, 0, 0, 17, 0, 7, 1, "Marketplace 4.0% 7 BD clause 5.1", eff),
    ]


def _build_hero_specs() -> dict[str, dict[str, Any]]:
    """Exact 5 hero orders aligned with RevGuard Project Overview."""
    return {
        "ORD-00047": {
            "merchant_id": "MCH-018",
            "channel": PaymentChannel.COD.value,
            "provider_name": "GHN-Mock",
            "order_ref_external": "SO-2026-0910-047",
            "order_timestamp": "2026-09-10T14:08:00",
            "order_value_vnd": 2_450_000,
            "buyer_shipping_vnd": 35_000,
            "platform_subsidy_vnd": 0,
            "scenario": "COD_NOT_REMITTED",
            "expected_net_vnd": 2_413_250,
            "expected_payout_date": "2026-09-21",
            "actual_received_vnd": 0,
            "overdue_days": 72,
            "priority": "P1",
            "requires_two_approvers": True,
        },
        "ORD-00373": {
            "merchant_id": "MCH-011",
            "channel": PaymentChannel.CARD.value,
            "provider_name": "EcomPay-Mock",
            "order_ref_external": "EC-2026-1123-373",
            "order_timestamp": "2026-11-23T11:20:00",
            "order_value_vnd": 1_890_000,
            "buyer_shipping_vnd": 0,
            "platform_subsidy_vnd": 0,
            "scenario": "REFUND_NOT_SYNCED",
            "expected_net_vnd": 0,
            "expected_payout_date": "2026-11-24",
            "actual_received_vnd": 1_890_000,
            "overdue_days": 9,
            "priority": "P0",
            "requires_two_approvers": True,
        },
        "ORD-02186": {
            "merchant_id": "MCH-018",
            "channel": PaymentChannel.CARD.value,
            "provider_name": "CardGate-Legacy",
            "order_ref_external": "POS-2026-1201-2186",
            "order_timestamp": "2026-12-01T18:45:00",
            "order_value_vnd": 920_000,
            "buyer_shipping_vnd": 0,
            "platform_subsidy_vnd": 0,
            "scenario": "NO_ACTION_WAIT",
            "expected_net_vnd": 913_560,
            "expected_payout_date": "2026-12-03",
            "actual_received_vnd": 0,
            "overdue_days": 0,
            "priority": "P4",
            "requires_two_approvers": False,
        },
        "ORD-00412": {
            "merchant_id": "MCH-018",
            "channel": PaymentChannel.CARD.value,
            "provider_name": "CardGate-Legacy",
            "order_ref_external": "POS-2026-1111-412",
            "order_timestamp": "2026-11-11T10:15:00",
            "order_value_vnd": 7_600_000,
            "buyer_shipping_vnd": 0,
            "platform_subsidy_vnd": 0,
            "scenario": "FEE_ABOVE_CONTRACT",
            "expected_net_vnd": 7_546_800,
            "expected_payout_date": "2026-11-12",
            "actual_received_vnd": 7_364_400,
            "fee_overcharge_vnd": 182_400,
            "overdue_days": 20,
            "priority": "P2",
            "requires_two_approvers": False,
        },
        "ORD-00509": {
            "merchant_id": "MCH-018",
            "channel": PaymentChannel.EWALLET.value,
            "provider_name": "MoMo-Mock",
            "order_ref_external": "EW-2026-1119-509",
            "order_timestamp": "2026-11-19T15:10:00",
            "order_value_vnd": 64_000,
            "buyer_shipping_vnd": 0,
            "platform_subsidy_vnd": 0,
            "scenario": "BOOK_VS_PAYOUT",
            "expected_net_vnd": 63_296,
            "expected_payout_date": "2026-11-20",
            "actual_received_vnd": 63_296,
            "overdue_days": 12,
            "priority": "P3",
            "requires_two_approvers": True,
        },
    }


def seed_database(
    db_path: Optional[Path | str] = None,
    reset: bool = True,
    export_samples_dir: Optional[Path | str] = None,
) -> dict[str, int]:
    """Populate SQLite sandbox with exactly 40 merchants and 2,400 orders."""
    path = init_db(db_path=db_path, reset=reset)
    rng = random.Random(DEFAULT_SEED)
    conn = get_connection(path)

    heroes = _build_hero_specs()
    # Pin hero order numbers to exact merchant indices so total remains 40 * 60 = 2,400
    hero_by_merchant: dict[str, list[str]] = {}
    for oid, spec in heroes.items():
        hero_by_merchant.setdefault(spec["merchant_id"], []).append(oid)

    all_channels = [c.value for c in PaymentChannel]
    channel_weights = [10, 18, 12, 10, 26, 24]
    seq_order_num = 1
    used_hero_ids = set(heroes.keys())

    merchants_rows: list[tuple[Any, ...]] = []
    contracts_rows: list[tuple[Any, ...]] = []
    orders_rows: list[tuple[Any, ...]] = []
    payments_rows: list[tuple[Any, ...]] = []
    settlements_rows: list[tuple[Any, ...]] = []
    cod_rows: list[tuple[Any, ...]] = []
    bank_rows: list[tuple[Any, ...]] = []
    gl_rows: list[tuple[Any, ...]] = []
    consent_rows: list[tuple[Any, ...]] = []

    sample_bundles: dict[str, dict[str, Any]] = {}

    def next_order_id() -> str:
        nonlocal seq_order_num
        while True:
            cand = f"ORD-{seq_order_num:05d}"
            seq_order_num += 1
            if cand not in used_hero_ids:
                return cand

    for m_idx in range(1, TOTAL_MERCHANTS + 1):
        mid = f"MCH-{m_idx:03d}"
        if mid == "MCH-018":
            m_name = "Tạp hóa Minh Anh"
            archetype = "offline_retail_cod"
            owner = "Trần Minh Anh"
            staff = 6
            gmv = 428_500_000
        elif mid == "MCH-011":
            m_name = "Shop An Nhiên Online"
            archetype = "online_ecommerce"
            owner = "Lê An Nhiên"
            staff = 9
            gmv = 520_000_000
        else:
            owner, _, _, _ = _fake_person(rng)
            m_name = f"{rng.choice(_SHOP_PREFIXES)} {owner.split()[-1]} {m_idx:02d}"
            archetype = "online_ecommerce" if m_idx % 3 == 0 else "offline_retail_cod"
            staff = rng.randint(1, 20)
            gmv = rng.randint(100, 950) * 1_000_000

        acct_masked = f"VPB-****{1000 + m_idx}"
        merchants_rows.append(
            (
                mid,
                m_name,
                "household",
                archetype,
                owner,
                staff,
                gmv,
                json.dumps(all_channels),
                acct_masked,
                "2026-08-01T09:00:00",
            )
        )
        contracts_rows.extend(_contract_specs(mid))

        # Consent defaults: RECONCILIATION granted, SME_LENDING off until explicit merchant opt-in
        consent_rows.append((mid, ConsentScope.RECONCILIATION.value, 1, owner, "2026-09-01T09:00:00", None))
        consent_rows.append((mid, ConsentScope.VPBANK_PRODUCT_FIT.value, 1, owner, "2026-09-01T09:00:00", None))
        consent_rows.append((mid, ConsentScope.SME_LENDING_VERIFIED_REVENUE.value, 0, owner, "2026-09-01T09:00:00", None))

        m_heroes = hero_by_merchant.get(mid, [])
        regular_count = ORDERS_PER_MERCHANT - len(m_heroes)

        # Insert hero orders for this merchant
        for oid in m_heroes:
            spec = heroes[oid]
            b_name, b_phone, b_addr, b_acct = _fake_person(rng)
            orders_rows.append(
                (
                    oid,
                    mid,
                    spec["channel"],
                    spec["provider_name"],
                    spec["order_ref_external"],
                    spec["order_timestamp"],
                    spec["order_value_vnd"],
                    spec["buyer_shipping_vnd"],
                    spec["platform_subsidy_vnd"],
                    "COMPLETED",
                    b_name,
                    b_phone,
                    b_addr,
                    b_acct,
                )
            )
            scen = spec["scenario"]
            m_b_name, m_b_phone = _mask_quick(b_name, b_phone)

            if scen == "COD_NOT_REMITTED":
                waybill = "GHN-8801-2291"
                cod_rows.append(
                    (
                        f"COD-{oid}",
                        waybill,
                        mid,
                        None,  # Broken direct FK — linked via external_ref / normalized memo!
                        spec["order_ref_external"],
                        "GHN-Mock",
                        spec["order_value_vnd"] + spec["buyer_shipping_vnd"],
                        36_750,
                        35_000,
                        "2026-09-11",
                        "2026-09-14",
                        1,
                        0,
                        None,
                        "ST-2026-1202-GHN",
                    )
                )
                gl_rows.append(
                    (
                        f"GL-{oid}",
                        mid,
                        oid,
                        "2026-09-10",
                        "131_AR_COD",
                        2_413_250,
                        0,
                        2_413_250,
                        f"COD receivable {oid}",
                    )
                )
            elif scen == "REFUND_NOT_SYNCED":
                payments_rows.append(
                    (
                        f"PAY-{oid}",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["channel"],
                        spec["provider_name"],
                        "domestic_debit",
                        1_890_000,
                        1_890_000,
                        "FAILED",
                        "2026-11-23T11:20:30",
                    )
                )
                settlements_rows.append(
                    (
                        f"SET-{oid}",
                        "BATCH-EC-20261124",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["provider_name"],
                        1_890_000,
                        0,
                        1_890_000,
                        "2026-11-24",
                    )
                )
                bank_rows.append(
                    (
                        f"BNK-{oid}",
                        mid,
                        "2026-11-24",
                        1_890_000,
                        f"ECOMP SETTLE {oid.replace('-', '')}",  # Conflicting ID format without hyphen
                        "BATCH-EC-20261124",
                        "EcomPay-Mock",
                        acct_masked,
                    )
                )
                gl_rows.append(
                    (
                        f"GL-{oid}",
                        mid,
                        oid,
                        "2026-11-23",
                        "511_REV",
                        0,
                        1_890_000,
                        0,
                        f"Revenue booked — refund failed {oid}",
                    )
                )
            elif scen == "NO_ACTION_WAIT":
                payments_rows.append(
                    (
                        f"PAY-{oid}",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["channel"],
                        spec["provider_name"],
                        "domestic_debit",
                        920_000,
                        0,
                        "NONE",
                        "2026-12-01T18:45:10",
                    )
                )
            elif scen == "FEE_ABOVE_CONTRACT":
                payments_rows.append(
                    (
                        f"PAY-{oid}",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["channel"],
                        spec["provider_name"],
                        "international",  # Wrong rail!
                        7_600_000,
                        0,
                        "NONE",
                        "2026-11-11T10:15:12",
                    )
                )
                settlements_rows.append(
                    (
                        f"SET-{oid}",
                        "BATCH-CARD-20261112",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["provider_name"],
                        7_600_000,
                        235_600,  # 3.1% instead of 0.7% (53,200) -> +182,400 overcharge
                        7_364_400,
                        "2026-11-12",
                    )
                )
                bank_rows.append(
                    (
                        f"BNK-{oid}",
                        mid,
                        "2026-11-12",
                        7_364_400,
                        f"CARDGATE BATCH {oid.replace('-', '')}",
                        "BATCH-CARD-20261112",
                        "CardGate-Legacy",
                        acct_masked,
                    )
                )
            elif scen == "BOOK_VS_PAYOUT":
                payments_rows.append(
                    (
                        f"PAY-{oid}",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["channel"],
                        spec["provider_name"],
                        None,
                        64_000,
                        0,
                        "NONE",
                        "2026-11-19T15:10:05",
                    )
                )
                settlements_rows.append(
                    (
                        f"SET-{oid}",
                        "BATCH-EW-20261120",
                        mid,
                        oid,
                        spec["order_ref_external"],
                        spec["provider_name"],
                        64_000,
                        704,  # 1.1%
                        63_296,
                        "2026-11-20",
                    )
                )
                bank_rows.append(
                    (
                        f"BNK-{oid}",
                        mid,
                        "2026-11-20",
                        63_296,
                        "TT VI MOMO DON 00509",  # Fuzzy memo format without ORD prefix
                        "BATCH-EW-20261120",
                        "MoMo-Mock",
                        acct_masked,
                    )
                )
                gl_rows.append(
                    (
                        f"GL-{oid}",
                        mid,
                        oid,
                        "2026-11-19",
                        "131_AR_EW",
                        64_000,
                        0,
                        64_000,  # Receivable never cleared after bank credit
                        f"Unreconciled receivable sub-ledger {oid}",
                    )
                )

            sample_bundles[oid] = {
                "input": {
                    "order_id": oid,
                    "merchant_id": mid,
                    "channel": spec["channel"],
                    "provider_name": spec["provider_name"],
                    "order_ref_external": spec["order_ref_external"],
                    "order_timestamp": spec["order_timestamp"],
                    "order_value_vnd": spec["order_value_vnd"],
                    "buyer_shipping_vnd": spec["buyer_shipping_vnd"],
                    "buyer_name_masked": m_b_name,
                    "buyer_phone_masked": m_b_phone,
                    "as_of_date": SANDBOX_AS_OF_DATE.isoformat(),
                },
                "expected": {
                    "order_id": oid,
                    "merchant_id": mid,
                    "exception_code": scen,
                    "priority": spec["priority"],
                    "expected_net_vnd": spec["expected_net_vnd"],
                    "actual_received_vnd": spec["actual_received_vnd"],
                    "expected_payout_date": spec["expected_payout_date"],
                    "overdue_days": spec["overdue_days"],
                    "requires_two_approvers": spec["requires_two_approvers"],
                },
            }

        # Generate remaining regular synthetic orders
        for _ in range(regular_count):
            oid = next_order_id()
            ch = rng.choices(all_channels, weights=channel_weights, k=1)[0]
            days_ago = rng.randint(2, 88)
            o_date = SANDBOX_AS_OF_DATE - timedelta(days=days_ago)
            o_hour = rng.randint(8, 16)
            o_ts = datetime(o_date.year, o_date.month, o_date.day, o_hour, rng.randint(0, 59))
            val = rng.randint(15, 250) * 10_000  # 150k - 2.5m VND
            ship = 30_000 if ch == PaymentChannel.COD.value else 0
            b_name, b_phone, b_addr, b_acct = _fake_person(rng)
            ext_ref = f"EXT-{mid[-3:]}-{oid[-5:]}"
            provider = {
                "cash": "POS-Cash",
                "vietqr": "VietQR-Mock",
                "card": "CardGate-Legacy",
                "ewallet": "MoMo-Mock",
                "cod": "GHN-Mock",
                "marketplace": "Shopee-Mock",
            }[ch]
            fee_bps = {"cash": 0, "vietqr": 0, "card": 70, "ewallet": 110, "cod": 150, "marketplace": 400}[ch]
            fee_vnd = (val * fee_bps) // 10_000
            net_vnd = val - fee_vnd

            orders_rows.append(
                (
                    oid,
                    mid,
                    ch,
                    provider,
                    ext_ref,
                    o_ts.isoformat(),
                    val,
                    ship,
                    0,
                    "COMPLETED",
                    b_name,
                    b_phone,
                    b_addr,
                    b_acct,
                )
            )
            payments_rows.append(
                (
                    f"PAY-{oid}",
                    mid,
                    oid,
                    ext_ref,
                    ch,
                    provider,
                    "domestic_debit" if ch == "card" else None,
                    val + ship,
                    0,
                    "NONE",
                    (o_ts + timedelta(seconds=15)).isoformat(),
                )
            )

            settle_days = {"cash": 0, "vietqr": 0, "card": 1, "ewallet": 1, "cod": 7, "marketplace": 7}[ch]
            s_date = min(SANDBOX_AS_OF_DATE, o_date + timedelta(days=settle_days))
            batch_id = f"BATCH-{ch.upper()}-{s_date.strftime('%Y%m%d')}-{mid[-3:]}"

            # Inject ~6% synthetic anomalies cleanly across the 2,400 orders
            roll = rng.random()
            if ch == "cod":
                is_unremitted = roll < 0.04 and days_ago > 12
                cod_rows.append(
                    (
                        f"COD-{oid}",
                        f"WB-{oid[-5:]}",
                        mid,
                        oid if roll > 0.25 else None,  # 25% missing direct order_id FK -> resolved via external_ref
                        ext_ref,
                        provider,
                        val + ship,
                        fee_vnd,
                        ship,
                        (o_date + timedelta(days=1)).isoformat(),
                        (o_date + timedelta(days=3)).isoformat(),
                        1,
                        0 if is_unremitted else net_vnd,
                        None if is_unremitted else s_date.isoformat(),
                        f"ST-{s_date.strftime('%Y%m%d')}-GHN",
                    )
                )
                if not is_unremitted:
                    memo = f"GHN COD {oid.replace('-', '')}" if roll < 0.5 else f"COD PAYOUT {ext_ref}"
                    bank_rows.append((f"BNK-{oid}", mid, s_date.isoformat(), net_vnd, memo, batch_id, provider, acct_masked))
            else:
                overcharge = 0
                if ch == "card" and roll < 0.03:
                    overcharge = (val * 150) // 10_000
                actual_fee = fee_vnd + overcharge
                actual_net = val - actual_fee
                settlements_rows.append(
                    (
                        f"SET-{oid}",
                        batch_id,
                        mid,
                        oid if roll > 0.20 else None,  # 20% broken FK -> resolved via external_ref
                        ext_ref,
                        provider,
                        val,
                        actual_fee,
                        actual_net,
                        s_date.isoformat(),
                    )
                )
                if roll >= 0.015:  # 98.5% settled to bank
                    memo = f"SETTLE {oid.replace('-', '')}" if roll < 0.5 else f"CK {provider} {oid[-5:]}"
                    bank_rows.append((f"BNK-{oid}", mid, s_date.isoformat(), actual_net, memo, batch_id, provider, acct_masked))

            gl_rows.append(
                (
                    f"GL-{oid}",
                    mid,
                    oid,
                    o_date.isoformat(),
                    "511_REV",
                    0,
                    net_vnd,
                    0,
                    f"Sales revenue {oid}",
                )
            )

    try:
        conn.executemany("INSERT INTO merchants VALUES (?,?,?,?,?,?,?,?,?,?)", merchants_rows)
        conn.executemany("INSERT INTO contracts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", contracts_rows)
        conn.executemany("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", orders_rows)
        conn.executemany("INSERT INTO payments VALUES (?,?,?,?,?,?,?,?,?,?,?)", payments_rows)
        conn.executemany("INSERT INTO settlements VALUES (?,?,?,?,?,?,?,?,?,?)", settlements_rows)
        conn.executemany("INSERT INTO carrier_cod VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", cod_rows)
        conn.executemany("INSERT INTO bank_txns VALUES (?,?,?,?,?,?,?,?)", bank_rows)
        conn.executemany("INSERT INTO gl_entries VALUES (?,?,?,?,?,?,?,?,?)", gl_rows)
        conn.executemany("INSERT INTO consents VALUES (?,?,?,?,?,?)", consent_rows)
        conn.commit()
    finally:
        conn.close()

    if export_samples_dir is not None:
        s_dir = Path(export_samples_dir)
        for oid, bundle in sample_bundles.items():
            o_dir = s_dir / oid
            o_dir.mkdir(parents=True, exist_ok=True)
            (o_dir / "input.json").write_text(
                json.dumps(bundle["input"], indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            (o_dir / "expected.json").write_text(
                json.dumps(bundle["expected"], indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )

    return {
        "merchants": len(merchants_rows),
        "orders": len(orders_rows),
        "payments": len(payments_rows),
        "settlements": len(settlements_rows),
        "carrier_cod": len(cod_rows),
        "bank_txns": len(bank_rows),
        "gl_entries": len(gl_rows),
    }


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    counts = seed_database(
        db_path=resolve_db_path(),
        reset=True,
        export_samples_dir=root / "data" / "samples",
    )
    print("Seeded sandbox successfully:", counts)
