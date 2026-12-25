export interface Category {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accent_color: string;
  featured: boolean;
  icon: string;
  sample_occasions: string[];
}

export interface SceneDefinition {
  id: string;
  title: string;
  role: string;
  duration_sec: number;
  transition: string;
  animation: string;
  text_overlay_hint: string;
}

export interface AnimationSettings {
  pacing: string;
  motion_style: string;
  ken_burns_intensity: string;
}

export interface MusicMetadata {
  mood: string;
  tempo_bpm: number;
  suggested_genre: string;
  beat_sync_enabled: boolean;
}

export interface GuidedPhotoInstruction {
  id: string;
  prompt: string;
  pose_tip: string;
  lighting_tip: string;
  optional: boolean;
  reference_image?: string;
  preferred_media?: "photo" | "video" | "either";
  suggested_clip_sec?: number;
}

export interface AdaptiveBehaviour {
  supports_fewer_photos: boolean;
  supports_more_photos: boolean;
  collage_fallback: boolean;
  face_aware_crop_default: boolean;
  min_scene_duration_sec: number;
  max_scene_duration_sec: number;
}

/** Architectural foundation for future "Recreate This Reel" reference analysis */
export interface ReferenceAnalysisBlueprint {
  source_type: "authorized_upload" | "permitted_link" | "original_studio";
  detected_bpm?: number;
  scene_boundaries_sec: number[];
  dominant_palette: string[];
  pacing_profile: "slow" | "moderate" | "energetic";
  transitions_detected: string[];
}

export interface Template {
  id: string;
  name: string;
  occasion: string;
  mood: string;
  description: string;
  preview_asset: string;
  preview_video_url?: string;
  accent_color: string;
  min_photos: number;
  recommended_photos: number;
  max_photos: number;
  suggested_duration_sec: number;
  aspect_ratio: string;
  is_trending: boolean;
  scenes: SceneDefinition[];
  animation_settings: AnimationSettings;
  music_metadata: MusicMetadata;
  guided_photo_instructions: GuidedPhotoInstruction[];
  adaptive_behaviour: AdaptiveBehaviour;
  reference_blueprint?: ReferenceAnalysisBlueprint;
}

export type CreationMethod = "template" | "describe" | "trending" | "reference";

export interface LocalMediaItem {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  mimeType: string;
  previewUrl: string;
  mediaType: "image" | "video";
  durationSec?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackRate?: number;
  thumbnailUrl?: string;
  muteOriginalAudio?: boolean;
  clipVolume?: number;
  importance?: "normal" | "favourite" | "must_include";
}
