from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.db import get_db
from app.core.security import create_token, current_tenant, hash_password, verify_password
from app.models import Tenant
from app.schemas import LoginIn, RegisterIn

router = APIRouter(prefix="/auth", tags=["auth"])


def tenant_out(t: Tenant) -> dict:
    return {
        "id": t.id,
        "name": t.name,
        "business_type": t.business_type,
        "email": t.email,
        "paused": t.paused,
        "credit_limit_usd": t.credit_limit_usd,
    }


@router.post("/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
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
    t = db.query(Tenant).filter_by(email=body.email.lower()).first()
    if not t or not verify_password(body.password, t.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return {"token": create_token(t.id), "tenant": tenant_out(t)}


@router.get("/me")
def me(tenant: Tenant = Depends(current_tenant)):
    return tenant_out(tenant)
