"""Relationship inference (Step 3): candidate pairs by name/pattern, proven by value overlap."""

from __future__ import annotations

import re
from typing import Any

from app.connectors.base import Connector

ACCEPT = 0.95
REVIEW = 0.60


def singular(word: str) -> str:
    w = word.lower()
    for suffix, repl in (("ies", "y"), ("ses", "s"), ("s", "")):
        if w.endswith(suffix) and len(w) > 3:
            return w[: -len(suffix)] + repl
    return w


def stem(field: str) -> str:
    leaf = field.split(".")[-1]
    leaf = re.sub(r"([a-z])([A-Z])", r"\1_\2", leaf).lower()
    leaf = re.sub(r"(^|_)(id|ref|no|code|fk|key)$", "", leaf)
    return singular(leaf.replace("_", ""))


def object_stems(name: str) -> set[str]:
    parts = re.split(r"[_\-]", name.lower())
    stems = {singular(name.replace("_", "")), singular(parts[-1]), singular(parts[0])}
    return {s for s in stems if s and s not in {"tbl", "tb", "t"}}


def overlap(child: set, parent: set) -> float:
    return len(child & parent) / max(len(child), 1)


def _key_fields(obj: dict[str, Any]) -> list[dict[str, Any]]:
    """Fields that can be referenced: primary keys and unique ID-patterned fields."""
    return [
        f for f in obj["fields"]
        if f.get("primary_key") or (f.get("unique_in_sample") and (f.get("pattern") or f["name"].endswith("id")))
    ]


def infer_relationships(conn: Connector, objects: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rels: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    by_name = {o["name"]: o for o in objects}

    # Declared foreign keys are accepted directly.
    for o in objects:
        for link in o.get("declared_links", []):
            rels.append({
                "from_object": o["name"], "from_field": link["field"],
                "to_object": link["ref_object"], "to_field": link["ref_field"],
                "overlap": 1.0, "evidence": "declared", "status": "accepted",
            })
            seen.add((o["name"], link["field"]))

    parent_cache: dict[tuple[str, str], set] = {}

    def parent_values(obj: str, field: str) -> set:
        if (obj, field) not in parent_cache:
            parent_cache[(obj, field)] = {str(v) for v in conn.distinct_values(obj, field, 50_000)}
        return parent_cache[(obj, field)]

    for child in objects:
        for f in child["fields"]:
            if f.get("primary_key") or f.get("pii") or f.get("enum") or (child["name"], f["name"]) in seen:
                continue
            if f["type"] in ("float", "bool", "boolean", "double precision", "numeric", "date", "datetime", "timestamp"):
                continue
            best = None
            for parent in objects:
                if parent["name"] == child["name"]:
                    continue
                for key in _key_fields(parent):
                    by_name_match = stem(f["name"]) in object_stems(parent["name"]) or stem(f["name"]) == stem(key["name"])
                    by_pattern = bool(f.get("pattern")) and f.get("pattern") == key.get("pattern")
                    if not (by_name_match or by_pattern):
                        continue
                    child_vals = {str(v) for v in conn.distinct_values(child["name"], f["name"], 1000)}
                    if not child_vals:
                        continue
                    score = overlap(child_vals, parent_values(parent["name"], key["name"]))
                    if score >= REVIEW and (best is None or score > best["overlap"]):
                        best = {
                            "from_object": child["name"], "from_field": f["name"],
                            "to_object": parent["name"], "to_field": key["name"],
                            "overlap": round(score, 3),
                            "evidence": "name + value overlap" if by_name_match else "pattern + value overlap",
                            "status": "accepted" if score >= ACCEPT else "review",
                        }
            if best:
                rels.append(best)
    return [r for r in rels if r["to_object"] in by_name]
