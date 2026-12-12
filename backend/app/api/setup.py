"""Stage 1 and 2: connect a database, run discovery, answer confirmations."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import get_settings
from app.connectors import ConnectorError, detect_db_type, make_connector, scrub
from app.connectors.scripts import access_script
from app.core.crypto import encrypt, redact_url
from app.core.db import SessionLocal, get_db
from app.core.security import current_tenant
from app.connectors import connector_for_tenant
from app.discovery.relationships import REVIEW, measure, rel_id, with_ids
from app.discovery.service import (
    apply_confirmation,
    editable_blueprint,
    run_discovery,
    save_relationships,
    settle_relationship_question,
)
from app.models import Blueprint, Confirmation, DbConnection, Job, Tenant
from app.schemas import AnswerIn, ConnectionIn, RelationshipEdit, RelationshipIn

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
        "relationships": with_ids(d.get("relationships", [])), "enum_meanings": d.get("enum_meanings", {}),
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


# -- relationship graph editor ---------------------------------------------------------------------------------------

def _rel_response(bp: Blueprint, rels: list[dict]) -> dict:
    return {"relationships": rels, "blueprint_version": bp.version, "blueprint_status": bp.status}


def _editable(db: Session, tenant: Tenant) -> Blueprint:
    try:
        return editable_blueprint(db, tenant.id)
    except LookupError as e:
        raise HTTPException(409, str(e)) from None


def _check_fields(bp: Blueprint, body: RelationshipIn) -> dict:
    objects = {o["name"]: o for o in bp.discovery.get("objects", [])}
    for obj, field in ((body.from_object, body.from_field), (body.to_object, body.to_field)):
        if obj not in objects:
            raise HTTPException(404, f"Unknown table or collection: {obj}")
        if not any(f["name"] == field for f in objects[obj]["fields"]):
            raise HTTPException(404, f"{obj} has no column {field}")
    if (body.from_object, body.from_field) == (body.to_object, body.to_field):
        raise HTTPException(400, "A column can't reference itself")
    return objects


def _measure(db: Session, tenant: Tenant, objects: dict, body: RelationshipIn) -> dict:
    conn = connector_for_tenant(db, tenant.id)
    try:
        m = measure(conn, body.from_object, body.from_field, body.to_object, body.to_field)
    finally:
        conn.close()
    parent_field = next(f for f in objects[body.to_object]["fields"] if f["name"] == body.to_field)
    warnings = []
    if m["child_distinct"] == 0:
        warnings.append(f"{body.from_object}.{body.from_field} has no values to compare")
    elif m["overlap"] < REVIEW:
        warnings.append("Most of these values don't exist in the parent column, so a join would find little")
    if not (parent_field.get("primary_key") or parent_field.get("unique_in_sample")):
        warnings.append(f"{body.to_object}.{body.to_field} has repeated values: a join may match several rows")
    if body.from_object == body.to_object:
        warnings.append("Self-reference: rows of this table point to other rows of the same table")
    return {**m, "warnings": warnings}


@router.post("/discovery/relationships/check")
def check_relationship(body: RelationshipIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """Dry run for the graph editor: how many child values exist in the parent column. Saves nothing."""
    bp = _editable(db, tenant)
    return _measure(db, tenant, _check_fields(bp, body), body)


@router.post("/discovery/relationships")
def add_relationship(body: RelationshipIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """A join the user drew in the graph. It is measured on real data and saved as accepted."""
    bp = _editable(db, tenant)
    objects = _check_fields(bp, body)
    rels = with_ids(bp.discovery.get("relationships", []))
    for r in rels:
        if (r["from_object"], r["from_field"]) == (body.from_object, body.from_field) and r["status"] != "rejected":
            raise HTTPException(409, f"{body.from_object}.{body.from_field} already links to {r['to_object']}.{r['to_field']}. "
                                     "Delete or reject that link first.")
    m = _measure(db, tenant, objects, body)
    new = {**body.model_dump(), "overlap": m["overlap"], "source": "user", "status": "accepted",
           "evidence": f"defined by you · {round(m['overlap'] * 100)}% of values match"}
    rels = [r for r in rels if rel_id(r) != rel_id(new)] + [new]
    return _rel_response(bp, save_relationships(db, bp, rels))


def _find(bp: Blueprint, rid: str) -> tuple[list[dict], int]:
    rels = with_ids(bp.discovery.get("relationships", []))
    idx = next((i for i, r in enumerate(rels) if r["id"] == rid), None)
    if idx is None:
        raise HTTPException(404, "Relationship not found (it may have changed: reload the page)")
    return rels, idx


@router.patch("/discovery/relationships/{rid}")
def edit_relationship(rid: str, body: RelationshipEdit, tenant: Tenant = Depends(current_tenant),
                      db: Session = Depends(get_db)):
    bp = _editable(db, tenant)
    rels, idx = _find(bp, rid)
    r = dict(rels[idx])
    if body.reverse:
        flipped = RelationshipIn(from_object=r["to_object"], from_field=r["to_field"], to_object=r["from_object"],
                                 to_field=r["from_field"])
        m = _measure(db, tenant, _check_fields(bp, flipped), flipped)
        r.update(flipped.model_dump(), overlap=m["overlap"], source="user",
                 evidence=f"direction set by you · {round(m['overlap'] * 100)}% of values match")
    if body.status:
        r["status"] = body.status
        if r.get("source") != "user":
            r["evidence"] = f"{r.get('evidence', '')} · {body.status} by you".strip(" ·")
    settle_relationship_question(db, bp, rid, "Yes, link them" if r["status"] == "accepted" else "No, unrelated")
    rels[idx] = r
    return _rel_response(bp, save_relationships(db, bp, rels))


@router.delete("/discovery/relationships/{rid}")
def delete_relationship(rid: str, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    bp = _editable(db, tenant)
    rels, idx = _find(bp, rid)
    settle_relationship_question(db, bp, rid, "No, unrelated")
    del rels[idx]
    return _rel_response(bp, save_relationships(db, bp, rels))
