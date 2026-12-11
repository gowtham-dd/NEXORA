"""Schema drift detection: re-introspect, compare with the active blueprint, pause affected tools."""

from __future__ import annotations

import asyncio
import logging
import re
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.blueprint.service import active_blueprint
from app.connectors import connector_for_tenant
from app.core.db import SessionLocal
from app.discovery.profile import profile_database, schema_hash
from app.models import DbConnection, Tenant, Tool

log = logging.getLogger(__name__)


def _shape(objects: list[dict[str, Any]]) -> dict[str, set[str]]:
    return {o["name"]: {f["name"] for f in o["fields"] if f.get("presence", 1) >= 0.2} for o in objects}


def _references(spec: dict[str, Any], obj: str, field: str | None) -> bool:
    text = spec.get("sql") or str(spec.get("mongo"))
    if not re.search(rf'\b{re.escape(obj)}\b', text):
        return False
    return field is None or re.search(rf'\b{re.escape(field.split(".")[0])}\b', text) is not None


def check_drift(db: Session, tenant_id: str) -> dict[str, Any]:
    bp = active_blueprint(db, tenant_id)
    if bp is None:
        return {"drift": False, "reason": "no active blueprint"}
    conn = connector_for_tenant(db, tenant_id)
    try:
        objects = profile_database(conn)["objects"]
    finally:
        conn.close()
    new_hash = schema_hash(objects)
    db.query(DbConnection).filter_by(tenant_id=tenant_id, status="active").update({"last_checked_at": datetime.now(UTC)})
    if new_hash == bp.schema_hash:
        db.commit()
        return {"drift": False}

    old, new = _shape(bp.discovery["objects"]), _shape(objects)
    changes: list[dict[str, Any]] = []
    for obj in old.keys() - new.keys():
        changes.append({"object": obj, "field": None, "change": "removed table/collection"})
    for obj in old.keys() & new.keys():
        for f in old[obj] - new[obj]:
            changes.append({"object": obj, "field": f, "change": "field removed or renamed"})
        for f in new[obj] - old[obj]:
            changes.append({"object": obj, "field": f, "change": "field added"})

    affected = []
    for tool in db.query(Tool).filter_by(tenant_id=tenant_id, status="approved"):
        breaking = [c for c in changes if c["change"] != "field added" and _references(tool.spec, c["object"], c["field"])]
        if breaking:
            tool.status = "needs_revalidation"
            tool.validation_errors = [f"{c['object']}.{c['field'] or ''}: {c['change']}" for c in breaking]
            affected.append(tool.name)
    db.commit()
    log.warning("Schema drift for %s: %d changes, paused %s", tenant_id, len(changes), affected)
    return {"drift": True, "changes": changes, "paused_tools": affected}


async def drift_loop(interval: int) -> None:
    """Background loop started with the app. Swap for a scheduler/worker in production."""
    while True:
        await asyncio.sleep(interval)
        db = SessionLocal()
        try:
            for t in db.query(Tenant).all():
                try:
                    await asyncio.to_thread(check_drift, db, t.id)
                except Exception:  # noqa: BLE001
                    log.exception("Drift check failed for %s", t.id)
        finally:
            db.close()
