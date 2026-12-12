import hashlib
import hmac
import os
from datetime import UTC, datetime, timedelta

import logging

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.db import get_db

_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    if "$" not in stored:  # accounts created through Supabase have no local password
        return False
    salt_hex, digest_hex = stored.split("$", 1)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), 200_000)
    return hmac.compare_digest(digest.hex(), digest_hex)


TOKEN_ISSUER = "nexora"
TOKEN_AUDIENCE = "nexora-api"


def create_token(tenant_id: str) -> str:
    """Short-lived access token for local (non-Supabase) accounts."""
    s = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": tenant_id,
        "typ": "access",
        "iss": TOKEN_ISSUER,
        "aud": TOKEN_AUDIENCE,
        "iat": now,
        "nbf": now,
        "exp": now + timedelta(minutes=s.jwt_expiry_minutes),
    }
    return jwt.encode(payload, s.jwt_secret, algorithm="HS256")


def _local_claims(token: str) -> dict | None:
    """Our own access tokens only: right signature, audience, issuer and type, and not expired."""
    try:
        claims = jwt.decode(
            token,
            get_settings().jwt_secret,
            algorithms=["HS256"],
            audience=TOKEN_AUDIENCE,
            issuer=TOKEN_ISSUER,
            options={"require": ["exp", "iat", "sub", "aud", "iss"]},
            leeway=10,
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please sign in again") from None
    except jwt.PyJWTError:
        return None
    return claims if claims.get("typ") == "access" else None


_jwks_client = None
log = logging.getLogger("nexora.auth")


def _supabase_claims(token: str) -> dict | None:
    """Verify a Supabase access token. Returns its claims, or None if it isn't a valid Supabase token."""
    global _jwks_client
    s = get_settings()
    if not s.supabase_enabled:
        log.warning("Rejected token: not a NEXORA token and Supabase is not configured on the API (SUPABASE_URL)")
        return None
    try:
        alg = jwt.get_unverified_header(token).get("alg", "")
        if alg not in ("HS256", "ES256", "RS256"):
            log.warning("Rejected token: unexpected signing algorithm %r", alg)
            return None  # never "none" or unexpected algorithms
        if alg == "HS256":
            if not s.supabase_jwt_secret:
                return None
            key = s.supabase_jwt_secret
        else:
            if not s.supabase_url:
                return None
            if _jwks_client is None:
                _jwks_client = jwt.PyJWKClient(f"{s.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")
            key = _jwks_client.get_signing_key_from_jwt(token).key
        decode_kwargs: dict = {"algorithms": [alg], "audience": "authenticated", "options": {"require": ["exp", "sub"]}, "leeway": 10}
        if s.supabase_url:
            decode_kwargs["issuer"] = f"{s.supabase_url.rstrip('/')}/auth/v1"  # only tokens from OUR project
        claims = jwt.decode(token, key, **decode_kwargs)
        # signed-in, non-anonymous users only (anonymous sign-ins have no verified email)
        if claims.get("role") not in (None, "authenticated") or claims.get("is_anonymous"):
            log.warning("Rejected Supabase token: role=%r anonymous=%r", claims.get("role"), claims.get("is_anonymous"))
            return None
        return claims
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please sign in again") from None
    except jwt.PyJWTError as e:
        # reason only, never the token; e.g. wrong issuer (SUPABASE_URL mismatch) or JWKS unreachable
        try:
            iss = jwt.decode(token, options={"verify_signature": False}).get("iss")
        except jwt.PyJWTError:
            iss = "?"
        log.warning("Rejected Supabase token: %s: %s (token issuer %r, expected %r)", type(e).__name__, e, iss,
                    f"{s.supabase_url.rstrip('/')}/auth/v1" if s.supabase_url else None)
        return None


def _tenant_for_supabase_user(db: Session, claims: dict):
    """Find the organization for a Supabase user, creating it on first sign-in."""
    from app.models import Tenant

    email = str(claims.get("email") or "").lower()
    if not email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Supabase token has no email")
    owner = f"supabase:{claims.get('sub', '')}"
    tenant = db.query(Tenant).filter_by(email=email).first()
    if tenant is not None and tenant.password_hash != owner:
        # Supabase has verified this email. A workspace with the same email that was created another way (a local
        # password account, or a deleted-and-recreated Supabase user) now belongs to this verified owner: the old
        # credential is revoked so nobody who pre-registered the address keeps access.
        tenant.password_hash = owner
        db.commit()
    if tenant is None:
        meta = claims.get("user_metadata") or {}
        tenant = Tenant(
            name=str(meta.get("org_name") or email.split("@")[0])[:200],
            business_type=str(meta.get("business_type") or "")[:100],
            email=email,
            password_hash=owner,
            credit_limit_usd=get_settings().default_tenant_credit_limit_usd,
        )
        db.add(tenant)
        db.commit()
    return tenant


def current_tenant(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
):
    from app.models import Tenant

    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    token = creds.credentials
    if len(token) > 4096:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    payload = _local_claims(token)
    if payload is None:
        claims = _supabase_claims(token)
        if claims is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
        return _tenant_for_supabase_user(db, claims)
    tenant = db.get(Tenant, payload["sub"])
    if tenant is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Unknown tenant")
    return tenant
