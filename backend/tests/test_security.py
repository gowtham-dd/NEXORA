"""Security regressions: token rules, SSRF guard, error redaction, rate limits, test-call allowlist, headers."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import HTTPException

from app.config import get_settings
from app.connectors import ConnectorError, assert_url_allowed, scrub


def _register(client, email: str) -> dict:
    r = client.post("/auth/register", json={"org_name": "Sec Test Org", "email": email, "password": "long-enough-pass"})
    assert r.status_code == 201, r.text
    return r.json()


def _bearer(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def test_access_token_has_strict_claims(client):
    data = _register(client, "claims@example.com")
    claims = jwt.decode(data["token"], options={"verify_signature": False})
    assert claims["typ"] == "access" and claims["aud"] == "nexora-api" and claims["iss"] == "nexora"
    assert claims["exp"] - claims["iat"] == get_settings().jwt_expiry_minutes * 60
    assert client.get("/auth/me", headers=_bearer(data["token"])).status_code == 200


def test_expired_token_says_session_expired(client):
    tid = _register(client, "expired@example.com")["tenant"]["id"]
    past = datetime.now(UTC) - timedelta(hours=2)
    tok = jwt.encode(
        {"sub": tid, "typ": "access", "iss": "nexora", "aud": "nexora-api", "iat": past, "exp": past + timedelta(minutes=5)},
        get_settings().jwt_secret,
        algorithm="HS256",
    )
    r = client.get("/auth/me", headers=_bearer(tok))
    assert r.status_code == 401 and "expired" in r.json()["detail"].lower()


def test_other_purpose_tokens_are_not_logins(client):
    """A Google-OAuth state token (same secret, no aud/typ) must not work as a session."""
    from app.writeback.sheets import _state

    tid = _register(client, "state@example.com")["tenant"]["id"]
    assert client.get("/auth/me", headers=_bearer(_state(tid))).status_code == 401
    bare = jwt.encode({"sub": tid, "exp": datetime.now(UTC) + timedelta(minutes=5)}, get_settings().jwt_secret, algorithm="HS256")
    assert client.get("/auth/me", headers=_bearer(bare)).status_code == 401
    assert client.get("/auth/me", headers=_bearer("x" * 5000)).status_code == 401


def test_alg_none_rejected(client):
    tid = _register(client, "none@example.com")["tenant"]["id"]
    tok = jwt.encode({"sub": tid, "typ": "access", "iss": "nexora", "aud": "nexora-api"}, key=None, algorithm="none")
    assert client.get("/auth/me", headers=_bearer(tok)).status_code == 401


@pytest.mark.parametrize(
    "url",
    [
        "sqlite:////etc/passwd",
        "postgresql://u:p@localhost:5432/db",
        "postgresql://u:p@127.0.0.1/db",
        "postgresql://u:p@10.0.0.5/db",
        "postgresql://u:p@[::1]:5432/db",
        "postgresql://u:p@169.254.169.254/db",  # cloud metadata
        "mongodb://u:p@db.internal:27017,8.8.8.8:27017/x",
    ],
)
def test_ssrf_blocked_in_production(monkeypatch, url):
    monkeypatch.setattr(get_settings(), "app_env", "production")
    with pytest.raises(ConnectorError):
        assert_url_allowed(url)


def test_public_hosts_allowed_in_production(monkeypatch):
    monkeypatch.setattr(get_settings(), "app_env", "production")
    assert_url_allowed("postgresql://u:p@8.8.8.8:5432/db")
    assert_url_allowed("mongodb+srv://u:p@cluster0.example.mongodb.net/shop")


def test_local_dev_still_allows_sqlite():
    assert_url_allowed("sqlite:///demo_dbs/hotel.db")


def test_errors_never_echo_passwords():
    url = "postgresql://reader:S3cr3t-Pa55@db.example.com/shop"
    msg = scrub(f'connection to "{url}" failed; password S3cr3t-Pa55 rejected', url)
    assert "S3cr3t-Pa55" not in msg and "<database url>" in msg


def test_login_rate_limited(client, monkeypatch):
    from app.core import ratelimit

    monkeypatch.setattr(get_settings(), "rate_limit_enabled", True)
    ratelimit.reset()
    try:
        codes = [client.post("/auth/login", json={"email": "nobody@example.com", "password": "x"}).status_code for _ in range(12)]
        assert codes[:10] == [401] * 10 and codes[10:] == [429, 429]
    finally:
        ratelimit.reset()


def test_test_call_only_rings_allowlisted_numbers(client, monkeypatch):
    from app.api.twilio import place_test_call
    from app.core.db import SessionLocal
    from app.models import Tenant

    s = get_settings()
    monkeypatch.setattr(s, "twilio_default_to_number", "+919000000001")
    monkeypatch.setattr(s, "test_call_allowed_numbers", "")
    db = SessionLocal()
    try:
        t = db.query(Tenant).first()
        with pytest.raises(HTTPException) as e:
            place_test_call(db, t, "+14155550199")
        assert "allowlist" in e.value.detail
    finally:
        db.close()


def test_security_headers_present(client):
    r = client.get("/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'none'" in r.headers["Content-Security-Policy"]


def test_production_refuses_unsafe_settings(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "jwt_secret", "replace-with-a-long-random-string-at-least-32-chars")
    monkeypatch.setattr(s, "fernet_key", "")
    problems = s.production_problems()
    assert any("JWT_SECRET" in p for p in problems) and any("FERNET_KEY" in p for p in problems)


def test_profile_can_be_edited_but_not_email(client):
    tok = _register(client, "profile@example.com")["token"]
    r = client.patch("/auth/me", json={"name": "Sea Breeze Goa", "business_type": "hotel", "escalation_number": "+919876543210"}, headers=_bearer(tok))
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["name"] == "Sea Breeze Goa" and me["business_type"] == "hotel" and me["auth_provider"] == "local"
    assert client.patch("/auth/me", json={"email": "evil@example.com"}, headers=_bearer(tok)).json()["email"] == "profile@example.com"
    assert client.patch("/auth/me", json={"name": "x"}, headers=_bearer(tok)).status_code == 422
    assert client.patch("/auth/me", json={"escalation_number": "12345"}, headers=_bearer(tok)).status_code == 422
    assert client.patch("/auth/me", json={"name": "Nope"}).status_code == 401


def test_mongo_builtin_read_role_is_read_only_but_writes_are_caught():
    from app.connectors.mongo import READ_ACTIONS

    builtin_read = {"changeStream", "collStats", "dbHash", "dbStats", "find", "killCursors",
                    "listCollections", "listIndexes", "listSearchIndexes", "planCacheRead"}
    assert builtin_read <= READ_ACTIONS
    for write in ("insert", "update", "remove", "createIndex", "dropCollection", "createCollection", "renameCollectionSameDB"):
        assert write not in READ_ACTIONS
