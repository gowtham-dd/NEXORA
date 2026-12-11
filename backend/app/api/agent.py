"""Stage 4: blueprint, agent settings, phone numbers and the text test console."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session as DbSession

from app.blueprint.service import active_blueprint, default_agent_config, publish, working_blueprint
from app.config import get_settings
from app.connectors import connector_for_tenant
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import Blueprint, Call, PhoneNumber, Tenant
from app.runtime import agent
from app.runtime.session import SESSIONS, Session, new_session_id
from app.runtime.verification import verify_by_caller_id
from app.schemas import AgentConfigIn, ChatIn, NumberIn
from app.tools.executor import CallContext

router = APIRouter(tags=["agent"])


def bp_out(bp: Blueprint) -> dict:
    return {"id": bp.id, "version": bp.version, "status": bp.status, "agent_config": bp.agent_config,
            "schema_hash": bp.schema_hash, "created_at": bp.created_at}


@router.get("/blueprints")
def list_blueprints(tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    rows = db.query(Blueprint).filter_by(tenant_id=tenant.id).order_by(Blueprint.version.desc()).all()
    return [bp_out(b) for b in rows]


@router.post("/blueprints/publish")
def publish_blueprint(tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    return bp_out(publish(db, tenant))


@router.get("/agent/config")
def get_config(tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    bp = working_blueprint(db, tenant.id)
    return {**default_agent_config(tenant), **(bp.agent_config or {})}


@router.put("/agent/config")
def put_config(body: AgentConfigIn, tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    """Saved to the working blueprint; takes effect on the phone line after publishing."""
    bp = working_blueprint(db, tenant.id)
    cfg = {**default_agent_config(tenant), **(bp.agent_config or {})}
    cfg.update(body.model_dump(exclude_none=True))
    bp.agent_config = cfg
    if body.escalation_number is not None:
        tenant.escalation_number = body.escalation_number
    db.commit()
    return cfg


@router.get("/numbers")
def list_numbers(tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    return [{"id": n.id, "number": n.e164_number, "active": n.active, "twilio_sid": n.twilio_sid}
            for n in db.query(PhoneNumber).filter_by(tenant_id=tenant.id)]


@router.post("/numbers/assign")
def assign_number(body: NumberIn, tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    """Map a Twilio number you own to this tenant and point its voice webhook at NEXORA."""
    existing = db.query(PhoneNumber).filter_by(e164_number=body.e164_number).first()
    if existing and existing.tenant_id != tenant.id:
        raise HTTPException(409, "This number belongs to another organization")
    s = get_settings()
    sid, webhook = "", f"{s.public_base_url.rstrip('/')}/twilio/voice"
    if s.twilio_account_sid and s.twilio_auth_token:
        from twilio.rest import Client

        client = Client(s.twilio_account_sid, s.twilio_auth_token)
        matches = client.incoming_phone_numbers.list(phone_number=body.e164_number, limit=1)
        if not matches:
            raise HTTPException(404, "That number is not in your Twilio account")
        matches[0].update(voice_url=webhook, voice_method="POST")
        sid = matches[0].sid
    n = existing or PhoneNumber(tenant_id=tenant.id, e164_number=body.e164_number)
    n.twilio_sid, n.active = sid, True
    db.add(n)
    db.commit()
    return {"number": n.e164_number, "webhook": webhook, "twilio_configured": bool(sid)}


@router.post("/chat")
def chat(body: ChatIn, tenant: Tenant = Depends(current_tenant), db: DbSession = Depends(get_db)):
    """Text console using the same tools, rules and verification as the phone line."""
    bp = active_blueprint(db, tenant.id)
    if bp is None:
        raise HTTPException(409, "Publish a blueprint first")
    s = SESSIONS.get(body.session_id or "")
    if s is None or s.tenant_id != tenant.id:
        call = Call(tenant_id=tenant.id, channel="chat", from_number=body.caller_number or "")
        db.add(call)
        db.commit()
        s = Session(id=new_session_id(), tenant_id=tenant.id, blueprint_id=bp.id, call_id=call.id, channel="chat",
                    ctx=CallContext(tenant_id=tenant.id, call_id=call.id), from_number=body.caller_number or "")
        SESSIONS[s.id] = s
    conn = connector_for_tenant(db, tenant.id)
    try:
        if s.from_number and s.ctx.verified_identity is None and not s.transcript:
            found = verify_by_caller_id(conn, bp.discovery, s.from_number)
            if found:
                s.ctx.verified_identity, s.ctx.identity_label = found
                s.log("system", "Caller verified by phone number match")
        start = len(s.transcript)
        text = agent.reply(db, conn, tenant, bp, s, body.message)
    finally:
        conn.close()
    call = db.get(Call, s.call_id)
    call.transcript = list(s.transcript)
    call.verified = s.ctx.verified_identity is not None
    call.outcome = "escalated" if s.transfer_requested else "resolved"
    db.commit()
    return {
        "session_id": s.id,
        "reply": text,
        "verified": s.ctx.verified_identity is not None,
        "events": [e for e in s.transcript[start:] if e["who"] in ("tool", "system")],
    }
