"""MongoDB connector."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from typing import Any

from bson import ObjectId
from pymongo import MongoClient
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.connectors.base import (
    Connector,
    ConnectorError,
    FieldInfo,
    ObjectSchema,
    PrivilegeReport,
    json_safe,
)

# Exactly the actions of MongoDB's built-in `read` role (none of them change data). Anything else
# (insert, update, remove, createIndex, dropCollection, ...) means the user can write and is refused.
READ_ACTIONS = {
    "find", "listCollections", "listIndexes", "collStats", "dbStats", "killCursors",
    "changeStream", "dbHash", "listSearchIndexes", "planCacheRead",
}


def flatten(doc: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    """{'shipment': {'eta': x}} -> {'shipment.eta': x}. Lists of dicts flatten their first element."""
    out: dict[str, Any] = {}
    for k, v in doc.items():
        path = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, path + "."))
        elif isinstance(v, list) and v and isinstance(v[0], dict):
            out.update(flatten(v[0], path + "."))
        else:
            out[path] = v
    return out


def substitute(node: Any, params: dict[str, Any]) -> Any:
    """Replace {"$param": "name"} placeholders with bound values (never string formatting)."""
    if isinstance(node, dict):
        if set(node) == {"$param"}:
            return params[node["$param"]]
        return {k: substitute(v, params) for k, v in node.items()}
    if isinstance(node, list):
        return [substitute(v, params) for v in node]
    return node


def _type_name(v: Any) -> str:
    return type(v).__name__ if v is not None else "null"


class MongoConnector(Connector):
    db_type = "mongo"

    def __init__(self, url: str):
        self.client = MongoClient(url, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
        try:
            self.db = self.client.get_default_database()
        except Exception as e:  # noqa: BLE001
            raise ConnectorError("Connection URL must include a database name, e.g. .../shop") from e
        self.timeout_ms = get_settings().query_timeout_seconds * 1000

    def _wrap(self, fn, *a, **kw):
        try:
            return fn(*a, **kw)
        except PyMongoError as e:
            raise ConnectorError(str(e).splitlines()[0]) from e

    def test_connection(self) -> None:
        self._wrap(self.db.command, "ping")

    def privilege_report(self) -> PrivilegeReport:
        status = self._wrap(self.db.command, {"connectionStatus": 1, "showPrivileges": True})
        info = status.get("authInfo", {})
        reasons: list[str] = []
        if not info.get("authenticatedUsers"):
            reasons.append("No authenticated user: access control is disabled, so writes are possible")
        extra = set()
        for p in info.get("authenticatedUserPrivileges", []):
            extra |= set(p.get("actions", [])) - READ_ACTIONS
        if extra:
            reasons.append("User has write or admin actions: " + ", ".join(sorted(extra)[:8]))
        readable = self.list_objects() if not reasons or get_settings().allow_unsafe_demo else []
        return PrivilegeReport(can_write=bool(reasons), reasons=reasons, readable_objects=readable)

    def list_objects(self) -> list[str]:
        names = self._wrap(self.db.list_collection_names)
        return sorted(n for n in names if not n.startswith("system."))

    def describe(self, name: str) -> ObjectSchema:
        docs = self._raw_sample(name, 200)
        types: dict[str, Counter] = defaultdict(Counter)
        for d in docs:
            for path, v in flatten(d).items():
                types[path][_type_name(v)] += 1
        total = max(len(docs), 1)
        fields = []
        for path, counter in types.items():
            seen = sum(counter.values())
            main = counter.most_common(1)[0][0]
            fields.append(
                FieldInfo(
                    name=path,
                    type=main,
                    nullable=counter.get("null", 0) > 0 or seen < total,
                    primary_key=path == "_id",
                    presence=round(seen / total, 3),
                )
            )
        count = self._wrap(self.db[name].estimated_document_count)
        return ObjectSchema(name=name, fields=sorted(fields, key=lambda f: f.name), row_count=int(count))

    def _raw_sample(self, name: str, n: int) -> list[dict[str, Any]]:
        if name not in self.list_objects():
            raise ConnectorError(f"Unknown collection {name}")
        return list(self._wrap(self.db[name].aggregate, [{"$sample": {"size": n}}], maxTimeMS=self.timeout_ms * 3))

    def sample(self, name: str, n: int = 50) -> list[dict[str, Any]]:
        return [json_safe(flatten(d)) for d in self._raw_sample(name, n)]

    def distinct_values(self, name: str, field: str, limit: int = 1000) -> list[Any]:
        # $unwind every array along the dotted path, so orders.items.sku yields single SKUs, not lists of them
        pipeline: list[dict[str, Any]] = []
        parts = field.split(".")
        for i in range(1, len(parts)):
            prefix = ".".join(parts[:i])
            pipeline.append({"$unwind": {"path": f"${prefix}", "preserveNullAndEmptyArrays": False}})
        pipeline += [
            {"$unwind": {"path": f"${field}", "preserveNullAndEmptyArrays": False}},
            {"$match": {field: {"$exists": True, "$ne": None}}},
            {"$group": {"_id": f"${field}"}},
            {"$limit": limit},
        ]
        rows = self._wrap(self.db[name].aggregate, pipeline, maxTimeMS=self.timeout_ms * 3)
        return [json_safe(r["_id"]) for r in rows]

    def find_rows(self, name, where, fields, limit=1, suffix_match=None):
        if name not in self.list_objects():
            raise ConnectorError(f"Unknown collection {name}")
        query: dict[str, Any] = dict(where)
        if suffix_match:
            query[suffix_match[0]] = {"$regex": re.escape(suffix_match[1]) + "$"}
        proj = {f: 1 for f in fields}
        cur = self._wrap(self.db[name].find, query, proj, limit=limit, max_time_ms=self.timeout_ms)
        return [json_safe(flatten(d)) for d in cur]

    def run_tool_query(self, spec, params):
        m = spec["mongo"]
        ident = params.get("verified_identity")
        if isinstance(ident, str) and ObjectId.is_valid(ident):
            params = {**params, "verified_identity": ObjectId(ident)}
        pipeline = substitute(m["pipeline"], params)
        rows = self._wrap(self.db[m["collection"]].aggregate, pipeline, maxTimeMS=self.timeout_ms)
        return [json_safe(flatten(d)) for d in rows]

    def close(self) -> None:
        self.client.close()
