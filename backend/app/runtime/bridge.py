"""Bridge a Twilio Media Stream (8 kHz mu-law) to a Gemini Live session (16 kHz in, 24 kHz out).

Check event names and the Live model name against current Twilio and Gemini docs before going live.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
import warnings
from datetime import UTC, datetime

from fastapi import WebSocket, WebSocketDisconnect

with warnings.catch_warnings():
    warnings.simplefilter("ignore", DeprecationWarning)
    import audioop  # Python 3.12 stdlib; on 3.13+ `pip install audioop-lts`

from app.blueprint.service import active_blueprint, build_system_prompt
from app.config import get_settings
from app.connectors import connector_for_tenant
from app.core import llm
from app.core.db import SessionLocal
from app.models import Call, Tenant
from app.runtime.dispatch import declarations, dispatch, write_kinds
from app.runtime.session import Session, new_session_id
from app.runtime.verification import verify_by_caller_id
from app.tools.executor import CallContext

log = logging.getLogger(__name__)
STREAM_START_WINDOW_S = 120


async def handle_media_stream(ws: WebSocket) -> None:
    await ws.accept()
    start = await _wait_for_start(ws)
    if start is None:
        return
    params = start.get("customParameters", {})
    tenant_id, call_id = params.get("tenantId", ""), params.get("callId", "")

    db = SessionLocal()
    conn = None
    try:
        tenant = db.get(Tenant, tenant_id)
        bp = active_blueprint(db, tenant_id)
        call = db.get(Call, call_id)
        if not (tenant and bp and call) or not llm.enabled():
            log.warning("Media stream rejected: tenant/blueprint/call missing or LLM not configured")
            await ws.close()
            return
        # The stream must belong to a phone call Twilio announced on /twilio/voice moments ago, for this tenant,
        # and may be opened once. Stops replaying old call ids to get free AI voice sessions.
        started = call.started_at if call.started_at.tzinfo else call.started_at.replace(tzinfo=UTC)
        if (
            call.tenant_id != tenant_id
            or call.channel != "phone"
            or call.outcome != "in_progress"
            or call.transcript
            or (datetime.now(UTC) - started).total_seconds() > STREAM_START_WINDOW_S
        ):
            log.warning("Media stream rejected: call %s is not a fresh phone call for this tenant", call_id)
            await ws.close()
            return
        conn = await asyncio.to_thread(connector_for_tenant, db, tenant_id)
        s = Session(
            id=new_session_id(), tenant_id=tenant_id, blueprint_id=bp.id, call_id=call.id, channel="phone",
            ctx=CallContext(tenant_id=tenant_id, call_id=call.id), from_number=call.from_number,
            stream_sid=start["streamSid"],
        )
        found = await asyncio.to_thread(verify_by_caller_id, conn, bp.discovery, call.from_number)
        if found:
            s.ctx.verified_identity, s.ctx.identity_label = found
            s.log("system", "Caller verified by phone number match")
        await _run_live(ws, db, conn, tenant, bp, s, call.call_sid)
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        log.exception("Voice bridge failed")
    finally:
        if "s" in locals():
            call = db.get(Call, call_id)
            call.transcript = s.transcript
            call.verified = s.ctx.verified_identity is not None
            call.outcome = "escalated" if s.transfer_requested else ("resolved" if len(s.transcript) > 2 else "dropped")
            call.ended_at = datetime.now(UTC)
            db.commit()
        if conn:
            conn.close()
        db.close()


async def _wait_for_start(ws: WebSocket) -> dict | None:
    async for raw in ws.iter_text():
        msg = json.loads(raw)
        if msg.get("event") == "start":
            return msg["start"]
        if msg.get("event") == "stop":
            return None
    return None


async def _run_live(ws: WebSocket, db, conn, tenant: Tenant, bp, s: Session, call_sid: str) -> None:
    from google.genai import types

    settings = get_settings()
    cfg = bp.agent_config or {}
    config = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        system_instruction=build_system_prompt(
            bp, tenant.name, s.ctx.verified_identity is not None, s.ctx.identity_label, write_kinds(db, tenant.id)
        ),
        tools=[types.Tool(function_declarations=[types.FunctionDeclaration(**d) for d in declarations(bp, db)])],
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=cfg.get("voice") or settings.gemini_voice))
        ),
    )
    t0 = time.monotonic()
    try:
        async with llm.client().aio.live.connect(model=settings.gemini_live_model, config=config) as live:
            greeting = cfg.get("greeting") or f"Welcome to {tenant.name}. How can I help you?"
            await live.send_client_content(
                turns=types.Content(role="user", parts=[types.Part(text=f"(The call has connected. Greet the caller with: \"{greeting}\")")]),
                turn_complete=True,
            )
            caller = asyncio.create_task(_caller_to_gemini(ws, live))
            agent = asyncio.create_task(_gemini_to_caller(ws, live, db, conn, bp, s, call_sid))
            done, pending = await asyncio.wait({caller, agent}, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
    finally:
        elapsed = round(time.monotonic() - t0, 2)
        llm.record_usage(
            db,
            tenant.id,
            feature="voice_live",
            model=settings.gemini_live_model,
            backend=llm.primary_backend_label(),
            duration_seconds=elapsed,
            call_id=s.call_id,
        )
        if call_sid:
            llm.record_usage(
                db,
                tenant.id,
                feature="twilio_call",
                model="twilio-voice",
                backend="twilio",
                duration_seconds=elapsed,
                call_id=s.call_id,
            )


async def _caller_to_gemini(ws: WebSocket, live) -> None:
    from google.genai import types

    state = None
    async for raw in ws.iter_text():
        msg = json.loads(raw)
        event = msg.get("event")
        if event == "media":
            pcm8k = audioop.ulaw2lin(base64.b64decode(msg["media"]["payload"]), 2)
            pcm16k, state = audioop.ratecv(pcm8k, 2, 1, 8000, 16000, state)
            await live.send_realtime_input(audio=types.Blob(data=pcm16k, mime_type="audio/pcm;rate=16000"))
        elif event == "stop":
            return


async def _gemini_to_caller(ws: WebSocket, live, db, conn, bp, s: Session, call_sid: str) -> None:
    from google.genai import types

    state = None
    heard, said = [], []
    while True:
        async for resp in live.receive():
            if resp.data:
                pcm8k, state = audioop.ratecv(resp.data, 2, 1, 24000, 8000, state)
                payload = base64.b64encode(audioop.lin2ulaw(pcm8k, 2)).decode()
                await ws.send_json({"event": "media", "streamSid": s.stream_sid, "media": {"payload": payload}})
            if resp.tool_call:
                replies = []
                for fc in resp.tool_call.function_calls or []:
                    result = await asyncio.to_thread(dispatch, db, conn, bp, s, fc.name, dict(fc.args or {}))
                    replies.append(types.FunctionResponse(id=fc.id, name=fc.name, response=result))
                await live.send_tool_response(function_responses=replies)
            sc = resp.server_content
            if sc is None:
                continue
            if sc.interrupted:
                await ws.send_json({"event": "clear", "streamSid": s.stream_sid})
            if sc.input_transcription and sc.input_transcription.text:
                heard.append(sc.input_transcription.text)
            if sc.output_transcription and sc.output_transcription.text:
                said.append(sc.output_transcription.text)
            if sc.turn_complete:
                if heard:
                    s.log("caller", "".join(heard).strip())
                if said:
                    s.log("agent", "".join(said).strip())
                heard, said = [], []
                if s.transfer_requested:
                    await asyncio.to_thread(_transfer, s, bp, call_sid)
                    return


def _transfer(s: Session, bp, call_sid: str) -> None:
    settings = get_settings()
    number = (bp.agent_config or {}).get("escalation_number")
    if not (number and settings.twilio_account_sid and settings.twilio_auth_token and call_sid):
        return
    from twilio.rest import Client

    Client(settings.twilio_account_sid, settings.twilio_auth_token).calls(call_sid).update(
        twiml=f"<Response><Dial>{number}</Dial></Response>"
    )
