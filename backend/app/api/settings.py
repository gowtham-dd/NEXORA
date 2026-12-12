"""Owner-controlled permissions: which tables the AI may read, and where (if anywhere) it may write."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.config import get_settings
from app.connectors import ConnectorError, make_connector, scrub
from app.core.crypto import decrypt, encrypt, redact_url
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import AgentRecord, Blueprint, DbConnection, Tenant, Tool
from app.ops.drift import _references
from app.schemas import ReadScopeIn, WriteDatabaseIn, WriteSettingsIn
from app.writeback import dbtarget, sheets
from app.writeback.fields import FIELD_NAMES
from app.writeback.service import get_target, record, retry_pending, target_out

router = APIRouter(tags=["settings"])


# ------------------------------------------------------------------ read scope
def _active_connection(db: Session, tenant_id: str) -> DbConnection:
    c = db.query(DbConnection).filter_by(tenant_id=tenant_id, status="active").first()
    if c is None:
        raise HTTPException(409, "Connect a database first")
    return c


@router.get("/settings/read-scope")
def get_read_scope(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    c = _active_connection(db, tenant.id)
    conn = make_connector(decrypt(c.encrypted_url))  # unscoped: the owner needs to see everything to choose
    try:
        visible = c.privilege_check.get("readable_objects") or conn.list_objects()
    except ConnectorError as e:
        raise HTTPException(502, f"Could not list tables: {e}") from e
    finally:
        conn.close()
    bp = (db.query(Blueprint).filter(Blueprint.tenant_id == tenant.id, Blueprint.status.in_(["draft", "active"]))
          .order_by(Blueprint.version.desc()).first())
    discovered = sorted(o["name"] for o in (bp.discovery.get("objects", []) if bp else []))
    scope = c.read_scope
    allowed = sorted(set(visible) & set(scope)) if scope else sorted(visible)
    rows = {o["name"]: o.get("row_count", 0) for o in (bp.discovery.get("objects", []) if bp else [])}
    return {
        "db_type": c.db_type,
        "objects": [{"name": n, "allowed": n in allowed, "rows": rows.get(n)} for n in sorted(visible)],
        "all_allowed": not scope,
        "discovery_stale": bool(bp) and discovered != allowed,
    }


@router.put("/settings/read-scope")
def put_read_scope(body: ReadScopeIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    c = _active_connection(db, tenant.id)
    visible = set(c.privilege_check.get("readable_objects") or [])
    if not visible:
        conn = make_connector(decrypt(c.encrypted_url))
        try:
            visible = set(conn.list_objects())
        except ConnectorError as e:
            raise HTTPException(502, f"Could not list tables: {e}") from e
        finally:
            conn.close()
    if (unknown := set(body.objects) - visible):
        raise HTTPException(400, f"Not visible to the read-only user: {', '.join(sorted(unknown))}")
    scope = sorted(set(body.objects))
    c.read_scope = None if visible and set(scope) == visible else scope

    # Enforce immediately: live tools that touch a table the owner just removed stop working now.
    removed = visible - set(scope)
    paused = []
    for tool in db.query(Tool).filter(Tool.tenant_id == tenant.id, Tool.status.in_(["approved", "passed"])):
        hit = [o for o in removed if _references(tool.spec, o, None)]
        if hit:
            tool.status = "needs_revalidation"
            tool.validation_errors = [f"{o}: removed from the AI's read access" for o in hit]
            paused.append(tool.name)
    db.commit()
    return {"objects": scope, "paused_tools": paused, "rediscover": True}


# ------------------------------------------------------------------ write target
@router.get("/settings/write")
def get_write(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    return target_out(get_target(db, tenant.id))


@router.put("/settings/write")
def put_write(body: WriteSettingsIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = get_target(db, tenant.id)
    t.kind = body.kind
    if body.captures is not None:
        t.captures = list(dict.fromkeys(body.captures))
    db.commit()
    return target_out(t)


SYNONYMS = {
    "created_at": ["created_at", "created", "timestamp", "time", "date", "logged_at"],
    "kind": ["kind", "type", "category", "request_type"],
    "summary": ["summary", "title", "subject", "description", "request"],
    "details": ["details", "notes", "note", "body", "message", "items"],
    "customer_name": ["customer_name", "name", "caller_name", "full_name", "customer"],
    "callback_number": ["callback_number", "phone", "contact_number", "mobile", "callback"],
    "caller_number": ["caller_number", "caller_id", "from_number"],
    "verified": ["verified", "is_verified"],
    "channel": ["channel", "source"],
    "call_id": ["call_id", "call_ref", "reference"],
    "status": ["status", "state"],
}


def _auto_map(columns: list[str]) -> dict[str, str]:
    norm = {re.sub(r"[^a-z0-9]", "_", c.lower()): c for c in columns}
    out: dict[str, str] = {}
    used: set[str] = set()
    for f in FIELD_NAMES:
        for cand in SYNONYMS.get(f, [f]):
            col = norm.get(cand)
            if col and col not in used:
                out[f] = col
                used.add(col)
                break
    return out


@router.put("/settings/write/database")
def put_write_database(body: WriteDatabaseIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = get_target(db, tenant.id)
    url = body.url or (decrypt(t.encrypted_url) if t.encrypted_url else "")
    if not url:
        raise HTTPException(400, "Give a connection URL for the write table")
    read = db.query(DbConnection).filter_by(tenant_id=tenant.id, status="active").first()
    if read and decrypt(read.encrypted_url) == url:
        raise HTTPException(400, "Use a separate credential for writing. The read connection must stay read-only.")
    try:
        info = dbtarget.inspect_target(url, body.table)
    except ConnectorError as e:
        raise HTTPException(400, f"Could not open the write table: {scrub(str(e), url)}") from None
    if not info["exists"]:
        raise HTTPException(404, f"No table or collection named {body.table}. Found: {', '.join(info['objects'][:12])}")
    columns = info["columns"]
    if body.column_map is not None:
        bad = {c for c in body.column_map.values() if c} - set(columns)
        if bad and info["db_type"] != "mongo":
            raise HTTPException(400, f"Unknown columns: {', '.join(sorted(bad))}")
        cmap = {k: v for k, v in body.column_map.items() if k in FIELD_NAMES and v}
    else:
        cmap = _auto_map(columns) if columns else {f: f for f in FIELD_NAMES}
    t.kind, t.db_type, t.table, t.column_map = "database", info["db_type"], body.table, cmap
    t.encrypted_url, t.display_url = encrypt(url), redact_url(url)
    t.privilege_check = {"also_writable": info["also_writable"]}
    db.commit()
    return {**target_out(t), "columns": columns,
            "warning": (f"This credential can also write to {len(info['also_writable'])} other table(s). "
                        "Use a user limited to this one table." if info["also_writable"] else ""),
            "script": dbtarget.writer_script(info["db_type"], body.table)}


@router.get("/settings/write/script")
def write_script(db_type: str = "postgres", table: str = "nexora_requests", tenant: Tenant = Depends(current_tenant)):
    return {"script": dbtarget.writer_script(db_type, re.sub(r"[^A-Za-z0-9_]", "", table) or "nexora_requests")}


@router.post("/settings/write/test")
def write_test(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    from app.runtime.session import Session as CallSession
    from app.tools.executor import CallContext

    t = get_target(db, tenant.id)
    if t.kind == "none":
        raise HTTPException(409, "Writing is turned off")
    s = CallSession(id="test", tenant_id=tenant.id, blueprint_id="", call_id=None, channel="test",
                    ctx=CallContext(tenant_id=tenant.id))
    kind = (t.captures or ["request"])[0]
    out = record(db, tenant.id, s, {"kind": kind, "summary": "Test row from NEXORA settings",
                                    "details": "Safe to delete", "customer_name": "Test"})
    rec = db.query(AgentRecord).filter_by(tenant_id=tenant.id).order_by(AgentRecord.created_at.desc()).first()
    return {**out, "delivered": bool(rec and rec.delivered), "destination": rec.destination if rec else "",
            "error": rec.error if rec else ""}


# ------------------------------------------------------------------ records
@router.get("/records")
def list_records(limit: int = 50, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    rows = (db.query(AgentRecord).filter_by(tenant_id=tenant.id)
            .order_by(AgentRecord.created_at.desc()).limit(max(1, min(limit, 200))).all())
    return [{"id": r.id, "kind": r.kind, "summary": r.summary, "details": r.details, "customer_name": r.customer_name,
             "callback_number": r.callback_number, "verified": r.verified, "channel": r.channel,
             "destination": r.destination, "delivered": r.delivered, "error": r.error, "created_at": r.created_at}
            for r in rows]


@router.post("/records/retry")
def retry_records(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    return {"delivered": retry_pending(db, tenant.id)}


# ------------------------------------------------------------------ Google
@router.get("/google/oauth/start")
def google_start(tenant: Tenant = Depends(current_tenant)):
    try:
        return {"url": sheets.auth_url(tenant.id, tenant.email)}
    except sheets.SheetsError as e:
        raise HTTPException(409, str(e)) from e


@router.get("/google/oauth/callback", include_in_schema=False)
def google_callback(code: str = "", state: str = "", error: str = "", db: Session = Depends(get_db)):
    front = f"{get_settings().frontend_base_url.rstrip('/')}/app/settings"
    if error or not code:
        return RedirectResponse(f"{front}?google=denied")
    try:
        tenant_id = sheets.tenant_from_state(state)
        tenant = db.get(Tenant, tenant_id)
        if tenant is None:
            raise sheets.SheetsError("Unknown organization")
        refresh, access, email = sheets.exchange_code(code)
        t = get_target(db, tenant_id)
        if t.google_email and email and t.google_email != email:
            t.spreadsheet_id, t.spreadsheet_url = "", ""  # different account: drive.file cannot reach the old Sheet
        t.encrypted_google_refresh, t.google_email = encrypt(refresh), email
        if not t.spreadsheet_id:
            t.spreadsheet_id, t.spreadsheet_url = sheets.create_log_sheet(access, f"NEXORA · {tenant.name} · Voice agent log")
        t.kind, t.last_error = "sheets", ""
        db.commit()
        retry_pending(db, tenant_id)
    except sheets.SheetsError:
        return RedirectResponse(f"{front}?google=error")
    return RedirectResponse(f"{front}?google=connected")


@router.post("/google/disconnect")
def google_disconnect(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = get_target(db, tenant.id)
    t.encrypted_google_refresh = ""  # the Sheet stays in their Drive; reconnecting the same account reuses it
    db.commit()
    return target_out(t)
