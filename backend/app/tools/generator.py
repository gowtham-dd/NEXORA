"""Turn confirmed discovery into ToolSpec drafts. Gemini when available, rules otherwise."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from pydantic import ValidationError

from app.core import llm
from app.discovery.relationships import singular
from app.tools.spec import RESERVED_IDENTITY, ToolSpec
from app.tools.validator import BLOCKED_PII

log = logging.getLogger(__name__)
INT_TYPES = ("int", "integer", "bigint", "smallint", "long")
DATE_HINT = re.compile(r"(date|_at$|time|placed|created|updated|check_in|eta)", re.I)


# ---------------------------------------------------------------- helpers
def _q(x: str) -> str:
    return '"' + x.replace('"', '""') + '"'


def _label(name: str) -> str:
    return singular(name.lower())


def _param_name(o: dict, field: dict) -> str:
    leaf = field["name"].split(".")[-1].lstrip("_").lower()
    if leaf in ("id", "") or field["name"] == "_id":
        leaf = f"{_label(o['name'])}_id"
    return re.sub(r"[^a-z0-9_]", "_", leaf)


def _param(o: dict, f: dict, desc: str) -> dict:
    is_int = any(t in str(f["type"]).lower() for t in INT_TYPES)
    return {"name": _param_name(o, f), "type": "integer" if is_int else "string", "pattern": f.get("pattern"), "description": desc}


def _key_field(o: dict) -> dict | None:
    patterned = [f for f in o["fields"] if f.get("pattern") and f.get("unique_in_sample") and not f.get("pii")]
    if patterned:
        return patterned[0]
    return next((f for f in o["fields"] if f.get("primary_key")), None)


def _returnable(o: dict, exclude: set[str], limit: int = 6) -> list[str]:
    def score(f: dict) -> int:
        if f.get("pattern"):
            return 0
        if f.get("enum"):
            return 1
        if DATE_HINT.search(f["name"]):
            return 2
        if f["name"].split(".")[-1] in ("name", "title", "room_type", "carrier", "amount", "price", "total"):
            return 3
        return 4

    fields = [
        f for f in o["fields"]
        if f["name"] not in exclude and f["name"] != "_id" and f.get("pii") not in BLOCKED_PII
        and not f.get("primary_key") and f.get("presence", 1) >= 0.5
    ]
    return [f["name"] for f in sorted(fields, key=score)][:limit]


def _accepted(discovery: dict) -> list[dict]:
    return [r for r in discovery.get("relationships", []) if r["status"] == "accepted"]


def _enum_desc(discovery: dict, obj: str, field: str) -> str:
    meanings = discovery.get("enum_meanings", {}).get(f"{obj}.{field}", {})
    return ", ".join(f"{k}={v.get('meaning')}" for k, v in meanings.items() if v.get("meaning"))


# ------------------------------------------------------------ rule-based
def heuristic_tools(discovery: dict[str, Any]) -> list[dict[str, Any]]:
    db_type = discovery["db_type"]
    objects = {o["name"]: o for o in discovery["objects"]}
    identity = discovery.get("identity")
    rels = _accepted(discovery)
    owner_of: dict[str, str] = {}  # object -> field pointing at identity key
    if identity:
        for r in rels:
            if r["to_object"] == identity["object"] and r["to_field"] == identity["key"]:
                owner_of.setdefault(r["from_object"], r["from_field"])
    # Objects owned one hop away (invoices -> reservations -> guest) are private too.
    indirectly_owned = {
        r["from_object"] for r in rels if r["to_object"] in owner_of and r["from_object"] not in owner_of
    }
    link_fields = {(r["from_object"], r["from_field"]) for r in rels}
    specs: list[dict[str, Any]] = []
    mongo = db_type == "mongo"

    for name, o in objects.items():
        if identity and name == identity["object"]:
            continue
        label = _label(name)
        key = _key_field(o)
        owner = owner_of.get(name)
        private = owner is not None or name in indirectly_owned
        returns_base = _returnable(o, exclude={f for (obj, f) in link_fields if obj == name})

        if owner and key:
            p = _param(o, key, f"The {label} ID the caller mentions")
            cols = [key["name"]] + [c for c in returns_base if c != key["name"]][:5]
            specs.append(_build(
                db_type, f"get_{label}", f"Look up one of the verified caller's {label} records by its ID.",
                [p], name, {key["name"]: p["name"], owner: RESERVED_IDENTITY}, cols, 1, True,
                key_source={"object": name, "field": key["name"]}, owner={"object": name, "field": owner},
            ))
            dates = [f["name"] for f in o["fields"] if DATE_HINT.search(f["name"]) and f.get("presence", 1) >= 0.5]
            date_field = next((d for d in dates if re.search(r"(created|placed|_at$)", d)), dates[0] if dates else None)
            if date_field:
                specs.append(_build(
                    db_type, f"get_latest_{label}", f"Get the verified caller's most recent {label} without asking for an ID.",
                    [], name, {owner: RESERVED_IDENTITY}, cols, 1, True, sort=(date_field, -1),
                    owner={"object": name, "field": owner},
                ))
        elif not private and key and key.get("pattern"):
            p = _param(o, key, f"The {label} code or ID")
            cols = [key["name"]] + [c for c in returns_base if c != key["name"]][:5]
            specs.append(_build(
                db_type, f"get_{label}_info", f"Look up public details of a {label} by its code.",
                [p], name, {key["name"]: p["name"]}, cols, 1, False, key_source={"object": name, "field": key["name"]},
            ))
        elif not private:
            enums = [f for f in o["fields"] if f.get("enum")]
            enum = next((f for f in enums if "status" in f["name"].lower()), enums[0] if enums else None)
            if enum:
                p = _param(o, enum, f"Value of {enum['name']}: {_enum_desc(discovery, name, enum['name'])}")
                p["pattern"] = None
                cols = returns_base[:6]
                specs.append(_build(
                    db_type, f"list_{label}_by_{_param_name(o, enum)}",
                    f"List up to 5 {name.replace('_', ' ')} filtered by {enum['name']}.",
                    [p], name, {enum["name"]: p["name"]}, cols, 5, False, key_source={"object": name, "field": enum["name"]},
                ))

        # child records reached through an owned parent, e.g. shipments of an order
        for r in rels:
            parent = r["to_object"]
            if r["from_object"] != name or parent not in owner_of or owner:
                continue
            pk = _key_field(objects[parent])
            if not pk:
                continue
            p = _param(objects[parent], pk, f"The {_label(parent)} ID the caller mentions")
            child_cols = [c for c in _returnable(o, exclude={r["from_field"]}) if c != r["from_field"]][:5]
            if not child_cols:
                continue
            specs.append(_build_join(
                db_type, f"get_{label}_for_{_label(parent)}",
                f"Get the {label} details for one of the verified caller's {_label(parent)} records.",
                p, parent, pk["name"], owner_of[parent], r, name, child_cols, mongo,
            ))
    # de-duplicate names
    seen, unique = set(), []
    for s in specs:
        if s["name"] not in seen:
            seen.add(s["name"])
            unique.append(s)
    return unique


def _build(db_type, name, desc, params, obj, where: dict[str, str], cols, max_rows, verify,
           sort=None, key_source=None, owner=None) -> dict[str, Any]:
    spec: dict[str, Any] = {
        "name": name, "description": desc, "params": params, "db_type": db_type, "returns": cols,
        "max_rows": max_rows, "requires_verification": verify, "key_source": key_source, "owner": owner,
    }
    if db_type == "mongo":
        pipeline: list[dict[str, Any]] = [{"$match": {f: {"$param": p} for f, p in where.items()}}]
        if sort:
            pipeline.append({"$sort": {sort[0]: sort[1]}})
        pipeline += [{"$project": {**{c: 1 for c in cols}, "_id": 0}}, {"$limit": max_rows}]
        spec["mongo"] = {"collection": obj, "pipeline": pipeline}
    else:
        conds = " AND ".join(f"{_q(f)} = :{p}" for f, p in where.items())
        order = f" ORDER BY {_q(sort[0])} DESC" if sort else ""
        spec["sql"] = f"SELECT {', '.join(_q(c) for c in cols)} FROM {_q(obj)} WHERE {conds}{order} LIMIT {max_rows}"
    return spec


def _build_join(db_type, name, desc, param, parent, parent_key, parent_owner, rel, child, child_cols, mongo):
    if mongo:
        alias = _label(child)
        returns = [parent_key] + [f"{alias}.{c}" for c in child_cols]
        pipeline = [
            {"$match": {parent_key: {"$param": param["name"]}, parent_owner: {"$param": RESERVED_IDENTITY}}},
            {"$lookup": {"from": child, "localField": rel["to_field"], "foreignField": rel["from_field"], "as": alias}},
            {"$unwind": f"${alias}"},
            {"$project": {**{c: 1 for c in returns}, "_id": 0}},
            {"$limit": 1},
        ]
        query = {"mongo": {"collection": parent, "pipeline": pipeline}}
    else:
        returns = [parent_key] + child_cols
        cols = [f"p.{_q(parent_key)}"] + [f"c.{_q(c)}" for c in child_cols]
        sql = (
            f"SELECT {', '.join(cols)} FROM {_q(parent)} AS p JOIN {_q(child)} AS c "
            f"ON c.{_q(rel['from_field'])} = p.{_q(rel['to_field'])} "
            f"WHERE p.{_q(parent_key)} = :{param['name']} AND p.{_q(parent_owner)} = :{RESERVED_IDENTITY} LIMIT 1"
        )
        query = {"sql": sql}
    return {
        "name": name, "description": desc, "params": [param], "db_type": db_type, "returns": returns,
        "max_rows": 1, "requires_verification": True,
        "key_source": {"object": parent, "field": parent_key}, "owner": {"object": parent, "field": parent_owner},
        **query,
    }


# ---------------------------------------------------------------- Gemini
SYSTEM = (
    "You design safe, read-only data-access tools for a phone agent. Output JSON only. "
    "Tools are declarative specs executed by a trusted engine; never write procedural code."
)


def gemini_tools(discovery: dict[str, Any], examples: list[dict[str, Any]], *, db=None, tenant_id: str | None = None) -> list[dict[str, Any]]:
    compact = {
        "db_type": discovery["db_type"],
        "business": discovery.get("business"),
        "identity": discovery.get("identity"),
        "objects": [
            {"name": o["name"], "fields": [
                {k: f.get(k) for k in ("name", "type", "pii", "pattern", "enum", "primary_key") if f.get(k) not in (None, False)}
                for f in o["fields"]
            ]}
            for o in discovery["objects"]
        ],
        "relationships": _accepted(discovery),
        "enum_meanings": discovery.get("enum_meanings"),
        "customer_questions": discovery.get("customer_questions"),
    }
    rules = f"""
