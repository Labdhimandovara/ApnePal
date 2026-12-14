export interface CreativeIntent {
  occasion: string;
  recipient?: string | null;
  milestone_years?: number | null;
  mood: string;
  duration_sec: number;
  language_detected: "en" | "hi" | "hinglish";
  clarification_needed?: string | null;
}

export interface CreativePlan {
  intent: CreativeIntent;
  recommended_template_id: string;
  recommended_template_name: string;
  alternative_template_ids: string[];
  summary_text: string;
  storytelling_structure: string[];
  suggested_music_mood: string;
  suggested_filter: string;
  suggested_opening_message: string;
  suggested_closing_message: string;
  recommended_photo_count: number;
  photography_checklist: {
    id: string;
    prompt: string;
    pose_tip: string;
    lighting_tip: string;
    optional: boolean;
  }[];
  source: "local" | "gemini";
}

export interface SanitizedProjectContext {
  template_id: string;
  occasion: string;
  video_title: string;
  closing_text: string;
  mood: string;
  duration_sec: number;
  aspect_ratio: string;
  filter_preset: string;
  photo_count: number;
  music_title: string;
  locked_layer_ids: string[];
}

export interface DirectorOperationDTO {
  type: string;
  params: Record<string, unknown>;
}

export interface DirectorResponse {
  understood: boolean;
  interpretation: string;
  operations: DirectorOperationDTO[];
  change_summary: string[];
  clarification?: string | null;
  unsupported_reason?: string | null;
  source: "local" | "gemini";
}

export interface DirectorStatus {
  local_engine_available: boolean;
  gemini_enabled: boolean;
  gemini_configured: boolean;
  gemini_model: string;
  privacy_notice: string;
}

export interface ConversationTurn {
  id: string;
  role: "user" | "director";
  text: string;
  changes?: string[];
  source?: "local" | "gemini";
}

/** Unified ProjectState contract shared across all creation pathways */
export interface ProjectState {
  projectId: string;
  creationMethod: "template" | "describe" | "trending";
  selectedOccasion: string;
  recipientName: string;
  milestoneNumber?: number;
  selectedTemplateId: string;
  mood: string;
  durationSec: number;
  aspectRatio: string;
  openingMessage: string;
  closingMessage: string;
  mediaIds: string[];
  userEditedFields: string[];
  lockedLayerIds: string[];
  conversationHistory: ConversationTurn[];
}
