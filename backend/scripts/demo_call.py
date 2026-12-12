"""Set up the Sea Breeze hotel demo agent and ring a real phone with it.

    .venv\\Scripts\\python scripts\\demo_call.py --to +919489202553

1. Makes sure demo_dbs/hotel.db exists and that guest #1's phone is the number being called,
   so the agent recognises you by caller ID ("verified caller") and can read *your* booking.
2. Creates (or reuses) the demo workspace and runs connect -> discover -> confirm -> generate ->
   approve -> publish, exactly like the console does, against the platform DB in backend/.env.
3. Asks Twilio to call --to from TWILIO_FROM_NUMBER. When you answer, Twilio fetches
   PUBLIC_BASE_URL/twilio/voice, so the API server must be running and reachable there.

Use --setup-only to skip the call.
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

import os

# This script signs in with a local demo account even where Supabase handles the website's logins
os.environ.setdefault("LOCAL_AUTH_ENABLED", "true")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "demo_dbs"))

try:
    import truststore

    truststore.inject_into_ssl()
except ImportError:
    pass

from fastapi.testclient import TestClient  # noqa: E402

from app.blueprint.service import active_blueprint  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.core.db import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Tenant  # noqa: E402

EMAIL = "demo@seabreeze.nexora"
PASSWORD = "demo-pass-2026"
HOTEL_DB = ROOT / "demo_dbs" / "hotel.db"


def ensure_hotel_db(phone: str) -> str:
    if not HOTEL_DB.exists():
        from seed_hotel import seed

        seed(f"sqlite:///{HOTEL_DB.as_posix()}")
    if phone:
        con = sqlite3.connect(HOTEL_DB)
        con.execute("UPDATE guest_profiles SET phone = ? WHERE id = 1", (phone,))
        con.commit()
        name, code = con.execute(
            "SELECT g.full_name, r.reservation_code FROM guest_profiles g JOIN reservations r ON r.guest_id = g.id WHERE g.id = 1 LIMIT 1"
        ).fetchone()
        con.close()
        print(f"  guest #1 ({name}) now has your number; ask the agent about booking {code}")
    return f"sqlite:///file:{HOTEL_DB.as_posix()}?mode=ro&uri=true"


def setup(c: TestClient, ro_url: str) -> dict:
    r = c.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    if r.status_code != 200:
        r = c.post("/auth/register", json={"org_name": "Sea Breeze Resort (demo)", "business_type": "hotel", "email": EMAIL, "password": PASSWORD})
        r.raise_for_status()
    h = {"Authorization": f"Bearer {r.json()['token']}"}

    print("  connect…")
    res = c.post("/connections", json={"url": ro_url}, headers=h).json()
    if not res.get("accepted"):
        raise SystemExit(f"connection refused: {res.get('message')}")
    print("  discover… (uses the LLM if configured, can take a minute)")
    job = c.post("/discovery/run", headers=h).json()
    st = c.get(f"/discovery/{job['job_id']}", headers=h).json()
    if st["status"] != "done":
        raise SystemExit(f"discovery failed: {st}")
    for q in c.get("/confirmations", headers=h).json():
        c.post(f"/confirmations/{q['id']}", json={"answer": q.get("suggested") or q["options"][0]}, headers=h)
    print("  generate + approve tools…")
    tools = c.post("/tools/generate", headers=h).json()["tools"]
    ok = [t for t in tools if t["status"] == "passed"]
    for t in ok:
        c.post(f"/tools/{t['id']}/approve", headers=h)
    print(f"  {len(ok)}/{len(tools)} tools approved: {', '.join(t['name'] for t in ok)}")
    bp = c.post("/blueprints/publish", headers=h)
    bp.raise_for_status()
    print(f"  published blueprint v{bp.json()['version']}")
    return h


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--to", default=get_settings().twilio_default_to_number, help="E.164 number to ring, e.g. +919489202553")
    ap.add_argument("--setup-only", action="store_true")
    a = ap.parse_args()

    print("1. demo database")
    ro_url = ensure_hotel_db(a.to)
    print("2. demo agent")
    with TestClient(app) as c:
        setup(c, ro_url)
    if a.setup_only:
        print(f"done. sign in at /login with {EMAIL} / {PASSWORD}")
        return

    print(f"3. calling {a.to[:3]}…{a.to[-4:]}")
    from app.api.twilio import place_test_call

    db = SessionLocal()
    try:
        tenant = db.query(Tenant).filter_by(email=EMAIL).one()
        assert active_blueprint(db, tenant.id)
        print("  ", place_test_call(db, tenant, a.to))
        print("Pick up: the agent greets you, then ask about your booking.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
