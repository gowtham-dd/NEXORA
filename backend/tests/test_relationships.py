"""Relationship discovery quality + the graph editor API."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent / "fixtures"))

from relationship_bench import TRUE_LINKS, build, score  # noqa: E402

from app.connectors import make_connector  # noqa: E402
from app.discovery.profile import profile_database  # noqa: E402
from app.discovery.relationships import infer_relationships  # noqa: E402


@pytest.fixture(scope="module")
def bench_db(tmp_path_factory) -> Path:
    return build(tmp_path_factory.mktemp("bench") / "bench.db")


def ro(path: Path) -> str:
    return f"sqlite:///file:{path.as_posix()}?mode=ro&uri=true"


def test_rules_find_every_link_with_a_name_or_format_clue_and_nothing_wrong(bench_db):
    conn = make_connector(ro(bench_db))
    try:
        rels = infer_relationships(conn, profile_database(conn)["objects"], ai=False)
    finally:
        conn.close()
    s = score(rels)
    clue_links = [t for t in TRUE_LINKS if t[4] in ("name", "abbreviated name + id format", "id format only", "camelCase")]
    assert s["wrong"] == [], s["wrong"]  # precision: no invented joins
    assert s["accepted_correct"] == len(clue_links) == 8  # every clue-backed join found and auto-accepted
    # counters without clues (dept, assigned_to, manager_id) are left to the AI stage + a human, never guessed
    assert {k[1] for k, _ in s["missed"]} == {"dept", "assigned_to", "manager_id"}


def test_one_direction_per_pair_and_own_ids_never_point_elsewhere(bench_db):
    conn = make_connector(ro(bench_db))
    try:
        rels = infer_relationships(conn, profile_database(conn)["objects"], ai=False)
    finally:
        conn.close()
    pairs = [frozenset({(r["from_object"], r["from_field"]), (r["to_object"], r["to_field"])}) for r in rels]
    assert len(pairs) == len(set(pairs))
    assert not any(r["from_field"] == "id" for r in rels)  # orders.id is the table's own key, not a reference
    assert all(r.get("id") and r.get("source") for r in rels)


def _workspace(client, bench_db, email):
    r = client.post("/auth/register", json={"org_name": "Bench Org", "email": email, "password": "bench-pass-123"})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.post("/connections", json={"url": ro(bench_db)}, headers=h).json()["accepted"]
    job = client.post("/discovery/run", headers=h).json()
    assert client.get(f"/discovery/{job['job_id']}", headers=h).json()["status"] == "done"
    return h


def test_graph_editor_api(client, bench_db):
    h = _workspace(client, bench_db, "graph@example.com")
    d = client.get("/discovery", headers=h).json()
    assert all("id" in r and "source" in r for r in d["relationships"])

    link = {"from_object": "employees", "from_field": "dept", "to_object": "departments", "to_field": "id"}
    chk = client.post("/discovery/relationships/check", json=link, headers=h).json()
    assert chk["overlap"] == 1.0 and chk["verdict"] == "strong" and chk["matched"] == 12

    bad = {"from_object": "employees", "from_field": "age", "to_object": "customers", "to_field": "code"}
    chk = client.post("/discovery/relationships/check", json=bad, headers=h).json()
    assert chk["verdict"] == "none" and chk["warnings"]

    assert client.post("/discovery/relationships/check", json={**link, "to_field": "nope"}, headers=h).status_code == 404
    same = {"from_object": "employees", "from_field": "dept", "to_object": "employees", "to_field": "dept"}
    assert client.post("/discovery/relationships/check", json=same, headers=h).status_code == 400

    out = client.post("/discovery/relationships", json=link, headers=h).json()
    mine = next(r for r in out["relationships"] if r["from_field"] == "dept")
    assert mine["source"] == "user" and mine["status"] == "accepted" and out["blueprint_status"] == "draft"
    assert client.post("/discovery/relationships", json=link, headers=h).status_code == 409  # already linked

    flipped = client.patch(f"/discovery/relationships/{mine['id']}", json={"reverse": True}, headers=h).json()
    rev = next(r for r in flipped["relationships"] if r["from_object"] == "departments")
    assert rev["to_object"] == "employees" and rev["to_field"] == "dept"
    back = client.patch(f"/discovery/relationships/{rev['id']}", json={"reverse": True, "status": "accepted"}, headers=h).json()
    mine = next(r for r in back["relationships"] if r["from_field"] == "dept")

    rej = client.patch(f"/discovery/relationships/{mine['id']}", json={"status": "rejected"}, headers=h).json()
    assert next(r for r in rej["relationships"] if r["id"] == mine["id"])["status"] == "rejected"

    gone = client.delete(f"/discovery/relationships/{mine['id']}", headers=h).json()
    assert all(r["id"] != mine["id"] for r in gone["relationships"])
    assert client.delete(f"/discovery/relationships/{mine['id']}", headers=h).status_code == 404


def test_editing_settles_link_questions(client, bench_db):
    """Deciding a link in the graph answers its pending question, so it never blocks publishing."""
    from app.core.db import SessionLocal
    from app.models import Blueprint, Confirmation, Tenant

    h = _workspace(client, bench_db, "settle@example.com")
    rels = client.get("/discovery", headers=h).json()["relationships"]
    first, second = rels[0], rels[1]
    db = SessionLocal()
    try:
        tenant = db.query(Tenant).filter_by(email="settle@example.com").one()
        bp = db.query(Blueprint).filter_by(tenant_id=tenant.id, status="draft").one()
        for r in (first, second):
            db.add(Confirmation(tenant_id=tenant.id, blueprint_id=bp.id, kind="relationship",
                                target={"index": 0, "id": r["id"]}, question=f"Is {r['from_field']} a reference?",
                                options=["Yes, link them", "No, unrelated"]))
        db.commit()
    finally:
        db.close()

    def pending():
        return [q for q in client.get("/confirmations", headers=h).json() if q["question"].endswith("a reference?") and not q["answer"]]

    assert len(pending()) == 2
    client.patch(f"/discovery/relationships/{first['id']}", json={"status": "accepted"}, headers=h)
    assert len(pending()) == 1  # accepting in the graph answered it
    client.delete(f"/discovery/relationships/{second['id']}", headers=h)
    assert pending() == []  # deleting answered it too
