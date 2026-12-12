"""Structural introspection and field profiling (Steps 1, 2 and 4 of discovery)."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from typing import Any

from app.connectors.base import Connector
from app.discovery.masking import mask_rows, pii_kind

SAMPLE_SIZE = 200
ID_RE = re.compile(r"^([A-Z]{2,6})[-_]?(\d{3,})$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
CODE_NAME = re.compile(r"(status|state|stage|type|kind|category|flag|level|mode|tier|priority)", re.I)


def id_pattern(values: list[Any]) -> str | None:
    """Derive a regex like ^ORD\\d{4,}$ if most values share a prefix+digits shape."""
    strs = [v for v in values if isinstance(v, str)]
    if len(strs) < 3:
        return None
    shapes = Counter()
    min_digits: dict[str, int] = {}
    for s in strs:
        m = ID_RE.match(s)
        if not m:
            continue
        sep = s[len(m.group(1))] if not s[len(m.group(1))].isdigit() else ""
        key = m.group(1) + sep
        shapes[key] += 1
        min_digits[key] = min(min_digits.get(key, 99), len(m.group(2)))
    if not shapes:
        return None
    prefix, count = shapes.most_common(1)[0]
    if count / len(strs) < 0.9:
        return None
    return f"^{re.escape(prefix)}\\d{{{min_digits[prefix]},}}$"


PERSON_WORDS = ("customer", "guest", "patient", "user", "student", "member", "client", "employee",
                "staff", "doctor", "profile", "people", "person", "contact", "account")


def _is_key_name(name: str) -> bool:
    leaf = name.rsplit(".", 1)[-1].lower()
    return leaf in ("_id", "id", "uuid", "guid") or leaf.endswith(("_id", "_uuid"))


def profile_field(name: str, ftype: str, values: list[Any], object_name: str = "") -> dict[str, Any]:
    present = [v for v in values if v is not None]
    hashable = [v if isinstance(v, str | int | float | bool) else json.dumps(v, default=str) for v in present]
    counter = Counter(hashable)
    distinct = len(counter)
    kind = pii_kind(name, present[:50])
    if kind == "name" and not any(w in object_name.lower() for w in PERSON_WORDS):
        kind = None  # products.name, services.name … are not personal data
    pattern = id_pattern(present)
    all_str = all(isinstance(v, str) for v in present)
    all_int = all(isinstance(v, int) and not isinstance(v, bool) for v in present)
    # Integer columns are codes only when the name says so; adults=2 or floor=3 are quantities.
    is_enum = (
        kind is None
        and pattern is None
        and len(present) >= 10
        and 1 < distinct <= 12
        # codes repeat across rows; unique values (ids, names in a small table) are never codes
        and distinct < len(present)
        and not _is_key_name(name)
        and (all_str or (all_int and bool(CODE_NAME.search(name))))
        and not (all_str and DATE_RE.match(present[0]))
    )
    info: dict[str, Any] = {
        "name": name,
        "type": ftype,
        "null_rate": round(1 - len(present) / max(len(values), 1), 3),
        "distinct_in_sample": distinct,
        "unique_in_sample": distinct == len(present) and len(present) > 0,
        "pii": kind,
        "pattern": pattern,
        "enum": is_enum,
    }
    if is_enum:
        info["values"] = [[v, c] for v, c in sorted(counter.items(), key=lambda x: str(x[0]))]
    elif kind is None and distinct:
        info["examples"] = [v for v, _ in counter.most_common(3)]
    return info


def profile_database(conn: Connector) -> dict[str, Any]:
    objects = []
    for name in conn.list_objects():
        schema = conn.describe(name)
        rows = conn.sample(name, SAMPLE_SIZE)
        fields = []
        for f in schema.fields:
            if conn.db_type == "mongo" and f.presence < 0.05:
                continue
            values = [r.get(f.name) for r in rows]
            p = profile_field(f.name, f.type, values, name)
            p.update(primary_key=f.primary_key, nullable=f.nullable, presence=f.presence)
            fields.append(p)
        pii = {f["name"]: f["pii"] for f in fields if f["pii"]}
        objects.append(
            {
                "name": name,
                "row_count": schema.row_count,
                "fields": fields,
                "declared_links": [l.__dict__ for l in schema.links],
                "masked_sample": mask_rows(rows[:5], pii),
            }
        )
    return {"db_type": conn.db_type, "objects": objects}


def schema_hash(objects: list[dict[str, Any]]) -> str:
    """Hash of the structure only (names and types), used for drift detection."""
    shape = sorted(
        (o["name"], sorted((f["name"], f["type"]) for f in o["fields"] if f.get("presence", 1) >= 0.2))
        for o in objects
    )
    return "sha256:" + hashlib.sha256(json.dumps(shape).encode()).hexdigest()
