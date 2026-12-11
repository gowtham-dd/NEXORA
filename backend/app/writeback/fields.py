"""The fixed shape of everything the agent writes. The model fills values; it never chooses columns."""

from __future__ import annotations

from typing import Any

# Order matters: it is the column order of the Google Sheet.
RECORD_FIELDS: list[tuple[str, str]] = [
    ("created_at", "Time (UTC)"),
    ("kind", "Type"),
    ("summary", "Summary"),
    ("details", "Details"),
    ("customer_name", "Customer name"),
    ("callback_number", "Callback number"),
    ("caller_number", "Caller ID"),
    ("verified", "Verified caller"),
    ("channel", "Channel"),
    ("call_id", "Call ID"),
    ("status", "Status"),
]
FIELD_NAMES = [f for f, _ in RECORD_FIELDS]
HEADERS = [h for _, h in RECORD_FIELDS]

CAPTURE_KINDS: dict[str, str] = {
    "order": "New orders or order changes",
    "booking": "Bookings, reservations and appointments",
    "callback": "Callback requests",
    "complaint": "Complaints and issues",
    "request": "Any other request or lead",
}
DEFAULT_CAPTURES = ["callback", "complaint", "request"]

MAX_PER_CALL = 5
LIMITS = {"summary": 300, "details": 1500, "customer_name": 120, "callback_number": 24}


def row_values(rec: Any) -> dict[str, Any]:
    return {
        "created_at": rec.created_at.strftime("%Y-%m-%d %H:%M:%S") if rec.created_at else "",
        "kind": rec.kind,
        "summary": rec.summary,
        "details": rec.details,
        "customer_name": rec.customer_name,
        "callback_number": rec.callback_number,
        "caller_number": rec.caller_number,
        "verified": "yes" if rec.verified else "no",
        "channel": rec.channel,
        "call_id": rec.call_id or "",
        "status": "new",
    }
