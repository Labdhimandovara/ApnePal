import type {
  CreativePlan,
  DirectorOperationDTO,
  DirectorResponse,
  DirectorStatus,
  SanitizedProjectContext,
} from "@/types/director";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  FilterPreset,
  SpeedPreset,
  VideoProjectTimeline,
} from "@/types/timeline";
import type { TimelineOperation } from "@/features/timeline/operations";
import { findMusicTrackByMood } from "@/features/music/tracks";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://127.0.0.1:8000";

export async function fetchDirectorStatus(): Promise<DirectorStatus> {
  const res = await fetch(`${API_BASE_URL}/api/v1/director/status`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Status check failed (${res.status})`);
  return res.json() as Promise<DirectorStatus>;
}

export async function requestDirectorPlan(
  prompt: string,
  photoCount = 0,
  useGemini = false
): Promise<CreativePlan> {
  const res = await fetch(`${API_BASE_URL}/api/v1/director/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      photo_count: photoCount,
      use_gemini: useGemini,
    }),
  });
  if (!res.ok) {
    throw new Error(`Could not build creative plan (${res.status})`);
  }
  return res.json() as Promise<CreativePlan>;
}

export function buildSanitizedContext(
  timeline: VideoProjectTimeline,
  photoCount: number
): SanitizedProjectContext {
  // Never include personal filenames, blob URLs, or media data
  return {
    template_id: timeline.templateId,
    occasion: timeline.occasion,
    video_title: timeline.videoTitle,
    closing_text: "",
    mood: timeline.mood,
    duration_sec: timeline.totalDurationSec,
    aspect_ratio: timeline.aspectRatio,
    filter_preset: timeline.filterPreset ?? "natural",
    photo_count: photoCount,
    music_title: timeline.music.trackTitle,
    locked_layer_ids: timeline.scenes.filter((s) => s.locked).map((s) => s.id),
  };
}

