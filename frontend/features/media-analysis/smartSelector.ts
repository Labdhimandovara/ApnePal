import { groupSimilarPhotos } from "@/features/media-analysis/imageMetrics";
import type {
  DuplicateGroup,
  MediaAnalysisResult,
} from "@/types/mediaAnalysis";
import type { LocalMediaItem, Template } from "@/types/template";

export interface SmartSelectionRecommendation {
  selectedIds: string[];
  proposedExcludedIds: string[];
  duplicateGroups: DuplicateGroup[];
  recommendedDurationSec: number;
  recommendCollage: boolean;
  reason?: string;
}

/**
 * Selects and adapts 1..100 photos/clips cleanly while respecting user favourites,
 * must-include locks, duplicate groups, and template duration limits.
 * Never silently discards photos without listing them in `proposedExcludedIds`.
 */
export function selectSmartPhotos(
  items: LocalMediaItem[],
  analyses: Record<string, MediaAnalysisResult>,
  targetDurationSec: number,
  template: Template,
  options?: { removeDuplicates?: boolean }
): SmartSelectionRecommendation {
  const itemAnalyses = items
    .map((item) => analyses[item.id])
    .filter((a): a is MediaAnalysisResult => Boolean(a));

  const duplicateGroups = groupSimilarPhotos(itemAnalyses);
  const duplicateDropIds = new Set<string>();

  if (options?.removeDuplicates) {
    for (const grp of duplicateGroups) {
      for (const id of grp.memberIds) {
        const a = analyses[id];
        if (
          id !== grp.representativeId &&
          a?.importance !== "must_include" &&
          a?.importance !== "favourite"
        ) {
          duplicateDropIds.add(id);
        }
      }
    }
  }

  const candidates = items.filter((i) => !duplicateDropIds.has(i.id));
  const minReadableSec = 0.75;
  const maxReadableAtTarget = Math.max(
    1,
    Math.floor(targetDurationSec / minReadableSec)
  );

  // If all candidates fit comfortably, keep all of them
  if (candidates.length <= maxReadableAtTarget) {
    return {
      selectedIds: candidates.map((c) => c.id),
      proposedExcludedIds: Array.from(duplicateDropIds),
      duplicateGroups,
      recommendedDurationSec: targetDurationSec,
      recommendCollage:
        candidates.length > Math.max(8, template.recommended_photos),
    };
  }

  // Otherwise, check if extending duration up to 30s or collage mode can fit all
  const maxAt30s = Math.floor(30 / minReadableSec);
  const canFitWithCollage = candidates.length <= 100;

  if (candidates.length <= maxAt30s) {
    const suggestedDur = Math.min(
      30,
      Math.max(targetDurationSec, Math.ceil(candidates.length * 0.9))
    );
    return {
      selectedIds: candidates.map((c) => c.id),
      proposedExcludedIds: Array.from(duplicateDropIds),
      duplicateGroups,
      recommendedDurationSec: suggestedDur,
      recommendCollage: true,
      reason: `Using a collage pace or ${suggestedDur}s duration lets all ${candidates.length} memories appear comfortably.`,
    };
  }

  // For very large collections (>40 items) in a 30s reel, score and recommend a subset
  // while keeping all must_include and favourite items.
  const scored = [...candidates].sort((a, b) => {
    const aa = analyses[a.id];
    const bb = analyses[b.id];
    const impA =
      aa?.importance === "must_include"
        ? 1000
        : aa?.importance === "favourite"
          ? 500
          : 0;
    const impB =
      bb?.importance === "must_include"
        ? 1000
        : bb?.importance === "favourite"
          ? 500
          : 0;
    const scoreA =
      impA +
      (aa?.sharpnessScore ?? 50) +
      (aa?.faceCount ? 25 : 0) +
      (aa?.exposureStatus === "normal" ? 15 : 0);
    const scoreB =
      impB +
      (bb?.sharpnessScore ?? 50) +
      (bb?.faceCount ? 25 : 0) +
      (bb?.exposureStatus === "normal" ? 15 : 0);
    return scoreB - scoreA;
  });

  const keepLimit = Math.max(maxAt30s, 36);
  const keptSet = new Set(scored.slice(0, keepLimit).map((i) => i.id));
  const selectedIds = candidates
    .filter((c) => keptSet.has(c.id))
    .map((c) => c.id);
  const proposedExcludedIds = [
    ...Array.from(duplicateDropIds),
    ...candidates.filter((c) => !keptSet.has(c.id)).map((c) => c.id),
  ];

  return {
    selectedIds,
    proposedExcludedIds,
    duplicateGroups,
    recommendedDurationSec: 30,
    recommendCollage: canFitWithCollage,
    reason: `Selected the ${selectedIds.length} clearest moments for a 30s film; you can still keep all ${items.length} in collage mode.`,
  };
}
