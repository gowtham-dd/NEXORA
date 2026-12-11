"""Connector interface. Only connectors and tools/executor.py touch tenant databases."""

from __future__ import annotations

import datetime as dt
import decimal
import uuid
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from typing import Any


class ConnectorError(Exception):
    pass


@dataclass
class FieldInfo:
    name: str  # dotted path for nested Mongo fields
    type: str
    nullable: bool = True
    primary_key: bool = False
    presence: float = 1.0  # share of sampled docs that have the field (Mongo)


@dataclass
class DeclaredLink:
    field: str
    ref_object: str
    ref_field: str


@dataclass
class ObjectSchema:
    name: str
    fields: list[FieldInfo]
    links: list[DeclaredLink] = field(default_factory=list)
    row_count: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class PrivilegeReport:
    can_write: bool
    reasons: list[str]
    readable_objects: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def json_safe(value: Any) -> Any:
    """Convert DB values (dates, decimals, ObjectIds) to JSON-friendly values."""
    if isinstance(value, dict):
        return {k: json_safe(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [json_safe(v) for v in value]
    if isinstance(value, dt.datetime | dt.date | dt.time):
        return value.isoformat()
    if isinstance(value, decimal.Decimal):
        return float(value)
    if isinstance(value, uuid.UUID | bytes):
        return str(value)
    if value is None or isinstance(value, str | int | float | bool):
        return value
    return str(value)  # ObjectId and other driver types


class Connector(ABC):
    db_type: str

    @abstractmethod
    def test_connection(self) -> None: ...

    @abstractmethod
    def privilege_report(self) -> PrivilegeReport: ...

    @abstractmethod
    def list_objects(self) -> list[str]: ...

    @abstractmethod
    def describe(self, name: str) -> ObjectSchema: ...

    @abstractmethod
    def sample(self, name: str, n: int = 50) -> list[dict[str, Any]]: ...

    @abstractmethod
    def distinct_values(self, name: str, field: str, limit: int = 1000) -> list[Any]: ...

    @abstractmethod
    def find_rows(
        self,
        name: str,
        where: dict[str, Any],
        fields: list[str],
        limit: int = 1,
        suffix_match: tuple[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        """Platform-built lookup (verification, tests). Identifiers must come from discovery."""

    @abstractmethod
    def run_tool_query(self, spec: dict[str, Any], params: dict[str, Any]) -> list[dict[str, Any]]:
        """Run a validated tool spec. Called only by tools/executor.py."""

    def restrict_to(self, names: list[str] | None) -> None:
        """Hide every table/collection the owner did not allow the AI to read.

        Discovery, tool validation (via discovery) and the SQL identifier checks all go through
        list_objects, so an object outside the scope is invisible to the whole pipeline.
        """
        if not names:
            return
        allowed = set(names)
        unscoped = self.list_objects
        self.list_objects = lambda: [n for n in unscoped() if n in allowed]  # type: ignore[method-assign]

    def close(self) -> None:  # pragma: no cover
        pass
