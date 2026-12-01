"""Stored listing composition: {"components": [...], "notes": "..."}. Shared by listings and matching."""
from typing import Any

from ..schemas.extraction import Component


def composition_json(components: list[Component], notes: str | None) -> dict[str, Any] | None:
    """Null when nothing is provided."""
    data: dict[str, Any] = {}
    if components:
        data["components"] = [c.model_dump(mode="json") for c in components]
    if notes:
        data["notes"] = notes
    return data or None


def read_composition(stored: dict[str, Any] | None) -> tuple[list[Component], str | None]:
    if not stored:
        return [], None
    return [Component.model_validate(c) for c in stored.get("components", [])], stored.get("notes")
