"""Static validation of tool specs. A spec that fails any rule never reaches the executor."""

from __future__ import annotations

from typing import Any

import sqlglot
from sqlglot import exp

from app.tools.spec import RESERVED_IDENTITY, ToolSpec

FORBIDDEN_NODES = {
    "Insert", "Update", "Delete", "Drop", "Create", "Alter", "AlterTable", "Command", "Merge",
    "TruncateTable", "Into", "Grant", "Copy", "Set", "Transaction", "Commit", "Rollback", "LoadData",
}
FORBIDDEN_FUNCS = {
    "pg_sleep", "pg_read_file", "pg_read_binary_file", "pg_ls_dir", "lo_import", "lo_export", "dblink",
    "set_config", "current_setting", "pg_terminate_backend", "pg_cancel_backend", "sleep",
    "load_extension", "readfile", "writefile", "pg_stat_file", "query_to_xml",
}
BLOCKED_PII = {"phone", "email", "address", "payment", "id_number", "dob", "secret"}

MONGO_STAGES = {"$match", "$lookup", "$project", "$limit", "$sort", "$unwind"}
MONGO_FORBIDDEN_KEYS = {
    "$where", "$function", "$accumulator", "$out", "$merge", "$unionWith", "$graphLookup",
    "$facet", "$expr", "$regex", "$text", "$jsonSchema", "$currentOp", "$collStats",
}


def _fields_by_object(discovery: dict[str, Any]) -> dict[str, dict[str, dict[str, Any]]]:
    return {o["name"]: {f["name"]: f for f in o["fields"]} for o in discovery.get("objects", [])}


