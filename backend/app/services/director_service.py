"""Hybrid AI Director service: Level 1 deterministic local + Level 2 optional Gemini."""

import logging

from app.core.config import settings
from app.schemas.director import (
    CreativePlan,
    DirectorResponse,
    DirectorStatusResponse,
    SanitizedProjectContext,
)
from app.services.director_local import interpret_locally, plan_locally
from app.services.gemini_provider import (
    generate_plan_with_gemini,
    interpret_edit_with_gemini,
)

logger = logging.getLogger("apne_pal.director")


def get_director_status() -> DirectorStatusResponse:
    return DirectorStatusResponse(
        local_engine_available=True,
        gemini_enabled=settings.enable_gemini,
        gemini_configured=settings.is_gemini_ready,
        gemini_model=settings.gemini_model if settings.enable_gemini else "",
    )


def create_director_plan(
    prompt: str,
    photo_count: int = 0,
    use_gemini: bool = False,
) -> CreativePlan:
    """Use Level 1 local engine by default; optionally upgrade to Gemini for complex prompts."""
    local_plan = plan_locally(prompt, photo_count=photo_count)

    if use_gemini and settings.is_gemini_ready:
        try:
            return generate_plan_with_gemini(prompt, photo_count=photo_count)
        except Exception as exc:
            logger.warning("Gemini plan failed (%s); falling back to local engine.", type(exc).__name__)
            return local_plan

    return local_plan


def interpret_director_edit(
    instruction: str,
    project: SanitizedProjectContext,
    use_gemini: bool = False,
) -> DirectorResponse:
    """Run Level 1 deterministic parser first; call Gemini only when needed and enabled."""
    local_res = interpret_locally(instruction, project)

    # Do not call Gemini unnecessarily if local deterministic engine understood it
    if local_res.understood:
        return local_res

    # If explicitly rejected for safety or out-of-bounds photo index, return immediately
    if local_res.unsupported_reason and "not available" in local_res.unsupported_reason:
        return local_res
    if local_res.unsupported_reason and "safe video-editing" in local_res.unsupported_reason:
        return local_res

    if use_gemini and settings.is_gemini_ready:
        try:
            return interpret_edit_with_gemini(instruction, project)
        except Exception as exc:
            logger.warning("Gemini interpret failed (%s); returning local guidance.", type(exc).__name__)
            return DirectorResponse(
                understood=False,
                interpretation="External AI is temporarily unavailable; local editing remains active.",
                operations=[],
                clarification=local_res.clarification,
                unsupported_reason="Could not reach Gemini right now. Please try a direct command or Quick Edit.",
                source="local",
            )

    return local_res
