from datetime import UTC, datetime, timedelta

import jwt

from app.config import get_settings

SECRET = "test-supabase-legacy-secret-0123456789abcdef"


def _token(email: str, secret: str = SECRET, sub: str = "6f1c1b4e-0000-4000-8000-000000000001", extra: dict | None = None, **meta) -> str:
    claims = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "exp": datetime.now(UTC) + timedelta(minutes=5),
        "user_metadata": meta,
        **(extra or {}),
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
    assert r.status_code == 403  # local password login is closed while Supabase handles accounts


def test_forged_supabase_token_rejected(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "supabase_jwt_secret", SECRET)
    forged = _token("attacker@example.com", secret="not-the-project-secret-000000000000")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_supabase_disabled_rejects_its_tokens(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "supabase_jwt_secret", "")
    monkeypatch.setattr(get_settings(), "supabase_url", "")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {_token('x@example.com')}"}).status_code == 401


def test_local_auth_closed_when_supabase_configured(client, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "supabase_jwt_secret", SECRET)
    monkeypatch.setattr(s, "local_auth_enabled", None)  # auto: Supabase on -> local accounts off
    r = client.post("/auth/register", json={"org_name": "Spam Org", "email": "spam@example.com", "password": "long-enough-pass"})
    assert r.status_code == 403
    assert client.post("/auth/login", json={"email": "spam@example.com", "password": "x"}).status_code == 403


def test_preregistered_email_cannot_take_over_verified_owner(client, monkeypatch):
    """Attacker registers victim@ locally first; once the real owner signs in via Supabase the old password dies."""
    s = get_settings()
    monkeypatch.setattr(s, "local_auth_enabled", True)
    r = client.post("/auth/register", json={"org_name": "Trap", "email": "victim@example.com", "password": "attacker-pass-1"})
    assert r.status_code == 201
    monkeypatch.setattr(s, "supabase_jwt_secret", SECRET)
    owner = _token("victim@example.com", sub="11111111-2222-4333-8444-555555555555")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {owner}"}).status_code == 200
    # the attacker's local password no longer works
    assert client.post("/auth/login", json={"email": "victim@example.com", "password": "attacker-pass-1"}).status_code == 401


def test_anonymous_and_foreign_issuer_tokens_rejected(client, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "supabase_jwt_secret", SECRET)
    anon = _token("anon@example.com", extra={"is_anonymous": True})
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {anon}"}).status_code == 401
    monkeypatch.setattr(s, "supabase_url", "https://ourproject.supabase.co")
    foreign = _token("x@example.com", extra={"iss": "https://someone-else.supabase.co/auth/v1"})
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {foreign}"}).status_code == 401
    ours = _token("x@example.com", extra={"iss": "https://ourproject.supabase.co/auth/v1"})
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {ours}"}).status_code == 200
