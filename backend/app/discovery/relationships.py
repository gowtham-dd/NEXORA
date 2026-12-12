"""Relationship inference (Step 3): find every join, prove each one with real values.

Pipeline (each stage only proposes; acceptance always comes from the data):
  1. declared   foreign keys the database already defines           -> accepted
  2. inferred   name / id-format candidates, proven by value overlap -> accepted >= 95 %, review >= 60 %
  3. values     no name hint, but the values fit an id-like key      -> review (a human confirms)
  4. ai         the LLM reads the schema and proposes joins a person
                would spot; every proposal is measured on real data -> accepted >= 95 %, review >= 60 %
Then one direction per pair (child -> parent key), one parent per child column.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any

from app.connectors.base import Connector

log = logging.getLogger(__name__)

ACCEPT = 0.95
REVIEW = 0.60
VALUE_ONLY_MIN_DISTINCT = 10  # value-only matches need enough distinct values to mean something
MAX_VALUE_PAIRS = 400  # cap on the extra value-only comparisons per discovery
NON_KEY_TYPES = ("float", "bool", "boolean", "double precision", "numeric", "real", "date", "datetime", "timestamp", "decimal")


def singular(word: str) -> str:
    w = word.lower()
    for suffix, repl in (("ies", "y"), ("ses", "s"), ("s", "")):
        if w.endswith(suffix) and len(w) > 3:
            return w[: -len(suffix)] + repl
    return w


def stem(field: str) -> str:
    leaf = field.split(".")[-1]
    leaf = re.sub(r"([a-z])([A-Z])", r"\1_\2", leaf).lower()
    leaf = re.sub(r"(^|_)(id|ref|no|num|code|fk|key)$", "", leaf)
    return singular(leaf.replace("_", ""))


def object_stems(name: str) -> set[str]:
    parts = re.split(r"[_\-]", name.lower())
    stems = {singular(name.replace("_", "")), singular(parts[-1]), singular(parts[0])}
    return {s for s in stems if s and s not in {"tbl", "tb", "t"}}


def overlap(child: set, parent: set) -> float:
    return len(child & parent) / max(len(child), 1)


def rel_id(r: dict[str, Any]) -> str:
    raw = f"{r['from_object']}.{r['from_field']}>{r['to_object']}.{r['to_field']}"
    return hashlib.sha1(raw.encode()).hexdigest()[:12]


def with_ids(rels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Stable ids and a `source` on every relationship (older discoveries had neither)."""
    out = []
    for r in rels:
        r = dict(r)
        r["id"] = rel_id(r)
        r.setdefault("source", "declared" if r.get("evidence") == "declared" else "inferred")
        out.append(r)
    return out


def _key_fields(obj: dict[str, Any]) -> list[dict[str, Any]]:
    """Fields that can be referenced: primary keys and unique ID-like fields."""
    return [
        f for f in obj["fields"]
        if f.get("primary_key")
        or (f.get("unique_in_sample") and (f.get("pattern") or re.search(r"(id|code|ref|no|sku|key)$", f["name"].lower())))
    ]


def _owns(obj_name: str, field: dict[str, Any]) -> bool:
    """Is this field the table's own identifier (orders.order_id, products.sku)?"""
    return bool(field.get("primary_key")) or stem(field["name"]) in object_stems(obj_name) or stem(field["name"]) in ("", "id")


def _own_identifier(obj_name: str, field: dict[str, Any]) -> bool:
    """The table's own key (reservations.id, room_inventory.room_no): it identifies rows here, it doesn't point elsewhere."""
    return bool(field.get("primary_key")) or (bool(field.get("unique_in_sample")) and _owns(obj_name, field))


def _is_integer(field: dict[str, Any]) -> bool:
    return str(field.get("type", "")).lower() in ("int", "integer", "bigint", "smallint")


class _Values:
    """Distinct values per column, cached; parents read wider than children."""

    def __init__(self, conn: Connector):
        self.conn = conn
        self.cache: dict[tuple[str, str, int], set[str]] = {}

    def get(self, obj: str, field: str, limit: int) -> set[str]:
        key = (obj, field, limit)
        if key not in self.cache:
            try:
                self.cache[key] = {str(v) for v in self.conn.distinct_values(obj, field, limit)}
            except Exception as e:  # noqa: BLE001 - one unreadable column must not stop discovery
                log.warning("Could not read %s.%s: %s", obj, field, e)
                self.cache[key] = set()
        return self.cache[key]


