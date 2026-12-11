"""Twilio voice webhook and Media Stream WebSocket."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, WebSocket
from sqlalchemy.orm import Session
from twilio.request_validator import RequestValidator
from twilio.twiml.voice_response import Connect, VoiceResponse

from app.blueprint.service import active_blueprint
from app.config import get_settings
from app.core.db import get_db
from app.models import Call, PhoneNumber, Tenant
from app.runtime.bridge import handle_media_stream

router = APIRouter(prefix="/twilio", tags=["twilio"])


def _twiml(resp: VoiceResponse) -> Response:
    return Response(content=str(resp), media_type="application/xml")


async def _verified_form(request: Request) -> dict[str, str]:
    form = {k: str(v) for k, v in (await request.form()).items()}
    s = get_settings()
    if s.twilio_auth_token:
        url = s.public_base_url.rstrip("/") + request.url.path
        if not RequestValidator(s.twilio_auth_token).validate(url, form, request.headers.get("X-Twilio-Signature", "")):
            raise HTTPException(403, "Invalid Twilio signature")
    return form


@router.post("/voice")
async def incoming_call(request: Request, db: Session = Depends(get_db)):
    form = await _verified_form(request)
    to, from_, call_sid = form.get("To", ""), form.get("From", ""), form.get("CallSid", "")
    resp = VoiceResponse()

    number = db.query(PhoneNumber).filter_by(e164_number=to, active=True).first()
    tenant = db.get(Tenant, number.tenant_id) if number else None
    bp = active_blueprint(db, tenant.id) if tenant else None
    if not tenant or not bp:
        resp.say("Sorry, this number is not set up yet. Goodbye.")
        return _twiml(resp)
    if tenant.paused or not get_settings().gemini_enabled:
        escalation = (bp.agent_config or {}).get("escalation_number") or tenant.escalation_number
        if escalation:
            resp.say("Please hold while we connect you to our team.")
            resp.dial(escalation)
        else:
            resp.say("Our assistant is unavailable right now. Please call back later.")
        return _twiml(resp)

    call = Call(tenant_id=tenant.id, channel="phone", call_sid=call_sid, from_number=from_)
    db.add(call)
    db.commit()

    ws_url = get_settings().public_base_url.replace("https://", "wss://").replace("http://", "ws://").rstrip("/") + "/twilio/media"
    connect = Connect()
    stream = connect.stream(url=ws_url)
    stream.parameter(name="tenantId", value=tenant.id)
    stream.parameter(name="callId", value=call.id)
    resp.append(connect)
    return _twiml(resp)


@router.websocket("/media")
async def media(ws: WebSocket):
    await handle_media_stream(ws)
