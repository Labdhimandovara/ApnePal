import {
  BUNDLED_MUSIC_TRACKS,
  findMusicTrackById,
  findMusicTrackByMood,
} from "@/features/music/tracks";
import type { MusicTrackOption } from "@/types/timeline";

const STYLE_OCCASION_MUSIC_MAP: Record<string, Record<string, string>> = {
  "now-streaming": {
    default: "cinematic-instrumental",
  },
  "year-in-grid": {
    default: "nostalgic-indie",
  },
  "camera-rewind": {
    default: "upbeat-celebration",
  },
  "this-is-your-sign": {
    default: "cinematic-instrumental",
  },
  "life-in-slices": {
    default: "nostalgic-indie",
  },
  "lyric-story": {
    default: "nostalgic-childhood-piano",
  },
  "bw-to-color-grid": {
    default: "upbeat-celebration",
  },
  "life-in-365": {
    default: "summer-breeze-guitar",
  },
  "memory-orbit": {
    default: "cinematic-instrumental",
  },
  "summer-evening": {
    default: "summer-breeze-guitar",
  },
  "tunnel-2026": {
    default: "upbeat-celebration",
  },
  "date-calendar": {
    default: "nostalgic-childhood-piano",
  },
  "polaroid-flip": {
    default: "summer-breeze-guitar",
  },
  "sunlit-days": {
    default: "summer-breeze-guitar",
  },
  "flash-recap": {
    default: "upbeat-celebration",
  },
  "noir-editorial": {
    default: "noir-minimalist-piano",
  },
  "storybook-scrapbook": {
    default: "nostalgic-acoustic",
  },
  "rolling-stack": {
    default: "soft-lofi",
  },
  "nocturne-collage": {
    default: "mysterious-piano",
  },
  "beige-grid": {
    default: "calm-elegant",
  },
  "polaroid-dump": {
    default: "nostalgic-indie",
  },
  memoir: {
    default: "nostalgic-childhood-piano",
  },
  "counting-memories": {
    anniversary: "emotional-piano",
    birthday: "cheapskate-romantic",
    "family-memories": "nostalgic-childhood-piano",
    "graduation-farewell": "cinematic-instrumental",
    default: "emotional-piano",
  },
  "fast-film-roll": {
    travel: "nostalgic-indie",
    friendship: "summer-breeze-guitar",
    birthday: "upbeat-celebration",
    default: "retro-instrumental",
  },
  "a-letter-for-you": {
    friendship: "romantic-instrumental",
    "pre-wedding": "romantic-instrumental",
    anniversary: "emotional-piano",
    "family-memories": "cheapskate-romantic",
    default: "romantic-instrumental",
  },
  "breaking-news": {
    "graduation-farewell": "cinematic-instrumental",
    birthday: "upbeat-celebration",
    anniversary: "calm-elegant",
    default: "noir-minimalist-piano",
  },
  "heart-full-of-memories": {
    "family-memories": "cheapskate-romantic",
    anniversary: "romantic-instrumental",
    "pre-wedding": "romantic-instrumental",
    wedding: "emotional-piano",
    default: "romantic-instrumental",
  },
  "press-play": {
    travel: "nostalgic-indie",
    friendship: "retro-instrumental",
    anniversary: "nostalgic-acoustic",
    default: "retro-instrumental",
  },
  "beyond-the-frame": {
    wedding: "cinematic-instrumental",
    travel: "dreamy-ambient",
    tributes: "emotional-piano",
    default: "cinematic-instrumental",
  },
  "digital-camera": {
    lifestyle: "soft-lofi",
    travel: "nostalgic-indie",
    friendship: "soft-lofi",
    default: "soft-lofi",
  },
  "torn-memories": {
    "family-memories": "nostalgic-acoustic",
    tributes: "emotional-piano",
    default: "nostalgic-acoustic",
  },
  "memory-carousel": {
    wedding: "calm-elegant",
    anniversary: "dvorak-romantic",
    default: "calm-elegant",
  },
  "polaroid-memories": {
    birthday: "upbeat-celebration",
    friendship: "nostalgic-indie",
    default: "upbeat-celebration",
  },
  "birthday-collage-reveal": {
    birthday: "upbeat-celebration",
    anniversary: "calm-elegant",
    lifestyle: "soft-lofi",
    default: "upbeat-celebration",
  },
};

/**
 * Selects the most fitting melodic soundtrack based on BOTH the editing style
 * and the user's occasion, rather than locking one track per template.
 */
export function selectIntelligentMusic(params: {
  styleId?: string;
  occasionId?: string;
  moodHint?: string;
}): MusicTrackOption {
  const styleId = params.styleId ?? "";
  const occasionId = (params.occasionId ?? "custom").toLowerCase();

  const styleTable = STYLE_OCCASION_MUSIC_MAP[styleId];
  if (styleTable) {
    const trackId = styleTable[occasionId] ?? styleTable.default;
    const found = findMusicTrackById(trackId);
    if (found) return found;
  }

  if (occasionId === "family-memories") return findMusicTrackById("cheapskate-romantic") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "anniversary" || occasionId === "pre-wedding") {
    return findMusicTrackById("romantic-instrumental") ?? BUNDLED_MUSIC_TRACKS[0];
  }
  if (occasionId === "birthday") return findMusicTrackById("upbeat-celebration") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "festivals") return findMusicTrackById("gentle-indian") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "tributes") return findMusicTrackById("emotional-piano") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "graduation-farewell") return findMusicTrackById("cinematic-instrumental") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "travel" || occasionId === "friendship") {
    return findMusicTrackById("summer-breeze-guitar") ?? BUNDLED_MUSIC_TRACKS[0];
  }

  if (params.moodHint) {
    return findMusicTrackByMood(params.moodHint);
  }
  return BUNDLED_MUSIC_TRACKS[0];
}
