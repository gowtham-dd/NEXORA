"""Semantic pass (Step 5): business type, entity labels, enum meanings, identity entity.

Uses Gemini when GEMINI_API_KEY is set; otherwise rule-based heuristics. Only masked data is sent.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from app.core import llm
from app.discovery.profile import PERSON_WORDS
from app.discovery.relationships import singular

log = logging.getLogger(__name__)
CONFIDENT = 0.8

BUSINESS_HINTS = {
    "e-commerce": {"order", "product", "shipment", "cart", "sku", "payment"},
    "hotel": {"reservation", "room", "booking", "guest", "stay", "invoice"},
    "clinic": {"patient", "appointment", "doctor", "prescription"},
    "college": {"student", "fee", "course", "exam", "result"},
    "service centre": {"ticket", "repair", "device", "service"},
}
STATUS_VOCAB = {
    "e-commerce": ["Placed", "Packed", "Shipped", "Delivered", "Cancelled", "Returned"],
    "hotel": ["Booked", "Checked in", "Checked out", "Cancelled", "No show"],
    "clinic": ["Scheduled", "Checked in", "Completed", "Cancelled", "No show"],
    "college": ["Pending", "Paid", "Overdue", "Waived"],
    "service centre": ["Received", "In repair", "Ready", "Delivered", "Cancelled"],
    "general": ["Pending", "Active", "Completed", "Cancelled", "On hold"],
}
OBJECT_VOCAB = {
    "room": ["Available", "Occupied", "Under maintenance", "Reserved"],
    "payment": ["Pending", "Captured", "Failed", "Refunded"],
    "invoice": ["Pending", "Paid", "Overdue", "Refunded"],
    "shipment": ["Created", "In transit", "Out for delivery", "Delivered", "Returned"],
    "ticket": ["Open", "In progress", "Resolved", "Closed"],
}


def guess_business(objects: list[dict[str, Any]]) -> str:
    words = {singular(p) for o in objects for p in o["name"].lower().replace("-", "_").split("_")}
    scores = {b: len(words & hints) for b, hints in BUSINESS_HINTS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] else "general"


def find_identity(objects: list[dict[str, Any]], rels: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The table that represents the people who call (has a phone column)."""
    candidates = []
    for o in objects:
        phone = next((f["name"] for f in o["fields"] if f.get("pii") == "phone"), None)
        if not phone:
            continue
        key = next((f["name"] for f in o["fields"] if f.get("primary_key")), None)
        if not key:
            continue
        name_field = next((f["name"] for f in o["fields"] if f.get("pii") == "name"), None)
        referenced = sum(1 for r in rels if r["to_object"] == o["name"] and r["status"] == "accepted")
        person = any(w in o["name"].lower() for w in PERSON_WORDS)
        candidates.append((person, referenced, o["name"], key, phone, name_field))
    if not candidates:
        return None
    candidates.sort(reverse=True)
    _, _, obj, key, phone, name_field = candidates[0]
    return {"object": obj, "key": key, "phone_field": phone, "name_field": name_field}


def heuristic_semantics(profile: dict[str, Any], rels: list[dict[str, Any]]) -> dict[str, Any]:
    objects = profile["objects"]
    business = guess_business(objects)
    enums: dict[str, dict[str, Any]] = {}
    for o in objects:
        vocab = next((v for word, v in OBJECT_VOCAB.items() if word in o["name"].lower()), STATUS_VOCAB[business])
        for f in o["fields"]:
            if not f.get("enum"):
                continue
            values = [v for v, _ in f.get("values", [])]
            meanings = {}
            for i, v in enumerate(values):
                if isinstance(v, str) and not v.isdigit():
                    meanings[str(v)] = {"meaning": v.replace("_", " ").capitalize(), "confidence": 0.95}
                else:
                    meanings[str(v)] = {"meaning": vocab[i] if i < len(vocab) else "", "confidence": 0.4}
            enums[f"{o['name']}.{f['name']}"] = meanings
    return {
        "business": {
            "type": business,
            "summary": f"{business.capitalize()} database with " + ", ".join(o["name"] for o in objects),
        },
        "entity_labels": {o["name"]: singular(o["name"].split("_")[-1]).capitalize() for o in objects},
        "enum_meanings": enums,
        "customer_questions": [],
    }


SYSTEM = (
    "You analyse database profiles for a voice-agent platform. Personal data is already masked. "
    "Answer only with JSON. Be honest about uncertainty: use confidence below 0.8 when unsure."
)


def gemini_semantics(profile: dict[str, Any], rels: list[dict[str, Any]], *, db=None, tenant_id: str | None = None) -> dict[str, Any]:
    compact = {
        "objects": [
            {
                "name": o["name"],
                "rows": o["row_count"],
                "fields": [
                    {k: f.get(k) for k in ("name", "type", "pii", "pattern", "enum", "values", "examples") if f.get(k) is not None}
                    for f in o["fields"]
                ],
                "masked_sample": o["masked_sample"][:3],
            }
            for o in profile["objects"]
        ],
        "relationships": rels,
    }
    prompt = (
        "Database profile:\n" + json.dumps(compact, default=str)[:60_000] + "\n\n"
        "Return JSON with keys:\n"
        '  "business": {"type": str, "summary": str},\n'
        '  "entity_labels": {object_name: human label},\n'
        '  "enum_meanings": {"object.field": {raw_value_as_string: {"meaning": str, "confidence": 0..1}}} '
        "for every field marked enum,\n"
        '  "customer_questions": [up to 8 questions a phone caller could ask that this data answers]'
    )
    return llm.generate_json(prompt, system=SYSTEM, db=db, tenant_id=tenant_id, feature="discovery")


def run_semantics(profile: dict[str, Any], rels: list[dict[str, Any]], *, db=None, tenant_id: str | None = None) -> dict[str, Any]:
    result = heuristic_semantics(profile, rels)
    if llm.enabled():
        try:
            g = gemini_semantics(profile, rels, db=db, tenant_id=tenant_id)
            for key in ("business", "entity_labels", "customer_questions"):
                if g.get(key):
                    result[key] = g[key]
            for field, meanings in (g.get("enum_meanings") or {}).items():
                if field in result["enum_meanings"]:
                    result["enum_meanings"][field].update(meanings)
        except Exception:  # noqa: BLE001 - fall back to heuristics, never fail discovery on the LLM
            log.exception("Gemini semantic pass failed; using heuristics")
    result["identity"] = find_identity(profile["objects"], rels)
    return result
