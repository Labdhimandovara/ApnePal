"""Pydantic schemas for categories, adaptive templates, and health responses."""

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Health check response."""

    status: str = "ok"
    phase: str = "phase-1"
    privacy_mode: str = "on-device-only"
    media_uploads_enabled: bool = False


class Category(BaseModel):
    """Occasion category metadata."""

    id: str
    name: str
    tagline: str
    description: str
    accent_color: str
    featured: bool = True
    icon: str
    sample_occasions: list[str] = Field(default_factory=list)


class SceneDefinition(BaseModel):
    """Individual scene inside an adaptive template."""

    id: str
    title: str
    role: str
    duration_sec: float = Field(gt=0)
    transition: str
    animation: str
    text_overlay_hint: str = ""


class AnimationSettings(BaseModel):
    """Pacing and motion configuration for a template."""

    pacing: str
    motion_style: str
    ken_burns_intensity: str


class MusicMetadata(BaseModel):
    """Music mood and tempo metadata."""

    mood: str
    tempo_bpm: int = Field(gt=0)
    suggested_genre: str
    beat_sync_enabled: bool = True


class GuidedPhotoInstruction(BaseModel):
    """Guided photography or clip suggestion."""

    id: str
    prompt: str
    pose_tip: str
    lighting_tip: str
    optional: bool = False
    reference_image: str = ""


class AdaptiveBehaviour(BaseModel):
    """Rules describing how a template adapts to varying photo counts."""

    supports_fewer_photos: bool = True
    supports_more_photos: bool = True
    collage_fallback: bool = True
    face_aware_crop_default: bool = True
    min_scene_duration_sec: float = Field(gt=0)
    max_scene_duration_sec: float = Field(gt=0)


class Template(BaseModel):
    """Adaptive video template contract shared with the frontend."""

    id: str
    name: str
    occasion: str
    mood: str
    description: str
    preview_asset: str
    preview_video_url: str | None = None
    accent_color: str
    min_photos: int = Field(ge=1)
    recommended_photos: int = Field(ge=1)
    max_photos: int = Field(ge=1)
    suggested_duration_sec: int = Field(ge=5)
    aspect_ratio: str
    is_trending: bool = False
    scenes: list[SceneDefinition] = Field(default_factory=list)
    animation_settings: AnimationSettings
    music_metadata: MusicMetadata
    guided_photo_instructions: list[GuidedPhotoInstruction] = Field(default_factory=list)
    adaptive_behaviour: AdaptiveBehaviour
    reference_blueprint: dict | None = None
