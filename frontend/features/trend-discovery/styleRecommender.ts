import type { DynamicStyleRegistry } from "@/features/trend-discovery/dynamicStyleRegistry";
import type { MoodOption } from "@/types/timeline";
import type { CreativeStyle } from "@/types/trendDiscovery";

export interface StyleRecommendationRequest {
  prompt?: string;
  occasion?: string;
  mood?: MoodOption | string;
  mediaCount?: number;
  durationSec?: number;
  excludeIds?: string[];
  limit?: number;
}

/**
 * Recommends up to 3 published styles from DynamicStyleRegistry.
 * Prioritizes occasion & emotional suitability over raw popularity so an
 * energetic trend never overrides an emotional tribute or anniversary.
 */
export function recommendDynamicStyles(
  registry: DynamicStyleRegistry,
  req: StyleRecommendationRequest
): CreativeStyle[] {
  const published = registry.getPublished();
  const exclude = new Set(req.excludeIds ?? []);
  const lowerPrompt = (req.prompt ?? "").toLowerCase();
  const lowerMood = (req.mood ?? "").toLowerCase();
  const lowerOccasion = (req.occasion ?? "").toLowerCase();
  const limit = Math.min(3, Math.max(1, req.limit ?? 3));

  const wantsEmotional =
    /emotional|heartfelt|bhavuk|soft|gentle|romantic|anniversary|tribute/.test(
      `${lowerPrompt} ${lowerMood} ${lowerOccasion}`
    );
  const wantsVintage =
    /vintage|retro|camera|film|purani|nostalgic/.test(
      `${lowerPrompt} ${lowerMood}`
    );
  const wantsModern =
    /modern|aesthetic|trending|naya|creative|instagram|cinematic/.test(
      `${lowerPrompt} ${lowerMood}`
    );

  const scored = published
    .filter((s) => !exclude.has(s.id))
    .map((style) => {
      let score = 10;

      if (lowerOccasion && style.compatibleOccasions.includes(lowerOccasion)) {
        score += 22;
      }

      if (lowerMood && style.mood.toLowerCase() === lowerMood) {
        score += 24;
      }

      if (wantsEmotional) {
        if (
          style.emotionalTraits.includes("emotional") ||
          style.emotionalTraits.includes("romantic") ||
          style.emotionalTraits.includes("nostalgic")
        ) {
          score += 25;
        }
        if (style.mood === "energetic" || style.mood === "fun") {
          score -= 18;
        }
      }

      if (wantsVintage) {
        if (
          style.visualAesthetics.includes("vintage") ||
          style.visualAesthetics.includes("retro-digital") ||
          style.compositionPatterns.includes("film-strip")
        ) {
          score += 26;
        }
      }

      if (wantsModern) {
        if (
          style.visualAesthetics.includes("cinematic") ||
          style.visualAesthetics.includes("editorial") ||
          style.sourceKind === "compiled_composition"
        ) {
          score += 18;
        }
      }

      if (typeof req.mediaCount === "number" && req.mediaCount > 0) {
        const diff = Math.abs(
          req.mediaCount - style.capabilities.recommendedMediaCount
        );
        score += Math.max(0, 12 - diff);
      }

      if (typeof req.durationSec === "number") {
        const durDiff = Math.abs(
          req.durationSec - style.blueprint.recommendedOutputDurationSec
        );
        score += Math.max(0, 10 - durDiff * 0.6);
      }

      // Verified trend evidence gives a modest boost only when compatible
      if (style.trendEvidence?.hasVerifiedPopularitySignal) {
        score += 8 * style.trendEvidence.popularityScore;
      }

      return { style, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((item) => item.style);
}