def measure(conn: Connector, child_obj: str, child_field: str, parent_obj: str, parent_field: str,
            values: _Values | None = None) -> dict[str, Any]:
    """How well do child values resolve to parent values? Used by inference and the editor's live check."""
    values = values or _Values(conn)
    child = values.get(child_obj, child_field, 1000)
    parent = values.get(parent_obj, parent_field, 50_000)
    matched = child & parent
    score = overlap(child, parent)
    return {
        "overlap": round(score, 3),
        "child_distinct": len(child),
        "matched": len(matched),
        "verdict": "strong" if score >= ACCEPT else "partial" if score >= REVIEW else "weak" if score > 0 else "none",
        "examples_matched": sorted(matched)[:5],
        "examples_unmatched": sorted(child - parent)[:5],
    }


def _candidate(child: dict, f: dict, parent: dict, key: dict, m: dict, evidence: str, source: str,
               accept_at: float = ACCEPT) -> dict[str, Any]:
    return {
        "from_object": child["name"], "from_field": f["name"],
        "to_object": parent["name"], "to_field": key["name"],
        "overlap": m["overlap"], "evidence": evidence, "source": source,
        "status": "accepted" if m["overlap"] >= accept_at else "review",
    }


def _resolve_direction(rels: list[dict[str, Any]], by_name: dict[str, dict]) -> list[dict[str, Any]]:
    """A <-> B found both ways (both columns unique, e.g. one payment per order): keep child -> owner."""
    fields = {(o["name"], f["name"]): f for o in by_name.values() for f in o["fields"]}
    keep: list[dict[str, Any]] = []
    pairs: dict[frozenset, dict[str, Any]] = {}
    for r in rels:
        k = frozenset({(r["from_object"], r["from_field"]), (r["to_object"], r["to_field"])})
        if k not in pairs:
            pairs[k] = r
            keep.append(r)
            continue
        a = pairs[k]
        a_parent_owns = _owns(a["to_object"], fields.get((a["to_object"], a["to_field"]), {"name": a["to_field"]}))
        b_parent_owns = _owns(r["to_object"], fields.get((r["to_object"], r["to_field"]), {"name": r["to_field"]}))
        if b_parent_owns and not a_parent_owns:
            keep[keep.index(a)] = r
            pairs[k] = r
    return keep


def infer_relationships(conn: Connector, objects: list[dict[str, Any]], *, ai: bool = True, db=None,
                        tenant_id: str | None = None) -> list[dict[str, Any]]:
    by_name = {o["name"]: o for o in objects}
    values = _Values(conn)
    rels: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()

    # 1. Declared foreign keys are accepted directly.
    for o in objects:
        for link in o.get("declared_links", []):
            rels.append({
                "from_object": o["name"], "from_field": link["field"],
                "to_object": link["ref_object"], "to_field": link["ref_field"],
                "overlap": 1.0, "evidence": "declared foreign key", "source": "declared", "status": "accepted",
            })
            seen.add((o["name"], link["field"]))

    # 2 + 3. Name/format candidates, then value-only candidates, all measured on real values.
    value_pairs = 0
    for child in objects:
        for f in child["fields"]:
            if _own_identifier(child["name"], f) or f.get("pii") or (child["name"], f["name"]) in seen:
                continue
            if str(f["type"]).lower() in NON_KEY_TYPES:
                continue
            best = None
            for parent in objects:
                if parent["name"] == child["name"]:
                    continue
                for key in _key_fields(parent):
                    by_name_match = stem(f["name"]) in object_stems(parent["name"]) or stem(f["name"]) == stem(key["name"])
                    by_pattern = bool(f.get("pattern")) and f.get("pattern") == key.get("pattern")
                    if by_name_match or by_pattern:
                        m = measure(conn, child["name"], f["name"], parent["name"], key["name"], values)
                        if m["overlap"] < REVIEW or not m["child_distinct"]:
                            continue
                        cand = _candidate(child, f, parent, key, m,
                                          f"{'name' if by_name_match else 'id format'} + {round(m['overlap'] * 100)}% of values match",
                                          "inferred")
                    elif not f.get("enum") and value_pairs < MAX_VALUE_PAIRS and f.get("pattern") and f.get("pattern") == key.get("pattern"):
                        # value-only only for formatted ids (ORD1001, SKU2001): plain counters 1..N match by accident
                        value_pairs += 1
                        m = measure(conn, child["name"], f["name"], parent["name"], key["name"], values)
                        if m["overlap"] < ACCEPT or m["child_distinct"] < VALUE_ONLY_MIN_DISTINCT:
                            continue
                        # values alone could be a coincidence (1..100 vs 1..1000): a person confirms
                        cand = _candidate(child, f, parent, key, m,
                                          f"values only: {round(m['overlap'] * 100)}% match, names give no hint",
                                          "inferred", accept_at=2.0)
                    else:
                        continue
                    better = best is None or (cand["overlap"], cand["status"] == "accepted", _owns(parent["name"], key)) > (
                        best["overlap"], best["status"] == "accepted", _owns(best["to_object"], {"name": best["to_field"]}))
                    if better:
                        best = cand
            if best:
                rels.append(best)
                seen.add((child["name"], f["name"]))

    rels = _resolve_direction(rels, by_name)

    # 4. The AI looks for joins the rules missed; the data decides.
    if ai:
        rels = rels + _ai_proposals(conn, objects, rels, values, db=db, tenant_id=tenant_id)
        rels = _resolve_direction(rels, by_name)

    return with_ids([r for r in rels if r["to_object"] in by_name and r["from_object"] in by_name])


