import type {
  CuratedTrendCandidate,
  TrendSourceProvider,
} from "@/types/trendDiscovery";

/**
 * Curated developer-maintained creative references.
 * Uses honest "Curated" / "Newly Added" signals—never fabricates social metrics.
 */
export const CuratedTrendSourceProvider: TrendSourceProvider = {
  id: "curated-editorial-v1",
  name: "Apne Pal Curated References",
  sourceType: "curated_reference",
  requiresAuth: false,
  async fetchCandidates(): Promise<CuratedTrendCandidate[]> {
    return [
      {
        id: "curated-strip-travel",
        title: "Horizon Strip Diary",
        description:
          "Expanding horizontal photo strips paired with smooth parallax travel pacing.",
        sourceType: "curated_reference",
        observedDate: "2026-12-10",
        occasions: ["lifestyle", "friendship", "family-memories", "custom"],
        mood: "cinematic",
        openingMotion: "horizontal-strip-expand",
        middleMotion: "smooth-parallax",
        highlightMotion: "soft-focus-reveal",
        endingMotion: "slow-zoom-out",
        layoutPattern: "framed",
        durationSec: 15,
        isDarkCinematic: true,
        hasVerifiedPopularitySignal: false,
        usageNotes: "Curated editorial travel & family highlight style.",
      },
      {
        id: "curated-paper-story",
        title: "Unfolding Keepsake",
        description:
          "Gentle paper-unfolding entrances and stacked memory frames for heartfelt tributes.",
        sourceType: "curated_reference",
        observedDate: "2026-12-12",
        occasions: ["anniversary", "tributes", "wedding", "birthday"],
        mood: "emotional",
        openingMotion: "paper-unfold",
        middleMotion: "photo-stack",
        highlightMotion: "floating",
        endingMotion: "gentle-spring",
        layoutPattern: "polaroid",
        durationSec: 20,
        isVintage: true,
        hasVerifiedPopularitySignal: false,
        usageNotes: "Curated warm stationery-inspired storytelling style.",
      },
    ];
  },
};

/**
 * Architectural adapter boundary for future authorized platform APIs.
 * Kept disabled by default until official API credentials, terms, and quotas
 * are explicitly verified and configured.
 */
export const FUTURE_OFFICIAL_TREND_ADAPTERS: Array<{
  id: string;
  platform: string;
  status: "planned_requires_official_api";
  requirements: string;
}> = [
  {
    id: "youtube-official-data-api",
    platform: "YouTube Data API v3",
    status: "planned_requires_official_api",
    requirements:
      "Requires OAuth/API key, explicit quota compliance, and authorized public metadata only.",
  },
  {
    id: "pinterest-official-api",
    platform: "Pinterest API v5",
    status: "planned_requires_official_api",
    requirements:
      "Requires approved Pinterest developer app, user OAuth, and permitted board/pin metadata.",
  },
];
