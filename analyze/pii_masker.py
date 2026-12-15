"""PII masking & de-identification before LLM prompts, logs, and API responses (US-03).

Aligned with Decree 13/2023/ND-CP & Law 91/2025/QH15:
- Buyer names, phone numbers, street addresses, and bank/card account numbers are
  masked or deterministically hashed before reaching prompts, logs, or UI payloads.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, Optional

from pydantic import BaseModel

from data.schemas import OrderRecord


_VN_PHONE_RE = re.compile(r"(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)")
_LONG_ACCT_RE = re.compile(r"(?<!\d)\d{10,19}(?!\d)")

_PII_FIELD_HANDLERS = {
    "buyer_name": "name",
    "buyer_phone": "phone",
    "buyer_address": "address",
    "buyer_account": "account",
    "customer_name": "name",
    "customer_phone": "phone",
    "customer_address": "address",
    "phone": "phone",
    "address": "address",
}


def hash_pii_token(raw_value: str, salt: str = "revguard-pii-v1") -> str:
    """Return deterministic non-reversible 12-char hex token for de-identified linking."""
    digest = hashlib.sha256(f"{salt}:{raw_value.strip()}".encode("utf-8")).hexdigest()
    return f"pii_{digest[:12]}"


def mask_name(name: Optional[str]) -> Optional[str]:
    """Mask full Vietnamese/Latin name keeping only family name + masked initial."""
    if not name:
        return name
    parts = [p for p in name.strip().split() if p]
    if len(parts) == 1:
        return f"{parts[0][0]}***"
    return f"{parts[0]} {parts[1][0]}. ***"


def mask_phone(phone: Optional[str]) -> Optional[str]:
    """Mask phone keeping prefix + last 2 digits (e.g. 09******34)."""
    if not phone:
        return phone
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 4:
        return "******"
    return f"{digits[:2]}{'*' * max(4, len(digits) - 4)}{digits[-2:]}"


def mask_account(account: Optional[str]) -> Optional[str]:
    """Mask bank/card account keeping only last 4 digits (e.g. ****1234)."""
    if not account:
        return account
    digits = re.sub(r"\D", "", account)
    if len(digits) <= 4:
        return "****"
    return f"{'*' * (len(digits) - 4)}{digits[-4:]}"


def mask_address(address: Optional[str]) -> Optional[str]:
    """Replace street address with non-identifying redaction token."""
    if not address:
        return address
    return f"[MASKED_ADDRESS:{hash_pii_token(address)[-6:]}]"


def scrub_free_text(text: str) -> str:
    """Scrub inline VN phone numbers and 10–19 digit account numbers from memos/narrations."""
    if not text:
        return text
    cleaned = _VN_PHONE_RE.sub(lambda m: mask_phone(m.group(0)) or "******", text)
    cleaned = _LONG_ACCT_RE.sub(lambda m: mask_account(m.group(0)) or "****", cleaned)
    return cleaned


def mask_order_record(order: OrderRecord) -> OrderRecord:
    """Return a PII-masked copy of an OrderRecord safe for prompts and logs."""
    return order.model_copy(
        update={
            "buyer_name": mask_name(order.buyer_name),
            "buyer_phone": mask_phone(order.buyer_phone),
            "buyer_address": mask_address(order.buyer_address),
            "buyer_account": mask_account(order.buyer_account),
        }
    )


def sanitize_payload(data: Any) -> Any:
    """Recursively mask known PII fields and scrub inline PII in free-text strings."""
    if isinstance(data, OrderRecord):
        return mask_order_record(data)
    if isinstance(data, BaseModel):
        dumped = data.model_dump(mode="json")
        return sanitize_payload(dumped)
    if isinstance(data, dict):
        sanitized: dict[str, Any] = {}
        for k, v in data.items():
            handler = _PII_FIELD_HANDLERS.get(str(k).lower())
            if handler == "name" and isinstance(v, str):
                sanitized[k] = mask_name(v)
            elif handler == "phone" and isinstance(v, str):
                sanitized[k] = mask_phone(v)
            elif handler == "address" and isinstance(v, str):
                sanitized[k] = mask_address(v)
            elif handler == "account" and isinstance(v, str):
                sanitized[k] = mask_account(v)
            else:
                sanitized[k] = sanitize_payload(v)
        return sanitized
    if isinstance(data, list):
        return [sanitize_payload(item) for item in data]
    if isinstance(data, str):
        return scrub_free_text(data)
    return data


def assert_no_raw_pii(serialized_text: str, raw_pii_values: list[Optional[str]]) -> None:
    """Raise AssertionError if any raw buyer PII value appears verbatim in output."""
    for val in raw_pii_values:
        if not val or len(val.strip()) < 4:
            continue
        if val.strip() in serialized_text:
            raise AssertionError(f"PII leak detected in output payload (token={hash_pii_token(val)})")
