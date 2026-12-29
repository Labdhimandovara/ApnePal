"""FastAPI routes for the Phase 3 AI Director."""

import time
from collections import defaultdict, deque
from fastapi import APIRouter, HTTPException, Request

from app.core.config import settings
from app.schemas.director import (
    CreativePlan,
    DirectorResponse,
    DirectorStatusResponse,
    EditInstruction,
    PlanRequest,
    ReferenceUnderstandRequest,
    ReferenceUnderstandResponse,
)
from app.services.director_service import (
    create_director_plan,
    get_director_status,
    interpret_director_edit,
)
from app.services.gemini_provider import analyze_reference_frames_with_gemini

router = APIRouter(prefix="/api/v1/director", tags=["director"])

# Simple in-memory rate limiter (60 requests per minute per client IP)
_RATE_WINDOW_SEC = 60.0
_RATE_LIMIT = 60
_REQUEST_LOG: dict[str, deque[float]] = defaultdict(deque)


def _check_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "local"
    now = time.monotonic()
    q = _REQUEST_LOG[ip]
    while q and now - q[0] > _RATE_WINDOW_SEC:
        q.popleft()
    if len(q) >= _RATE_LIMIT:
        raise HTTPException(
            status_code=429,
            detail="Too many AI Director requests. Please wait a moment and try again.",
        )
    q.append(now)


@router.get("/status", response_model=DirectorStatusResponse)
def director_status() -> DirectorStatusResponse:
    """Report optional Gemini AI availability without exposing secrets."""
    return get_director_status()


@router.post("/plan", response_model=CreativePlan)
def director_plan(payload: PlanRequest, request: Request) -> CreativePlan:
    """Convert a natural-language video request into a validated CreativePlan."""
    _check_rate_limit(request)
    return create_director_plan(
        prompt=payload.prompt,
        photo_count=payload.photo_count,
        use_gemini=payload.use_gemini,
    )


@router.post("/interpret", response_model=DirectorResponse)
def director_interpret(payload: EditInstruction, request: Request) -> DirectorResponse:
    """Convert an editing instruction into validated TimelineOperation objects."""
    _check_rate_limit(request)
    return interpret_director_edit(
        instruction=payload.instruction,
        project=payload.project,
        use_gemini=payload.use_gemini,
    )


@router.post("/analyze-reference", response_model=ReferenceUnderstandResponse)
def director_analyze_reference(
    payload: ReferenceUnderstandRequest, request: Request
) -> ReferenceUnderstandResponse:
    """
    Consent-gated multimodal semantic analysis of up to 4 reference keyframes.
    Never called unless the user explicitly grants consent.
    """
    _check_rate_limit(request)
    if not settings.enable_multimodal_reference_analysis:
        raise HTTPException(
            status_code=403,
            detail="External multimodal reference analysis is disabled in the public beta.",
        )
    if not payload.consent_granted:
        raise HTTPException(
            status_code=403,
            detail="Explicit user consent is required before sending reference keyframes externally.",
        )
    return analyze_reference_frames_with_gemini(
        keyframes_base64=payload.keyframes_base64,
        user_prompt=payload.user_prompt,
        keyframe_timestamps_sec=payload.keyframe_timestamps_sec,
    )