def validate(spec: ToolSpec, discovery: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    objects = _fields_by_object(discovery)
    param_names = {p.name for p in spec.params}
    if RESERVED_IDENTITY in param_names:
        errors.append(f"'{RESERVED_IDENTITY}' is reserved and cannot be a caller-supplied parameter")

    if spec.db_type in ("postgres", "sqlite"):
        if not spec.sql:
            return errors + ["SQL tool has no sql"]
        placeholders, outputs, tables = _validate_sql(spec, objects, errors)
    else:
        if not spec.mongo:
            return errors + ["Mongo tool has no pipeline"]
        placeholders, outputs, tables = _validate_mongo(spec, objects, errors)

    allowed = param_names | {RESERVED_IDENTITY}
    for ph in placeholders - allowed:
        errors.append(f"Unknown placeholder :{ph}")
    for p in param_names - placeholders:
        errors.append(f"Parameter {p} is declared but never used")
    if spec.requires_verification and RESERVED_IDENTITY not in placeholders:
        errors.append("Tool requires verification but does not filter by the verified identity")
    if not spec.requires_verification and RESERVED_IDENTITY in placeholders:
        errors.append("Tool uses the verified identity but requires_verification is false")

    if set(spec.returns) != outputs:
        errors.append(f"returns {sorted(spec.returns)} must match the query output {sorted(outputs)}")
    for t in tables:
        for out in outputs:
            leaf = out.split(".")[-1]
            f = objects.get(t, {}).get(out) or objects.get(t, {}).get(leaf)
            if f and f.get("pii") in BLOCKED_PII:
                errors.append(f"Output {out} is personal data ({f['pii']}) and cannot be returned")
    return sorted(set(errors))


def _validate_sql(spec: ToolSpec, objects, errors: list[str]) -> tuple[set[str], set[str], set[str]]:
    dialect = "sqlite" if spec.db_type == "sqlite" else "postgres"
    try:
        statements = [s for s in sqlglot.parse(spec.sql, read=dialect) if s is not None]
    except sqlglot.errors.ParseError as e:
        errors.append(f"SQL does not parse: {str(e).splitlines()[0]}")
        return set(), set(), set()
    if len(statements) != 1:
        errors.append("Exactly one SQL statement is allowed")
        return set(), set(), set()
    stmt = statements[0]
    if not isinstance(stmt, exp.Select):
        errors.append(f"Only SELECT is allowed (got {type(stmt).__name__})")
    for node in stmt.walk():
        name = type(node).__name__
        if name in FORBIDDEN_NODES:
            errors.append(f"Forbidden SQL operation: {name}")
        if isinstance(node, exp.Func) and node.name.lower() in FORBIDDEN_FUNCS:
            errors.append(f"Forbidden function: {node.name}")
        if isinstance(node, exp.Star):
            errors.append("SELECT * is not allowed; list the columns")

    tables = {t.name for t in stmt.find_all(exp.Table)}
    for t in tables - set(objects):
        errors.append(f"Unknown table {t}")
    known_cols = {c for t in tables if t in objects for c in objects[t]}
    aliases = {e.alias for e in stmt.expressions if e.alias}
    for col in stmt.find_all(exp.Column):
        if col.name and col.name not in known_cols and col.name not in aliases:
            errors.append(f"Unknown column {col.name}")

    limit = stmt.args.get("limit")
    lit = limit.expression if limit is not None else None
    if not isinstance(lit, exp.Literal) or lit.is_string:
        errors.append("A numeric LIMIT is required")
    elif int(lit.this) > spec.max_rows:
        errors.append(f"LIMIT {lit.this} exceeds max_rows {spec.max_rows}")

    # Aliases cannot hide personal data: check the source columns of every output expression.
    for e in stmt.expressions:
        for col in e.find_all(exp.Column):
            for t in tables:
                f = objects.get(t, {}).get(col.name)
                if f and f.get("pii") in BLOCKED_PII:
                    errors.append(f"Output uses personal data column {t}.{col.name} ({f['pii']})")

    placeholders = {p.name for p in stmt.find_all(exp.Placeholder)}
    outputs = {e.alias_or_name for e in stmt.expressions}
    return placeholders, outputs, tables


def _walk_mongo(node: Any, placeholders: set[str], errors: list[str]) -> None:
    if isinstance(node, dict):
        if set(node) == {"$param"}:
            placeholders.add(str(node["$param"]))
            return
        for k, v in node.items():
            if k in MONGO_FORBIDDEN_KEYS:
                errors.append(f"Forbidden Mongo operator {k}")
            _walk_mongo(v, placeholders, errors)
    elif isinstance(node, list):
        for v in node:
            _walk_mongo(v, placeholders, errors)


def _validate_mongo(spec: ToolSpec, objects, errors: list[str]) -> tuple[set[str], set[str], set[str]]:
    m = spec.mongo
    tables = {m.collection}
    if m.collection not in objects:
        errors.append(f"Unknown collection {m.collection}")
    placeholders: set[str] = set()
    outputs: set[str] = set()
    if not m.pipeline:
        errors.append("Pipeline is empty")
    for stage in m.pipeline:
        if len(stage) != 1:
            errors.append("Each pipeline stage must have exactly one operator")
            continue
        (op, body), = stage.items()
        if op not in MONGO_STAGES:
            errors.append(f"Stage {op} is not allowed")
        if op == "$lookup":
            if set(body) - {"from", "localField", "foreignField", "as"}:
                errors.append("$lookup must use the simple from/localField/foreignField/as form")
            if body.get("from") not in objects:
                errors.append(f"Unknown collection in $lookup: {body.get('from')}")
            tables.add(body.get("from", ""))
        if op == "$project":
            outputs = {k for k, v in body.items() if v and k != "_id"}
        _walk_mongo(body, placeholders, errors)
    if not outputs:
        errors.append("A $project stage listing the returned fields is required")
    last = m.pipeline[-1] if m.pipeline else {}
    if "$limit" not in last or not isinstance(last["$limit"], int):
        errors.append("The last stage must be a numeric $limit")
    elif last["$limit"] > spec.max_rows:
        errors.append(f"$limit {last['$limit']} exceeds max_rows {spec.max_rows}")
    return placeholders, outputs, tables
