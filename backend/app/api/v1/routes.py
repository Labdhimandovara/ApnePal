"""Version 1 API routes for templates and categories."""

from fastapi import APIRouter, HTTPException, Query

from app.schemas.template import Category, Template
from app.services.template_service import (
    get_categories,
    get_template_by_id,
    get_templates,
)

router = APIRouter(prefix="/api/v1", tags=["templates"])


@router.get("/categories", response_model=list[Category])
def list_categories(
    featured_only: bool = Query(default=False, description="Return only homepage-featured categories"),
) -> list[Category]:
    """List supported occasion categories."""
    return get_categories(featured_only=featured_only)


@router.get("/templates", response_model=list[Template])
def list_templates(
    occasion: str | None = Query(default=None, description="Filter by occasion category ID"),
    trending: bool | None = Query(default=None, description="Filter by trending status"),
) -> list[Template]:
    """List adaptive video template metadata."""
    return get_templates(occasion=occasion, trending=trending)


@router.get("/templates/{template_id}", response_model=Template)
def read_template(template_id: str) -> Template:
    """Get full metadata for a single adaptive template."""
    template = get_template_by_id(template_id)
    if template is None:
        raise HTTPException(status_code=404, detail=f"Template '{template_id}' not found")
    return template
