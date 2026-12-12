"""Stage 1 and 2: connect a database, run discovery, answer confirmations."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import get_settings
from app.connectors import ConnectorError, detect_db_type, make_connector, scrub
from app.connectors.scripts import access_script
from app.core.crypto import encrypt, redact_url
from app.core.db import SessionLocal, get_db
from app.core.security import current_tenant
from app.discovery.service import apply_confirmation, run_discovery
from app.models import Blueprint, Confirmation, DbConnection, Job, Tenant
from app.schemas import AnswerIn, ConnectionIn

router = APIRouter(tags=["setup"])


@router.get("/connections/script")
def script(db_type: str = "postgres", database: str = "shop", objects: str = "", tenant: Tenant = Depends(current_tenant)):
    if db_type not in ("postgres", "mongo"):
        raise HTTPException(400, "db_type must be postgres or mongo")
    names = [o.strip() for o in objects.split(",") if o.strip()] or None
    return {"db_type": db_type, "script": access_script(db_type, database, names)}


@router.post("/connections")
def connect(body: ConnectionIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """Connect, run the privilege check, and store the URL encrypted only if it is read-only."""
    steps = []
    try:
        db_type = detect_db_type(body.url)
        conn = make_connector(body.url)
    except ConnectorError as e:
        raise HTTPException(400, scrub(str(e), body.url)) from None
    try:
        conn.test_connection()
        steps.append({"check": "Connected", "ok": True})
        report = conn.privilege_report()
        unsafe_ok = get_settings().allow_unsafe_demo
        steps.append({"check": "Read-only access", "ok": not report.can_write, "details": report.reasons})
        if report.can_write and not unsafe_ok:
            return {
                "accepted": False,
                "steps": steps,
                "message": "This user can write to your database. NEXORA only accepts read-only access. "
                "Run the generated script and use the nexora_reader user.",
            }
        objects = report.readable_objects or conn.list_objects()
        steps.append({"check": f"{len(objects)} tables or collections visible", "ok": bool(objects)})
    except ConnectorError as e:
        return {"accepted": False, "steps": steps, "message": f"Could not connect: {scrub(str(e), body.url)}"}
    finally:
        conn.close()

    db.query(DbConnection).filter_by(tenant_id=tenant.id, status="active").update({"status": "replaced"})
    row = DbConnection(
        tenant_id=tenant.id, db_type=db_type, encrypted_url=encrypt(body.url), display_url=redact_url(body.url),
        privilege_check=report.to_dict(),
    )
    db.add(row)
    db.commit()
    steps.append({"check": "Credentials encrypted and stored", "ok": True})
    return {"accepted": True, "steps": steps, "connection": {"id": row.id, "db_type": db_type, "url": row.display_url, "objects": objects}}


@router.get("/connections")
def get_connection(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    c = db.query(DbConnection).filter_by(tenant_id=tenant.id, status="active").first()
    if not c:
        return {"connected": False}
    return {"connected": True, "id": c.id, "db_type": c.db_type, "url": c.display_url,
            "privilege_check": c.privilege_check, "last_checked_at": c.last_checked_at}


def _discovery_task(tenant_id: str, job_id: str) -> None:
    db = SessionLocal()
    try:
        run_discovery(db, tenant_id, job_id)
    finally:
        db.close()


@router.post("/discovery/run", status_code=202)
def start_discovery(bg: BackgroundTasks, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    if not db.query(DbConnection).filter_by(tenant_id=tenant.id, status="active").first():
        raise HTTPException(409, "Connect a database first")
    job = Job(tenant_id=tenant.id, kind="discovery")
    db.add(job)
    db.commit()
    bg.add_task(_discovery_task, tenant.id, job.id)
    return {"job_id": job.id, "status": job.status}


@router.get("/discovery/{job_id}")
def discovery_status(job_id: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    job = db.query(Job).filter_by(id=job_id, tenant_id=tenant.id).first()
    if not job:
        raise HTTPException(404, "Job not found")
    return {"job_id": job.id, "status": job.status, "progress": job.progress, "result": job.result, "error": job.error}


@router.get("/discovery")
def latest_discovery(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """The discovery stored in the newest draft (or active) blueprint, without masked samples."""
    bp = (
        db.query(Blueprint).filter(Blueprint.tenant_id == tenant.id, Blueprint.status.in_(["draft", "active"]))
        .order_by(Blueprint.version.desc()).first()
    )
    if not bp:
        raise HTTPException(404, "No discovery yet")
    d = bp.discovery
    return {
        "blueprint_id": bp.id, "version": bp.version, "status": bp.status,
        "business": d.get("business"), "identity": d.get("identity"),
        "objects": [{"name": o["name"], "row_count": o["row_count"], "fields": o["fields"]} for o in d.get("objects", [])],
        "relationships": d.get("relationships", []), "enum_meanings": d.get("enum_meanings", {}),
    }


@router.get("/confirmations")
def list_confirmations(tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    bp = db.query(Blueprint).filter_by(tenant_id=tenant.id, status="draft").order_by(Blueprint.version.desc()).first()
    if not bp:
        return []
    rows = db.query(Confirmation).filter_by(tenant_id=tenant.id, blueprint_id=bp.id).all()
    return [
        {"id": c.id, "kind": c.kind, "question": c.question, "context": c.context, "options": c.options,
         "suggested": c.suggested, "answer": c.answer}
        for c in rows
    ]


@router.post("/confirmations/{cid}")
def answer_confirmation(cid: str, body: AnswerIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    c = db.query(Confirmation).filter_by(id=cid, tenant_id=tenant.id).first()
    if not c:
        raise HTTPException(404, "Question not found")
    apply_confirmation(db, c, body.answer)
    return {"id": c.id, "answer": c.answer}
