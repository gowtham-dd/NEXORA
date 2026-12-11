"""ToolSpec: what the LLM produces. Data, never code."""

from typing import Any, Literal

from pydantic import BaseModel, Field

RESERVED_IDENTITY = "verified_identity"  # filled by the runtime after caller verification


class Param(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{0,40}$")
    type: Literal["string", "integer", "number", "date"] = "string"
    pattern: str | None = None
    description: str = ""


class KeySource(BaseModel):
    """Where real values for the first param can be sampled (used by runtime tests)."""

    object: str
    field: str


class MongoOp(BaseModel):
    collection: str
    pipeline: list[dict[str, Any]]


class ToolSpec(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{2,60}$")
    description: str = Field(min_length=10, max_length=400)
    params: list[Param] = []
    db_type: Literal["postgres", "sqlite", "mongo"]
    sql: str | None = None
    mongo: MongoOp | None = None
    returns: list[str] = Field(min_length=1)
    max_rows: int = Field(default=5, ge=1, le=20)
    requires_verification: bool = True
    access: Literal["read"] = "read"
    key_source: KeySource | None = None
    owner: KeySource | None = None  # field linking a key_source record to the caller's identity

    def gemini_declaration(self) -> dict[str, Any]:
        props = {}
        for p in self.params:
            desc = p.description or p.name
            if p.pattern:
                desc += f" (format {p.pattern})"
            props[p.name] = {"type": "integer" if p.type == "integer" else "number" if p.type == "number" else "string", "description": desc}
        return {
            "name": self.name,
            "description": self.description,
            "parameters_json_schema": {
                "type": "object",
                "properties": props,
                "required": [p.name for p in self.params],
            },
        }
