"""Gemini / Vertex AI wrapper with fallback key rotation and per-tenant usage tracking."""

from __future__ import annotations

import json
import logging
import os
import time
from typing import Any

from sqlalchemy.orm import Session

from app.config import get_settings

log = logging.getLogger(__name__)
_last_call_ts = 0.0


def enabled() -> bool:
    return get_settings().gemini_enabled


def _ensure_adc_env() -> None:
    s = get_settings()
    if s.google_application_credentials_json and not os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        # Hosts without secret files (Render env var): accept the key JSON itself, or base64 of it
        import base64
        import tempfile

        raw = s.google_application_credentials_json.strip()
        if not raw.startswith("{"):
            raw = base64.b64decode(raw).decode()
        json.loads(raw)  # fail fast on a malformed key
        fd, path = tempfile.mkstemp(prefix="gcp-", suffix=".json")
        with os.fdopen(fd, "w") as f:
            f.write(raw)
        os.chmod(path, 0o600)
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = path
    elif s.google_application_credentials and not os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = s.google_application_credentials


def _vertex_client():
    from google import genai

    s = get_settings()
    _ensure_adc_env()
    if s.vertex_project:
        return genai.Client(vertexai=True, project=s.vertex_project, location=s.vertex_location or "global")
    if s.vertex_api_key:
        return genai.Client(vertexai=True, api_key=s.vertex_api_key)
    raise RuntimeError("Vertex AI backend selected but VERTEX_PROJECT / VERTEX_API_KEY not configured")


def _api_key_client(api_key: str):
    from google import genai

    return genai.Client(api_key=api_key)


_clients_cache: tuple[tuple, list[tuple[str, Any]]] | None = None


def _candidate_clients() -> list[tuple[str, Any]]:
    """Return ordered (backend_label, genai.Client) candidates: primary first, then fallback keys.

    Building these clients costs ~5 s (credential loading), so they are created once and reused;
    the cache is rebuilt only if the relevant settings change.
    """
    global _clients_cache
    s = get_settings()
    key = (s.llm_backend, s.vertex_project, s.vertex_location, s.vertex_api_key, tuple(s.fallback_api_keys))
    if _clients_cache is not None and _clients_cache[0] == key:
        return _clients_cache[1]
    out: list[tuple[str, Any]] = []
    if s.llm_backend == "vertex" and (s.vertex_project or s.vertex_api_key):
        try:
            out.append(("vertex", _vertex_client()))
        except Exception as e:  # noqa: BLE001
            log.warning("Could not initialize Vertex AI client: %s", e)
    for idx, api_key in enumerate(s.fallback_api_keys):
        out.append((f"gemini_key_{idx + 1}", _api_key_client(api_key)))
    _clients_cache = (key, out)
    return out


def client():
    """Return the primary active genai.Client (used by Gemini Live WebSocket sessions)."""
    candidates = _candidate_clients()
    if not candidates:
        raise RuntimeError("No Gemini or Vertex AI credentials configured")
    return candidates[0][1]


def primary_backend_label() -> str:
    s = get_settings()
    return "vertex" if (s.llm_backend == "vertex" and (s.vertex_project or s.vertex_api_key)) else "gemini"


def estimate_cost_usd(input_tokens: int, output_tokens: int) -> float:
    s = get_settings()
    return round(
        (input_tokens / 1_000_000.0) * s.price_input_per_m
        + (output_tokens / 1_000_000.0) * s.price_output_per_m,
        6,
    )


def record_usage(
    db: Session | None,
    tenant_id: str | None,
    *,
    feature: str,
    model: str,
    backend: str = "vertex",
    input_tokens: int = 0,
    output_tokens: int = 0,
    total_tokens: int = 0,
    cost_usd: float | None = None,
    duration_seconds: float = 0.0,
    call_id: str | None = None,
) -> None:
    if db is None or not tenant_id:
        return
    from app.models import UsageLog

    if total_tokens == 0:
        total_tokens = input_tokens + output_tokens
    if cost_usd is None:
        cost_usd = estimate_cost_usd(input_tokens, output_tokens)
    db.add(
        UsageLog(
            tenant_id=tenant_id,
            feature=feature,
            backend=backend,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_tokens=total_tokens,
            cost_usd=cost_usd,
            duration_seconds=duration_seconds,
            call_id=call_id,
        )
    )
    db.commit()


def _extract_tokens(resp: Any) -> tuple[int, int, int]:
    um = getattr(resp, "usage_metadata", None)
    if um is None:
        return 0, 0, 0
    inp = int(getattr(um, "prompt_token_count", 0) or 0)
    cand = int(getattr(um, "candidates_token_count", 0) or 0)
    thoughts = int(getattr(um, "thoughts_token_count", 0) or 0)
    out = cand + thoughts
    tot = int(getattr(um, "total_token_count", 0) or (inp + out))
    return inp, out, tot


def _throttle() -> None:
    global _last_call_ts
    min_interval = get_settings().llm_min_interval_s
    if min_interval > 0:
        elapsed = time.monotonic() - _last_call_ts
        if elapsed < min_interval:
            time.sleep(min_interval - elapsed)
    _last_call_ts = time.monotonic()


def generate_content(
    contents: Any,
    *,
    config: Any = None,
    model: str | None = None,
    db: Session | None = None,
    tenant_id: str | None = None,
    feature: str = "text_agent",
    call_id: str | None = None,
) -> Any:
    """Call generate_content with Vertex AI primary + fallback API key rotation, logging usage."""
    s = get_settings()
    model_name = model or s.gemini_model
    candidates = _candidate_clients()
    if not candidates:
        raise RuntimeError("No Gemini or Vertex AI credentials configured")

    last_err: Exception | None = None
    for label, c in candidates:
        try:
            _throttle()
            resp = c.models.generate_content(model=model_name, contents=contents, config=config)
            inp, out, tot = _extract_tokens(resp)
            backend_name = "vertex" if label == "vertex" else "gemini"
            record_usage(
                db,
                tenant_id,
                feature=feature,
                model=model_name,
                backend=backend_name,
                input_tokens=inp,
                output_tokens=out,
                total_tokens=tot,
                call_id=call_id,
            )
            return resp
        except Exception as e:  # noqa: BLE001
            last_err = e
            log.warning("LLM backend %s failed (%s); trying next fallback if available", label, e)
    assert last_err is not None
    raise last_err


def generate_json(
    prompt: str,
    system: str | None = None,
    *,
    db: Session | None = None,
    tenant_id: str | None = None,
    feature: str = "discovery",
) -> Any:
    """Ask Gemini/Vertex for a JSON answer, record usage, and parse it."""
    from google.genai import types

    resp = generate_content(
        prompt,
        config=types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            temperature=0.2,
        ),
        db=db,
        tenant_id=tenant_id,
        feature=feature,
    )
    text = resp.text or "null"
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        log.warning("Gemini returned non-JSON output: %s", text[:200])
        raise
