from datetime import UTC, datetime, timedelta

import jwt

from app.config import get_settings

SECRET = "test-supabase-legacy-secret-0123456789abcdef"


def _token(email: str, secret: str = SECRET, **meta) -> str:
    claims = {
        "sub": "6f1c1b4e-0000-4000-8000-000000000001",
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "exp": datetime.now(UTC) + timedelta(minutes=5),
        "user_metadata": meta,
    }
    return jwt.encode(claims, secret, algorithm="HS256")


def test_supabase_token_creates_tenant_once(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "supabase_jwt_secret", SECRET)
    tok = _token("owner@seabreeze.example", org_name="Sea Breeze Resort", business_type="hotel")

    r = client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["name"] == "Sea Breeze Resort" and me["email"] == "owner@seabreeze.example"

    again = client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()
    assert again["id"] == me["id"]  # same organization on the next sign-in

    # Supabase-created accounts cannot be used with the local password login
    r = client.post("/auth/login", json={"email": "owner@seabreeze.example", "password": "anything-at-all"})
    assert r.status_code == 401


def test_forged_supabase_token_rejected(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "supabase_jwt_secret", SECRET)
    forged = _token("attacker@example.com", secret="not-the-project-secret-000000000000")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_supabase_disabled_rejects_its_tokens(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "supabase_jwt_secret", "")
    monkeypatch.setattr(get_settings(), "supabase_url", "")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {_token('x@example.com')}"}).status_code == 401
