"""Deterministic SQL batch generator for seeding Cloudflare D1 (`revguard-prod-db`).

Usage:
    python deployment/cloudflare/seed_d1.py
Generates chunked SQL files in `deployment/cloudflare/.generated/` safe for `wrangler d1 execute`.
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app.models.base import PRIORITY_RANK, ConsentScope
from app.services.dataset_compiler import get_compiled_dataset


def sql_lit(val: object) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, int):
        return str(val)
    text = str(val).replace("'", "''")
    return f"'{text}'"


def main() -> None:
    out_dir = Path(__file__).resolve().parent / ".generated"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.sql"):
        old.unlink()

    schema_sql = (Path(__file__).resolve().parent / "d1_schema.sql").read_text(
        encoding="utf-8"
    )
    (out_dir / "0000_schema.sql").write_text(schema_sql, encoding="utf-8")

    compiler = get_compiled_dataset(str(REPO_ROOT / "dataset"))
    now = datetime.now(UTC).isoformat()

    core_lines: list[str] = []
    for mid, s in compiler.merchant_summaries.items():
        vals = ", ".join(
            sql_lit(v)
            for v in (
                mid,
                s["merchant_name"],
                s["legal_name"],
                s["industry_name"],
                s["business_type"],
                s["business_type_vi"],
                s["city"],
                s["district"],
                s["bank_name"],
                s["account_masked"],
                1 if s["vat_registered"] else 0,
                s["size_band"],
                json.dumps(s["channels_raw"], ensure_ascii=False),
                json.dumps(s, ensure_ascii=False),
            )
        )
        core_lines.append(f"INSERT OR REPLACE INTO merchants VALUES ({vals});")

        for scope, default_val in (
            (ConsentScope.RECONCILIATION.value, 1),
            (ConsentScope.VPBANK_PRODUCT_FIT.value, 0),
            (ConsentScope.SME_LENDING_VERIFIED_REVENUE.value, 0),
        ):
            c_vals = ", ".join(
                sql_lit(v)
                for v in (
                    mid,
                    scope,
                    default_val,
                    "system:seed",
                    now,
                    None if default_val else now,
                )
            )
            core_lines.append(f"INSERT OR IGNORE INTO consents VALUES ({c_vals});")

    bench_json = json.dumps(compiler.benchmark_payload(), ensure_ascii=False)
    core_lines.append(
        f"INSERT OR REPLACE INTO benchmarks_meta (meta_key, payload_json) VALUES ('official_benchmark', {sql_lit(bench_json)});"
    )
    (out_dir / "0001_core_seed.sql").write_text(
        "\n".join(core_lines) + "\n", encoding="utf-8"
    )

    # Chunk 2,400 orders into 8 compact ~300-row SQL batch files for fast, reliable D1 execution
    oids = sorted(compiler.reconciled_by_oid.keys())
    chunk_size = 300
    for idx in range(0, len(oids), chunk_size):
        batch_oids = oids[idx : idx + chunk_size]
        lines: list[str] = []
        for oid in batch_oids:
            rec = compiler.reconciled_by_oid[oid]
            det = compiler.details_by_oid[oid]
            vals = ", ".join(
                sql_lit(v)
                for v in (
                    oid,
                    rec["merchant_id"],
                    rec["priority"],
                    PRIORITY_RANK.get(rec["priority"], 4),
                    1 if rec["is_exception"] else 0,
                    rec["root_cause_code"],
                    rec["root_cause_name_vi"],
                    rec["channel_code"],
                    rec["channel_group"],
                    rec["channel_group_vi"],
                    rec["method_code"],
                    rec["provider_code"],
                    rec["channel_order_ref"],
                    rec["order_time"],
                    int(rec["gmv_vnd"]),
                    int(rec["customer_payable_vnd"]),
                    int(rec["contractual_net_vnd"]),
                    int(rec["actual_received_vnd"]),
                    int(rec["open_exposure_vnd"]),
                    rec["expected_payout_date"],
                    rec["grace_limit_date"],
                    int(rec["overdue_days"]),
                    rec["aging_bucket"],
                    1 if rec["requires_two_approvers"] else 0,
                    rec["contract_id"],
                    json.dumps(rec, ensure_ascii=False),
                    json.dumps(det, ensure_ascii=False),
                )
            )
            lines.append(f"INSERT OR REPLACE INTO reconciled_orders VALUES ({vals});")
        file_no = (idx // chunk_size) + 2
        (out_dir / f"{file_no:04d}_orders_batch.sql").write_text(
            "\n".join(lines) + "\n", encoding="utf-8"
        )

    print(f"Generated {len(list(out_dir.glob('*.sql')))} D1 seed files in {out_dir}")


if __name__ == "__main__":
    main()
