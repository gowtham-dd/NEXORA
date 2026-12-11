"""PII detection and masking. Runs before any sample value reaches the LLM."""

import re
from typing import Any

PII_NAME_TOKENS = {
    "phone": "phone", "mobile": "phone", "contact": "phone", "msisdn": "phone",
    "email": "email", "mail": "email",
    "name": "name", "fullname": "name", "firstname": "name", "lastname": "name",
    "address": "address", "street": "address", "addr": "address", "pincode": "address", "zip": "address",
    "aadhaar": "id_number", "aadhar": "id_number", "pan": "id_number", "passport": "id_number",
    "card": "payment", "cvv": "payment", "iban": "payment", "upi": "payment", "account": "payment",
    "dob": "dob", "birth": "dob", "password": "secret", "token": "secret",
}
NOT_PII_NAMES = {"username", "product_name", "productname", "room_name", "hotel_name", "service_name", "title"}

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)
PHONE_RE = re.compile(r"^\+?[\d\s\-()]{10,16}$")


def _tokens(field: str) -> list[str]:
    leaf = field.split(".")[-1]
    leaf = re.sub(r"([a-z])([A-Z])", r"\1_\2", leaf).lower()
    return [t for t in re.split(r"[_\-\s]+", leaf) if t]


def pii_kind(field: str, values: list[Any]) -> str | None:
    """Return the PII category of a field, or None."""
    leaf = field.split(".")[-1].lower()
    if leaf in NOT_PII_NAMES:
        return None
    toks = _tokens(field)
    joined = "".join(toks)
    for tok in [joined, *reversed(toks)]:  # the last word wins: contact_email is an email
        if tok in PII_NAME_TOKENS:
            # "name" on a non-person table (e.g. products.name) is handled by callers via NOT_PII_NAMES
            return PII_NAME_TOKENS[tok]
    strs = [str(v) for v in values if isinstance(v, str)]
    if strs:
        if sum(bool(EMAIL_RE.match(s)) for s in strs) / len(strs) > 0.8:
            return "email"
        if sum(bool(PHONE_RE.match(s)) and sum(c.isdigit() for c in s) >= 10 for s in strs) / len(strs) > 0.8:
            return "phone"
    return None


def mask_value(kind: str, value: Any, index: int = 0) -> str:
    if value is None:
        return "null"
    s = str(value)
    if kind == "phone":
        digits = re.sub(r"\D", "", s)
        return f"+{digits[:-10]} {digits[-10:-8]}XXXXXX{digits[-2:]}" if len(digits) >= 10 else "XXXXXXXXXX"
    if kind == "email":
        user, _, domain = s.partition("@")
        return f"{user[:1]}***@{domain or 'example.com'}"
    if kind == "name":
        return f"<NAME_{index + 1}>"
    return f"<{kind.upper()}>"


def mask_rows(rows: list[dict[str, Any]], pii: dict[str, str]) -> list[dict[str, Any]]:
    out = []
    for i, r in enumerate(rows):
        out.append({k: (mask_value(pii[k], v, i) if k in pii else v) for k, v in r.items()})
    return out
