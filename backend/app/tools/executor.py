"""The only code path that runs tool queries against tenant databases."""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.connectors.base import Connector, ConnectorError
from app.models import Tool, ToolExecution
from app.tools.spec import RESERVED_IDENTITY, ToolSpec


class ToolError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class CallContext:
    tenant_id: str
    call_id: str | None = None
    verified_identity: Any = None
    identity_label: str = ""
    extras: dict[str, Any] = field(default_factory=dict)


def id_variants(raw: str) -> list[str]:
    """Spoken IDs arrive as 'rsv 3001', 'RSV-3001' or 'RSV3001'. Return the forms worth trying."""
    s = str(raw).strip().upper()
    compact = re.sub(r"[\s\-_]", "", s)
    m = re.fullmatch(r"([A-Z]+)(\d+)", compact)
    out = [s, compact] + ([f"{m.group(1)}-{m.group(2)}", f"{m.group(1)}_{m.group(2)}"] if m else [])
    return list(dict.fromkeys(out))


def match_pattern(raw: str, pattern: str) -> str | None:
    return next((v for v in id_variants(raw) if re.fullmatch(pattern, v)), None)


def coerce_params(spec: ToolSpec, args: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for p in spec.params:
        if p.name not in args or args[p.name] in (None, ""):
            raise ToolError("missing_input", f"Missing value for {p.name}")
        raw = args[p.name]
        try:
            if p.type == "integer":
                val: Any = int(raw)
            elif p.type == "number":
                val = float(raw)
            else:
                val = str(raw).strip()
                if len(val) > 200:
                    raise ValueError("too long")
        except (TypeError, ValueError) as e:
            raise ToolError("invalid_input", f"{p.name} must be a {p.type}") from e
        if p.type == "string" and p.pattern:
            matched = val if re.fullmatch(p.pattern, val) else match_pattern(val, p.pattern)
            if matched is None:
                raise ToolError("invalid_input", f"{p.name} '{val}' does not look right (expected {p.pattern})")
            val = matched
        out[p.name] = val
    return out


def _enum_lookup(spec: ToolSpec, discovery: dict[str, Any]) -> dict[str, dict[str, Any]]:
    tables = set()
    if spec.mongo:
        tables.add(spec.mongo.collection)
        tables |= {s["$lookup"]["from"] for s in spec.mongo.pipeline if "$lookup" in s}
    elif spec.sql:
        tables = {o["name"] for o in discovery.get("objects", []) if re.search(rf'\b"?{re.escape(o["name"])}"?\b', spec.sql)}
    out = {}
    for key, meanings in discovery.get("enum_meanings", {}).items():
        obj, fname = key.split(".", 1)
        if obj in tables:
            out[fname.split(".")[-1]] = meanings
    return out


def _shape(rows: list[dict[str, Any]], spec: ToolSpec, enums: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    shaped = []
    for r in rows[: spec.max_rows]:
        item = {}
        for k in spec.returns:
            v = r.get(k, r.get(k.split(".")[-1]))
            item[k] = v
            meaning = enums.get(k.split(".")[-1], {}).get(str(v))
            if meaning and meaning.get("meaning"):
                item[f"{k}_meaning"] = meaning["meaning"]
        shaped.append(item)
    return shaped


def execute(
    db: Session,
    conn: Connector,
    spec: ToolSpec,
    args: dict[str, Any],
    ctx: CallContext,
    discovery: dict[str, Any],
    require_approved: bool = True,
) -> dict[str, Any]:
    started = time.perf_counter()
    error = ""
    rows: list[dict[str, Any]] = []
    params: dict[str, Any] = {}
    try:
        if require_approved:
            row = db.query(Tool).filter_by(tenant_id=ctx.tenant_id, name=spec.name, status="approved").first()
            if row is None:
                raise ToolError("tool_unavailable", f"{spec.name} is not approved or was paused after a schema change")
        params = coerce_params(spec, args)
        if spec.requires_verification:
            if ctx.verified_identity is None:
                raise ToolError("verification_required", "The caller must be verified before this information can be shared")
            params[RESERVED_IDENTITY] = ctx.verified_identity
        try:
            raw = conn.run_tool_query(spec.model_dump(), params)
        except ConnectorError as e:
            raise ToolError("database_error", str(e)) from e
        rows = _shape(raw, spec, _enum_lookup(spec, discovery))
        return {"rows": rows, "row_count": len(rows), "latency_ms": int((time.perf_counter() - started) * 1000)}
    except ToolError as e:
        error = f"{e.code}: {e.message}"
        raise
    finally:
        logged = {k: v for k, v in params.items() if k != RESERVED_IDENTITY}
        if RESERVED_IDENTITY in params:
            logged[RESERVED_IDENTITY] = "<verified>"
        db.add(ToolExecution(
            tenant_id=ctx.tenant_id, call_id=ctx.call_id, tool_name=spec.name, params=logged,
            row_count=len(rows), latency_ms=int((time.perf_counter() - started) * 1000), error=error,
        ))
        db.commit()
