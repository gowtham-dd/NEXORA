from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.db import get_db
from app.core.security import create_token, current_tenant, hash_password, verify_password
from app.models import Tenant
from app.schemas import LoginIn, ProfileIn, RegisterIn

router = APIRouter(prefix="/auth", tags=["auth"])


def tenant_out(t: Tenant) -> dict:
    return {
        "id": t.id,
        "name": t.name,
        "business_type": t.business_type,
        "email": t.email,
        "paused": t.paused,
        "credit_limit_usd": t.credit_limit_usd,
        "escalation_number": t.escalation_number,
        "auth_provider": "supabase" if t.password_hash.startswith("supabase:") else "local",
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }


def _local_auth_only() -> None:
    if not get_settings().local_auth:
        raise HTTPException(403, "Sign in through the NEXORA website (accounts are managed by Supabase).")


@router.post("/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    _local_auth_only()
    if db.query(Tenant).filter_by(email=body.email.lower()).first():
        raise HTTPException(409, "An account with this email already exists")
    t = Tenant(
        name=body.org_name,
        business_type=body.business_type,
        email=body.email.lower(),
        password_hash=hash_password(body.password),
        credit_limit_usd=get_settings().default_tenant_credit_limit_usd,
    )
    db.add(t)
    db.commit()
    return {"token": create_token(t.id), "tenant": tenant_out(t)}


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    _local_auth_only()
    t = db.query(Tenant).filter_by(email=body.email.lower()).first()
    if not t or not verify_password(body.password, t.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return {"token": create_token(t.id), "tenant": tenant_out(t)}


@router.get("/me")
def me(tenant: Tenant = Depends(current_tenant)):
    return tenant_out(tenant)


@router.patch("/me")
def update_me(body: ProfileIn, tenant: Tenant = Depends(current_tenant), db: Session = Depends(get_db)):
    """Edit the workspace profile. Email is the sign-in identity and is changed through the auth provider."""
    if body.name is not None:
        tenant.name = body.name.strip()
    if body.business_type is not None:
        tenant.business_type = body.business_type.strip()
    if body.escalation_number is not None:
        tenant.escalation_number = body.escalation_number
    db.commit()
    return tenant_out(tenant)
