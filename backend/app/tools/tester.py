"""Runtime tests: run each tool against the tenant's real data before a human can approve it."""

from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy.orm import Session

from app.connectors.base import Connector, ConnectorError
from app.tools.executor import CallContext, ToolError, execute
from app.tools.spec import ToolSpec

PERF_BUDGET_MS = 500


def _not_found_value(value: Any, pattern: str | None) -> Any:
    if isinstance(value, int):
        return 987_654_321
    s = str(value)
    candidate = re.sub(r"\d", "9", s) + "99"
    if pattern and not re.fullmatch(pattern, candidate):
        candidate = "ZZZ_NOT_FOUND"
    return candidate


def run_tests(db: Session, conn: Connector, spec: ToolSpec, discovery: dict[str, Any], tenant_id: str) -> dict[str, Any]:
    tests: list[dict[str, Any]] = []
    latencies: list[int] = []

    def record(name: str, passed: bool | None, detail: str = "", ms: int = 0) -> None:
        tests.append({"name": name, "passed": passed, "skipped": passed is None, "detail": detail, "ms": ms})

    def run(args: dict[str, Any], identity: Any) -> tuple[list[dict] | None, str | None, int]:
        ctx = CallContext(tenant_id=tenant_id, call_id="test-run", verified_identity=identity)
        t0 = time.perf_counter()
        try:
            out = execute(db, conn, spec, args, ctx, discovery, require_approved=False)
            # the executor's own timing: excludes writing the audit row to the (possibly remote) platform DB
            ms = out["latency_ms"]
            latencies.append(ms)
            return out["rows"], None, ms
        except ToolError as e:
            return None, e.code, int((time.perf_counter() - t0) * 1000)

    # Sample real (key, owner) pairs from the database.
    samples: list[dict[str, Any]] = []
    first = spec.params[0] if spec.params else None
    try:
        if spec.key_source:
            fields = [spec.key_source.field]
            if spec.owner and spec.owner.object == spec.key_source.object:
                fields.append(spec.owner.field)
            for row in conn.find_rows(spec.key_source.object, {}, fields, limit=25):
                key = row.get(spec.key_source.field)
                if key is None:
                    continue
                if first and first.pattern and not re.fullmatch(first.pattern, str(key)):
                    continue
                samples.append({"key": key, "owner": row.get(spec.owner.field) if spec.owner else None})
                if len(samples) == 3:
                    break
        elif spec.owner:
            for v in conn.distinct_values(spec.owner.object, spec.owner.field, 3):
                samples.append({"key": None, "owner": v})
    except ConnectorError as e:
        record("Sample real values", False, str(e))

    def args_for(key: Any) -> dict[str, Any]:
        return {first.name: key} if first else {}

    # 1. Happy path
    if samples:
        results = [run(args_for(s["key"]), s["owner"]) for s in samples]
        ok = [r for r in results if r[0]]
        err = next((r[1] for r in results if r[1]), None)
        # Not every record has related data (a booking without an invoice), so one hit and no errors is a pass.
        record(f"Happy path · {len(samples)} real values", bool(ok) and err is None,
               err or f"{len(ok)}/{len(samples)} returned data", max(r[2] for r in results))
    else:
        record("Happy path", False, "No sample values found to test with")

    # 2. Not found
    if first and samples:
        rows, err, ms = run(args_for(_not_found_value(samples[0]["key"], first.pattern)), samples[0]["owner"])
        record("Unknown value returns nothing", rows == [] and err is None, err or "", ms)
    else:
        record("Unknown value returns nothing", None, "No input parameter")

    # 3. Bad input rejected before the query runs
    if first and (first.pattern or first.type in ("integer", "number")):
        rows, err, ms = run(args_for("'; DROP TABLE x; --"), samples[0]["owner"] if samples else None)
        record("Malformed input rejected", err == "invalid_input", err or "query ran", ms)
    elif first:
        record("Malformed input rejected", None, "Free-text input is bound as a parameter, never concatenated")

    # 4. Verification enforced
    if spec.requires_verification:
        rows, err, ms = run(args_for(samples[0]["key"] if samples else "x"), None)
        record("Refuses unverified callers", err == "verification_required", err or "returned data", ms)

    # 5. Isolation: another caller cannot read this record
    if spec.requires_verification and first and len({str(s["owner"]) for s in samples}) >= 2:
        a = samples[0]
        b = next(s for s in samples if str(s["owner"]) != str(a["owner"]))
        rows, err, ms = run(args_for(a["key"]), b["owner"])
        record("Isolation: other caller sees nothing", rows == [] and err is None, err or "", ms)
    elif spec.requires_verification and first:
        record("Isolation: other caller sees nothing", None, "Need two different owners in the sample")

    # 6. Performance
    if latencies:
        worst = max(latencies)
        record(f"Responds under {PERF_BUDGET_MS} ms", worst < PERF_BUDGET_MS, f"slowest {worst} ms", worst)

    ran = [t for t in tests if not t["skipped"]]
    return {"tests": tests, "passed": bool(ran) and all(t["passed"] for t in ran)}
