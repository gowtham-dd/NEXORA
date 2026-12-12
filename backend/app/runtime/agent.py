"""Text agent used by POST /chat (the dashboard test console). Same tools and rules as the phone line."""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy.orm import Session as DbSession

from app.blueprint.service import build_system_prompt
from app.config import get_settings
from app.connectors.base import Connector
from app.core import llm
from app.models import Blueprint, Tenant
from app.runtime.dispatch import declarations, dispatch, tool_specs, write_kinds
from app.runtime.session import Session
from app.tools.executor import match_pattern

MAX_HOPS = 4


def reply(db: DbSession, conn: Connector, tenant: Tenant, bp: Blueprint, s: Session, text: str) -> str:
    s.log("caller", text)
    answer = _gemini_reply(db, conn, tenant, bp, s, text) if llm.enabled() else _rule_reply(db, conn, bp, s, text)
    s.log("agent", answer)
    return answer


# ----------------------------------------------------------------- Gemini
def _gemini_reply(db, conn, tenant, bp, s: Session, text: str) -> str:
    from google.genai import types

    s.contents.append(types.Content(role="user", parts=[types.Part.from_text(text=text)]))
    kinds = write_kinds(db, tenant.id)
    config = types.GenerateContentConfig(
        system_instruction=build_system_prompt(bp, tenant.name, s.ctx.verified_identity is not None, s.ctx.identity_label, kinds),
        tools=[types.Tool(function_declarations=[types.FunctionDeclaration(**d) for d in declarations(bp, db)])],
        temperature=0.3,
        # Conversational turns must be fast: no hidden "thinking" step (cuts each reply from ~4-10 s to ~1 s)
        thinking_config=types.ThinkingConfig(thinking_budget=0),
    )
    for _ in range(MAX_HOPS):
        resp = llm.generate_content(
            s.contents,
            config=config,
            db=db,
            tenant_id=tenant.id,
            feature="text_agent",
            call_id=s.call_id,
        )
        content = resp.candidates[0].content if resp.candidates else None
        if content is None:
            break
        s.contents.append(content)
        calls = resp.function_calls or []
        if not calls:
            return (resp.text or "").strip() or "Sorry, could you say that again?"
        parts = [
            types.Part.from_function_response(name=fc.name, response=dispatch(db, conn, bp, s, fc.name, dict(fc.args or {})), id=fc.id)
            for fc in calls
        ]
        s.contents.append(types.Content(role="user", parts=parts))
        # Verification may have changed: refresh the instruction for the next hop.
        config.system_instruction = build_system_prompt(bp, tenant.name, s.ctx.verified_identity is not None, s.ctx.identity_label, kinds)
    return "Let me connect you to a member of our team."


# ------------------------------------------------------------- rule-based
def _format(rows: list[dict[str, Any]]) -> str:
    if not rows:
        return "I couldn't find anything matching that."
    parts = []
    for row in rows[:3]:
        items = []
        for k, v in row.items():
            if k.endswith("_meaning"):
                continue
            shown = row.get(f"{k}_meaning", v)
            items.append(f"{k.split('.')[-1].replace('_', ' ')}: {shown}")
        parts.append(", ".join(items))
    return "Here's what I found. " + " | ".join(parts)


def _rule_reply(db, conn, bp, s: Session, text: str) -> str:
    specs = tool_specs(bp)
    tokens = set(re.findall(r"[A-Za-z]{2,6}[\s\-_]?\d{3,}", text))
    digits4 = re.findall(r"(?<!\d)\d{4}(?!\d)", text)

    # Finish a pending verification: caller gave the last 4 digits.
    if s.ctx.verified_identity is None and s.pending_record and digits4:
        result = dispatch(db, conn, bp, s, "verify_caller", {"record_id": s.pending_record, "phone_last4": digits4[-1]})
        if not result["verified"]:
            return "Sorry, those details don't match our records, so I can't share that information."
        text, tokens = s.pending_record, {s.pending_record}
        s.pending_record = None

    if re.search(r"\b(human|agent|person|representative|support)\b", text, re.I):
        dispatch(db, conn, bp, s, "transfer_to_human", {"reason": "caller asked"})
        return "Sure, I'm connecting you to our team now."

    candidates = []
    words = set(re.findall(r"[a-z]+", text.lower()))
    for spec in specs:
        if not spec.params or not spec.params[0].pattern:
            continue
        match = next((m for t in tokens if (m := match_pattern(t, spec.params[0].pattern))), None)
        if match:
            name_words = set(spec.name.split("_")) - {"get", "for", "info", "latest", "by", "list"}
            hits = sum(1 for w in name_words if w in words or w + "s" in words)
            candidates.append((hits, "_for_" not in spec.name, spec, match))
    for _, _, spec, match in sorted(candidates, key=lambda c: (c[0], c[1]), reverse=True):
        p = spec.params[0]
        if spec.requires_verification and s.ctx.verified_identity is None:
            s.pending_record = match
            return f"I can help with {match}. For your security, please tell me the last 4 digits of your registered phone number."
        result = dispatch(db, conn, bp, s, spec.name, {p.name: match})
        return _format(result.get("rows", [])) if "rows" in result else result.get("message", "Sorry, something went wrong.")

    if re.search(r"\b(latest|last|recent|my)\b", text, re.I):
        spec = next((t for t in specs if not t.params and t.requires_verification), None)
        if spec:
            if s.ctx.verified_identity is None:
                return "Please tell me one of your IDs (for example an order or booking number) so I can verify you."
            result = dispatch(db, conn, bp, s, spec.name, {})
            return _format(result.get("rows", []))

    names = ", ".join(t.description.rstrip(".").lower() for t in specs[:4])
    return f"I can help you {names}. What would you like to know?" if names else "How can I help you today?"