export async function requestDirectorInterpret(
  instruction: string,
  timeline: VideoProjectTimeline,
  photoCount: number,
  useGemini = false
): Promise<DirectorResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/director/interpret`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instruction,
      project: buildSanitizedContext(timeline, photoCount),
      use_gemini: useGemini,
    }),
  });
  if (!res.ok) {
    throw new Error(`Could not interpret instruction (${res.status})`);
  }
  return res.json() as Promise<DirectorResponse>;
}

export function mapDirectorOpsToTimelineOps(
  dtoOps: DirectorOperationDTO[],
  timeline: VideoProjectTimeline,
  templates: Template[],
  mediaItems: LocalMediaItem[]
): TimelineOperation[] {
  const out: TimelineOperation[] = [];
  const mediaLayers = (timeline.compositionLayers ?? []).filter(
    (l) => l.kind === "media"
  );

  for (const dto of dtoOps) {
    const p = dto.params ?? {};
    switch (dto.type) {
      case "UNDO":
        out.push({ type: "UNDO" });
        break;
      case "REDO":
        out.push({ type: "REDO" });
        break;
      case "SET_OCCASION":
        if (typeof p.occasionId === "string") {
          out.push({
            type: "SET_OCCASION",
            occasionId: p.occasionId,
            preserveManualTitle: false,
          });
        }
        break;
      case "SET_STYLE": {
        const tpl = templates.find((t) => t.id === p.templateId);
        if (tpl) {
          out.push({ type: "SET_STYLE", template: tpl, mediaItems });
        }
        break;
      }
      case "SET_DURATION":
        if (typeof p.targetDurationSec === "number") {
          out.push({
            type: "SET_VIDEO_DURATION",
            targetDurationSec: p.targetDurationSec,
          });
        }
        break;
      case "SET_INTRO_SPEED":
        if (typeof p.multiplier === "number") {
          out.push({ type: "SET_INTRO_SPEED", multiplier: p.multiplier });
        }
        break;
      case "SET_ANIMATION_SPEED":
        if (typeof p.preset === "string") {
          out.push({
            type: "SET_GLOBAL_SPEED",
            preset: p.preset as SpeedPreset,
          });
        }
        break;
      case "SET_FILTER":
        if (typeof p.filterPreset === "string") {
          out.push({
            type: "SET_FILTER",
            filterPreset: p.filterPreset as FilterPreset,
            intensity:
              typeof p.intensity === "number" ? p.intensity : undefined,
          });
        }
        break;
      case "SET_LAYER_FILTER": {
        const idxRaw = typeof p.photoIndex === "number" ? p.photoIndex : 0;
        const idx = idxRaw < 0 ? Math.max(0, mediaLayers.length - 1) : idxRaw;
        const target = mediaLayers[idx];
        if (target && typeof p.filterPreset === "string") {
          out.push({
            type: "SET_LAYER_FILTER",
            layerId: target.id,
            filterPreset: p.filterPreset as FilterPreset,
          });
        }
        break;
      }
      case "SET_LAYER_TIMING": {
        const idxRaw = typeof p.photoIndex === "number" ? p.photoIndex : -1;
        const idx = idxRaw < 0 ? Math.max(0, mediaLayers.length - 1) : idxRaw;
        const target = mediaLayers[idx];
        if (target) {
          const ext = typeof p.extendSec === "number" ? p.extendSec : 1.5;
          out.push({
            type: "SET_LAYER_TIMING",
            layerId: target.id,
            startTimeSec: target.startTimeSec,
            endTimeSec: Math.min(30, target.endTimeSec + ext),
          });
        }
        break;
      }
      case "SET_MUSIC": {
        const track = findMusicTrackByMood(
          typeof p.mood === "string" ? p.mood : "Emotional"
        );
        out.push({
          type: "CHANGE_MUSIC",
          music: {
            trackId: track.id,
            trackTitle: track.title,
            sourceUrl: track.fileUrl,
            isCustomUpload: false,
            beatMarkersSec: track.beatMarkersSec,
          },
        });
        break;
      }
      case "SET_MUSIC_VOLUME":
        if (typeof p.volume === "number") {
          out.push({ type: "SET_MUSIC_VOLUME", volume: p.volume });
        }
        break;
      case "SET_BACKGROUND_COLOR":
        if (typeof p.color === "string") {
          out.push({ type: "SET_BACKGROUND_COLOR", color: p.color });
        }
        break;
      case "SET_TEXT_COLOR":
        if (typeof p.color === "string") {
          out.push({ type: "SET_TEXT_COLOR", color: p.color });
        }
        break;
      case "UPDATE_TEXT":
        if (typeof p.text === "string") {
          out.push({ type: "UPDATE_TEXT", text: p.text });
        }
        break;
      case "REMOVE_PHOTO":
        if (typeof p.index === "number") {
          out.push({ type: "REMOVE_PHOTO", index: p.index });
        }
        break;
      case "SET_SMART_CROP":
        out.push({
          type: "SET_SMART_CROP",
          enabled: typeof p.enabled === "boolean" ? p.enabled : true,
        });
        break;
      case "SET_COLOR_ENHANCEMENT":
        if (typeof p.mode === "string") {
          out.push({
            type: "SET_COLOR_ENHANCEMENT",
            mode: p.mode as "original" | "natural" | "warmer" | "preserve_monochrome",
          });
        }
        break;
      case "SYNC_TO_MUSIC":
        out.push({
          type: "SYNC_TO_MUSIC",
          enabled: typeof p.enabled === "boolean" ? p.enabled : true,
        });
        break;
      case "TRIM_VIDEO_CLIP":
        out.push({
          type: "TRIM_VIDEO_CLIP",
          trimStartSec: typeof p.trimStartSec === "number" ? p.trimStartSec : 2,
        });
        break;
      case "MUTE_CLIP_AUDIO":
        out.push({
          type: "MUTE_CLIP_AUDIO",
          muted: typeof p.muted === "boolean" ? p.muted : true,
        });
        break;
      default:
        break;
    }
  }

  return out;
}

/**
 * Local deterministic parser for face-safe & photo-framing voice instructions
 * in English and Hinglish (e.g., "Don't crop my face", "Show the complete photo",
 * "Move this photo slightly down", "Sabke faces dikhne chahiye").
 */
export function parsePhotoFramingVoiceCommand(
  instruction: string
): { op: TimelineOperation; reply: string } | null {
  const low = instruction.trim().toLowerCase();
  if (!low) return null;

  if (
    /don'?t crop|do not crop|sabke face|all faces|complete photo|full photo|poora photo|pura photo|face dikhne|faces dikhne|uncrop/.test(
      low
    )
  ) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", mode: "contain" },
      reply: "Showing the complete photo so every face stays visible.",
    };
  }
  if (/reset.*(photo|crop|fram)|auto.*(crop|fram|fit)/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", mode: "auto" },
      reply: "Reset photo framing to automatic face-safe mode.",
    };
  }
  if (/move.*down|slightly down|niche|neeche/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaY: -0.1 },
      reply: "Moved the photo slightly down.",
    };
  }
  if (/move.*up|slightly up|upar/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaY: 0.1 },
      reply: "Moved the photo slightly up.",
    };
  }
  if (/move.*left|baayen|left/.test(low) && /photo|face|image/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaX: 0.1 },
      reply: "Moved the photo slightly left.",
    };
  }
  if (/move.*right|daayen|right/.test(low) && /photo|face|image/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaX: -0.1 },
      reply: "Moved the photo slightly right.",
    };
  }
  if (/zoom out|thoda door/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaScale: -0.12 },
      reply: "Zoomed out slightly.",
    };
  }
  if (/zoom in|thoda paas/.test(low)) {
    return {
      op: { type: "ADJUST_PHOTO_FIT", deltaScale: 0.12 },
      reply: "Zoomed in slightly.",
    };
  }

  return null;
}
