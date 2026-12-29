"""FastAPI routes for validating and streaming public reference video URLs."""

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse

from app.api.v1.director_routes import _check_rate_limit
from app.services.reference_url_service import (
    UrlValidationError,
    UrlValidationRequest,
    UrlValidationResponse,
    inspect_public_video_url,
    open_validated_video_stream,
    stream_validated_video,
)

router = APIRouter(prefix="/api/v1/reference", tags=["reference"])


@router.post("/validate-url", response_model=UrlValidationResponse)
async def validate_reference_url(
    payload: UrlValidationRequest, request: Request
) -> UrlValidationResponse:
    """Check whether a public direct video URL is safely accessible."""
    _check_rate_limit(request)
    return await inspect_public_video_url(payload.url)


@router.get("/fetch-url")
async def fetch_reference_url(
    request: Request,
    url: str = Query(..., min_length=8, max_length=2048),
) -> StreamingResponse:
    """
    Validate and stream a publicly accessible MP4, MOV, or WebM reference video
    in chunks without saving anything to disk.
    """
    _check_rate_limit(request)
    try:
        target = await open_validated_video_stream(url)
    except UrlValidationError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message) from err

    headers = {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    }
    if target.content_length is not None:
        headers["Content-Length"] = str(target.content_length)

    return StreamingResponse(
        stream_validated_video(target),
        media_type=target.content_type,
        headers=headers,
    )
