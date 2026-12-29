"""FastAPI application entry point for Phase 1."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.routes import router as v1_router
from app.api.v1.director_routes import router as director_router
from app.api.v1.reference_routes import router as reference_router
from app.core.config import settings
from app.schemas.template import HealthResponse

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Apne Pal API: template metadata and privacy-first AI Director. "
        "Personal media remains on the user's device and is never uploaded."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse, tags=["system"])
def health_check() -> HealthResponse:
    """Return service health and privacy status."""
    return HealthResponse()


app.include_router(v1_router)
app.include_router(director_router)
app.include_router(reference_router)
