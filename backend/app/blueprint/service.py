"""Agent Blueprint: the single source of truth for a tenant's agent."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Blueprint, Confirmation, Tenant, Tool

DEFAULT_RULES = [
    "Only state facts that a tool returned in this call. If you do not know, say so.",
    "Read back IDs before looking them up.",
    "Never read out full phone numbers, addresses or payment details.",
    "Keep answers under two short sentences; this is a phone call.",
    "If the caller is upset, asks for a human, or the request is outside your tools, offer to transfer them.",
]


def default_agent_config(tenant: Tenant) -> dict[str, Any]:
    return {
        "greeting": f"Welcome to {tenant.name}. How can I help you today?",
        "languages": ["en-IN", "hi-IN"],
        "verification": {"caller_id": True, "phone_last4": True},
        "escalation_number": tenant.escalation_number,
        "rules": DEFAULT_RULES,
        "tools": [],
    }


def active_blueprint(db: Session, tenant_id: str) -> Blueprint | None:
    return db.query(Blueprint).filter_by(tenant_id=tenant_id, status="active").first()


def working_blueprint(db: Session, tenant_id: str) -> Blueprint:
    """The newest draft if there is one, else the active blueprint."""
    bp = (
        db.query(Blueprint).filter_by(tenant_id=tenant_id, status="draft").order_by(Blueprint.version.desc()).first()
        or active_blueprint(db, tenant_id)
    )
    if bp is None:
        raise HTTPException(409, "Run discovery first")
    return bp


def publish(db: Session, tenant: Tenant) -> Blueprint:
    work = working_blueprint(db, tenant.id)
    pending = db.query(Confirmation).filter_by(blueprint_id=work.id, answer=None).count()
    if work.status == "draft" and pending:
        raise HTTPException(409, f"Answer the {pending} open discovery question(s) first")
    tools = db.query(Tool).filter_by(tenant_id=tenant.id, status="approved").all()
    if not tools:
        raise HTTPException(409, "Approve at least one tool before publishing")

    config = {**default_agent_config(tenant), **(work.agent_config or {})}
    config["tools"] = [t.spec for t in tools]

    current = active_blueprint(db, tenant.id)
    if work.status == "draft":
        target = work
    else:
        last = db.query(func.max(Blueprint.version)).filter_by(tenant_id=tenant.id).scalar() or 0
        target = Blueprint(
            tenant_id=tenant.id, version=last + 1, discovery=work.discovery, schema_hash=work.schema_hash,
        )
        db.add(target)
    if current and current is not target:
        current.status = "archived"
    target.agent_config = config
    target.status = "active"
    db.commit()
    return target


def build_system_prompt(bp: Blueprint, tenant_name: str, verified: bool, identity_label: str = "") -> str:
    d = bp.discovery or {}
    cfg = bp.agent_config or {}
    business = d.get("business", {})
    meanings = []
    for field, values in (d.get("enum_meanings") or {}).items():
        pairs = ", ".join(f"{k} = {v.get('meaning')}" for k, v in values.items() if v.get("meaning"))
        if pairs:
            meanings.append(f"- {field}: {pairs}")
    tool_lines = "\n".join(f"- {t['name']}: {t['description']}" for t in cfg.get("tools", []))
    rules = "\n".join(f"- {r}" for r in cfg.get("rules", DEFAULT_RULES))
    langs = ", ".join(cfg.get("languages", ["en-IN"]))
    status = (
        f"The caller IS verified{f' as {identity_label}' if identity_label else ''}. You may use tools that need verification."
        if verified
        else "The caller is NOT verified yet. Before using a tool that needs verification, ask for the last 4 digits "
        "of their registered phone number together with the record ID they mention, and call verify_caller."
    )
    return f"""You are the phone assistant for {tenant_name}, a {business.get('type', 'business')}.
{business.get('summary', '')}

Languages: reply in the caller's language ({langs}). Speak naturally and briefly.

Tools you can use:
{tool_lines or '- (none)'}

Code meanings in this business's data:
{chr(10).join(meanings) or '- none'}

Verification: {status}

Rules:
{rules}
"""
