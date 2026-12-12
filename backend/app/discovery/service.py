"""Discovery job: profile -> relationships -> semantics -> draft blueprint + confirmations."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.connectors import connector_for_tenant
from app.discovery.profile import profile_database, schema_hash
from app.discovery.relationships import infer_relationships, with_ids
from app.discovery.semantic import CONFIDENT, run_semantics
from app.models import Blueprint, Confirmation, Job


def _progress(db: Session, job: Job, step: str) -> None:
    job.progress = [*job.progress, step]
    db.commit()


def run_discovery(db: Session, tenant_id: str, job_id: str) -> None:
    job = db.get(Job, job_id)
    job.status = "running"
    db.commit()
    conn = None
    try:
        conn = connector_for_tenant(db, tenant_id)
        _progress(db, job, "structure")
        profile = profile_database(conn)
        _progress(db, job, "profiling")
        rels = infer_relationships(conn, profile["objects"], db=db, tenant_id=tenant_id)
        _progress(db, job, "relationships")
        _progress(db, job, "pii_masking")
        sem = run_semantics(profile, rels, db=db, tenant_id=tenant_id)
        _progress(db, job, "meaning")

        discovery: dict[str, Any] = {**profile, "relationships": rels, **sem}
        bp = _new_draft(db, tenant_id, discovery)
        questions = _create_confirmations(db, tenant_id, bp, discovery)
        job.status = "done"
        job.result = {
            "blueprint_id": bp.id,
            "objects": len(profile["objects"]),
            "fields": sum(len(o["fields"]) for o in profile["objects"]),
            "relationships": len([r for r in rels if r["status"] == "accepted"]),
            "pii_fields": sum(1 for o in profile["objects"] for f in o["fields"] if f.get("pii")),
            "questions": questions,
            "business_type": sem["business"]["type"],
            "identity": sem.get("identity"),
        }
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        job = db.get(Job, job_id)
        job.status = "failed"
        job.error = str(e)[:500]
        db.commit()
    finally:
        if conn:
            conn.close()


def _new_draft(db: Session, tenant_id: str, discovery: dict[str, Any]) -> Blueprint:
    for old in db.query(Blueprint).filter_by(tenant_id=tenant_id, status="draft"):
        old.status = "archived"
    last = db.query(func.max(Blueprint.version)).filter_by(tenant_id=tenant_id).scalar() or 0
    active = db.query(Blueprint).filter_by(tenant_id=tenant_id, status="active").first()
    bp = Blueprint(
        tenant_id=tenant_id,
        version=last + 1,
        status="draft",
        discovery=discovery,
        agent_config=dict(active.agent_config) if active else {},
        schema_hash=schema_hash(discovery["objects"]),
    )
    db.add(bp)
    db.flush()
    return bp


def _create_confirmations(db: Session, tenant_id: str, bp: Blueprint, discovery: dict[str, Any]) -> int:
    n = 0
    for field, meanings in discovery.get("enum_meanings", {}).items():
        for raw, m in meanings.items():
            if m.get("confidence", 0) >= CONFIDENT:
                continue
            obj, fname = field.split(".", 1)
            values = next(
                (f.get("values", []) for o in discovery["objects"] if o["name"] == obj for f in o["fields"] if f["name"] == fname),
                [],
            )
            total = sum(c for _, c in values) or 1
            ctx = ", ".join(f"{v} ({round(100 * c / total)}%)" for v, c in values)
            vocab = [v["meaning"] for v in meanings.values() if v.get("meaning")]
            options = list(dict.fromkeys(([m["meaning"]] if m.get("meaning") else []) + vocab))[:4] or ["Unknown"]
            db.add(Confirmation(
                tenant_id=tenant_id, blueprint_id=bp.id, kind="enum_meaning",
                target={"field": field, "value": raw},
                question=f"What does {field} = {raw} mean?",
                context=f"Values seen in sample: {ctx}",
                options=options, suggested=m.get("meaning", ""),
            ))
            n += 1
    for i, r in enumerate(discovery.get("relationships", [])):
        if r["status"] != "review":
            continue
        db.add(Confirmation(
            tenant_id=tenant_id, blueprint_id=bp.id, kind="relationship",
            target={"index": i, "id": r.get("id")},
            question=f"Is {r['from_object']}.{r['from_field']} a reference to {r['to_object']}.{r['to_field']}?",
            context=f"{round(r['overlap'] * 100)}% of values match",
            options=["Yes, link them", "No, unrelated"],
            suggested="Yes, link them" if r["overlap"] >= 0.8 else "No, unrelated",
        ))
        n += 1
    db.commit()
    return n


def apply_confirmation(db: Session, c: Confirmation, answer: str) -> None:
    """Write the human answer into the draft blueprint's discovery."""
    bp = db.get(Blueprint, c.blueprint_id)
    disc = dict(bp.discovery)
    if c.kind == "enum_meaning":
        meanings = dict(disc["enum_meanings"][c.target["field"]])
        meanings[c.target["value"]] = {"meaning": answer, "confidence": 1.0, "confirmed": True}
        disc["enum_meanings"] = {**disc["enum_meanings"], c.target["field"]: meanings}
    elif c.kind == "relationship":
        rels = with_ids(disc["relationships"])
        idx = next((i for i, r in enumerate(rels) if r["id"] == c.target.get("id")), None)
        if idx is None and c.target.get("id") is None and 0 <= c.target.get("index", -1) < len(rels):
            idx = c.target["index"]  # discoveries made before relationships had ids
        if idx is not None:  # the link may have been deleted in the graph editor since
            rels[idx]["status"] = "accepted" if answer.lower().startswith("yes") else "rejected"
        disc["relationships"] = rels
    bp.discovery = disc
    c.answer = answer
    db.commit()


# -- relationship editing (graph editor) ---------------------------------------------------------------------------

def editable_blueprint(db: Session, tenant_id: str) -> Blueprint:
    """The draft to edit. Editing a published blueprint starts a new draft (publish again to apply it)."""
    draft = db.query(Blueprint).filter_by(tenant_id=tenant_id, status="draft").order_by(Blueprint.version.desc()).first()
    if draft:
        return draft
    active = db.query(Blueprint).filter_by(tenant_id=tenant_id, status="active").first()
    if not active:
        raise LookupError("Run discovery first")
    return _new_draft(db, tenant_id, dict(active.discovery))


def save_relationships(db: Session, bp: Blueprint, rels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rels = with_ids(rels)
    bp.discovery = {**bp.discovery, "relationships": rels}
    db.commit()
    return rels


def settle_relationship_question(db: Session, bp: Blueprint, rid: str, answer: str) -> None:
    """A link the user decided in the graph no longer needs its 'is this a reference?' question."""
    for c in db.query(Confirmation).filter_by(blueprint_id=bp.id, kind="relationship", answer=None):
        if c.target.get("id") == rid:
            c.answer = answer
