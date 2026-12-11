"""Request bodies for the API. Responses are plain dicts built in the routers."""

from typing import Any

from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    org_name: str = Field(min_length=2, max_length=200)
    business_type: str = ""
    email: EmailStr
    password: str = Field(min_length=8)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ConnectionIn(BaseModel):
    url: str = Field(min_length=8)


class AnswerIn(BaseModel):
    answer: str = Field(min_length=1, max_length=200)


class ToolPatchIn(BaseModel):
    spec: dict[str, Any]


class AgentConfigIn(BaseModel):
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
