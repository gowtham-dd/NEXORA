"""SQL connector for PostgreSQL (primary) and SQLite (local demo and tests)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.connectors.base import (
    Connector,
    ConnectorError,
    DeclaredLink,
    FieldInfo,
    ObjectSchema,
    PrivilegeReport,
    json_safe,
)

_SKIP_SCHEMAS = ("pg_catalog", "information_schema")


def _normalize_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def guard_transactions(engine: Engine, timeout_ms: int, read_only: bool) -> None:
    """Per-transaction limits, set at the start of every transaction.

    Startup options (`options=-c statement_timeout=...`) are rejected by connection poolers such as Neon's
    and Supabase's PgBouncer, so the limits are applied with transaction-scoped SET commands instead,
    which behave the same with or without a pooler.
    """

    @event.listens_for(engine, "begin")
    def _limits(conn):  # noqa: ANN001
        if read_only:
            # Defence in depth: the read-only database user already blocks writes.
            conn.exec_driver_sql("SET TRANSACTION READ ONLY")
        conn.exec_driver_sql(f"SET LOCAL statement_timeout = {int(timeout_ms)}")


class SqlConnector(Connector):
    def __init__(self, url: str):
        self.url = _normalize_url(url)
        self.dialect = "sqlite" if self.url.startswith("sqlite") else "postgres"
        self.db_type = self.dialect
        timeout_ms = get_settings().query_timeout_seconds * 1000
        if self.dialect == "postgres":
            connect_args = {"connect_timeout": 5}
        else:
            connect_args = {"timeout": 5, "check_same_thread": False}
        pool = {"pool_size": 2, "max_overflow": 2} if self.dialect == "postgres" else {}
        self.engine: Engine = create_engine(self.url, connect_args=connect_args, pool_pre_ping=True, **pool)
        if self.dialect == "postgres":
            guard_transactions(self.engine, timeout_ms, read_only=True)

    # -- helpers -------------------------------------------------------------
    def _q(self, ident: str) -> str:
        return '"' + ident.replace('"', '""') + '"'

    def _known_columns(self, name: str) -> set[str]:
        return {c["name"] for c in inspect(self.engine).get_columns(name)}

    def _check_ident(self, name: str, fields: list[str]) -> None:
        if name not in self.list_objects():
            raise ConnectorError(f"Unknown table {name}")
        unknown = set(fields) - self._known_columns(name)
        if unknown:
            raise ConnectorError(f"Unknown columns {sorted(unknown)} on {name}")

    def _rows(self, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(sql), params or {})
                return [json_safe(dict(r._mapping)) for r in result]
        except SQLAlchemyError as e:
            raise ConnectorError(str(e.__cause__ or e).splitlines()[0]) from e

    # -- interface -----------------------------------------------------------
    def test_connection(self) -> None:
        self._rows("SELECT 1 AS ok")

    def privilege_report(self) -> PrivilegeReport:
        reasons: list[str] = []
        if self.dialect == "sqlite":
            readonly = "mode=ro" in self.url
            if not readonly:
                reasons.append("SQLite file opened in read-write mode (use ?mode=ro&uri=true)")
            return PrivilegeReport(can_write=not readonly, reasons=reasons, readable_objects=self.list_objects())

        su = self._rows("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")
        if su and su[0]["rolsuper"]:
            reasons.append("User is a superuser")
        rows = self._rows(
            """
            SELECT table_schema, table_name,
              has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'INSERT') AS can_insert,
              has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'UPDATE') AS can_update,
              has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'DELETE') AS can_delete,
              has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'SELECT') AS can_select
            FROM information_schema.tables
            WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
            """
        )
        readable = []
        for r in rows:
            for op in ("insert", "update", "delete"):
                if r[f"can_{op}"]:
                    reasons.append(f"Can {op.upper()} on {r['table_name']}")
            if r["can_select"]:
                readable.append(r["table_name"])
        return PrivilegeReport(can_write=bool(reasons), reasons=reasons, readable_objects=readable)

    def list_objects(self) -> list[str]:
        insp = inspect(self.engine)
        return sorted(insp.get_table_names())

    def describe(self, name: str) -> ObjectSchema:
        insp = inspect(self.engine)
        pk = set(insp.get_pk_constraint(name).get("constrained_columns") or [])
        fields = [
            FieldInfo(name=c["name"], type=str(c["type"]).lower(), nullable=bool(c.get("nullable", True)), primary_key=c["name"] in pk)
            for c in insp.get_columns(name)
        ]
        links = []
        for fk in insp.get_foreign_keys(name):
            for col, ref in zip(fk["constrained_columns"], fk["referred_columns"], strict=False):
                links.append(DeclaredLink(field=col, ref_object=fk["referred_table"], ref_field=ref))
        if self.dialect == "postgres":
            est = self._rows("SELECT reltuples::bigint AS n FROM pg_class WHERE relname = :n", {"n": name})
            count = max(int(est[0]["n"]), 0) if est else 0
            if count == 0:
                count = int(self._rows(f"SELECT count(*) AS n FROM {self._q(name)}")[0]["n"])
        else:
            count = int(self._rows(f"SELECT count(*) AS n FROM {self._q(name)}")[0]["n"])
        return ObjectSchema(name=name, fields=fields, links=links, row_count=count)

    def sample(self, name: str, n: int = 50) -> list[dict[str, Any]]:
        self._check_ident(name, [])
        order = "RANDOM()"
        return self._rows(f"SELECT * FROM {self._q(name)} ORDER BY {order} LIMIT :n", {"n": n})

    def distinct_values(self, name: str, field: str, limit: int = 1000) -> list[Any]:
        self._check_ident(name, [field])
        rows = self._rows(
            f"SELECT DISTINCT {self._q(field)} AS v FROM {self._q(name)} WHERE {self._q(field)} IS NOT NULL LIMIT :n",
            {"n": limit},
        )
        return [r["v"] for r in rows]

    def find_rows(self, name, where, fields, limit=1, suffix_match=None):
        cols = list(fields) + list(where) + ([suffix_match[0]] if suffix_match else [])
        self._check_ident(name, cols)
        clauses, params = [], {"_limit": limit}
        for i, (k, v) in enumerate(where.items()):
            clauses.append(f"{self._q(k)} = :w{i}")
            params[f"w{i}"] = v
        if suffix_match:
            clauses.append(f"CAST({self._q(suffix_match[0])} AS TEXT) LIKE :suffix")
            params["suffix"] = "%" + suffix_match[1]
        where_sql = " AND ".join(clauses) or "1=1"
        select = ", ".join(self._q(f) for f in fields)
        return self._rows(f"SELECT {select} FROM {self._q(name)} WHERE {where_sql} LIMIT :_limit", params)

    def run_tool_query(self, spec, params):
        return self._rows(spec["sql"], params)

    def close(self) -> None:
        self.engine.dispose()
