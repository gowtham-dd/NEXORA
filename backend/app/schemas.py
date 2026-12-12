"""Request bodies for the API. Responses are plain dicts built in the routers."""

from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    org_name: str = Field(min_length=2, max_length=200)
    business_type: str = ""
    email: EmailStr
    password: str = Field(min_length=8)


class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    business_type: str | None = Field(default=None, max_length=100)
    escalation_number: str | None = Field(default=None, pattern=r"^(\+\d{8,15})?$")


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ConnectionIn(BaseModel):
    url: str = Field(min_length=8)


class RelationshipIn(BaseModel):
    from_object: str = Field(min_length=1, max_length=200)
    from_field: str = Field(min_length=1, max_length=200)
    to_object: str = Field(min_length=1, max_length=200)
    to_field: str = Field(min_length=1, max_length=200)


class RelationshipEdit(BaseModel):
    status: Literal["accepted", "rejected", "review"] | None = None
    reverse: bool = False


class AnswerIn(BaseModel):
    answer: str = Field(min_length=1, max_length=200)


class ToolPatchIn(BaseModel):
    spec: dict[str, Any]


class AgentConfigIn(BaseModel):
    agent_name: str | None = Field(default=None, max_length=40)
    voice: Literal["Puck", "Charon", "Kore", "Fenrir", "Aoede", "Leda", "Orus", "Zephyr"] | None = None
    tone: Literal["warm", "formal", "brisk"] | None = None
    business_hours: str | None = Field(default=None, max_length=120)
    after_hours_message: str | None = Field(default=None, max_length=300)
    max_call_minutes: int | None = Field(default=None, ge=1, le=30)
    extra_instructions: str | None = Field(default=None, max_length=1500)
    greeting: str | None = None
    languages: list[str] | None = None
    verification: dict[str, bool] | None = None
    escalation_number: str | None = None
    rules: list[str] | None = None


class NumberIn(BaseModel):
    e164_number: str = Field(pattern=r"^\+\d{8,15}$")


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    session_id: str | None = None
    caller_number: str | None = Field(default=None, description="Simulate caller ID for verification")


class ReadScopeIn(BaseModel):
    objects: list[str] = Field(min_length=1, description="Tables/collections the AI may read")


class WriteSettingsIn(BaseModel):
    kind: Literal["sheets", "database", "none"]
    captures: list[Literal["order", "booking", "callback", "complaint", "request"]] | None = None


class WriteDatabaseIn(BaseModel):
    url: str | None = Field(default=None, min_length=8, description="Omit to keep the stored write credential")
    table: str = Field(min_length=1, max_length=200)
    column_map: dict[str, str] | None = None
