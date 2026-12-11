"""Stage 5: overview, calls, audit log, kill switch, drift check."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.blueprint.service import active_blueprint
from app.config import get_settings
from app.connectors import ConnectorError
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import Call, DbConnection, PhoneNumber, Tenant, Tool, ToolExecution, UsageLog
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


FEATURE_LABELS = {
    "discovery": "Connecting DB & Discovery",
    "tool_generation": "Tool Synthesis",
    "text_agent": "Text Agent Chat",
    "voice_live": "Voice Live AI",
    "twilio_call": "Twilio Voice",
}


@router.get("/usage")
def usage_summary(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    s = get_settings()
    rows = db.query(UsageLog).filter_by(tenant_id=tenant.id).order_by(UsageLog.created_at.desc()).all()
    by_model: dict[tuple[str, str], dict] = {}
    by_feature: dict[str, dict] = {}
    total_in = 0
    total_out = 0
    total_cost = 0.0
    voice_seconds = 0.0

    for r in rows:
        total_in += r.input_tokens
        total_out += r.output_tokens
        total_cost += r.cost_usd
        if r.feature in ("voice_live", "twilio_call"):
            voice_seconds += r.duration_seconds

        mkey = (r.model or "unknown", r.backend or "vertex")
        m = by_model.setdefault(mkey, {
            "model": mkey[0], "backend": mkey[1], "requests": 0,
            "input_tokens": 0, "output_tokens": 0, "total_tokens": 0,
            "cost_usd": 0.0, "duration_seconds": 0.0,
        })
        m["requests"] += 1
        m["input_tokens"] += r.input_tokens
        m["output_tokens"] += r.output_tokens
        m["total_tokens"] += r.total_tokens
        m["cost_usd"] = round(m["cost_usd"] + r.cost_usd, 6)
        m["duration_seconds"] = round(m["duration_seconds"] + r.duration_seconds, 2)

        f = by_feature.setdefault(r.feature, {
            "feature": r.feature,
            "label": FEATURE_LABELS.get(r.feature, r.feature),
            "requests": 0, "input_tokens": 0, "output_tokens": 0,
            "total_tokens": 0, "cost_usd": 0.0, "duration_seconds": 0.0,
        })
        f["requests"] += 1
        f["input_tokens"] += r.input_tokens
        f["output_tokens"] += r.output_tokens
        f["total_tokens"] += r.total_tokens
        f["cost_usd"] = round(f["cost_usd"] + r.cost_usd, 6)
        f["duration_seconds"] = round(f["duration_seconds"] + r.duration_seconds, 2)

    limit = float(tenant.credit_limit_usd or s.default_tenant_credit_limit_usd or 10.0)
    used = round(total_cost, 6)
    remaining = round(max(0.0, limit - used), 6)
    progress_pct = round(min(100.0, (used / limit) * 100.0), 2) if limit > 0 else 0.0

    return {
        "tenant_id": tenant.id,
        "tenant_name": tenant.name,
        "credit_limit_usd": limit,
        "used_usd": used,
        "remaining_usd": remaining,
        "progress_pct": progress_pct,
        "total_input_tokens": total_in,
        "total_output_tokens": total_out,
        "total_tokens": total_in + total_out,
        "voice_minutes": round(voice_seconds / 60.0, 2),
        "by_model": list(by_model.values()),
        "by_feature": list(by_feature.values()),
        "recent": [
            {
                "id": r.id, "feature": r.feature, "label": FEATURE_LABELS.get(r.feature, r.feature),
                "backend": r.backend, "model": r.model,
                "input_tokens": r.input_tokens, "output_tokens": r.output_tokens,
                "total_tokens": r.total_tokens, "cost_usd": r.cost_usd,
                "duration_seconds": r.duration_seconds, "created_at": r.created_at,
            }
            for r in rows[:20]
        ],
        "llm_config": {
            "backend": s.llm_backend,
            "vertex_project": s.vertex_project,
            "model": s.gemini_model,
            "live_model": s.gemini_live_model,
            "price_input_per_m": s.price_input_per_m,
            "price_output_per_m": s.price_output_per_m,
            "fallback_keys_count": len(s.fallback_api_keys),
        },
    }


class CreditLimitIn(BaseModel):
    credit_limit_usd: float = Field(gt=0, le=100000)


@router.post("/usage/limit")
def update_credit_limit(body: CreditLimitIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    tenant.credit_limit_usd = body.credit_limit_usd
    db.commit()
    return {"credit_limit_usd": tenant.credit_limit_usd}


@router.get("/twilio/balance")
def twilio_balance(tenant: Tenant = Depends(current_tenant)):
    s = get_settings()
    if not (s.twilio_account_sid and s.twilio_auth_token):
        return {
            "configured": False,
            "balance": None,
            "currency": None,
            "from_number": s.twilio_from_number or None,
            "default_to_number": s.twilio_default_to_number or None,
            "error": "Twilio credentials not configured",
        }
    try:
        from twilio.rest import Client

        bal = Client(s.twilio_account_sid, s.twilio_auth_token).balance.fetch()
        return {
            "configured": True,
            "balance": float(bal.balance),
            "currency": bal.currency,
            "from_number": s.twilio_from_number or None,
            "default_to_number": s.twilio_default_to_number or None,
            "error": None,
        }
    except Exception as e:  # noqa: BLE001
        return {
            "configured": True,
            "balance": None,
            "currency": None,
            "from_number": s.twilio_from_number or None,
            "default_to_number": s.twilio_default_to_number or None,
            "error": str(e),
        }
