"""End-to-end: register -> connect -> discover -> confirm -> generate tools -> approve -> publish -> chat -> drift."""

import sqlite3

from conftest import ro_url, rw_url

DEMO_PHONE = "+919876500001"  # guest 1 in the seed data


def auth(client):
    r = client.post("/auth/register", json={
        "org_name": "Sea Breeze Resort", "business_type": "hotel", "email": "ops@seabreeze.example.com", "password": "s3cret-pass",
    })
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_full_pipeline(client, hotel_db):
    h = auth(client)

    # Stage 1: a write-capable connection is refused, a read-only one is accepted.
    r = client.post("/connections", json={"url": rw_url(hotel_db)}, headers=h).json()
    assert r["accepted"] is False and "read-only" in r["message"]
    r = client.post("/connections", json={"url": ro_url(hotel_db)}, headers=h).json()
    assert r["accepted"] is True, r
    assert "reservations" in r["connection"]["objects"]
    assert "••••••" in r["connection"]["url"] or "mode=ro" in r["connection"]["url"]

    # Stage 2: discovery (background task runs before TestClient returns).
    job = client.post("/discovery/run", headers=h).json()
    status = client.get(f"/discovery/{job['job_id']}", headers=h).json()
    assert status["status"] == "done", status
    assert status["result"]["business_type"] == "hotel"
    assert status["result"]["identity"]["object"] == "guest_profiles"
    d = client.get("/discovery", headers=h).json()
    rels = {(x["from_object"], x["from_field"], x["to_object"]) for x in d["relationships"] if x["status"] == "accepted"}
    assert ("invoices", "reservation_ref", "reservations") in rels  # undeclared, proven by values
    assert ("reservations", "room_id", "room_inventory") in rels
    pii = {f["name"] for o in d["objects"] for f in o["fields"] if f["pii"]}
    assert {"phone", "email", "full_name"} <= pii

    # Publishing is blocked until questions are answered.
    questions = client.get("/confirmations", headers=h).json()
    assert questions, "integer status codes should produce questions"
    for q in questions:
        client.post(f"/confirmations/{q['id']}", json={"answer": q["suggested"] or q["options"][0]}, headers=h)

    # Stage 3: generate, test, approve.
    gen = client.post("/tools/generate", headers=h).json()
    names = {t["name"]: t for t in gen["tools"]}
    assert "get_reservation" in names and "get_invoice_for_reservation" in names
    assert "get_invoice_info" not in names  # invoices belong to guests, so no public lookup
    for t in gen["tools"]:
        assert t["status"] == "passed", (t["name"], t["validation_errors"], t["test_report"])
        tests = {x["name"]: x for x in t["test_report"]["tests"]}
        if t["spec"]["requires_verification"]:
            assert tests["Refuses unverified callers"]["passed"]
        client.post(f"/tools/{t['id']}/approve", headers=h)

    # Stage 4: publish and talk to the agent.
    bp = client.post("/blueprints/publish", headers=h).json()
    assert bp["status"] == "active" and len(bp["agent_config"]["tools"]) == len(gen["tools"])

    conn = sqlite3.connect(hotel_db)
    own_code = conn.execute("SELECT reservation_code FROM reservations WHERE guest_id = 1 LIMIT 1").fetchone()[0]
    other_code, other_phone = conn.execute(
        "SELECT r.reservation_code, g.phone FROM reservations r JOIN guest_profiles g ON g.id = r.guest_id WHERE r.guest_id != 1 LIMIT 1"
    ).fetchone()
    conn.close()

    # Verified by caller ID, asks about own booking.
    r = client.post("/chat", json={"message": f"What's the status of {own_code}?", "caller_number": DEMO_PHONE}, headers=h).json()
    assert r["verified"] is True
    assert own_code in r["reply"] and "status" in r["reply"].lower(), r

    # Unknown caller asking for someone else's booking must verify; wrong digits are refused.
    r = client.post("/chat", json={"message": f"Tell me about {other_code}", "caller_number": "+910000000000"}, headers=h).json()
    assert r["verified"] is False and "last 4 digits" in r["reply"]
    r = client.post("/chat", json={"message": "0000", "session_id": r["session_id"]}, headers=h).json()
    assert r["verified"] is False and "don't match" in r["reply"]

    # The real owner's last 4 digits verify them.
    r = client.post("/chat", json={"message": f"Tell me about {other_code}"}, headers=h).json()
    r = client.post("/chat", json={"message": other_phone[-4:], "session_id": r["session_id"]}, headers=h).json()
    assert r["verified"] is True and other_code in r["reply"]

    # Logs.
    assert client.get("/calls", headers=h).json()
    audit = client.get("/audit", headers=h).json()
    assert audit and all("<verified>" == a["params"].get("verified_identity", "<verified>") for a in audit)

    # Stage 5: drift. Rename a column the tools depend on.
    rw = sqlite3.connect(hotel_db)
    rw.execute("ALTER TABLE reservations RENAME COLUMN check_in TO checkin_date")
    rw.commit()
    rw.close()
    drift = client.post("/ops/drift-check", headers=h).json()
    assert drift["drift"] is True
    assert "get_reservation" in drift["paused_tools"]
    r = client.post("/chat", json={"message": f"Status of {own_code}?", "caller_number": DEMO_PHONE}, headers=h).json()
    assert "Here's what I found" not in r["reply"]
    assert "paused after a schema change" in r["reply"]
    assert any("tool_unavailable" in e["text"] for e in r["events"])

    # Telephony: the called number routes to this tenant's agent over a Media Stream.
    from app.config import get_settings

    assert client.post("/numbers/assign", json={"e164_number": "+912261205518"}, headers=h).status_code == 200
    settings = get_settings()
    settings.gemini_api_key = "test-key"
    try:
        twiml = client.post("/twilio/voice", data={"To": "+912261205518", "From": DEMO_PHONE, "CallSid": "CA1"}).text
    finally:
        settings.gemini_api_key = ""
    assert "<Stream" in twiml and "/twilio/media" in twiml and "tenantId" in twiml
    unknown = client.post("/twilio/voice", data={"To": "+15550000000", "From": DEMO_PHONE, "CallSid": "CA2"}).text
    assert "not set up" in unknown
    client.post("/tenant/pause", headers=h)
    paused = client.post("/twilio/voice", data={"To": "+912261205518", "From": DEMO_PHONE, "CallSid": "CA3"}).text
    assert "<Stream" not in paused


def test_other_tenant_cannot_see_data(client):
    r = client.post("/auth/register", json={"org_name": "Other", "email": "x@other.example.com", "password": "another-pass"})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/tools", headers=h).json() == []
    assert client.get("/calls", headers=h).json() == []
    assert client.post("/chat", json={"message": "hi"}, headers=h).status_code == 409
