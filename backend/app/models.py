"""Platform tables. Every row carries tenant_id; every query filters on it."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


def _id(prefix: str):
    return lambda: f"{prefix}_{uuid.uuid4().hex[:12]}"


def _now() -> datetime:
    return datetime.now(UTC)


class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("tn"))
    name: Mapped[str] = mapped_column(String(200))
    business_type: Mapped[str] = mapped_column(String(100), default="")
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    paused: Mapped[bool] = mapped_column(Boolean, default=False)
    escalation_number: Mapped[str] = mapped_column(String(32), default="")
    credit_limit_usd: Mapped[float] = mapped_column(Float, default=10.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class DbConnection(Base):
    __tablename__ = "db_connections"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("db"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    db_type: Mapped[str] = mapped_column(String(20))  # postgres | mongo | sqlite
    encrypted_url: Mapped[str] = mapped_column(Text)
    display_url: Mapped[str] = mapped_column(Text, default="")
    privilege_check: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # Tables/collections the AI may read. None = every object the read-only user can see.
    read_scope: Mapped[list[str] | None] = mapped_column(JSON, nullable=True, default=None)
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("job"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued|running|done|failed
    progress: Mapped[list[str]] = mapped_column(JSON, default=list)
    result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Blueprint(Base):
    __tablename__ = "blueprints"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("bp"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft|active|archived
    discovery: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    agent_config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    schema_hash: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Tool(Base):
    __tablename__ = "tools"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("tool"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    spec: Mapped[dict[str, Any]] = mapped_column(JSON)
    # draft|passed|failed|approved|rejected|needs_revalidation
    status: Mapped[str] = mapped_column(String(30), default="draft")
    test_report: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    validation_errors: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Confirmation(Base):
    __tablename__ = "confirmations"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("cf"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    blueprint_id: Mapped[str] = mapped_column(ForeignKey("blueprints.id"))
    kind: Mapped[str] = mapped_column(String(30))  # enum_meaning | relationship
    target: Mapped[dict[str, Any]] = mapped_column(JSON)
    question: Mapped[str] = mapped_column(Text)
    context: Mapped[str] = mapped_column(Text, default="")
    options: Mapped[list[str]] = mapped_column(JSON, default=list)
    suggested: Mapped[str] = mapped_column(String(200), default="")
    answer: Mapped[str | None] = mapped_column(String(200), nullable=True)


class PhoneNumber(Base):
    __tablename__ = "phone_numbers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("pn"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    e164_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    twilio_sid: Mapped[str] = mapped_column(String(64), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Call(Base):
    __tablename__ = "calls"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("call"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    channel: Mapped[str] = mapped_column(String(10), default="chat")  # chat | phone
    call_sid: Mapped[str] = mapped_column(String(64), default="")
    from_number: Mapped[str] = mapped_column(String(32), default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    outcome: Mapped[str] = mapped_column(String(20), default="in_progress")
    transcript: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ToolExecution(Base):
    __tablename__ = "tool_executions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("ex"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    call_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    tool_name: Mapped[str] = mapped_column(String(80))
    params: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    row_count: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class UsageLog(Base):
    __tablename__ = "usage_logs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("usg"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    feature: Mapped[str] = mapped_column(String(40), index=True)  # discovery | tool_generation | text_agent | voice_live | twilio_call
    backend: Mapped[str] = mapped_column(String(20), default="vertex")  # vertex | gemini | twilio
    model: Mapped[str] = mapped_column(String(80), default="")
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0)
    call_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class WriteTarget(Base):
    """Where the agent may write. One per tenant. Default is a Google Sheet in the owner's Drive."""

    __tablename__ = "write_targets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("wt"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(20), default="sheets")  # sheets | database | none
    # kinds of records the agent is allowed to save (order, booking, callback, complaint, request)
    captures: Mapped[list[str]] = mapped_column(JSON, default=list)
    # database target: a separate credential that can only INSERT into one table
    db_type: Mapped[str] = mapped_column(String(20), default="")
    encrypted_url: Mapped[str] = mapped_column(Text, default="")
    display_url: Mapped[str] = mapped_column(Text, default="")
    table: Mapped[str] = mapped_column(String(200), default="")
    column_map: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)  # nexora field -> column
    privilege_check: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # sheets target
    google_email: Mapped[str] = mapped_column(String(200), default="")
    encrypted_google_refresh: Mapped[str] = mapped_column(Text, default="")
    spreadsheet_id: Mapped[str] = mapped_column(String(120), default="")
    spreadsheet_url: Mapped[str] = mapped_column(Text, default="")
    last_error: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class AgentRecord(Base):
    """Every write the agent makes, kept in NEXORA first (outbox), then delivered to the target."""

    __tablename__ = "agent_records"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id("rec"))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    call_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    channel: Mapped[str] = mapped_column(String(10), default="chat")
    kind: Mapped[str] = mapped_column(String(40))
    summary: Mapped[str] = mapped_column(Text)
    details: Mapped[str] = mapped_column(Text, default="")
    customer_name: Mapped[str] = mapped_column(String(200), default="")
    callback_number: Mapped[str] = mapped_column(String(40), default="")
    caller_number: Mapped[str] = mapped_column(String(40), default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    destination: Mapped[str] = mapped_column(String(20), default="nexora")  # sheets | database | nexora
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
