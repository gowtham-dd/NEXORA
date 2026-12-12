"""Twilio voice webhook and Media Stream WebSocket."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, WebSocket
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from twilio.request_validator import RequestValidator
from twilio.twiml.voice_response import Connect, VoiceResponse

from app.blueprint.service import active_blueprint
from app.config import get_settings
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import Call, PhoneNumber, Tenant
from app.runtime.bridge import handle_media_stream

router = APIRouter(prefix="/twilio", tags=["twilio"])


def _twiml(resp: VoiceResponse) -> Response:
    return Response(content=str(resp), media_type="application/xml")


async def _verified_form(request: Request) -> dict[str, str]:
    form = {k: str(v) for k, v in (await request.form()).items()}
    s = get_settings()
    if s.twilio_auth_token:
        # Twilio signs the full URL it requested, query string included
        url = s.public_base_url.rstrip("/") + request.url.path + (f"?{request.url.query}" if request.url.query else "")
        if not RequestValidator(s.twilio_auth_token).validate(url, form, request.headers.get("X-Twilio-Signature", "")):
            raise HTTPException(403, "Invalid Twilio signature")
    return form


@router.post("/voice")
async def incoming_call(request: Request, db: Session = Depends(get_db)):
    form = await _verified_form(request)
    to, from_, call_sid = form.get("To", ""), form.get("From", ""), form.get("CallSid", "")
    resp = VoiceResponse()

    outbound_tenant = request.query_params.get("tenant", "")
    if outbound_tenant:
        # A test call NEXORA placed itself (POST /twilio/test-call). The signed URL names the tenant,
        # and the person we dialled ("To") is the caller the agent talks to.
        tenant = db.get(Tenant, outbound_tenant)
        from_ = to
    else:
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


class TestCallIn(BaseModel):
    to: str = Field(default="", pattern=r"^(\+\d{8,15})?$")


@router.post("/test-call")
def test_call(body: TestCallIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """Ring a phone (yours) from the Twilio number and connect it to this tenant's live agent."""
    return place_test_call(db, tenant, body.to)


def place_test_call(db: Session, tenant: Tenant, to: str = "") -> dict:
    s = get_settings()
    to = to or s.twilio_default_to_number
    problems = []
    if not (s.twilio_account_sid and s.twilio_auth_token):
        problems.append("TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN are not set")
    if not s.twilio_from_number:
        problems.append("TWILIO_FROM_NUMBER is not set")
    if not to:
        problems.append("No number to call (pass 'to' or set TWILIO_DEFAULT_TO_NUMBER)")
    elif to not in s.allowed_test_numbers:
        # Never let an account ring arbitrary numbers on our Twilio bill (toll fraud)
        problems.append("That number is not on the test-call allowlist (TEST_CALL_ALLOWED_NUMBERS)")
    if not s.public_base_url.startswith("https://"):
        problems.append("PUBLIC_BASE_URL must be a public https:// URL Twilio can reach (e.g. a tunnel)")
    if not active_blueprint(db, tenant.id):
        problems.append("Publish a blueprint first (Voice agent page)")
    if not get_settings().gemini_enabled:
        problems.append("No LLM configured for the voice agent")
    if problems:
        raise HTTPException(400, "; ".join(problems))

    from twilio.base.exceptions import TwilioRestException
    from twilio.rest import Client

    url = f"{s.public_base_url.rstrip('/')}/twilio/voice?tenant={tenant.id}"
    try:
        call = Client(s.twilio_account_sid, s.twilio_auth_token).calls.create(
            to=to, from_=s.twilio_from_number, url=url, method="POST"
        )
    except TwilioRestException as e:
        raise HTTPException(502, f"Twilio refused the call ({e.code}): {e.msg}") from e
    return {"call_sid": call.sid, "status": call.status, "to": to, "webhook": url}


@router.websocket("/media")
async def media(ws: WebSocket):
    await handle_media_stream(ws)
