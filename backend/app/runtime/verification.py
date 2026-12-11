"""Caller verification. Queries here are built by the platform, never by the LLM."""

from __future__ import annotations

import re
from typing import Any

from app.connectors.base import Connector, ConnectorError
from app.tools.executor import match_pattern


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s or "")


def _owned_objects(discovery: dict[str, Any]) -> list[tuple[str, str]]:
    ident = discovery.get("identity") or {}
    return [
        (r["from_object"], r["from_field"])
        for r in discovery.get("relationships", [])
        if r["status"] == "accepted" and r["to_object"] == ident.get("object") and r["to_field"] == ident.get("key")
    ]


def verify_by_caller_id(conn: Connector, discovery: dict[str, Any], from_number: str) -> tuple[Any, str] | None:
    """Silent check: the number calling matches exactly one customer's registered phone."""
    ident = discovery.get("identity")
    last10 = _digits(from_number)[-10:]
    if not ident or len(last10) < 10:
        return None
    fields = [ident["key"]] + ([ident["name_field"]] if ident.get("name_field") else [])
    try:
        rows = conn.find_rows(ident["object"], {}, fields, limit=2, suffix_match=(ident["phone_field"], last10))
    except ConnectorError:
        return None
    if len(rows) != 1:
        return None
    return rows[0][ident["key"]], str(rows[0].get(ident.get("name_field") or "", "") or "")


def verify_with_record(conn: Connector, discovery: dict[str, Any], record_id: str, last4: str) -> tuple[Any, str] | None:
    """Caller gives a record ID (order, booking) and the last 4 digits of the registered phone."""
    ident = discovery.get("identity")
    last4 = _digits(last4)[-4:]
    if not ident or len(last4) != 4:
        return None
    objects = {o["name"]: o for o in discovery.get("objects", [])}
    for obj, owner_field in _owned_objects(discovery):
        for f in objects.get(obj, {}).get("fields", []):
            rid = match_pattern(str(record_id), f["pattern"]) if f.get("pattern") else None
            if rid is None:
                continue
            try:
                rec = conn.find_rows(obj, {f["name"]: rid}, [owner_field], limit=1)
                if not rec:
                    continue
                owner = rec[0][owner_field]
                fields = [ident["key"]] + ([ident["name_field"]] if ident.get("name_field") else [])
                person = conn.find_rows(ident["object"], {ident["key"]: owner}, fields, limit=1,
                                        suffix_match=(ident["phone_field"], last4))
            except ConnectorError:
                continue
            if person:
                return person[0][ident["key"]], str(person[0].get(ident.get("name_field") or "", "") or "")
    return None
