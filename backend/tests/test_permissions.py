"""Owner permissions: read scope hides tables from the pipeline; writes go only to the chosen target."""

import sqlite3

from conftest import ro_url


def _auth(client, email):
    r = client.post("/auth/register", json={"org_name": "Scope Test", "email": email, "password": "s3cret-pass"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_read_scope_hides_tables(client, hotel_db):
    from app.connectors import connector_for_tenant
    from app.core.db import SessionLocal
    from app.models import Tenant

    h = _auth(client, "scope@example.com")
    assert client.post("/connections", json={"url": ro_url(hotel_db)}, headers=h).json()["accepted"]
    scope = client.get("/settings/read-scope", headers=h).json()
    names = [o["name"] for o in scope["objects"]]
    assert "reservations" in names and scope["all_allowed"]

    keep = [n for n in names if n != "reservations"]
    r = client.put("/settings/read-scope", json={"objects": keep}, headers=h)
    assert r.status_code == 200, r.text
    assert client.put("/settings/read-scope", json={"objects": ["not_a_table"]}, headers=h).status_code == 400

    db = SessionLocal()
    try:
        tid = db.query(Tenant).filter_by(email="scope@example.com").one().id
        conn = connector_for_tenant(db, tid)
        assert "reservations" not in conn.list_objects()
        try:
            conn.sample("reservations", 1)
            raise AssertionError("out-of-scope table was readable")
        except Exception as e:  # noqa: BLE001
            assert "Unknown table" in str(e)
        conn.close()
    finally:
        db.close()


def test_write_back_to_single_table(client, hotel_db, tmp_path):
    h = _auth(client, "write@example.com")
    assert client.post("/connections", json={"url": ro_url(hotel_db)}, headers=h).json()["accepted"]

    # Default target is a Google Sheet; until Google is connected, records wait in NEXORA's outbox.
    w = client.get("/settings/write", headers=h).json()
    assert w["kind"] == "sheets" and not w["ready"]
    t = client.post("/settings/write/test", headers=h).json()
    assert t["saved"] and t["destination"] == "nexora" and not t["delivered"]

    # Point writes at a separate database with one log table.
    target = tmp_path / "orders.db"
    with sqlite3.connect(target) as c:
        c.execute("CREATE TABLE call_requests (id INTEGER PRIMARY KEY, type TEXT, summary TEXT, notes TEXT, phone TEXT, created_at TEXT)")
    url = f"sqlite:///{target.as_posix()}"
    # The read credential may never be reused for writing.
    assert client.put("/settings/write/database", json={"url": ro_url(hotel_db), "table": "x"}, headers=h).status_code == 400
    r = client.put("/settings/write/database", json={"url": url, "table": "call_requests"}, headers=h)
    assert r.status_code == 200, r.text
    cmap = r.json()["database"]["column_map"]
    assert cmap["kind"] == "type" and cmap["summary"] == "summary" and cmap["details"] == "notes"

    client.put("/settings/write", json={"kind": "database", "captures": ["callback", "order"]}, headers=h)
    t = client.post("/settings/write/test", headers=h).json()
    assert t["delivered"] and t["destination"] == "database", t
    # The earlier queued record is pushed once the target works.
    assert client.post("/records/retry", headers=h).json()["delivered"] == 1
    with sqlite3.connect(target) as c:
        rows = c.execute("SELECT type, summary FROM call_requests").fetchall()
    assert len(rows) == 2 and rows[-1][0] == "callback"

    # Turning writes off removes the capability.
    client.put("/settings/write", json={"kind": "none"}, headers=h)
    assert client.post("/settings/write/test", headers=h).status_code == 409
    assert len(client.get("/records", headers=h).json()) == 2
