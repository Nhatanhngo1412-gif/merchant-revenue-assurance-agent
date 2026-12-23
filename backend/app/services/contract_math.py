"""Deterministic integer-VND contract math, Vietnamese 2026 business calendar, and Decree-13 PII masking.

Invariants:
- 100% integer VND math (`int`, 0% `float`, 0% LLM math).
- Strict Vietnamese 2026 holiday calendar matching BTC reconciliation-rules.md.
- Mandatory Decree 13/2023/ND-CP PII redaction before prompts, logs, or API responses.
"""

from __future__ import annotations

import hashlib
import re
from datetime import date, datetime, timedelta
from functools import lru_cache
from typing import Any

_BPS_DENOMINATOR = 10_000
_BPS_HALF = 5_000

VN_HOLIDAYS_2026: frozenset[date] = frozenset(
    {
        date(2026, 1, 1),  # Tết Dương lịch
        date(2026, 2, 16),  # Tết Nguyên đán
        date(2026, 2, 17),
        date(2026, 2, 18),
        date(2026, 2, 19),
        date(2026, 2, 20),
        date(2026, 4, 26),  # Giỗ Tổ Hùng Vương
        date(2026, 4, 27),  # Nghỉ bù Giỗ Tổ
        date(2026, 4, 30),  # Ngày Giải phóng miền Nam
        date(2026, 5, 1),  # Ngày Quốc tế Lao động
        date(2026, 9, 2),  # Quốc khánh (03/09 là ngày làm việc theo chuẩn BTC)
    }
)

_VN_PHONE_RE = re.compile(r"(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)")
_LONG_ACCT_RE = re.compile(r"(?<!\d)\d{10,19}(?!\d)")

_PII_KEYS: dict[str, str] = {
    "buyer_name": "name",
    "customer_name": "name",
    "payer_name": "name",
    "buyer_phone": "phone",
    "customer_phone": "phone",
    "phone": "phone",
    "buyer_address": "address",
    "customer_address": "address",
    "address": "address",
    "buyer_account": "account",
    "bank_account_no": "account",
}


