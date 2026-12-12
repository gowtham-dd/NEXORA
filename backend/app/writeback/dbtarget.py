"""Database write target: INSERT into exactly one table/collection, with platform-built statements.

The model never writes SQL here. Values are bound parameters into columns the owner mapped.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import MetaData, Table, create_engine, inspect, text
from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.connectors import ConnectorError, detect_db_type
from app.connectors.sql import _normalize_url, guard_transactions


def _engine(url: str):
    timeout_ms = get_settings().query_timeout_seconds * 1000
    url = _normalize_url(url)
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"timeout": 5})
    eng = create_engine(url, connect_args={"connect_timeout": 5})
    guard_transactions(eng, timeout_ms, read_only=False)  # this one inserts the agent's records
    return eng


def inspect_target(url: str, table: str) -> dict[str, Any]:
    """Columns of the target and which other objects this credential could also write to."""
    kind = detect_db_type(url)
    if kind == "mongo":
        from pymongo import MongoClient

        client = MongoClient(url, serverSelectionTimeoutMS=5000)
        try:
            db = client.get_default_database()
            names = db.list_collection_names()
            if table not in names:
                return {"db_type": kind, "exists": False, "columns": [], "objects": sorted(names), "also_writable": []}
            doc = db[table].find_one() or {}
            return {"db_type": kind, "exists": True, "columns": [k for k in doc if k != "_id"],
                    "objects": sorted(names), "also_writable": []}
        except Exception as e:  # noqa: BLE001
            raise ConnectorError(str(e).splitlines()[0]) from e
        finally:
            client.close()

    eng = _engine(url)
    try:
        insp = inspect(eng)
        tables = sorted(insp.get_table_names())
        if table not in tables:
            return {"db_type": kind, "exists": False, "columns": [], "objects": tables, "also_writable": []}
        cols = [c["name"] for c in insp.get_columns(table)]
        also: list[str] = []
        if kind == "postgres":
            with eng.connect() as c:
                rows = c.execute(text(
                    """SELECT table_name FROM information_schema.tables
                       WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_name <> :t
                         AND (has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'INSERT')
                           OR has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'UPDATE')
                           OR has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'DELETE'))"""
                ), {"t": table})
                also = sorted(r[0] for r in rows)
                can_insert = c.execute(text("SELECT has_table_privilege(current_user, :t, 'INSERT')"), {"t": table}).scalar()
            if not can_insert:
                raise ConnectorError(f"This user cannot INSERT into {table}")
        return {"db_type": kind, "exists": True, "columns": cols, "objects": tables, "also_writable": also}
    except SQLAlchemyError as e:
        raise ConnectorError(str(e.__cause__ or e).splitlines()[0]) from e
    finally:
        eng.dispose()


def insert(url: str, table: str, column_map: dict[str, str], values: dict[str, Any]) -> None:
    row = {col: values.get(field) for field, col in column_map.items() if col}
    if not row:
        raise ConnectorError("No columns mapped for the write table")
    if detect_db_type(url) == "mongo":
        from pymongo import MongoClient

        client = MongoClient(url, serverSelectionTimeoutMS=5000)
        try:
            client.get_default_database()[table].insert_one(row)
        except Exception as e:  # noqa: BLE001
            raise ConnectorError(str(e).splitlines()[0]) from e
        finally:
            client.close()
        return
    eng = _engine(url)
    try:
        t = Table(table, MetaData(), autoload_with=eng)
        with eng.begin() as c:
            c.execute(t.insert().values(**row))
    except SQLAlchemyError as e:
        raise ConnectorError(str(e.__cause__ or e).splitlines()[0]) from e
    finally:
        eng.dispose()


def writer_script(db_type: str, table: str) -> str:
    if db_type == "mongo":
        return f"""// Run as an admin in mongosh. Creates a user that can only insert into {table}.
use admin
db.createRole({{ role: "nexoraWriter", privileges: [
  {{ resource: {{ db: "<your_db>", collection: "{table}" }}, actions: ["insert"] }}
], roles: [] }})
db.createUser({{ user: "nexora_writer", pwd: "<strong-password>", roles: ["nexoraWriter"] }})"""
    return f"""-- Run as an admin. Creates a user that can only INSERT into {table}.
CREATE ROLE nexora_writer LOGIN PASSWORD '<strong-password>';
GRANT CONNECT ON DATABASE <your_db> TO nexora_writer;
GRANT USAGE ON SCHEMA public TO nexora_writer;
GRANT INSERT ON public.{table} TO nexora_writer;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO nexora_writer;  -- for serial / identity ids"""