Rules:
- 4 to 10 tools answering likely caller questions.
- Read-only. SQL: one SELECT, explicit columns (no *), named placeholders like :order_id, numeric LIMIT <= max_rows.
  Mongo: pipeline using only $match, $lookup (from/localField/foreignField/as), $unwind, $sort, $project, final $limit;
  placeholders are objects {{"$param": "name"}}.
- Records that belong to a caller MUST filter by the placeholder {RESERVED_IDENTITY} (the verified caller's
  {json.dumps(discovery.get('identity'))} key) and set requires_verification true. Public data (catalogue, room types)
  sets requires_verification false and must not use {RESERVED_IDENTITY}.
- Never return fields marked pii phone/email/address/payment/id_number/dob/secret.
- "returns" must exactly equal the output column names (SQL aliases or Mongo $project keys).
- Include key_source {{object, field}} for the first parameter and owner {{object, field}} when verification is used.
Here are valid examples for this database: {json.dumps(examples[:2])}
Return {{"tools": [ToolSpec, ...]}}."""
    out = llm.generate_json(
        "Discovery:\n" + json.dumps(compact, default=str)[:60_000] + rules,
        system=SYSTEM,
        db=db,
        tenant_id=tenant_id,
        feature="tool_generation",
    )
    return out.get("tools", []) if isinstance(out, dict) else []


def generate_specs(discovery: dict[str, Any], *, db=None, tenant_id: str | None = None) -> list[ToolSpec]:
    raw = heuristic_tools(discovery)
    if llm.enabled():
        try:
            g = gemini_tools(discovery, raw, db=db, tenant_id=tenant_id)
            if g:
                names = {t.get("name") for t in g}
                raw = g + [t for t in raw if t["name"] not in names]
        except Exception:  # noqa: BLE001
            log.exception("Gemini tool generation failed; using rule-based tools")
    specs = []
    for t in raw:
        try:
            specs.append(ToolSpec.model_validate(t))
        except ValidationError as e:
            log.warning("Dropping malformed tool spec %s: %s", t.get("name"), e.errors()[:2])
    return specs
