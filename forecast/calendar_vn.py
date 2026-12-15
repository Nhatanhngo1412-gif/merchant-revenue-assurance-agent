"""Vietnamese 2026 business-day calendar and cut-off helpers (100% deterministic)."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from functools import lru_cache


VN_HOLIDAYS_2026: frozenset[date] = frozenset(
    {
        date(2026, 1, 1),   # Tết Dương lịch
        date(2026, 2, 16),  # Tết Nguyên đán
        date(2026, 2, 17),
        date(2026, 2, 18),
        date(2026, 2, 19),
        date(2026, 2, 20),
        date(2026, 4, 26),  # Giỗ Tổ Hùng Vương
        date(2026, 4, 27),  # Nghỉ bù Giỗ Tổ
        date(2026, 4, 30),  # Ngày Giải phóng miền Nam
        date(2026, 5, 1),   # Ngày Quốc tế Lao động
        # Lưu ý theo reconciliation-rules.md (BTC): Quốc khánh chỉ nghỉ duy nhất 02/09/2026;
        # ngày 03/09/2026 là ngày làm việc bình thường (để ORD-00047 đặt 02/09 + 7 BD = 14/09).
        date(2026, 9, 2),   # Quốc khánh
    }
)


def is_business_day(d: date) -> bool:
    """Return True if d is Monday-Friday and not a Vietnamese public holiday in 2026."""
    return d.weekday() < 5 and d not in VN_HOLIDAYS_2026


@lru_cache(maxsize=512)
def next_business_day(d: date) -> date:
    """Return the first Vietnamese business day strictly after d."""
    nxt = d + timedelta(days=1)
    while not is_business_day(nxt):
        nxt += timedelta(days=1)
    return nxt


def is_after_cutoff(ts: datetime, cutoff_hour: int, cutoff_minute: int) -> bool:
    """Return True when timestamp wall-clock time is strictly past the contract cut-off."""
    return (ts.hour, ts.minute, ts.second, ts.microsecond) > (cutoff_hour, cutoff_minute, 0, 0)


def effective_start_date(ts: datetime, cutoff_hour: int, cutoff_minute: int) -> tuple[date, bool]:
    """Resolve effective business base date and whether timestamp passed cut-off."""
    after_cutoff = is_after_cutoff(ts, cutoff_hour, cutoff_minute)
    d = ts.date()
    if after_cutoff or not is_business_day(d):
        return next_business_day(d), after_cutoff
    return d, False


@lru_cache(maxsize=2048)
def add_business_days_vn(start: date, days: int, after_cutoff: bool = False) -> date:
    """Add `days` Vietnamese business days to `start`.

    If `after_cutoff` is True (or `start` falls on a non-business day when `days > 0`),
    the effective base date first rolls forward to the next Vietnamese business day.
    """
    if days < 0:
        raise ValueError("days must be non-negative")

    current = start
    if after_cutoff or (days > 0 and not is_business_day(current)):
        current = next_business_day(current)

    for _ in range(days):
        current = next_business_day(current)
    return current
