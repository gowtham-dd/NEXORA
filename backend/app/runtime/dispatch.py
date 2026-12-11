"""Tool dispatch shared by the chat agent and the voice bridge."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session as DbSession

from app.connectors.base import Connector
from app.models import Blueprint
from app.runtime.session import Session
from app.runtime.verification import verify_with_record
from app.tools.executor import ToolError, execute
from app.tools.spec import ToolSpec

BUILTIN_DECLARATIONS = [
    {
        "name": "verify_caller",
        "description": "Verify the caller using a record ID they mention (order, booking, appointment) and the last 4 digits of their registered phone number.",
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                "record_id": {"type": "string", "description": "The ID the caller mentioned"},
                "phone_last4": {"type": "string", "description": "Last 4 digits of the registered phone number"},
            },
            "required": ["record_id", "phone_last4"],
        },
    },
    {
        "name": "transfer_to_human",
        "description": "Transfer the caller to the support team when you cannot help or they ask for a person.",
        "parameters_json_schema": {
            "type": "object",
            "properties": {"reason": {"type": "string"}},
            "required": ["reason"],
        },
    },
]


def tool_specs(bp: Blueprint) -> list[ToolSpec]:
    return [ToolSpec.model_validate(t) for t in (bp.agent_config or {}).get("tools", [])]


def write_kinds(db: DbSession | None, tenant_id: str) -> list[str] | None:
    """Record kinds the agent may save, or None when writing is off."""
    if db is None:
        return None
    from app.writeback.service import get_target

    t = get_target(db, tenant_id)
    return None if t.kind == "none" else list(t.captures or [])


def declarations(bp: Blueprint, db: DbSession | None = None) -> list[dict[str, Any]]:
    out = [s.gemini_declaration() for s in tool_specs(bp)] + BUILTIN_DECLARATIONS
    kinds = write_kinds(db, bp.tenant_id)
    if kinds is not None:
        from app.writeback.service import declaration

        out.append(declaration(kinds))
    return out


def dispatch(db: DbSession, conn: Connector, bp: Blueprint, s: Session, name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Run one tool call and return a JSON-safe result for the model. Never raises."""
    if name == "verify_caller":
        found = verify_with_record(conn, bp.discovery, str(args.get("record_id", "")), str(args.get("phone_last4", "")))
        if found:
            s.ctx.verified_identity, s.ctx.identity_label = found
            s.log("system", "Caller verified with record ID and phone digits")
            return {"verified": True, "name": found[1]}
        s.log("system", "Verification failed")
        return {"verified": False, "message": "Details did not match. Do not share personal information."}
    if name == "transfer_to_human":
        s.transfer_requested = True
        s.log("system", f"Transfer requested: {args.get('reason', '')}")
        return {"ok": True, "message": "Tell the caller you are connecting them to the team now."}

    if name == "record_request":
        from app.writeback.service import record

        return record(db, bp.tenant_id, s, args)

    spec = next((t for t in tool_specs(bp) if t.name == name), None)
    if spec is None:
        return {"error": "unknown_tool"}
    try:
        out = execute(db, conn, spec, args, s.ctx, bp.discovery)
        s.log("tool", f"{name}({', '.join(f'{k}={v!r}' for k, v in args.items())}) → {out['row_count']} row(s) · {out['latency_ms']} ms")
        return {"rows": out["rows"], "found": out["row_count"] > 0}
    except ToolError as e:
        s.log("tool", f"{name} → {e.code}")
        return {"error": e.code, "message": e.message}