AI_SYSTEM = (
    "You are a database analyst. Personal data is masked. Find join relationships between tables/collections. "
    "Answer only with JSON."
)


def _ai_proposals(conn: Connector, objects: list[dict[str, Any]], rels: list[dict[str, Any]], values: _Values, *,
                  db=None, tenant_id: str | None = None) -> list[dict[str, Any]]:
    from app.core import llm

    if not llm.enabled():
        return []
    compact = [
        {"name": o["name"], "rows": o.get("row_count"),
         "fields": [{k: f.get(k) for k in ("name", "type", "pattern", "primary_key", "unique_in_sample", "examples") if f.get(k) is not None}
                    for f in o["fields"] if not f.get("pii")]}
        for o in objects
    ]
    known = [f"{r['from_object']}.{r['from_field']} -> {r['to_object']}.{r['to_field']}" for r in rels]
    prompt = (
        "Schema (with example values):\n" + json.dumps(compact, default=str)[:50_000]
        + "\n\nAlready known joins:\n" + json.dumps(known)
        + "\n\nList ADDITIONAL joins a careful engineer would find: a child column whose values reference a parent's "
        "identifier column (including fields nested in arrays, e.g. items.sku, abbreviations like dept -> departments, "
        "people columns like assigned_to -> employees, and self-references like employees.manager_id -> employees.id). "
        "Child = the referencing column, parent = the identifier. Do not repeat known joins.\n"
        'Return {"joins": [{"from_object": str, "from_field": str, "to_object": str, "to_field": str, "reason": str}]}'
    )
    try:
        out = llm.generate_json(prompt, system=AI_SYSTEM, db=db, tenant_id=tenant_id, feature="discovery")
    except Exception as e:  # noqa: BLE001 - the AI is a helper, never a dependency
        log.warning("AI relationship pass failed: %s", e)
        return []

    by_name = {o["name"]: o for o in objects}
    taken = {(r["from_object"], r["from_field"]) for r in rels}
    found: list[dict[str, Any]] = []
    for j in (out or {}).get("joins", [])[:30]:
        try:
            co, cf, po, pf = j["from_object"], j["from_field"], j["to_object"], j["to_field"]
        except (KeyError, TypeError):
            continue
        child, parent = by_name.get(co), by_name.get(po)
        if not child or not parent or (co, cf) in taken or (co == po and cf == pf):
            continue  # self-references (employees.manager_id -> employees.id) are allowed, a column to itself is not
        f = next((x for x in child["fields"] if x["name"] == cf), None)
        key = next((x for x in parent["fields"] if x["name"] == pf), None)
        if not f or not key or f.get("pii") or _own_identifier(co, f):
            continue  # a table's own id never points at another table
        m = measure(conn, co, cf, po, pf, values)  # the AI proposes, the data decides
        if m["overlap"] < REVIEW or not m["child_distinct"]:
            log.info("AI join %s.%s -> %s.%s rejected by data (%.0f%%)", co, cf, po, pf, m["overlap"] * 100)
            continue
        reason = str(j.get("reason") or "")[:120]
        name_hint = stem(cf) in object_stems(po) or stem(cf) == stem(pf)
        counters = (_is_integer(f) and _is_integer(key) and not name_hint) or co == po  # self-joins: a person confirms
        found.append(_candidate(child, f, parent, key, m,
                                f"AI proposal, verified: {round(m['overlap'] * 100)}% of values match"
                                + (" (plain numbers: please confirm)" if counters else "")
                                + (f" ({reason})" if reason else ""),
                                "ai", accept_at=2.0 if counters else ACCEPT))
        taken.add((co, cf))
    return found
