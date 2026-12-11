"""Thin wrapper around the Gemini SDK. Callers check `enabled()` and fall back to rules when False."""

import json
import logging
from typing import Any

from app.config import get_settings

log = logging.getLogger(__name__)
_client = None


def enabled() -> bool:
    return get_settings().gemini_enabled


def client():
    global _client
    if _client is None:
        from google import genai

        _client = genai.Client(api_key=get_settings().gemini_api_key)
    return _client


def generate_json(prompt: str, system: str | None = None) -> Any:
    """Ask Gemini for a JSON answer and parse it."""
    from google.genai import types

    resp = client().models.generate_content(
        model=get_settings().gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            temperature=0.2,
        ),
    )
    text = resp.text or "null"
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        log.warning("Gemini returned non-JSON output: %s", text[:200])
        raise
