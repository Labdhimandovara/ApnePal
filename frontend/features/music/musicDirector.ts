import {
  BUNDLED_MUSIC_TRACKS,
  findMusicTrackById,
  findMusicTrackByMood,
} from "@/features/music/tracks";
import type { MusicTrackOption } from "@/types/timeline";

const STYLE_OCCASION_MUSIC_MAP: Record<string, Record<string, string>> = {
  "counting-memories": {
    anniversary: "emotional-piano",
    birthday: "family-warmth",
    "family-memories": "family-warmth",
    "graduation-farewell": "cinematic-instrumental",
    default: "emotional-piano",
  },
  "fast-film-roll": {
    travel: "nostalgic-indie",
    friendship: "nostalgic-indie",
    birthday: "upbeat-celebration",
    default: "retro-instrumental",
  },
  "a-letter-for-you": {
    friendship: "romantic-instrumental",
    "pre-wedding": "romantic-instrumental",
    anniversary: "emotional-piano",
    "family-memories": "family-warmth",
    default: "dreamy-ambient",
  },
  "breaking-news": {
    "graduation-farewell": "cinematic-instrumental",
    birthday: "upbeat-celebration",
    anniversary: "elegant-jazz",
    default: "elegant-jazz",
  },
  "heart-full-of-memories": {
    "family-memories": "family-warmth",
    anniversary: "romantic-instrumental",
    "pre-wedding": "romantic-instrumental",
    wedding: "emotional-piano",
    default: "family-warmth",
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
    anniversary: "elegant-jazz",
    default: "calm-elegant",
  },
  "polaroid-memories": {
    birthday: "upbeat-celebration",
    friendship: "nostalgic-indie",
    default: "upbeat-celebration",
  },
  "birthday-collage-reveal": {
    birthday: "upbeat-celebration",
    anniversary: "elegant-jazz",
    lifestyle: "soft-lofi",
    default: "elegant-jazz",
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

  if (occasionId === "travel") return findMusicTrackById("nostalgic-indie") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "family-memories") return findMusicTrackById("family-warmth") ?? BUNDLED_MUSIC_TRACKS[0];
  if (occasionId === "anniversary" || occasionId === "pre-wedding") {
    return findMusicTrackById("romantic-instrumental") ?? BUNDLED_MUSIC_TRACKS[0];
  }
  if (occasionId === "birthday" || occasionId === "festivals") {
    return findMusicTrackById("upbeat-celebration") ?? BUNDLED_MUSIC_TRACKS[0];
  }
  if (params.moodHint) {
    return findMusicTrackByMood(params.moodHint);
  }
  return BUNDLED_MUSIC_TRACKS[0];
}