def require_strict_int(value: int, field_name: str = "amount_vnd") -> int:
    """Reject floats and booleans in monetary calculations."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{field_name} must be strict int VND, got {type(value).__name__}")
    return value


def as_int_vnd(val: Any) -> int:
    """Parse raw DB/CSV numeric string or integer into strict int VND without float conversion."""
    if val is None or val == "":
        return 0
    if isinstance(val, bool) or isinstance(val, float):
        raise TypeError(f"Float/bool disallowed in VND conversion: {val!r}")
    if isinstance(val, int):
        return val
    cleaned = (
        str(val)
        .strip()
        .replace(",", "")
        .replace(".", "")
        .replace("VND", "")
        .replace("₫", "")
        .replace("đ", "")
        .strip()
    )
    return int(cleaned) if cleaned else 0


def round_bps_vnd(amount_vnd: int, bps: int) -> int:
    """Exact HALF-UP integer basis-point fee calculation (`amount_vnd * bps / 10_000`)."""
    amt = require_strict_int(amount_vnd, "amount_vnd")
    rate = require_strict_int(bps, "bps")
    if amt == 0 or rate == 0:
        return 0
    prod = amt * rate
    if prod >= 0:
        return (prod + _BPS_HALF) // _BPS_DENOMINATOR
    return -((-prod + _BPS_HALF) // _BPS_DENOMINATOR)


def format_vnd(amount: int) -> str:
    """Format integer VND in standard Vietnamese dot-grouped notation (e.g. `418.460 ₫`)."""
    amt = require_strict_int(int(amount), "amount")
    sign = "-" if amt < 0 else ""
    return f"{sign}{abs(amt):,} ₫".replace(",", ".")


def is_business_day(d: date) -> bool:
    return d.weekday() < 5 and d not in VN_HOLIDAYS_2026


@lru_cache(maxsize=512)
def next_business_day(d: date) -> date:
    nxt = d + timedelta(days=1)
    while not is_business_day(nxt):
        nxt += timedelta(days=1)
    return nxt


def is_after_cutoff(ts: datetime, cutoff_hour: int, cutoff_minute: int = 0) -> bool:
    return (ts.hour, ts.minute, ts.second, ts.microsecond) > (cutoff_hour, cutoff_minute, 0, 0)


def btc_base_date(ts: datetime, cutoff_hour: int) -> date:
    """Resolve effective settlement T+0 base date per BTC reconciliation rules."""
    d = ts.date()
    if is_business_day(d) and ts.hour < cutoff_hour:
        return d
    return next_business_day(d)


@lru_cache(maxsize=2048)
def add_business_days_vn(start: date, days: int, after_cutoff: bool = False) -> date:
    if days < 0:
        raise ValueError("days must be non-negative")
    current = start
    if after_cutoff or (days > 0 and not is_business_day(current)):
        current = next_business_day(current)
    for _ in range(days):
        current = next_business_day(current)
    return current


def hash_pii_token(raw_value: str, salt: str = "revguard-nd13-v2") -> str:
    digest = hashlib.sha256(f"{salt}:{raw_value.strip()}".encode()).hexdigest()
    return f"pii_{digest[:10]}"


def mask_name(name: str | None) -> str:
    if not name:
        return "Khách lẻ"
    parts = [p for p in name.strip().split() if p]
    if not parts:
        return "Khách lẻ"
    if len(parts) == 1:
        return f"{parts[0][0]}***"
    return f"{parts[0]} {parts[1][0]}. ***"


def mask_phone(phone: str | None) -> str:
    if not phone:
        return "******"
    if "*" in phone:
        return phone
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 4:
        return "******"
    return f"{digits[:2]}{'*' * max(4, len(digits) - 4)}{digits[-2:]}"


def mask_account(account: str | None) -> str:
    if not account:
        return "****"
    s = account.strip()
    if len(s) <= 4:
        return "****"
    return f"****{s[-4:]}"


def mask_address(address: str | None) -> str:
    if not address:
        return "[MASKED_ADDRESS]"
    return f"[MASKED_ADDRESS:{hash_pii_token(address)[-6:]}]"


def scrub_free_text(text: str) -> str:
    if not text:
        return ""
    cleaned = _VN_PHONE_RE.sub(lambda m: mask_phone(m.group(0)), text)
    cleaned = _LONG_ACCT_RE.sub(lambda m: mask_account(m.group(0)), cleaned)
    return cleaned


def sanitize_pii(payload: Any) -> Any:
    """Recursively mask PII keys and scrub inline phones/accounts in strings."""
    if isinstance(payload, dict):
        out: dict[str, Any] = {}
        for k, v in payload.items():
            mode = _PII_KEYS.get(str(k).lower())
            if mode == "name" and isinstance(v, str):
                out[k] = mask_name(v)
            elif mode == "phone" and isinstance(v, str):
                out[k] = mask_phone(v)
            elif mode == "address" and isinstance(v, str):
                out[k] = mask_address(v)
            elif mode == "account" and isinstance(v, str):
                out[k] = mask_account(v)
            else:
                out[k] = sanitize_pii(v)
        return out
    if isinstance(payload, list):
        return [sanitize_pii(item) for item in payload]
    if isinstance(payload, str):
        return scrub_free_text(payload)
    return payload


def assert_no_raw_pii(serialized_text: str, raw_pii_values: list[str | None]) -> None:
    """Hard guardrail: raise ValueError if any raw buyer PII leaks into an LLM prompt."""
    for val in raw_pii_values:
        if not val or "*" in val or len(val.strip()) < 5:
            continue
        if val.strip() in serialized_text:
            raise ValueError(f"Chặn rò rỉ dữ liệu cá nhân Nghị định 13 (token={hash_pii_token(val)})")
