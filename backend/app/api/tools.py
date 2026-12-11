"""Stage 3: generate, inspect, edit, approve tools."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.connectors import ConnectorError
from app.core.db import get_db
from app.core.security import current_tenant
from app.models import Tenant, Tool, ToolExecution
from app.schemas import ToolPatchIn
from app.tools.service import generate_tools, update_spec

router = APIRouter(prefix="/tools", tags=["tools"])


def tool_out(t: Tool, uses: int = 0) -> dict:
    return {
        "id": t.id, "name": t.name, "status": t.status, "spec": t.spec,
        "validation_errors": t.validation_errors, "test_report": t.test_report, "uses": uses,
    }


def _get(db: Session, tenant: Tenant, tool_id: str) -> Tool:
    t = db.query(Tool).filter_by(id=tool_id, tenant_id=tenant.id).first()
    if not t:
        raise HTTPException(404, "Tool not found")
    return t


@router.post("/generate")
def generate(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    try:
        created = generate_tools(db, tenant.id)
    except ConnectorError as e:
        raise HTTPException(409, str(e)) from e
    return {"generated": len(created), "tools": [tool_out(t) for t in created]}


@router.get("")
def list_tools(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    uses = {}
    for ex in db.query(ToolExecution).filter(ToolExecution.tenant_id == tenant.id, ToolExecution.call_id != "test-run"):
        uses[ex.tool_name] = uses.get(ex.tool_name, 0) + 1
    tools = db.query(Tool).filter(Tool.tenant_id == tenant.id, Tool.status != "rejected").order_by(Tool.created_at).all()
    return [tool_out(t, uses.get(t.name, 0)) for t in tools]


@router.get("/{tool_id}")
def get_tool(tool_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    return tool_out(_get(db, tenant, tool_id))


@router.patch("/{tool_id}")
def edit_tool(tool_id: str, body: ToolPatchIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """Edit a spec; validation and tests run again, and approval is required again."""
    t = _get(db, tenant, tool_id)
    return tool_out(update_spec(db, t, body.spec))


@router.post("/{tool_id}/retest")
def retest(tool_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = _get(db, tenant, tool_id)
    return tool_out(update_spec(db, t, t.spec))


@router.post("/{tool_id}/approve")
def approve(tool_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = _get(db, tenant, tool_id)
    if t.status != "passed":
        raise HTTPException(409, f"Only tools that passed their tests can be approved (status: {t.status})")
    t.status = "approved"
    db.commit()
    return tool_out(t)


@router.post("/{tool_id}/reject")
def reject(tool_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = _get(db, tenant, tool_id)
    t.status = "rejected"
    db.commit()
    return tool_out(t)


@router.post("/{tool_id}/pause")
def pause(tool_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    t = _get(db, tenant, tool_id)
    if t.status == "approved":
        t.status = "passed"
        db.commit()
    return tool_out(t)
