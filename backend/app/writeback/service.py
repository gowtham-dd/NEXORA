"""Write-back: the one path by which a voice agent writes anything.

1. The agent calls the built-in `record_request` tool with fixed fields.
2. The record is stored in NEXORA first (outbox), so nothing is lost if the target is down.
3. It is delivered to the owner's chosen target: their Google Sheet (default) or one DB table.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.orm import Session as DbSession

from app.core.crypto import decrypt
from app.models import AgentRecord, WriteTarget
from app.writeback import dbtarget, sheets
from app.writeback.fields import CAPTURE_KINDS, DEFAULT_CAPTURES, FIELD_NAMES, LIMITS, MAX_PER_CALL, row_values

log = logging.getLogger(__name__)


def get_target(db: DbSession, tenant_id: str) -> WriteTarget:
    t = db.query(WriteTarget).filter_by(tenant_id=tenant_id).first()
    if t is None:
        t = WriteTarget(tenant_id=tenant_id, kind="sheets", captures=list(DEFAULT_CAPTURES))
        db.add(t)
        db.commit()
    return t


def target_ready(t: WriteTarget) -> bool:
    if t.kind == "sheets":
        return bool(t.encrypted_google_refresh and t.spreadsheet_id)
    if t.kind == "database":
        return bool(t.encrypted_url and t.table and t.column_map)
    return False


def target_out(t: WriteTarget) -> dict[str, Any]:
    from app.config import get_settings

    return {
        "kind": t.kind,
        "ready": target_ready(t),
        "captures": t.captures or [],
        "capture_options": CAPTURE_KINDS,
        "fields": FIELD_NAMES,
        "sheets": {
            "oauth_configured": get_settings().google_oauth_enabled,
            "connected": bool(t.encrypted_google_refresh),
            "google_email": t.google_email,
            "spreadsheet_url": t.spreadsheet_url,
        },
        "database": {
            "db_type": t.db_type, "url": t.display_url, "table": t.table,
            "column_map": t.column_map or {}, "privilege_check": t.privilege_check or {},
        },
        "last_error": t.last_error,
    }


def declaration(captures: list[str]) -> dict[str, Any]:
    kinds = captures or list(DEFAULT_CAPTURES)
    return {
        "name": "record_request",
        "description": (
            "Save something the caller wants done so the team can act on it: "
            + "; ".join(f"{k} = {CAPTURE_KINDS.get(k, k)}" for k in kinds)
            + ". Read the summary back to the caller and get a yes before calling this."
        ),
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": kinds, "description": "Type of record"},
                "summary": {"type": "string", "description": "One sentence: what the caller wants"},
                "details": {"type": "string", "description": "Key facts: items, quantities, dates, IDs, preferences"},
                "customer_name": {"type": "string", "description": "Name the caller gave, if any"},
                "callback_number": {"type": "string", "description": "Number to call back, if different from caller ID"},
            },
            "required": ["kind", "summary"],
        },
    }


def deliver(db: DbSession, t: WriteTarget, rec: AgentRecord) -> None:
    values = row_values(rec)
    if not target_ready(t):
        # Kept in NEXORA's log; pushed to the Sheet/table by retry_pending once it is connected.
        rec.destination, rec.delivered = "nexora", False
        rec.error = "Destination not connected yet; saved in NEXORA"
        db.commit()
        return
    rec.destination = t.kind
    try:
        if rec.destination == "sheets":
            sheets.append_row(decrypt(t.encrypted_google_refresh), t.spreadsheet_id, [str(values[f]) for f in FIELD_NAMES])
        elif rec.destination == "database":
            dbtarget.insert(decrypt(t.encrypted_url), t.table, t.column_map, values)
        rec.delivered, rec.error = True, ""
        t.last_error = ""
    except Exception as e:  # noqa: BLE001  (record stays in the outbox; retried from the dashboard)
        rec.delivered, rec.error = False, str(e)[:300]
        t.last_error = rec.error
        log.warning("Write-back to %s failed for %s: %s", rec.destination, t.tenant_id, e)
    db.commit()


def record(db: DbSession, tenant_id: str, session: Any, args: dict[str, Any]) -> dict[str, Any]:
    t = get_target(db, tenant_id)
    if t.kind == "none":
        return {"saved": False, "message": "Saving requests is turned off. Offer to transfer the caller instead."}
    kinds = t.captures or list(DEFAULT_CAPTURES)
    kind = str(args.get("kind", "")).strip().lower()
    if kind not in kinds:
        return {"saved": False, "message": f"You can only save: {', '.join(kinds)}."}
    summary = str(args.get("summary", "")).strip()
    if len(summary) < 5:
        return {"saved": False, "message": "Ask the caller what they need first."}
    saved_this_call = sum(1 for e in session.transcript if e["who"] == "system" and e["text"].startswith("Saved "))
    if saved_this_call >= MAX_PER_CALL:
        return {"saved": False, "message": "Too many records in one call. Transfer the caller to the team."}

    def clip(key: str) -> str:
        return str(args.get(key, "") or "").strip()[: LIMITS[key]]

    rec = AgentRecord(
        tenant_id=tenant_id, call_id=session.call_id, channel=session.channel, kind=kind,
        summary=clip("summary"), details=clip("details"), customer_name=clip("customer_name"),
        callback_number=clip("callback_number"), caller_number=session.from_number,
        verified=session.ctx.verified_identity is not None,
    )
    db.add(rec)
    db.flush()
    deliver(db, t, rec)
    session.log("system", f"Saved {kind} → {rec.destination}{'' if rec.delivered else ' (queued, delivery failed)'}")
    return {"saved": True, "reference": rec.id[-6:].upper(),
            "message": "Saved. Tell the caller the team will follow up and give them the reference."}


def retry_pending(db: DbSession, tenant_id: str) -> int:
    t = get_target(db, tenant_id)
    n = 0
    for rec in db.query(AgentRecord).filter_by(tenant_id=tenant_id, delivered=False).order_by(AgentRecord.created_at):
        deliver(db, t, rec)
        n += int(rec.delivered)
    return n
