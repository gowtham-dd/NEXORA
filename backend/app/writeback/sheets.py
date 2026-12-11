"""Google Sheets target over plain HTTPS. Scope is drive.file: NEXORA can only touch files it created."""

from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt

from app.config import get_settings
from app.writeback.fields import HEADERS

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets"
SCOPES = "openid email https://www.googleapis.com/auth/drive.file"
TAB = "Agent log"

_tokens: dict[str, tuple[str, float]] = {}  # refresh token -> (access token, expiry)


class SheetsError(Exception):
    pass


def _state(tenant_id: str) -> str:
    s = get_settings()
    payload = {"sub": tenant_id, "purpose": "google_oauth", "exp": datetime.now(UTC) + timedelta(minutes=10)}
    return jwt.encode(payload, s.jwt_secret, algorithm="HS256")


def tenant_from_state(state: str) -> str:
    try:
        payload = jwt.decode(state, get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as e:
        raise SheetsError("Sign-in link expired, start again") from e
    if payload.get("purpose") != "google_oauth":
        raise SheetsError("Invalid state")
    return payload["sub"]


def auth_url(tenant_id: str, login_hint: str = "") -> str:
    s = get_settings()
    if not s.google_oauth_enabled:
        raise SheetsError("Google sign-in is not configured on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)")
    q = {
        "client_id": s.google_client_id,
        "redirect_uri": s.google_redirect,
        "response_type": "code",
        "scope": SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": _state(tenant_id),
    }
    if login_hint:
        q["login_hint"] = login_hint
    return f"{AUTH_URL}?{urlencode(q)}"


def exchange_code(code: str) -> tuple[str, str, str]:
    """Return (refresh_token, access_token, email)."""
    s = get_settings()
    r = httpx.post(TOKEN_URL, data={
        "code": code, "client_id": s.google_client_id, "client_secret": s.google_client_secret,
        "redirect_uri": s.google_redirect, "grant_type": "authorization_code",
    }, timeout=15)
    if r.status_code != 200:
        raise SheetsError(f"Google rejected the sign-in ({r.status_code})")
    data = r.json()
    refresh = data.get("refresh_token", "")
    if not refresh:
        raise SheetsError("Google did not return offline access; remove NEXORA from your Google account and retry")
    access = data["access_token"]
    _tokens[refresh] = (access, time.time() + int(data.get("expires_in", 3600)) - 60)
    info = httpx.get(USERINFO_URL, headers={"Authorization": f"Bearer {access}"}, timeout=10)
    email = info.json().get("email", "") if info.status_code == 200 else ""
    return refresh, access, email


def access_token(refresh: str) -> str:
    cached = _tokens.get(refresh)
    if cached and cached[1] > time.time():
        return cached[0]
    s = get_settings()
    r = httpx.post(TOKEN_URL, data={
        "client_id": s.google_client_id, "client_secret": s.google_client_secret,
        "refresh_token": refresh, "grant_type": "refresh_token",
    }, timeout=15)
    if r.status_code != 200:
        raise SheetsError("Google access was revoked; reconnect Google in Agent settings")
    data = r.json()
    _tokens[refresh] = (data["access_token"], time.time() + int(data.get("expires_in", 3600)) - 60)
    return data["access_token"]


def create_log_sheet(access: str, title: str) -> tuple[str, str]:
    """Create the agent's spreadsheet with a frozen, bold header row. Returns (id, url)."""
    header = [{"userEnteredValue": {"stringValue": h}, "userEnteredFormat": {"textFormat": {"bold": True}}} for h in HEADERS]
    body = {
        "properties": {"title": title},
        "sheets": [{
            "properties": {"title": TAB, "gridProperties": {"frozenRowCount": 1}},
            "data": [{"startRow": 0, "startColumn": 0, "rowData": [{"values": header}]}],
        }],
    }
    r = httpx.post(SHEETS_URL, json=body, headers={"Authorization": f"Bearer {access}"}, timeout=20)
    if r.status_code != 200:
        raise SheetsError(f"Could not create the Google Sheet ({r.status_code})")
    data = r.json()
    return data["spreadsheetId"], data["spreadsheetUrl"]


def append_row(refresh: str, spreadsheet_id: str, values: list[str]) -> None:
    token = access_token(refresh)
    url = f"{SHEETS_URL}/{spreadsheet_id}/values/'{TAB}'!A1:append"
    r = httpx.post(
        url,
        params={"valueInputOption": "RAW", "insertDataOption": "INSERT_ROWS"},
        json={"values": [values]},
        headers={"Authorization": f"Bearer {token}"},
        timeout=15,
    )
    if r.status_code != 200:
        raise SheetsError(f"Google Sheets append failed ({r.status_code})")
