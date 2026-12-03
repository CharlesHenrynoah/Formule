"""Extrait l'objet JSON décidé par l'agent. Pas un schéma qui refuse l'intention."""

import json
from typing import Any


def extract_object(text: str) -> dict[str, Any] | None:
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        value = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def bindings_of(payload: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not payload:
        return []
    raw = payload.get("bindings")
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        rid = item.get("requirementId")
        if not isinstance(rid, str) or not rid:
            continue
        binding: dict[str, Any] = {"requirementId": rid}
        if isinstance(item.get("queryId"), str):
            binding["queryId"] = item["queryId"]
        if isinstance(item.get("measure"), str) and item["measure"]:
            binding["measure"] = item["measure"]
        out.append(binding)
    return out
