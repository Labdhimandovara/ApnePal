import { evaluateStyleQuality } from "@/features/trend-discovery/qualityEvaluator";
import { findDuplicateOrFamilyMatches } from "@/features/trend-discovery/similarityEngine";
import { classifyBlueprintTaxonomy } from "@/features/trend-discovery/taxonomy";
import type {
  CreativeStyleBlueprint,
  ReferenceLayoutPattern,
} from "@/types/referenceBlueprint";
import type { Template } from "@/types/template";
import type { MoodOption, PhotoAnimationType } from "@/types/timeline";
import type {
  CreativeStyle,
  CuratedTrendCandidate,
  StylePublishingStatus,
  TrendEvidence,
} from "@/types/trendDiscovery";

const DEV_REGISTRY_STORAGE_KEY = "apne_pal_dev_dynamic_styles_v1";

export function templateToCreativeStyle(tpl: Template): CreativeStyle {
  const moodLower = tpl.mood.toLowerCase();
  const mood: MoodOption =
    moodLower.includes("energetic") || moodLower.includes("beat")
      ? "energetic"
      : moodLower.includes("nostalgic") || moodLower.includes("vintage")
        ? "nostalgic"
        : moodLower.includes("fun") || moodLower.includes("playful")
          ? "fun"
          : moodLower.includes("cinematic")
            ? "cinematic"
            : moodLower.includes("elegant")
              ? "elegant"
              : "emotional";

  const layoutPattern: ReferenceLayoutPattern =
    tpl.id === "polaroid-memories" || tpl.id === "torn-memories"
      ? "polaroid"
      : tpl.id === "fast-film-roll"
        ? "film-strip"
        : tpl.id === "heart-full-of-memories"
          ? "circular-heart"
          : tpl.id === "breaking-news"
            ? "editorial"
            : tpl.id === "editorial-collage"
              ? "collage"
              : "fullscreen";

  const primaryMotion: PhotoAnimationType =
    tpl.id === "beyond-the-frame"
      ? "horizontal-strip-expand"
      : tpl.id === "a-letter-for-you"
        ? "paper-unfold"
        : tpl.id === "heart-full-of-memories"
          ? "photo-gather"
          : tpl.id === "polaroid-memories"
            ? "photo-stack"
            : tpl.id === "memory-carousel"
              ? "sliding-panel"
              : "ken-burns";

  const blueprint: CreativeStyleBlueprint = {
    blueprintId: `bp-flagship-${tpl.id}`,
    sourceType: "local_video",
    referenceDurationSec: tpl.suggested_duration_sec,
    recommendedOutputDurationSec: tpl.suggested_duration_sec,
    aspectRatio: (tpl.aspect_ratio as "9:16" | "16:9" | "1:1" | "4:5") || "9:16",
    visualMood: mood,
    stylePalette: {
      dominantColors: [tpl.accent_color, "#FAF6EF", "#692D50"],
      backgroundColor: "#FAF6EF",
      textColor: "#302536",
      temperature: "warm",
      brightness: 62,
      contrast: 58,
      saturation: 54,
      isMonochrome: false,
      isPastel: tpl.id === "a-letter-for-you",
      isVintage:
        tpl.id === "press-play" ||
        tpl.id === "fast-film-roll" ||
        tpl.id === "digital-camera",
      isDarkCinematic:
        tpl.id === "beyond-the-frame" || tpl.id === "birthday-collage-reveal",
    },
    scenes: [
      {
        id: `${tpl.id}-open`,
        startTimeSec: 0,
        endTimeSec: 3,
        durationSec: 3,
        transitionIn: "fade-in",
        transitionConfidence: 0.9,
        motionType: primaryMotion,
        motionIntensity: 1.0,
        layoutPattern,
        dominantColors: [tpl.accent_color],
        isOpening: true,
      },
      {
        id: `${tpl.id}-mid`,
        startTimeSec: 3,
        endTimeSec: Math.max(4, tpl.suggested_duration_sec - 3),
        durationSec: Math.max(1, tpl.suggested_duration_sec - 6),
        transitionIn: "cross-dissolve",
        transitionConfidence: 0.9,
        motionType: primaryMotion,
        motionIntensity: 1.0,
        layoutPattern,
        dominantColors: [tpl.accent_color],
      },
      {
        id: `${tpl.id}-close`,
        startTimeSec: Math.max(4, tpl.suggested_duration_sec - 3),
        endTimeSec: tpl.suggested_duration_sec,
        durationSec: 3,
        transitionIn: "fade-out",
        transitionConfidence: 0.9,
        motionType: "slow-zoom-out",
        motionIntensity: 0.9,
        layoutPattern,
        dominantColors: [tpl.accent_color],
        isClosing: true,
      },
    ],
    layoutPatterns: [layoutPattern],
    motionPrimitives: [primaryMotion, "slow-zoom-out"],
    transitionSequence: ["fade", "cross-dissolve", "fade"],
    beatMarkersSec: [],
    suggestedBpm: tpl.music_metadata.tempo_bpm,
    typography: {
      hasOpeningTitle: true,
      hasClosingMessage: true,
      position: "bottom",
      fontCategory: "serif",
      textColor: "#302536",
      entranceTimingSec: 0.35,
    },
    openingStructure: `${tpl.name} opening`,
    closingStructure: "Personalized closing wish",
    recommendedMediaCount: tpl.recommended_photos,
    compatibleMediaTypes: ["image", "video"],
    confidenceScores: {
      sceneDetection: 1,
      transitionClassification: 1,
      motionAnalysis: 1,
      layoutAnalysis: 1,
      overall: 1,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    summaryText: tpl.description,
  };

  const taxonomy = classifyBlueprintTaxonomy(blueprint);

  return {
    id: tpl.id,
    name: tpl.name,
    familyId: `family-${tpl.id}`,
    sourceKind: "flagship",
    collectionId: taxonomy.collectionId,
    badgeLabel: tpl.is_trending ? "Trending" : "Curated",
    status: "published",
    version: 1,
    versions: [
      {
        version: 1,
        createdAt: "2026-12-01T00:00:00Z",
        blueprint,
        changeNote: "Flagship style",
      },
    ],
    blueprint,
    capabilities: {
      supportedAspectRatios: ["9:16", "16:9", "1:1", "4:5"],
      supportedMediaTypes: ["image", "video"],
      minMediaCount: tpl.min_photos,
      recommendedMediaCount: tpl.recommended_photos,
      maxMediaCount: tpl.max_photos,
      minDurationSec: 5,
      maxDurationSec: 30,
      supportsCollageFallback: tpl.adaptive_behaviour.collage_fallback,
      supportsBeatSync: tpl.music_metadata.beat_sync_enabled,
    },
    compatibleOccasions: [
      tpl.occasion,
      "birthday",
      "anniversary",
      "wedding",
      "pre-wedding",
      "friendship",
      "family-memories",
      "graduation-farewell",
      "festivals",
      "tributes",
      "lifestyle",
      "travel",
      "custom",
    ],
    mood,
    visualAesthetics: taxonomy.visualAesthetics,
    compositionPatterns: taxonomy.compositionPatterns,
    motionPatterns: taxonomy.motionPatterns,
    emotionalTraits: taxonomy.emotionalTraits,
    previewAssetUrl: tpl.preview_asset,
    previewVideoUrl: tpl.preview_video_url,
    accentColor: tpl.accent_color,
  };
}

/**
 * Generates a valid, schema-checked CreativeStyle by combining compatible
 * reusable motion primitives without requiring custom rendering code.
 */
export function composeAutomaticStyle(
  candidate: CuratedTrendCandidate,
  initialStatus: StylePublishingStatus = "draft"
): CreativeStyle {
  const dur = Math.max(5, Math.min(30, candidate.durationSec));
  const openDur = Number(Math.min(3.5, dur * 0.2).toFixed(2));
  const closeDur = Number(Math.min(3.5, dur * 0.2).toFixed(2));
  const midTotal = Math.max(2, dur - openDur - closeDur);
  const mid1Dur = Number((midTotal * 0.55).toFixed(2));
  const mid2Dur = Number((midTotal - mid1Dur).toFixed(2));

  const blueprint: CreativeStyleBlueprint = {
    blueprintId: `bp-${candidate.id}`,
    sourceType: "local_video",
    referenceDurationSec: dur,
    recommendedOutputDurationSec: dur,
    aspectRatio: "9:16",
    visualMood: candidate.mood,
    stylePalette: {
      dominantColors: candidate.isDarkCinematic
        ? ["#1B1420", "#FAF6EF", "#692D50"]
        : ["#FAF6EF", "#EBC6D4", "#692D50"],
      backgroundColor: candidate.isDarkCinematic ? "#1B1420" : "#FAF6EF",
      textColor: candidate.isDarkCinematic ? "#FAF6EF" : "#302536",
      temperature: candidate.isVintage ? "warm" : "neutral",
      brightness: candidate.isDarkCinematic ? 38 : 66,
      contrast: 58,
      saturation: candidate.isPastel ? 42 : 56,
      isMonochrome: false,
      isPastel: Boolean(candidate.isPastel),
      isVintage: Boolean(candidate.isVintage),
      isDarkCinematic: Boolean(candidate.isDarkCinematic),
    },
    scenes: [
      {
        id: `${candidate.id}-open`,
        startTimeSec: 0,
        endTimeSec: openDur,
        durationSec: openDur,
        transitionIn: "fade-in",
        transitionConfidence: 0.85,
        motionType: candidate.openingMotion,
        motionIntensity: 1.05,
        layoutPattern: candidate.layoutPattern,
        dominantColors: ["#FAF6EF", "#692D50"],
        isOpening: true,
      },
      {
        id: `${candidate.id}-mid-1`,
        startTimeSec: openDur,
        endTimeSec: Number((openDur + mid1Dur).toFixed(2)),
        durationSec: mid1Dur,
        transitionIn: "cross-dissolve",
        transitionConfidence: 0.85,
        motionType: candidate.middleMotion,
        motionIntensity: 1.0,
        layoutPattern: candidate.layoutPattern,
        dominantColors: ["#FAF6EF", "#692D50"],
      },
      {
        id: `${candidate.id}-mid-2`,
        startTimeSec: Number((openDur + mid1Dur).toFixed(2)),
        endTimeSec: Number((openDur + mid1Dur + mid2Dur).toFixed(2)),
        durationSec: mid2Dur,
        transitionIn: "cross-dissolve",
        transitionConfidence: 0.85,
        motionType: candidate.highlightMotion,
        motionIntensity: 0.95,
        layoutPattern: "fullscreen",
        dominantColors: ["#FAF6EF", "#692D50"],
      },
      {
        id: `${candidate.id}-close`,
        startTimeSec: Number((openDur + mid1Dur + mid2Dur).toFixed(2)),
        endTimeSec: dur,
        durationSec: closeDur,
        transitionIn: "fade-out",
        transitionConfidence: 0.85,
        motionType: candidate.endingMotion,
        motionIntensity: 0.9,
        layoutPattern: candidate.layoutPattern,
        dominantColors: ["#FAF6EF", "#692D50"],
        isClosing: true,
      },
    ],
    layoutPatterns: [candidate.layoutPattern],
    motionPrimitives: Array.from(
      new Set([
        candidate.openingMotion,
        candidate.middleMotion,
        candidate.highlightMotion,
        candidate.endingMotion,
      ])
    ),
    transitionSequence: ["fade", "cross-dissolve", "cross-dissolve", "fade"],
    beatMarkersSec: [],
    suggestedBpm: candidate.mood === "energetic" ? 118 : 88,
    typography: {
      hasOpeningTitle: true,
      hasClosingMessage: true,
      position: "bottom",
      fontCategory: "serif",
      textColor: candidate.isDarkCinematic ? "#FAF6EF" : "#302536",
      entranceTimingSec: 0.35,
    },
    openingStructure: `${candidate.openingMotion} reveal`,
    closingStructure: `${candidate.endingMotion} finale`,
    recommendedMediaCount: 6,
    compatibleMediaTypes: ["image", "video"],
    confidenceScores: {
      sceneDetection: 0.85,
      transitionClassification: 0.85,
      motionAnalysis: 0.85,
      layoutAnalysis: 0.85,
      overall: 0.85,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    summaryText: candidate.description,
  };

  const taxonomy = classifyBlueprintTaxonomy(blueprint);
  const evidence: TrendEvidence = {
    sourceId: candidate.id,
    sourceType: candidate.sourceType,
    authorizedUrl: candidate.authorizedUrl,
    observedDate: candidate.observedDate,
    usageNotes: candidate.usageNotes,
    hasVerifiedPopularitySignal: Boolean(candidate.hasVerifiedPopularitySignal),
    popularityScore: candidate.hasVerifiedPopularitySignal ? 0.8 : 0,
    recencyScore: 0.85,
  };

  const style: CreativeStyle = {
    id: candidate.id,
    name: candidate.title,
    familyId: `family-${candidate.id}`,
    sourceKind: "compiled_composition",
    collectionId: taxonomy.collectionId,
    badgeLabel: candidate.hasVerifiedPopularitySignal
      ? "Trending"
      : "Newly Added",
    status: initialStatus,
    version: 1,
    versions: [
      {
        version: 1,
        createdAt: new Date().toISOString(),
        blueprint,
        changeNote: "Initial compiled blueprint",
      },
    ],
    blueprint,
    capabilities: {
      supportedAspectRatios: ["9:16", "16:9", "1:1", "4:5"],
      supportedMediaTypes: ["image", "video"],
      minMediaCount: 3,
      recommendedMediaCount: 6,
      maxMediaCount: 24,
      minDurationSec: 5,
      maxDurationSec: 30,
      supportsCollageFallback: true,
      supportsBeatSync: true,
    },
    compatibleOccasions: candidate.occasions,
    mood: candidate.mood,
    visualAesthetics: taxonomy.visualAesthetics,
    compositionPatterns: taxonomy.compositionPatterns,
    motionPatterns: taxonomy.motionPatterns,
    emotionalTraits: taxonomy.emotionalTraits,
    previewAssetUrl: "/templates/counting-memories/cover.jpg",
    accentColor: "#EBC6D4",
    trendEvidence: evidence,
  };

  style.qualityReport = evaluateStyleQuality(style);
  return style;
}

/**
 * DynamicStyleRegistry manages flagship styles, newly compiled blueprints,
 * publishing lifecycle, versioning, rollback, and local dev persistence.
 */
export class DynamicStyleRegistry {
  private styles = new Map<string, CreativeStyle>();

  constructor(flagshipTemplates: Template[] = []) {
    for (const tpl of flagshipTemplates) {
      const st = templateToCreativeStyle(tpl);
      this.styles.set(st.id, st);
    }
    this.loadDevPersistedStyles();
  }

  getAll(): CreativeStyle[] {
    return Array.from(this.styles.values());
  }

  getPublished(): CreativeStyle[] {
    return this.getAll().filter((s) => s.status === "published");
  }

  getById(id: string): CreativeStyle | undefined {
    return this.styles.get(id);
  }

  registerDraft(style: CreativeStyle): {
    style: CreativeStyle;
    similarity: ReturnType<typeof findDuplicateOrFamilyMatches>;
  } {
    const similarity = findDuplicateOrFamilyMatches(style, this.getAll());
    const next: CreativeStyle = {
      ...style,
      familyId: similarity.familyId ?? style.familyId,
      qualityReport: evaluateStyleQuality(style),
    };
    this.styles.set(next.id, next);
    this.persistDevStyles();
    return { style: next, similarity };
  }

  updateStyleBlueprint(
    id: string,
    updatedBlueprint: CreativeStyleBlueprint,
    changeNote = "Updated in Creative Lab"
  ): CreativeStyle | null {
    const existing = this.styles.get(id);
    if (!existing) return null;

    const nextVersion = existing.version + 1;
    const updated: CreativeStyle = {
      ...existing,
      version: nextVersion,
      blueprint: updatedBlueprint,
      versions: [
        ...existing.versions,
        {
          version: nextVersion,
          createdAt: new Date().toISOString(),
          blueprint: updatedBlueprint,
          changeNote,
        },
      ],
    };
    updated.qualityReport = evaluateStyleQuality(updated);
    this.styles.set(id, updated);
    this.persistDevStyles();
    return updated;
  }

  approveAndPublish(id: string): {
    ok: boolean;
    style?: CreativeStyle;
    error?: string;
  } {
    const existing = this.styles.get(id);
    if (!existing) return { ok: false, error: "Style not found." };
    const report = evaluateStyleQuality(existing);
    if (!report.passed) {
      return {
        ok: false,
        error: report.errors[0] ?? "Quality check failed; fix errors before publishing.",
      };
    }
    const published: CreativeStyle = {
      ...existing,
      status: "published",
      qualityReport: report,
    };
    this.styles.set(id, published);
    this.persistDevStyles();
    return { ok: true, style: published };
  }

  archiveStyle(id: string): CreativeStyle | null {
    const existing = this.styles.get(id);
    if (!existing) return null;
    const archived: CreativeStyle = { ...existing, status: "archived" };
    this.styles.set(id, archived);
    this.persistDevStyles();
    return archived;
  }

  rollbackStyleVersion(id: string, targetVersion: number): CreativeStyle | null {
    const existing = this.styles.get(id);
    if (!existing) return null;
    const found = existing.versions.find((v) => v.version === targetVersion);
    if (!found) return null;

    const nextVersion = existing.version + 1;
    const rolled: CreativeStyle = {
      ...existing,
      version: nextVersion,
      blueprint: found.blueprint,
      versions: [
        ...existing.versions,
        {
          version: nextVersion,
          createdAt: new Date().toISOString(),
          blueprint: found.blueprint,
          changeNote: `Rolled back to v${targetVersion}`,
        },
      ],
    };
    rolled.qualityReport = evaluateStyleQuality(rolled);
    this.styles.set(id, rolled);
    this.persistDevStyles();
    return rolled;
  }

  private persistDevStyles(): void {
    if (typeof window === "undefined") return;
    try {
      const custom = this.getAll().filter((s) => s.sourceKind !== "flagship");
      localStorage.setItem(DEV_REGISTRY_STORAGE_KEY, JSON.stringify(custom));
    } catch {
      // Ignore storage quota errors
    }
  }

  private loadDevPersistedStyles(): void {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(DEV_REGISTRY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (item && typeof item.id === "string" && item.blueprint) {
          this.styles.set(item.id, item as CreativeStyle);
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }
}
