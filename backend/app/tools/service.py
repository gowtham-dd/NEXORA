"""Generate, validate, test and approve tools for a tenant."""

from __future__ import annotations

from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.blueprint.service import working_blueprint
from app.connectors import connector_for_tenant
from app.models import Tool
from app.tools.generator import generate_specs
from app.tools.spec import ToolSpec
from app.tools.tester import run_tests
from app.tools.validator import validate


def check_and_test(db: Session, tool: Tool, discovery: dict[str, Any], conn) -> Tool:
    try:
        spec = ToolSpec.model_validate(tool.spec)
    except ValidationError as e:
        tool.validation_errors = [f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()]
        tool.status, tool.test_report = "failed", {}
        return tool
    errors = validate(spec, discovery)
    tool.validation_errors = errors
    if errors:
        tool.status, tool.test_report = "failed", {}
        return tool
    report = run_tests(db, conn, spec, discovery, tool.tenant_id)
    tool.test_report = report
    tool.status = "passed" if report["passed"] else "failed"
    return tool


def generate_tools(db: Session, tenant_id: str) -> list[Tool]:
    bp = working_blueprint(db, tenant_id)
    discovery = bp.discovery
    specs = generate_specs(discovery, db=db, tenant_id=tenant_id)
    # Replace earlier unapproved drafts; keep approved tools untouched.
    db.query(Tool).filter(Tool.tenant_id == tenant_id, Tool.status != "approved").delete()
    approved = {t.name for t in db.query(Tool).filter_by(tenant_id=tenant_id, status="approved")}
    conn = connector_for_tenant(db, tenant_id)
    created = []
    try:
        for spec in specs:
            if spec.name in approved:
                continue
            tool = Tool(tenant_id=tenant_id, name=spec.name, spec=spec.model_dump())
            db.add(tool)
            check_and_test(db, tool, discovery, conn)
            created.append(tool)
        db.commit()
    finally:
        conn.close()
    return created


def update_spec(db: Session, tool: Tool, new_spec: dict[str, Any]) -> Tool:
    bp = working_blueprint(db, tool.tenant_id)
    tool.spec = new_spec
    tool.name = new_spec.get("name", tool.name)
    conn = connector_for_tenant(db, tool.tenant_id)
    try:
        check_and_test(db, tool, bp.discovery, conn)
    finally:
        conn.close()
    db.commit()
    return tool
