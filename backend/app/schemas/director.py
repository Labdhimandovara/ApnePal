"""Strictly validated Pydantic schemas for the Phase 3 AI Director."""

from typing import Any, Literal
from pydantic import BaseModel, Field

ALLOWED_OP_TYPES = Literal[
    "SET_OCCASION",
    "SET_STYLE",
    "SET_DURATION",
    "SET_INTRO_SPEED",
    "SET_ANIMATION_SPEED",
    "SET_FILTER",
    "SET_FILTER_INTENSITY",
    "SET_LAYER_FILTER",
    "SET_LAYER_TIMING",
    "SET_LAYER_POSITION",
    "SET_MUSIC",
    "SET_MUSIC_VOLUME",
    "SET_BEAT_MARKERS",
    "SET_ASPECT_RATIO",
    "SET_BACKGROUND_COLOR",
    "UPDATE_TEXT",
    "SET_TEXT_COLOR",
    "SET_TYPOGRAPHY",
    "SET_MILESTONE",
    "SET_SHAPE",
    "SET_MAIN_PHOTO",
    "REORDER_PHOTOS",
    "REMOVE_PHOTO",
    "LOCK_LAYER",
    "UNLOCK_LAYER",
    "SET_SMART_CROP",
    "SET_COLOR_ENHANCEMENT",
    "SYNC_TO_MUSIC",
    "DEDUPLICATE_PHOTOS",
    "KEEP_ALL_PHOTOS",
    "ARRANGE_CHRONOLOGICAL",
    "TRIM_VIDEO_CLIP",
    "MUTE_CLIP_AUDIO",
    "UNDO",
    "REDO",
]


class CreativeIntent(BaseModel):
    """Structured interpretation of a user's natural-language video request."""

    occasion: str = "custom"
    recipient: str | None = None
    milestone_years: int | None = Field(default=None, ge=1, le=120)
    mood: str = "warm"
    duration_sec: int = Field(default=15, ge=5, le=30)
    language_detected: Literal["en", "hi", "hinglish"] = "en"
    clarification_needed: str | None = None


class GuidedShotSuggestion(BaseModel):
    """Personalized photography checklist item."""

    id: str
    prompt: str
    pose_tip: str
    lighting_tip: str
    optional: bool = False


class CreativePlan(BaseModel):
    """Complete creative recommendation returned by /api/v1/director/plan."""

    intent: CreativeIntent
    recommended_template_id: str
    recommended_template_name: str
    alternative_template_ids: list[str] = Field(default_factory=list)
    summary_text: str
    storytelling_structure: list[str] = Field(default_factory=list)
    suggested_music_mood: str
    suggested_filter: str
    suggested_opening_message: str
    suggested_closing_message: str
    recommended_photo_count: int = Field(default=8, ge=1, le=48)
    photography_checklist: list[GuidedShotSuggestion] = Field(default_factory=list)
    source: Literal["local", "gemini"] = "local"


class SanitizedProjectContext(BaseModel):
    """Minimal sanitized metadata sent to the AI Director (zero personal media)."""

    template_id: str
    occasion: str
    video_title: str = Field(default="", max_length=160)
    closing_text: str = Field(default="", max_length=160)
    mood: str = "emotional"
    duration_sec: float = Field(default=15.0, ge=5, le=30)
    aspect_ratio: str = "9:16"
    filter_preset: str = "natural"
    photo_count: int = Field(default=0, ge=0, le=48)
    music_title: str = ""
    locked_layer_ids: list[str] = Field(default_factory=list)


class PlanRequest(BaseModel):
    """Request body for POST /api/v1/director/plan."""

    prompt: str = Field(..., min_length=2, max_length=600)
    photo_count: int = Field(default=0, ge=0, le=48)
    use_gemini: bool = False


class EditInstruction(BaseModel):
    """Request body for POST /api/v1/director/interpret."""

    instruction: str = Field(..., min_length=2, max_length=600)
    project: SanitizedProjectContext
    use_gemini: bool = False


class DirectorOperation(BaseModel):
    """Validated, allowlisted operation produced by the AI Director."""

    type: ALLOWED_OP_TYPES
    params: dict[str, Any] = Field(default_factory=dict)


class DirectorResponse(BaseModel):
    """Structured response returned by /api/v1/director/interpret."""

    understood: bool = True
    interpretation: str
    operations: list[DirectorOperation] = Field(default_factory=list)
    change_summary: list[str] = Field(default_factory=list)
    clarification: str | None = None
    unsupported_reason: str | None = None
    source: Literal["local", "gemini"] = "local"


class DirectorStatusResponse(BaseModel):
    """Public status of optional Gemini AI functionality (never exposes secrets)."""

    local_engine_available: bool = True
    gemini_enabled: bool = False
    gemini_configured: bool = False
    gemini_model: str = ""
    privacy_notice: str = (
        "Personal photos, clips, and audio never leave your device. "
        "When Gemini is enabled, only typed instructions and sanitized metadata are sent."
    )


class ReferenceUnderstandRequest(BaseModel):
    """Consent-gated multimodal reference analysis request (zero user photos)."""

    consent_granted: bool = False
    keyframes_base64: list[str] = Field(default_factory=list, max_length=10)
    keyframe_timestamps_sec: list[float] = Field(default_factory=list, max_length=10)
    user_prompt: str = Field(default="", max_length=400)


class ReferenceSceneHint(BaseModel):
    """Structured semantic hint for a single reference scene."""

    start_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    end_ratio: float = Field(default=1.0, ge=0.0, le=1.0)
    layout_type: str = Field(default="fullscreen")
    slot_count: int = Field(default=1, ge=1, le=20)
    motion_type: str = Field(default="gentle-zoom")
    transition_type: str = Field(default="cross-dissolve")
    has_video_motion: bool = False
    visual_description: str = Field(default="", max_length=240)
    zoom_pan_behavior: str = Field(default="", max_length=120)
    overlapping_elements: list[str] = Field(default_factory=list)
    editing_pace: Literal["slow", "medium", "fast", "rapid"] = "medium"


class ReferenceTypographyHint(BaseModel):
    """Structured semantic hint for extracted reference typography."""

    text_summary: str = Field(default="", max_length=120)
    region: str = Field(default="center")
    alignment: str = Field(default="center")
    style: str = Field(default="sans")
    animation: str = Field(default="fade-in")


class ReferenceUnderstandResponse(BaseModel):
    """Structured semantic understanding of reference keyframes."""

    used_gemini: bool = False
    detected_objects: list[str] = Field(default_factory=list)
    layout_hint: str = "fullscreen"
    creative_notes: str = ""
    unsupported_effects: list[str] = Field(default_factory=list)
    camera_movement: str = "static"
    editing_pace: Literal["slow", "medium", "fast", "rapid"] = "medium"
    color_palette: list[str] = Field(default_factory=list)
    visual_treatment: str = Field(default="", max_length=160)
    storytelling_structure: list[str] = Field(default_factory=list)
    keyframes_analyzed: int = Field(default=0, ge=0, le=10)
    scene_hints: list[ReferenceSceneHint] = Field(default_factory=list)
    typography_hints: list[ReferenceTypographyHint] = Field(default_factory=list)
