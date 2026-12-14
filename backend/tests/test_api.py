"""Tests for Phase 1 FastAPI endpoints and privacy boundaries."""

import asyncio
import httpx

from app.main import app


def _get(path: str) -> httpx.Response:
    async def _request() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(path)

    return asyncio.run(_request())


def test_health_check() -> None:
    response = _get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["phase"] == "phase-1"
    assert data["media_uploads_enabled"] is False


def test_list_categories() -> None:
    response = _get("/api/v1/categories")
    assert response.status_code == 200
    categories = response.json()
    assert len(categories) >= 6
    ids = {cat["id"] for cat in categories}
    assert {
        "birthday",
        "anniversary",
        "wedding",
        "pre-wedding",
        "family-memories",
        "trending-reels",
    }.issubset(ids)


def test_list_featured_categories() -> None:
    response = _get("/api/v1/categories?featured_only=true")
    assert response.status_code == 200
    categories = response.json()
    assert len(categories) == 6
    assert all(cat["featured"] is True for cat in categories)


def test_list_templates_and_filter() -> None:
    response = _get("/api/v1/templates")
    assert response.status_code == 200
    templates = response.json()
    assert len(templates) == 12

    birthday_res = _get("/api/v1/templates?occasion=birthday")
    assert birthday_res.status_code == 200
    birthday_templates = birthday_res.json()
    assert len(birthday_templates) >= 1
    assert all(tpl["occasion"] == "birthday" for tpl in birthday_templates)

    trending_res = _get("/api/v1/templates?trending=true")
    assert trending_res.status_code == 200
    trending_templates = trending_res.json()
    assert len(trending_templates) >= 1
    assert all(tpl["is_trending"] is True for tpl in trending_templates)


def test_get_single_template_and_404() -> None:
    response = _get("/api/v1/templates/beyond-the-frame")
    assert response.status_code == 200
    tpl = response.json()
    assert tpl["name"] == "Beyond the Frame"
    assert tpl["adaptive_behaviour"]["supports_fewer_photos"] is True

    missing = _get("/api/v1/templates/does-not-exist")
    assert missing.status_code == 404


def test_no_media_upload_routes_exist() -> None:
    paths = list(app.openapi()["paths"].keys())
    assert not any("upload" in path or "media" in path for path in paths)
