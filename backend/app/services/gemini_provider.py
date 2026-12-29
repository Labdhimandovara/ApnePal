"""Optional Google Gemini provider using the official google-genai SDK."""

import json
import logging
from typing import Any

from google import genai
from google.genai import types

from app.core.config import settings
from app.schemas.director import (
    CreativePlan,
    DirectorResponse,
    ReferenceUnderstandResponse,
    SanitizedProjectContext,
)
from app.services.template_service import load_templates

logger = logging.getLogger("apne_pal.gemini")


def _build_template_catalog_summary() -> list[dict[str, Any]]:
    return [
        {
            "id": t.id,
            "name": t.name,
            "occasion": t.occasion,
            "mood": t.mood,
            "duration_sec": t.suggested_duration_sec,
            "recommended_photos": t.recommended_photos,
        }
        for t in load_templates()
    ]


def generate_plan_with_gemini(prompt: str, photo_count: int) -> CreativePlan:
    """Ask Gemini for a structured CreativePlan (never executable code)."""
    if not settings.is_gemini_ready:
        raise RuntimeError("Gemini is not enabled or GEMINI_API_KEY is missing.")

    client = genai.Client(api_key=settings.gemini_api_key)
    catalog = json.dumps(_build_template_catalog_summary())

    system_instruction = (
        "You are Apne Pal's friendly personal video director. "
        "Convert the user's English, Hindi, or Hinglish video request into a structured CreativePlan JSON. "
        "Only recommend template IDs from the provided catalog. Duration must be between 5 and 30 seconds. "
        "Never output executable code."
    )

    user_content = (
        f"Available templates: {catalog}\n"
        f"User photo count: {photo_count}\n"
        f"User request: {prompt}"
    )

    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=user_content,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=CreativePlan,
            temperature=0.3,
        ),
    )

    if not response.text:
        raise ValueError("Empty response from Gemini.")
    plan = CreativePlan.model_validate_json(response.text)
    plan.source = "gemini"
    return plan


def interpret_edit_with_gemini(
    instruction: str,
    project: SanitizedProjectContext,
) -> DirectorResponse:
    """Ask Gemini to translate a natural-language edit into validated DirectorOperations."""
    if not settings.is_gemini_ready:
        raise RuntimeError("Gemini is not enabled or GEMINI_API_KEY is missing.")

    client = genai.Client(api_key=settings.gemini_api_key)

    system_instruction = (
        "You are Apne Pal's conversational video editor. "
        "Convert the user's English, Hindi, or Hinglish editing instruction into validated DirectorOperation objects. "
        "Only use allowlisted operation types. Duration must stay between 5 and 30 seconds. "
        "Never output executable code or reference personal files."
    )

    user_content = (
        f"Current sanitized project state: {project.model_dump_json()}\n"
        f"User edit instruction: {instruction}"
    )

    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=user_content,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=DirectorResponse,
            temperature=0.2,
        ),
    )

    if not response.text:
        raise ValueError("Empty response from Gemini.")
    parsed = DirectorResponse.model_validate_json(response.text)
    parsed.source = "gemini"
    return parsed


def analyze_reference_frames_with_gemini(
    keyframes_base64: list[str],
    user_prompt: str = "",
    keyframe_timestamps_sec: list[float] | None = None,
) -> ReferenceUnderstandResponse:
    """
    Optional multimodal semantic understanding of up to 10 chronological reference keyframes.
    Never logs or stores keyframes; falls back cleanly if Gemini is disabled or errors.
    """
    if not settings.is_gemini_ready or not keyframes_base64:
        return ReferenceUnderstandResponse(
            used_gemini=False,
            creative_notes="Using on-device computer vision analysis.",
        )

    import base64

    max_frames = max(1, min(10, settings.max_reference_keyframes))
    if keyframe_timestamps_sec and len(keyframe_timestamps_sec) == len(keyframes_base64):
        paired = sorted(
            zip(keyframe_timestamps_sec, keyframes_base64),
            key=lambda item: item[0],
        )
        ordered_pairs = paired[:max_frames]
        ordered_timestamps = [t for t, _ in ordered_pairs]
        ordered_frames = [f for _, f in ordered_pairs]
    else:
        ordered_frames = keyframes_base64[:max_frames]
        ordered_timestamps = []

    try:
        client = genai.Client(api_key=settings.gemini_api_key)
        ts_note = (
            f" Keyframe timestamps (sec): {ordered_timestamps}."
            if ordered_timestamps
            else ""
        )
        parts: list[Any] = [
            "Inspect these chronological reference video keyframes (up to 10). Identify: "
            "1) creative objects (cassette_player, digital_camera, film_strip, polaroid_frame, "
            "envelope_letter, newspaper, heart_mosaic, milestone_number), "
            "2) overall layout_hint (fullscreen, split-screen, multi-panel, photo-grid, polaroid, "
            "heart-mosaic, film-strip, framed, editorial, collage), "
            "3) camera_movement (static, pan, zoom, parallax, scroll) and overall editing_pace (slow, medium, fast, rapid), "
            "4) color_palette (up to 5 hex colors), visual_treatment, and storytelling_structure, "
            "5) scene_hints (start_ratio, end_ratio, layout_type, slot_count, motion_type, transition_type, "
            "has_video_motion, visual_description, zoom_pan_behavior, overlapping_elements, editing_pace), "
            "6) typography_hints (text_summary, region, alignment, style, animation), and "
            "7) unsupported_effects that a 2D Canvas renderer cannot reproduce. "
            "Use only standard layout/transition names and never invent unsupported renderer animation IDs."
            f"{ts_note} "
            f"User request: {user_prompt or 'Match this video style.'}"
        ]
        for b64 in ordered_frames:
            clean = b64.split(",", 1)[-1]
            parts.append(
                types.Part.from_bytes(
                    data=base64.b64decode(clean),
                    mime_type="image/jpeg",
                )
            )

        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=parts,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ReferenceUnderstandResponse,
                temperature=0.2,
            ),
        )
        if not response.text:
            raise ValueError("Empty multimodal response.")
        parsed = ReferenceUnderstandResponse.model_validate_json(response.text)
        parsed.used_gemini = True
        parsed.keyframes_analyzed = len(ordered_frames)
        return parsed
    except Exception:
        return ReferenceUnderstandResponse(
            used_gemini=False,
            creative_notes="Gemini multimodal unavailable; using on-device CV analysis.",
        )
