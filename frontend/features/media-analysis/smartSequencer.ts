import type {
  MediaAnalysisResult,
  StorytellingPattern,
} from "@/types/mediaAnalysis";
import type { LocalMediaItem } from "@/types/template";

export interface StorySequenceResult {
  orderedIds: string[];
  openingMediaId?: string;
  highlightMediaId?: string;
  closingMediaId?: string;
  pattern: StorytellingPattern;
  usedChronologicalTimestamps: boolean;
}

export function inferStorytellingPattern(
  occasion: string,
  promptText = ""
): StorytellingPattern {
  const lower = `${occasion} ${promptText}`.toLowerCase();
  if (/childhood|growing|baby|kid|school|beti|beta/.test(lower)) {
    return "childhood-to-present";
  }
  if (/anniversary|shaadi|marriage|years/.test(lower)) {
    return "wedding-to-anniversary";
  }
  if (/friend|dost|yaar|trip/.test(lower)) {
    return "friendship-journey";
  }
  if (/travel|vacation|holiday/.test(lower)) {
    return "travel-diary";
  }
  if (/birthday|janamdin|bday/.test(lower)) {
    return "birthday-celebration";
  }
  if (/graduation|farewell|college/.test(lower)) {
    return "graduation-journey";
  }
  if (/wedding|pre-wedding|love|romantic/.test(lower)) {
    return "romantic-memories";
  }
  if (/family|parents|grandparents/.test(lower)) {
    return "family-memories";
  }
  return "favourite-moments";
}

/**
 * Sequences selected media into Opening -> Supporting Memories -> Emotional Highlight -> Closing.
 * Uses capture timestamps only when explicitly requested and distinct timestamps exist;
 * never invents ages, identities, or fake dates.
 */
export function sequenceStory(
  items: LocalMediaItem[],
  analyses: Record<string, MediaAnalysisResult>,
  options: {
    occasion: string;
    promptText?: string;
    chronologicalOrder?: boolean;
  }
): StorySequenceResult {
  const pattern = inferStorytellingPattern(
    options.occasion,
    options.promptText
  );

  if (items.length === 0) {
    return {
      orderedIds: [],
      pattern,
      usedChronologicalTimestamps: false,
    };
  }

  let working = [...items];
  let usedChronologicalTimestamps = false;

  if (options.chronologicalOrder) {
    const timestamps = working
      .map((i) => analyses[i.id]?.captureTimestampMs ?? i.file?.lastModified)
      .filter((t): t is number => typeof t === "number" && t > 0);
    const uniqueTimestamps = new Set(timestamps);
    if (uniqueTimestamps.size > 1) {
      working.sort((a, b) => {
        const ta = analyses[a.id]?.captureTimestampMs ?? a.file?.lastModified ?? 0;
        const tb = analyses[b.id]?.captureTimestampMs ?? b.file?.lastModified ?? 0;
        return ta - tb;
      });
      usedChronologicalTimestamps = true;
    }
  }

  // Identify strongest emotional/clear highlight (favourites first, then faces + sharpness)
  const sortedByImpact = [...working].sort((a, b) => {
    const aa = analyses[a.id];
    const bb = analyses[b.id];
    const impA =
      aa?.importance === "must_include"
        ? 400
        : aa?.importance === "favourite"
          ? 250
          : 0;
    const impB =
      bb?.importance === "must_include"
        ? 400
        : bb?.importance === "favourite"
          ? 250
          : 0;
    const scoreA =
      impA + (aa?.faceCount ? 40 : 0) + (aa?.sharpnessScore ?? 50);
    const scoreB =
      impB + (bb?.faceCount ? 40 : 0) + (bb?.sharpnessScore ?? 50);
    return scoreB - scoreA;
  });

  const openingMediaId = working[0]?.id;
  const highlightMediaId = sortedByImpact[0]?.id ?? working[0]?.id;
  const closingMediaId =
    working.length > 1 ? working[working.length - 1]?.id : working[0]?.id;

  // If not strictly chronological, alternate portrait/landscape orientations slightly
  // when adjacent photos are identical in mood to maintain visual variety,
  // while keeping user's first & last anchors intact.
  if (!usedChronologicalTimestamps && working.length >= 4) {
    const first = working[0];
    const last = working[working.length - 1];
    const middle = working.slice(1, -1);
    const reorderedMiddle: LocalMediaItem[] = [];
    const pool = [...middle];

    while (pool.length > 0) {
      const prevOrient =
        analyses[reorderedMiddle[reorderedMiddle.length - 1]?.id ?? first.id]
          ?.orientation;
      const diffIdx = pool.findIndex(
        (m) => analyses[m.id]?.orientation !== prevOrient
      );
      const pickIdx = diffIdx >= 0 ? diffIdx : 0;
      reorderedMiddle.push(pool.splice(pickIdx, 1)[0]);
    }
    working = [first, ...reorderedMiddle, last];
  }

  return {
    orderedIds: working.map((i) => i.id),
    openingMediaId,
    highlightMediaId,
    closingMediaId,
    pattern,
    usedChronologicalTimestamps,
  };
}
