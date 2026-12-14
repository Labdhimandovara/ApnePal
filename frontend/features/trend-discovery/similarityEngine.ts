import type { CreativeStyle } from "@/types/trendDiscovery";

export interface SimilarityMatchResult {
  isDuplicate: boolean;
  similarityScore: number; // 0..1
  closestStyleId?: string;
  familyId?: string;
  reason?: string;
}

function jaccard<T>(a: T[], b: T[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? inter / union : 0;
}

/**
 * Compares two CreativeStyles structurally (layout, motion sequence, transitions,
 * scene timing, opening/closing structure). Intentionally ignores occasion,
 * title, and sample media so occasion-switched variants never duplicate a style.
 */
export function computeStyleSimilarity(
  a: CreativeStyle,
  b: CreativeStyle
): number {
  const layoutSim = jaccard(a.blueprint.layoutPatterns, b.blueprint.layoutPatterns);
  const motionSim = jaccard(
    a.blueprint.motionPrimitives,
    b.blueprint.motionPrimitives
  );
  const transSim = jaccard(
    a.blueprint.transitionSequence,
    b.blueprint.transitionSequence
  );

  const durA = a.blueprint.recommendedOutputDurationSec || 15;
  const durB = b.blueprint.recommendedOutputDurationSec || 15;
  const avgSceneA = durA / Math.max(1, a.blueprint.scenes.length);
  const avgSceneB = durB / Math.max(1, b.blueprint.scenes.length);
  const timingSim = 1 - Math.min(1, Math.abs(avgSceneA - avgSceneB) / 4);

  const openCloseSim =
    (a.blueprint.openingStructure === b.blueprint.openingStructure ? 0.5 : 0) +
    (a.blueprint.closingStructure === b.blueprint.closingStructure ? 0.5 : 0);

  const score =
    layoutSim * 0.3 +
    motionSim * 0.3 +
    transSim * 0.15 +
    timingSim * 0.15 +
    openCloseSim * 0.1;

  return Number(Math.max(0, Math.min(1, score)).toFixed(3));
}

export function findDuplicateOrFamilyMatches(
  candidate: CreativeStyle,
  existingStyles: CreativeStyle[],
  duplicateThreshold = 0.86
): SimilarityMatchResult {
  let bestScore = 0;
  let closest: CreativeStyle | undefined;

  for (const existing of existingStyles) {
    if (existing.id === candidate.id || existing.status === "archived") continue;
    const score = computeStyleSimilarity(candidate, existing);
    if (score > bestScore) {
      bestScore = score;
      closest = existing;
    }
  }

  if (closest && bestScore >= duplicateThreshold) {
    return {
      isDuplicate: true,
      similarityScore: bestScore,
      closestStyleId: closest.id,
      familyId: closest.familyId,
      reason: `Structurally very similar (${Math.round(bestScore * 100)}%) to "${closest.name}". Group in the same style family or differentiate its motion/layout.`,
    };
  }

  if (closest && bestScore >= 0.65) {
    return {
      isDuplicate: false,
      similarityScore: bestScore,
      closestStyleId: closest.id,
      familyId: closest.familyId,
      reason: `Shares style family traits with "${closest.name}" (${Math.round(bestScore * 100)}% similarity).`,
    };
  }

  return {
    isDuplicate: false,
    similarityScore: bestScore,
    closestStyleId: closest?.id,
    familyId: `family-${candidate.id}`,
  };
}
