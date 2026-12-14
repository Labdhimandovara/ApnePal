"""Service for loading and querying validated template & category metadata."""

import json
from functools import lru_cache
from pathlib import Path

from app.core.config import settings
from app.schemas.template import Category, Template


def _load_json(path: Path) -> list[dict]:
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


@lru_cache(maxsize=1)
def load_categories() -> list[Category]:
    """Load and validate occasion categories from shared JSON."""
    raw = _load_json(settings.templates_path / "categories.json")
    return [Category.model_validate(item) for item in raw]


@lru_cache(maxsize=1)
def load_templates() -> list[Template]:
    """Load and validate adaptive templates from shared JSON."""
    raw = _load_json(settings.templates_path / "templates.json")
    return [Template.model_validate(item) for item in raw]


def get_categories(featured_only: bool = False) -> list[Category]:
    """Return occasion categories, optionally filtered to featured ones."""
    categories = load_categories()
    if featured_only:
        return [cat for cat in categories if cat.featured]
    return categories


def get_templates(
    occasion: str | None = None,
    trending: bool | None = None,
) -> list[Template]:
    """Return templates filtered by occasion and/or trending flag."""
    templates = load_templates()
    if occasion:
        templates = [tpl for tpl in templates if tpl.occasion == occasion]
    if trending is not None:
        templates = [tpl for tpl in templates if tpl.is_trending is trending]
    return templates


def get_template_by_id(template_id: str) -> Template | None:
    """Find a single template by its unique ID."""
    for tpl in load_templates():
        if tpl.id == template_id:
            return tpl
    return None
