"""In-memory conversation sessions (one per chat or phone call). Use Redis when running several workers."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any

from app.tools.executor import CallContext


@dataclass
class Session:
    id: str
    tenant_id: str
    blueprint_id: str
    call_id: str
    channel: str  # chat | phone
    ctx: CallContext
    from_number: str = ""
    contents: list[Any] = field(default_factory=list)  # Gemini conversation history
    transcript: list[dict[str, str]] = field(default_factory=list)
    pending_record: str | None = None  # rule-based agent: record waiting for verification
    transfer_requested: bool = False
    stream_sid: str = ""

    def log(self, who: str, text: str) -> None:
        self.transcript.append({"who": who, "text": text})


SESSIONS: dict[str, Session] = {}


def new_session_id() -> str:
    return f"ses_{uuid.uuid4().hex[:16]}"
