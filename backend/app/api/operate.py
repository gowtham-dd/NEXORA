"""Stage 5: overview, calls, audit log, kill switch, drift check."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.blueprint.service import active_blueprint
from app.connectors import ConnectorError
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import Call, DbConnection, PhoneNumber, Tenant, Tool, ToolExecution
from app.ops.drift import check_drift

router = APIRouter(tags=["operate"])


@router.get("/overview")
def overview(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    since = datetime.now(UTC) - timedelta(days=1)
    calls = db.query(Call).filter(Call.tenant_id == tenant.id, Call.started_at >= since).all()
    total = len(calls)
    resolved = sum(1 for c in calls if c.outcome == "resolved")
    execs = db.query(ToolExecution).filter(
        ToolExecution.tenant_id == tenant.id, ToolExecution.created_at >= since, ToolExecution.call_id != "test-run"
    ).all()
    tools = db.query(Tool).filter_by(tenant_id=tenant.id).all()
    conn = db.query(DbConnection).filter_by(tenant_id=tenant.id, status="active").first()
    bp = active_blueprint(db, tenant.id)
    number = db.query(PhoneNumber).filter_by(tenant_id=tenant.id, active=True).first()
    return {
        "calls_24h": total,
        "resolved_rate": round(resolved / total, 3) if total else None,
        "escalations_24h": sum(1 for c in calls if c.outcome == "escalated"),
        "avg_tool_latency_ms": round(sum(e.latency_ms for e in execs) / len(execs)) if execs else None,
        "setup": {
            "database_connected": conn is not None,
            "discovery_done": bp is not None or any(True for _ in tools),
            "tools_approved": sum(1 for t in tools if t.status == "approved"),
            "tools_waiting": sum(1 for t in tools if t.status == "passed"),
            "tools_with_issues": sum(1 for t in tools if t.status in ("failed", "needs_revalidation")),
            "agent_live": bp is not None and number is not None and not tenant.paused,
        },
        "phone_number": number.e164_number if number else None,
        "blueprint_version": bp.version if bp else None,
        "paused": tenant.paused,
    }


@router.get("/calls")
def list_calls(limit: int = 50, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    rows = db.query(Call).filter_by(tenant_id=tenant.id).order_by(Call.started_at.desc()).limit(min(limit, 200)).all()
    return [
        {"id": c.id, "channel": c.channel, "from": c.from_number, "verified": c.verified, "outcome": c.outcome,
         "started_at": c.started_at, "ended_at": c.ended_at, "turns": len(c.transcript or [])}
        for c in rows
    ]


@router.get("/calls/{call_id}")
def get_call(call_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    c = db.query(Call).filter_by(id=call_id, tenant_id=tenant.id).first()
    if not c:
        raise HTTPException(404, "Call not found")
    return {"id": c.id, "channel": c.channel, "from": c.from_number, "verified": c.verified, "outcome": c.outcome,
            "started_at": c.started_at, "ended_at": c.ended_at, "transcript": c.transcript}


@router.get("/audit")
def audit(limit: int = 100, include_tests: bool = False, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    q = db.query(ToolExecution).filter(ToolExecution.tenant_id == tenant.id)
    if not include_tests:
        q = q.filter(ToolExecution.call_id != "test-run")
    rows = q.order_by(ToolExecution.created_at.desc()).limit(min(limit, 500)).all()
    return [
        {"time": e.created_at, "tool": e.tool_name, "call_id": e.call_id, "params": e.params,
         "rows": e.row_count, "latency_ms": e.latency_ms, "ok": not e.error, "error": e.error}
        for e in rows
    ]


@router.post("/tenant/pause")
def pause(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    tenant.paused = True
    db.commit()
    return {"paused": True}


@router.post("/tenant/resume")
def resume(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    tenant.paused = False
    db.commit()
    return {"paused": False}


@router.post("/ops/drift-check")
def drift_check(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    try:
        return check_drift(db, tenant.id)
    except ConnectorError as e:
        raise HTTPException(409, str(e)) from e
