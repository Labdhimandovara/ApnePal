import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { LocalMediaItem } from "@/types/template";
import type {
  CompositionLayer,
  FilterPreset,
  MosaicShape,
  StationeryTheme,
  TimelineScene,
} from "@/types/timeline";
import { selectPhotosForMosaicSlots } from "@/features/media-analysis/photoFittingEngine";
import { buildBirthdayCollageRevealComposition } from "@/features/templates/collageRevealBuilder";
import {
  computeHeartMosaicLayout,
  computeNumberMosaicLayout,
} from "@/features/templates/mosaicEngine";
import {
  buildAsymmetricEditorialGrid,
  buildContinuousFilmStrip,
  buildExpandingFrameReveal,
  buildFullscreenHighlight,
  buildLightLeakOverlay,
  buildRhythmicMontage,
  buildStackedMultiPanelSequence,
  createMediaCursor,
  nextMediaItem,
} from "@/features/templates/editingMechanisms";

export interface FlagshipBuildParams {
  styleId: string;
  mediaItems: LocalMediaItem[];
  mediaAnalyses?: Record<string, MediaAnalysisResult>;
  occasionLabel: string;
  titleText: string;
  closingText: string;
  totalDurationSec: number;
  filterPreset?: FilterPreset;
  filterIntensity?: number;
  introSpeedMultiplier?: number;
  globalSpeedMultiplier?: number;
  reducedFlash?: boolean;
  recipientName?: string;
  milestoneNumber?: number;
  dateLabel?: string;
  stationeryTheme?: StationeryTheme;
  mosaicShape?: MosaicShape;
}

export interface FlagshipBuildResult {
  compositionLayers: CompositionLayer[];
  scenes: TimelineScene[];
  totalDurationSec: number;
  defaultFilter: FilterPreset;
  flashTimesSec: number[];
}

function bg(color: string, dur: number): CompositionLayer {
  return {
    id: "bg-base",
    kind: "background",
    zIndex: 0,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    backgroundColor: color,
    keyframes: [
      { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
    ],
  };
}

function grain(dur: number): CompositionLayer {
  return {
    id: "grain-overlay",
    kind: "grain",
    zIndex: 85,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    keyframes: [
      { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
    ],
  };
}

function titleLayer(
  id: string,
  text: string,
  start: number,
  end: number,
  color: string,
  y = 0.5,
  sizeScale = 1.1,
  zIndex = 70
): CompositionLayer {
  const span = Math.max(0.4, end - start);
  const hasText = Boolean(text && text.trim().length > 0);
  const peakOpacity = hasText ? 1 : 0;
  return {
    id,
    kind: "text",
    zIndex,
    startTimeSec: start,
    endTimeSec: end,
    widthNorm: 0.86,
    heightNorm: 0.24,
    text,
    textStyle: {
      fontFamily: "serif",
      color,
      position: "center",
      animation: "letter-reveal",
      sizeScale,
    },
    keyframes: [
      { timeOffsetSec: 0, x: 0.5, y: y + 0.02, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
      { timeOffsetSec: Math.min(0.35, span * 0.3), x: 0.5, y, scale: 1, rotationDeg: 0, opacity: peakOpacity, clipProgress: 1, easing: "ease-out-cubic" },
      { timeOffsetSec: Math.max(0.38, span - 0.18), x: 0.5, y, scale: 1, rotationDeg: 0, opacity: peakOpacity, clipProgress: 1, easing: "linear" },
      { timeOffsetSec: span, x: 0.5, y: y - 0.015, scale: 0.98, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
    ],
  };
}

function companionScenes(
  mediaItems: LocalMediaItem[],
  dur: number,
  titleText: string,
  introDur: number
): TimelineScene[] {
  const count = Math.max(1, mediaItems.length);
  return [
    {
      id: "scene-intro",
      role: "intro",
      mediaIds: [],
      startTimeSec: 0,
      endTimeSec: introDur,
      durationSec: introDur,
      animation: "pop-in",
      animationSpeed: 1,
      transition: "fade",
      transitionDurationSec: 0.25,
      textOverlay: titleText,
      textStyle: { fontFamily: "serif", color: "#FAF6EF", position: "center", animation: "letter-reveal", sizeScale: 1.1 },
      backgroundColor: "#16111B",
      crop: { mode: "cover", focalX: 0.5, focalY: 0.5, scale: 1 },
      locked: false,
    },
    ...mediaItems.map((m, idx) => ({
      id: `scene-photo-${idx + 1}`,
      role: "photo" as const,
      mediaIds: [m.id],
      startTimeSec: introDur,
      endTimeSec: dur,
      durationSec: Number(((dur - introDur) / count).toFixed(2)),
      animation: "ken-burns" as const,
      animationSpeed: 1,
      transition: "cross-dissolve" as const,
      transitionDurationSec: 0.3,
      textOverlay: "",
      textStyle: { fontFamily: "serif" as const, color: "#FAF6EF", position: "bottom" as const, animation: "fade-in" as const, sizeScale: 1 },
      backgroundColor: "#16111B",
      crop: { mode: "cover" as const, focalX: 0.5, focalY: 0.45, scale: 1 },
      locked: false,
    })),
  ];
}

export function buildFlagshipTemplate(params: FlagshipBuildParams): FlagshipBuildResult {
  const {
    styleId,
    mediaItems,
    mediaAnalyses,
    occasionLabel,
    titleText,
    closingText,
    totalDurationSec,
    filterPreset,
    filterIntensity = 1.0,
    introSpeedMultiplier = 1.0,
    globalSpeedMultiplier = 1.0,
    reducedFlash = false,
    recipientName = "",
    milestoneNumber = 25,
    dateLabel = "2026 · 12 · 14",
    stationeryTheme = "ivory",
    mosaicShape = "heart",
  } = params;

  const dur = Math.min(30, Math.max(5, totalDurationSec));
  const sc = (t: number, base: number) => Number(((t / base) * dur).toFixed(2));
  const count = mediaItems.length;
  const pick = (i: number) => (count > 0 ? mediaItems[i % count].id : undefined);

  // 01. Reelora (beyond-the-frame) — Phase 10 Multi-Scene Cinematic Montage
  if (styleId === "beyond-the-frame") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#0B090D", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    // 0-2s: Expanding cinematic frame + script title
    const openEnd = sc(2.2, 20);
    const openItem = nextMediaItem(cursor);
    if (openItem) {
      layers.push(
        buildExpandingFrameReveal({
          id: "reelora-open-frame",
          mediaItem: openItem,
          startTimeSec: 0,
          endTimeSec: openEnd,
          filterPreset: activeFilter,
          orientation: "horizontal",
          zIndex: 18,
        })
      );
    }
    layers.push(
      titleLayer("text-main-title", titleText, 0.15, openEnd + 0.5, "#FAF6EF", 0.22, 1.12, 72)
    );

    // 2-5s: Three stacked/angled photographic panels with independent media changes
    const panelsEnd = sc(5.2, 20);
    const changesPerPanel = count >= 14 ? 2 : 1;
    layers.push(
      ...buildStackedMultiPanelSequence({
        idPrefix: "reelora-panels",
        cursor,
        startTimeSec: openEnd,
        endTimeSec: panelsEnd,
        panelCount: 3,
        changesPerPanel,
        filterPreset: activeFilter,
        diagonalAngleDeg: -2.2,
        zIndexBase: 22,
      })
    );

    // 5-8s: Full-screen video or hero highlight
    const hlEnd = sc(8.2, 20);
    const videoOrHero = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    if (videoOrHero) {
      layers.push(
        buildFullscreenHighlight({
          id: "reelora-hero-hl",
          mediaItem: videoOrHero,
          startTimeSec: panelsEnd,
          endTimeSec: hlEnd,
          filterPreset: activeFilter,
          zIndex: 26,
        })
      );
    }

    // 8-12s: Rhythmic photographic montage scaled to available media (1..100)
    const montageEnd = sc(12.2, 20);
    const remainingUnused = Math.max(4, cursor.items.length - cursor.usedIds.size);
    const cutCount = Math.max(4, Math.min(14, Math.min(remainingUnused, Math.max(5, Math.floor(count * 0.35)))));
    layers.push(
      ...buildRhythmicMontage({
        idPrefix: "reelora-montage",
        cursor,
        startTimeSec: hlEnd,
        endTimeSec: montageEnd,
        cutCount,
        filterPreset: activeFilter,
        zIndex: 28,
      })
    );
    layers.push(buildLightLeakOverlay("reelora-leak-1", hlEnd, montageEnd, 64));

    // 12-15s: Asymmetric editorial composition
    const editorialEnd = sc(15.2, 20);
    layers.push(
      ...buildAsymmetricEditorialGrid({
        idPrefix: "reelora-editorial",
        cursor,
        startTimeSec: montageEnd,
        endTimeSec: editorialEnd,
        filterPreset: activeFilter,
        zIndexBase: 32,
      })
    );

    // 15-18s: Emotional slow-moving highlight
    const slowEnd = sc(18.0, 20);
    const slowItem = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    if (slowItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "reelora-slow-hl",
          mediaItem: slowItem,
          startTimeSec: editorialEnd,
          endTimeSec: slowEnd,
          filterPreset: activeFilter,
          slowMotion: true,
          zIndex: 38,
        })
      );
    }

    // 18-20s: Memorable closing composition
    const closeItem = nextMediaItem(cursor) ?? openItem;
    if (closeItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "reelora-close",
          mediaItem: closeItem,
          startTimeSec: slowEnd,
          endTimeSec: dur,
          filterPreset: activeFilter,
          zIndex: 42,
        })
      );
    }
    layers.push(
      titleLayer("closing-text", closingText, slowEnd + 0.15, dur, "#FAF6EF", 0.5, 1.08, 75)
    );
    layers.push(grain(dur));
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, openEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B. Memoir — Visual Diary (Spiral Journal, Washi Tape, Page Turns & Layered Memories)
  if (styleId === "memoir") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [bg("#EFE8DC", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    // 0-3s: Textured journal page opening + torn-paper title
    const openEnd = sc(3.2, 22);
    layers.push({
      id: "memoir-journal-open",
      kind: "journal-page",
      zIndex: 12,
      startTimeSec: 0,
      endTimeSec: sc(18.5, 22),
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      secondaryText: occasionLabel,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    const hero1 = nextMediaItem(cursor);
    if (hero1) {
      layers.push({
        id: "memoir-open-photo",
        kind: "media",
        zIndex: 24,
        startTimeSec: 0.35,
        endTimeSec: openEnd,
        widthNorm: 0.72,
        heightNorm: 0.44,
        mediaId: hero1.id,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.58, scale: 0.92, rotationDeg: -3, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.55, x: 0.5, y: 0.55, scale: 1, rotationDeg: -2, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
      layers.push({
        id: "memoir-washi-1",
        kind: "washi-tape",
        zIndex: 35,
        startTimeSec: 0.4,
        endTimeSec: openEnd,
        widthNorm: 0.18,
        heightNorm: 0.04,
        backgroundColor: "#D8C9ED",
        keyframes: [
          { timeOffsetSec: 0, x: 0.28, y: 0.34, scale: 1, rotationDeg: -28, opacity: 0.9, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    // 3-8s: Page turn into layered editorial memories
    const turnEnd = sc(8.2, 22);
    layers.push(
      ...buildAsymmetricEditorialGrid({
        idPrefix: "memoir-turn",
        cursor,
        startTimeSec: openEnd,
        endTimeSec: turnEnd,
        filterPreset: activeFilter,
        frameStyle: "polaroid",
        zIndexBase: 26,
      })
    );

    // 8-13s: Full-screen & expanding journal story sequence
    const storyEnd = sc(13.2, 22);
    const storyItem = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    if (storyItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "memoir-story-hl",
          mediaItem: storyItem,
          startTimeSec: turnEnd,
          endTimeSec: storyEnd,
          filterPreset: activeFilter,
          zIndex: 34,
        })
      );
    }

    // 13-18s: Layered memory spread with rhythmic swaps
    const collageEnd = sc(18.2, 22);
    layers.push(
      ...buildStackedMultiPanelSequence({
        idPrefix: "memoir-spread",
        cursor,
        startTimeSec: storyEnd,
        endTimeSec: collageEnd,
        panelCount: 2,
        changesPerPanel: count >= 12 ? 2 : 1,
        filterPreset: activeFilter,
        diagonalAngleDeg: 1.5,
        zIndexBase: 36,
      })
    );

    // 18-22s: Closure note & wax-sealed stationery
    layers.push({
      id: "memoir-close-env",
      kind: "envelope",
      zIndex: 48,
      startTimeSec: collageEnd,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      stationeryTheme: "ivory",
      text: closingText,
      secondaryText: recipientName,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.96, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, openEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B. Now Streaming (now-streaming) — Cinema light-streaks intro -> "Who's watching?" 4 profiles -> Hero banner -> Rapid streaming playback montage
  if (styleId === "now-streaming") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#0B0B0E", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 22) * dur).toFixed(2));

    const introEnd = sc(1.8);
    const profileStart = introEnd;
    const profileEnd = sc(5.0);
    const profileSpan = Math.max(1.2, profileEnd - profileStart);
    const selectAt = profileSpan * 0.52;
    const heroStart = profileEnd;
    const heroEnd = sc(8.2);
    const heroSpan = Math.max(1.0, heroEnd - heroStart);
    const montageStart = heroEnd;
    const montageSpan = Math.max(1.5, dur - montageStart);

    // 1. Cinema vertical light-streaks intro
    layers.push({
      id: "streaming-intro",
      kind: "streaming-intro",
      zIndex: 20,
      startTimeSec: 0,
      endTimeSec: introEnd,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    // 2. "Who's watching?" 4 rounded-square profile tiles (cursor clicks tile 2 -> others vanish -> tile 2 zooms to center)
    const profileXs = [0.16, 0.386, 0.613, 0.84];
    for (let i = 0; i < 4; i++) {
      const item = nextMediaItem(cursor);
      if (!item) continue;
      const isSelected = i === 1;
      const tileEnd = isSelected
        ? profileEnd
        : Number((profileStart + selectAt).toFixed(2));
      layers.push({
        id: `stream-profile-${i + 1}`,
        kind: "media",
        zIndex: isSelected ? 26 : 22,
        startTimeSec: profileStart,
        endTimeSec: tileEnd,
        widthNorm: 0.19,
        heightNorm: 0.11,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: {
          mode: "cover",
          focalX: 0.5,
          focalY: 0.5,
          scale: 1,
        },
        keyframes: isSelected
          ? [
              { timeOffsetSec: 0, x: profileXs[i], y: 0.48, scale: 0.9, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: 0.3, x: profileXs[i], y: 0.48, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: selectAt, x: profileXs[i], y: 0.48, scale: 1.04, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: Math.min(profileSpan - 0.2, selectAt + 0.45), x: 0.5, y: 0.46, scale: 1.42, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: profileSpan, x: 0.5, y: 0.46, scale: 1.46, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
            ]
          : [
              { timeOffsetSec: 0, x: profileXs[i], y: 0.48, scale: 0.9, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: 0.3, x: profileXs[i], y: 0.48, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: Math.max(0.32, selectAt - 0.08), x: profileXs[i], y: 0.48, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
              { timeOffsetSec: selectAt, x: profileXs[i], y: 0.48, scale: 0.95, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
            ],
      });
    }
    layers.push({
      id: "streaming-profile-hud",
      kind: "streaming-profile-hud",
      zIndex: 40,
      startTimeSec: profileStart,
      endTimeSec: profileEnd,
      widthNorm: 1,
      heightNorm: 1,
      text: "MEMORIES FAVORITE",
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    // 3. Hero Feature Banner
    const heroItem = nextMediaItem(cursor);
    if (heroItem) {
      layers.push({
        id: "stream-hero-bg",
        kind: "media",
        zIndex: 22,
        startTimeSec: heroStart,
        endTimeSec: heroEnd,
        widthNorm: 0.94,
        heightNorm: 0.30,
        mediaId: heroItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: {
          mode: "cover",
          focalX: 0.5,
          focalY: 0.5,
          scale: 1,
        },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.98, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.35, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: heroSpan, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }
    layers.push({
      id: "streaming-hero-hud",
      kind: "streaming-hero-hud",
      zIndex: 42,
      startTimeSec: heroStart,
      endTimeSec: heroEnd,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText || "2026 RECAP",
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    // 4. Rapid Streaming Player Montage across all remaining photos & video clips
    const montageCount = Math.max(8, Math.min(24, Math.max(mediaItems.length, 15)));
    const slotDur = montageSpan / montageCount;
    for (let i = 0; i < montageCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((montageStart + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.04).toFixed(2));
      const span = Math.max(0.25, e - s);
      layers.push({
        id: `stream-clip-${i + 1}`,
        kind: "media",
        zIndex: 24 + (i % 4),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.94,
        heightNorm: 0.36,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: {
          mode: "cover",
          focalX: 0.5,
          focalY: 0.5,
          scale: 1,
        },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.48, scale: 1.02, rotationDeg: 0, opacity: i === 0 ? 0.85 : 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: 0.5, y: 0.48, scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }
    layers.push({
      id: "streaming-player-hud",
      kind: "streaming-player-hud",
      zIndex: 60,
      startTimeSec: montageStart,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText || "2026 RECAP",
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "2026 RECAP", introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B2. Year in Grid (year-in-grid) — Exact edge-to-edge JAN..DEC 3x4 monthly grid -> rapid full-screen 2-line 2026 / RECAP cuts
  if (styleId === "year-in-grid") {
    const activeFilter = filterPreset ?? "cinematic";
    const layers: CompositionLayer[] = [bg("#09090C", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 14) * dur).toFixed(2));

    const gridEnd = sc(6.2);
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const cols = 3;
    const rows = 4;
    const cellW = 0.326;
    const cellH = 0.242;
    const gapX = 0.008;
    const gapY = 0.008;
    const gridStartX = 0.5 - ((cols * cellW + (cols - 1) * gapX) * 0.5) + cellW * 0.5;
    const gridStartY = 0.5 - ((rows * cellH + (rows - 1) * gapY) * 0.5) + cellH * 0.5;
    const stagger = (gridEnd - 0.9) / 12;

    const monthItems: LocalMediaItem[] = [];
    for (let i = 0; i < 12; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      monthItems.push(item);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = Number((gridStartX + col * (cellW + gapX)).toFixed(3));
      const cy = Number((gridStartY + row * (cellH + gapY)).toFixed(3));
      const appearAt = Number((i * stagger).toFixed(2));
      const span = Math.max(0.4, gridEnd - appearAt);

      layers.push({
        id: `yig-tile-${i + 1}`,
        kind: "media",
        zIndex: 18,
        startTimeSec: appearAt,
        endTimeSec: gridEnd,
        widthNorm: cellW,
        heightNorm: cellH,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: cx, y: cy, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.16, x: cx, y: cy, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: cx, y: cy, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });

      layers.push({
        id: `yig-label-${i + 1}`,
        kind: "text",
        zIndex: 35,
        startTimeSec: appearAt,
        endTimeSec: gridEnd,
        widthNorm: cellW,
        heightNorm: 0.08,
        text: months[i],
        textStyle: { fontFamily: "serif", color: "#FFFFFF", position: "center", animation: "fade-in", sizeScale: 0.62 },
        keyframes: [
          { timeOffsetSec: 0, x: cx, y: cy, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.16, x: cx, y: cy, scale: 1, rotationDeg: 0, opacity: 0.98, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: cx, y: cy, scale: 1, rotationDeg: 0, opacity: 0.98, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    // 6.2s..dur: Rapid full-screen recap cuts with 2-line "2026 / RECAP"
    const recapCount = Math.max(12, Math.min(24, Math.max(mediaItems.length, 12)));
    const recapSpan = Math.max(1.5, dur - gridEnd);
    const slotDur = recapSpan / recapCount;
    for (let i = 0; i < recapCount; i++) {
      const item = monthItems[i] ?? nextMediaItem(cursor);
      if (!item) break;
      const s = Number((gridEnd + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.04).toFixed(2));
      const span = Math.max(0.25, e - s);
      layers.push({
        id: `yig-full-${i + 1}`,
        kind: "media",
        zIndex: 24 + (i % 3),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: 0.5, y: 0.5, scale: 1.07, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    const recapMain = titleText?.trim() || "RECAP";
    layers.push(
      titleLayer("yig-recap-year", "2026", gridEnd, dur, "#FFFFFF", 0.465, 0.72, 65)
    );
    layers.push(
      titleLayer("yig-recap-title", recapMain, gridEnd, dur, "#FFFFFF", 0.515, 1.18, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "2026 RECAP", gridEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B3. Camera Rewind (camera-rewind) — Floating collage around clear centered "let me grab / my camera / wait" -> 5x5 curved panoramic "rewind / 2026" wall
  if (styleId === "camera-rewind") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#0A0A0D", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 14) * dur).toFixed(2));

    const buildEnd = sc(5.6);
    // Non-overlapping floating collage around open center zone (x: 0.28..0.72, y: 0.40..0.60)
    const floatPositions = [
      { x: 0.17, y: 0.13, w: 0.21, h: 0.14 },
      { x: 0.49, y: 0.12, w: 0.21, h: 0.14 },
      { x: 0.82, y: 0.14, w: 0.21, h: 0.14 },
      { x: 0.16, y: 0.31, w: 0.20, h: 0.14 },
      { x: 0.49, y: 0.29, w: 0.20, h: 0.13 },
      { x: 0.83, y: 0.32, w: 0.20, h: 0.14 },
      { x: 0.14, y: 0.50, w: 0.19, h: 0.14 },
      { x: 0.86, y: 0.50, w: 0.19, h: 0.14 },
      { x: 0.16, y: 0.69, w: 0.20, h: 0.14 },
      { x: 0.50, y: 0.71, w: 0.20, h: 0.13 },
      { x: 0.84, y: 0.69, w: 0.20, h: 0.14 },
      { x: 0.17, y: 0.87, w: 0.21, h: 0.14 },
      { x: 0.50, y: 0.88, w: 0.21, h: 0.14 },
      { x: 0.83, y: 0.87, w: 0.21, h: 0.14 },
    ];
    const floatStagger = (buildEnd - 0.8) / floatPositions.length;

    for (let i = 0; i < floatPositions.length; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const pos = floatPositions[i];
      const s = Number((i * floatStagger).toFixed(2));
      const span = Math.max(0.4, buildEnd - s);
      layers.push({
        id: `cr-float-${i + 1}`,
        kind: "media",
        zIndex: 16 + (i % 6),
        startTimeSec: s,
        endTimeSec: buildEnd,
        widthNorm: pos.w,
        heightNorm: pos.h,
        mediaId: item.id,
        frameStyle: "none",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: pos.x, y: pos.y + 0.02, scale: 0.74, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.22, x: pos.x, y: pos.y, scale: 0.98, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: pos.x, y: pos.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("cr-intro-top", "let me grab", 0.12, buildEnd, "#FAF6EF", 0.455, 0.58, 60)
    );
    layers.push(
      titleLayer("cr-intro-main", titleText || "my camera", 0.15, buildEnd, "#F5D76E", 0.50, 1.05, 60)
    );
    layers.push(
      titleLayer("cr-intro-sub", "wait", 0.25, buildEnd, "#FAF6EF", 0.542, 0.52, 60)
    );

    // 5.6s..dur: 3D Globe-curved 5x5 panoramic rewind wall (25 rounded tiles, zero overlap)
    const wCols = 5;
    const wRows = 5;
    const wallSpan = Math.max(1.5, dur - buildEnd);
    for (let r = 0; r < wRows; r++) {
      for (let c = 0; c < wCols; c++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const idx = r * wCols + c;
        const colNorm = c - 2; // -2..2
        const rowNorm = r - 2; // -2..2
        const absCol = Math.abs(colNorm);
        // Taper outer columns slightly for globe perspective + clean black gutters (no overlap)
        const tileW = Number((0.174 * (1 - 0.075 * absCol)).toFixed(3));
        const tileH = Number((0.156 * (1 - 0.045 * absCol)).toFixed(3));
        const colOffset = colNorm * 0.198 - Math.sign(colNorm) * (absCol === 2 ? 0.012 : 0);
        const curveBowX = -(rowNorm * rowNorm) * colNorm * 0.005;
        const cx = Number((0.5 + colOffset + curveBowX).toFixed(4));
        const curveBowY = -(colNorm * colNorm) * rowNorm * 0.015;
        const cy = Number((0.5 + rowNorm * 0.184 + curveBowY).toFixed(4));
        const skewYDeg = Number((colNorm * rowNorm * 4.8).toFixed(2));
        const drift = r % 2 === 0 ? -0.018 : 0.018;
        layers.push({
          id: `cr-wall-${idx + 1}`,
          kind: "media",
          zIndex: 20 + (2 - absCol),
          startTimeSec: buildEnd,
          endTimeSec: dur,
          widthNorm: tileW,
          heightNorm: tileH,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: cx - drift, y: cy, scale: 0.90, rotationDeg: 0, skewYDeg, opacity: 0.25, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.35, x: cx, y: cy, scale: 0.98, rotationDeg: 0, skewYDeg, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: wallSpan, x: cx + drift, y: cy, scale: 1.0, rotationDeg: 0, skewYDeg, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    }

    layers.push(
      titleLayer("cr-rewind-title", closingText || "rewind", buildEnd + 0.12, dur, "#FFFFFF", 0.48, 1.22, 65)
    );
    layers.push(
      titleLayer("cr-rewind-year", "2026", buildEnd + 0.18, dur, "#F5D76E", 0.53, 0.72, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "my camera", buildEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B4. This Is Your Sign (this-is-your-sign) — 4 alternating sliding rounded capsules (THIS / IS / YOUR / SIGN) -> EXPLORE. -> speed-ramped cuts
  if (styleId === "this-is-your-sign") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#09090B", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 10) * dur).toFixed(2));
    const barsEnd = sc(4.3);
    const exploreEnd = sc(5.3);

    const words = ["THIS", "IS", "YOUR", "SIGN"];
    const barYs = [0.21, 0.375, 0.54, 0.705];
    const barStagger = sc(0.75);

    for (let i = 0; i < 4; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((i * barStagger).toFixed(2));
      const span = Math.max(0.4, barsEnd - s);
      const slideInX = i % 2 === 0 ? 0.34 : 0.66;
      layers.push({
        id: `sign-bar-${i + 1}`,
        kind: "media",
        zIndex: 18,
        startTimeSec: s,
        endTimeSec: barsEnd,
        widthNorm: 0.90,
        heightNorm: 0.145,
        mediaId: item.id,
        frameStyle: "none",
        mask: "pill",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: slideInX, y: barYs[i], scale: 0.86, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.32, x: 0.5, y: barYs[i], scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: 0.5, y: barYs[i], scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
      layers.push({
        id: `sign-word-${i + 1}`,
        kind: "text",
        zIndex: 35,
        startTimeSec: s + 0.12,
        endTimeSec: barsEnd,
        widthNorm: 0.78,
        heightNorm: 0.10,
        text: words[i],
        textStyle: {
          fontFamily: "serif",
          color: "#FFFFFF",
          position: "center",
          animation: "letter-reveal",
          sizeScale: 0.98,
        },
        keyframes: [
          { timeOffsetSec: 0, x: i % 2 === 0 ? 0.74 : 0.26, y: barYs[i], scale: 0.85, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.28, x: i % 2 === 0 ? 0.68 : 0.32, y: barYs[i], scale: 1.04, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.3, span - 0.12), x: i % 2 === 0 ? 0.68 : 0.32, y: barYs[i], scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("sign-explore-title", titleText || "EXPLORE.", barsEnd, exploreEnd, "#FFFFFF", 0.50, 1.22, 60)
    );

    const cutCount = Math.max(10, Math.min(18, Math.max(mediaItems.length, 10)));
    const cutSpan = Math.max(1.2, dur - exploreEnd);
    const slotDur = cutSpan / cutCount;
    for (let i = 0; i < cutCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((exploreEnd + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.04).toFixed(2));
      layers.push({
        id: `sign-cut-${i + 1}`,
        kind: "media",
        zIndex: 24 + (i % 3),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: i % 2 === 0 ? 1.0 : 1.09, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.18, e - s), x: 0.5, y: 0.5, scale: i % 2 === 0 ? 1.10 : 1.01, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "EXPLORE.", barsEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B5. Life in Slices (life-in-slices) — Full-bleed edge-to-edge overlapping vertical slice wipes with centered "*life in slices"
  if (styleId === "life-in-slices") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#0B0B0E", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sliceCount = Math.max(10, Math.min(18, Math.max(mediaItems.length, 10)));
    const slotDur = dur / sliceCount;

    const baseItem = nextMediaItem(cursor);
    if (baseItem) {
      layers.push({
        id: "slice-base",
        kind: "media",
        zIndex: 10,
        startTimeSec: 0,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: baseItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: dur, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    for (let i = 0; i < sliceCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur * 2.1).toFixed(2));
      const span = Math.max(0.45, e - s);
      layers.push({
        id: `slice-${i + 1}`,
        kind: "media",
        zIndex: 15 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "wipe-left",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.54, y: 0.5, scale: 1.04, rotationDeg: 0, opacity: 1, clipProgress: 0.04, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.min(0.65, span * 0.5), x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 0.52, easing: "ease-out-cubic" },
          { timeOffsetSec: span, x: 0.48, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("slices-title", titleText || "*life in slices", 0.2, dur, "#FFFFFF", 0.48, 0.94, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "*life in slices", dur * 0.35),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B6. Lyric Story (lyric-story) — Centered framed cuts with italic lyric beat -> B&W rapid multi-panel collage finale
  if (styleId === "lyric-story") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#09090B", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 22) * dur).toFixed(2));
    const part1End = sc(11.5);
    const lyricBeatEnd = sc(13.5);

    const frameCount = Math.max(5, Math.min(8, Math.max(mediaItems.length, 5)));
    const fDur = part1End / frameCount;
    for (let i = 0; i < frameCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((i * fDur).toFixed(2));
      const e = Number(Math.min(part1End, s + fDur + 0.05).toFixed(2));
      layers.push({
        id: `lyric-frame-${i + 1}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.90,
        heightNorm: i % 2 === 0 ? 0.34 : 0.48,
        mediaId: item.id,
        frameStyle: "none",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.3, e - s), x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("lyric-line-1", titleText || "a world like a dream", 0.3, part1End, "#FFFFFF", 0.50, 0.72, 60)
    );
    layers.push(
      titleLayer("lyric-line-2", closingText || "with you, it feels real", part1End, dur, "#FFFFFF", 0.50, 0.74, 65)
    );

    // 13.5s..dur: B&W 2x4 multi-panel photo collage finale
    const bwCols = 2;
    const bwRows = 4;
    const bwStagger = (dur - lyricBeatEnd) * 0.45 / (bwCols * bwRows);
    for (let r = 0; r < bwRows; r++) {
      for (let c = 0; c < bwCols; c++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const idx = r * bwCols + c;
        const s = Number((lyricBeatEnd + idx * bwStagger).toFixed(2));
        const cx = c === 0 ? 0.255 : 0.745;
        const cy = 0.14 + r * 0.24;
        layers.push({
          id: `lyric-bw-${idx + 1}`,
          kind: "media",
          zIndex: 25 + (idx % 3),
          startTimeSec: s,
          endTimeSec: dur,
          widthNorm: 0.47,
          heightNorm: 0.225,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: "monochrome",
          filterIntensity: 1,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: cx, y: cy, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.25, x: cx, y: cy, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: Math.max(0.3, dur - s), x: cx, y: cy, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "a world like a dream", lyricBeatEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B7. B&W to Color (bw-to-color-grid) — Opening portrait -> Black title card -> 3x5 B&W grid fill -> snaps into vibrant full color
  if (styleId === "bw-to-color-grid") {
    const layers: CompositionLayer[] = [bg("#070709", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 15) * dur).toFixed(2));
    const introEnd = sc(2.0);
    const cardEnd = sc(2.9);
    const colorSnap = sc(10.2);

    const openItem = nextMediaItem(cursor);
    if (openItem) {
      layers.push({
        id: "bwc-open",
        kind: "media",
        zIndex: 20,
        startTimeSec: 0,
        endTimeSec: introEnd,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: openItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: "natural",
        filterIntensity: 1,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: introEnd, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    const gridCols = 3;
    const gridRows = 5;
    const cellW = 0.322;
    const cellH = 0.190;
    const gapX = 0.010;
    const gapY = 0.010;
    const fillStagger = (colorSnap - cardEnd - 0.8) / (gridCols * gridRows);

    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const idx = r * gridCols + c;
        const cx = 0.5 + (c - 1) * (cellW + gapX);
        const cy = 0.5 + (r - 2) * (cellH + gapY);
        const s = Number((cardEnd + idx * fillStagger).toFixed(2));
        // Phase A: Monochrome spring pop-in
        const colorAt = Number((colorSnap + idx * 0.02).toFixed(2));
        layers.push({
          id: `bwc-bw-${idx + 1}`,
          kind: "media",
          zIndex: 22,
          startTimeSec: s,
          endTimeSec: colorAt,
          widthNorm: cellW,
          heightNorm: cellH,
          mediaId: item.id,
          frameStyle: "none",
          mask: "none",
          filterPreset: "monochrome",
          filterIntensity: 1,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: cx, y: cy + 0.015, scale: 0.76, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.16, x: cx, y: cy, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: Math.max(0.20, colorAt - s), x: cx, y: cy, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
        // Phase B: Cascading full-color wave snap!
        layers.push({
          id: `bwc-col-${idx + 1}`,
          kind: "media",
          zIndex: 24,
          startTimeSec: colorAt,
          endTimeSec: dur,
          widthNorm: cellW,
          heightNorm: cellH,
          mediaId: item.id,
          frameStyle: "none",
          mask: "none",
          filterPreset: "natural",
          filterIntensity: 1,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: cx, y: cy, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.28, x: cx, y: cy, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: Math.max(0.3, dur - colorAt), x: cx, y: cy, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    }

    layers.push(
      titleLayer("bwc-title", titleText || "HAPPY BIRTHDAY", introEnd, dur, "#FFFFFF", 0.50, 0.92, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "HAPPY BIRTHDAY", colorSnap),
      totalDurationSec: dur,
      defaultFilter: "natural",
      flashTimesSec: [colorSnap],
    };
  }

  // 01B8. Life in 365 (life-in-365) — Golden-hour opening with "life in / 365 / days" -> rapid monthly highlight cuts
  if (styleId === "life-in-365") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#0B0B0E", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 16) * dur).toFixed(2));
    const introEnd = sc(3.8);

    const openItem = nextMediaItem(cursor);
    if (openItem) {
      layers.push({
        id: "l365-open",
        kind: "media",
        zIndex: 20,
        startTimeSec: 0,
        endTimeSec: introEnd,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: openItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: introEnd, x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("l365-top", "life in", 0.25, introEnd, "#FFFFFF", 0.41, 0.58, 60)
    );
    layers.push(
      titleLayer("l365-num", titleText || "365", 0.35, introEnd, "#F5D76E", 0.475, 1.45, 60)
    );
    layers.push(
      titleLayer("l365-sub", closingText || "days", 0.55, introEnd, "#FFFFFF", 0.535, 0.72, 60)
    );

    const cutCount = Math.max(10, Math.min(20, Math.max(mediaItems.length, 12)));
    const cutSpan = Math.max(1.5, dur - introEnd);
    const slotDur = cutSpan / cutCount;
    for (let i = 0; i < cutCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((introEnd + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.04).toFixed(2));
      layers.push({
        id: `l365-cut-${i + 1}`,
        kind: "media",
        zIndex: 22 + (i % 4),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.2, e - s), x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("l365-jan", "JANUARY", introEnd + 0.2, Math.min(dur, introEnd + 2.2), "#FFFFFF", 0.50, 1.05, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "365 days", introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B9. Memory Orbit (memory-orbit) — 3D curved cylinder ring of rounded cards around "My 2026" -> hero card pop-out -> orbit resume
  if (styleId === "memory-orbit") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#050507", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 24) * dur).toFixed(2));
    const popStart = sc(6.5);
    const popEnd = sc(11.5);

    // Curved 3D orbiting ring of 12 cards (3 rows x 4 columns)
    const ringRows = 3;
    const ringCols = 4;
    for (let r = 0; r < ringRows; r++) {
      for (let c = 0; c < ringCols; c++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const idx = r * ringCols + c;
        const colNorm = c - 1.5;
        const rowNorm = r - 1;
        const colEnd = colNorm - 0.85;
        const x1 = Number((0.5 + colNorm * 0.225).toFixed(3));
        const x2 = Number((0.5 + colEnd * 0.225).toFixed(3));
        const y1 = Number((0.5 + rowNorm * 0.24 - Math.abs(colNorm) * rowNorm * 0.016).toFixed(3));
        const y2 = Number((0.5 + rowNorm * 0.24 - Math.abs(colEnd) * rowNorm * 0.016).toFixed(3));
        const skew1 = Number((colNorm * rowNorm * 4.8).toFixed(2));
        const skew2 = Number((colEnd * rowNorm * 4.8).toFixed(2));
        const s1 = Number((0.98 - Math.abs(colNorm) * 0.05).toFixed(2));
        const s2 = Number((0.98 - Math.abs(colEnd) * 0.05).toFixed(2));
        layers.push({
          id: `orbit-card-${idx + 1}`,
          kind: "media",
          zIndex: 18 + (r === 1 ? 2 : 0),
          startTimeSec: 0,
          endTimeSec: dur,
          widthNorm: 0.195,
          heightNorm: 0.195,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: x1, y: y1, scale: s1, rotationDeg: 0, skewYDeg: skew1, opacity: 0.94, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: popStart, x: x2, y: y2, scale: s2, rotationDeg: 0, skewYDeg: skew2, opacity: 0.30, clipProgress: 1, easing: "linear" },
            { timeOffsetSec: popEnd, x: x2, y: y2, scale: s2, rotationDeg: 0, skewYDeg: skew2, opacity: 0.96, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: dur, x: x1, y: y1, scale: s1, rotationDeg: 0, skewYDeg: skew1, opacity: 0.96, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    }

    layers.push(
      titleLayer("orbit-title", titleText || "My 2026", 0.3, dur, "#FFFFFF", 0.485, 1.15, 50)
    );
    layers.push(
      titleLayer("orbit-sub", "30 Memories", 0.45, dur, "rgba(255,255,255,0.72)", 0.53, 0.42, 50)
    );

    // Featured Hero Card pop-out in foreground (6.5s..11.5s)
    const heroItem = nextMediaItem(cursor);
    if (heroItem) {
      const pSpan = Math.max(1.0, popEnd - popStart);
      layers.push({
        id: "orbit-hero-card",
        kind: "media",
        zIndex: 60,
        startTimeSec: popStart,
        endTimeSec: popEnd,
        widthNorm: 0.72,
        heightNorm: 0.56,
        mediaId: heroItem.id,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.52, scale: 0.65, rotationDeg: -2, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.5, pSpan - 0.35), x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: pSpan, x: 0.5, y: 0.5, scale: 0.78, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "My 2026", popStart),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B10. Summer Evening (summer-evening) — Black intro ("summer" -> "one summer evening") -> 2x4 rounded-square grid
  if (styleId === "summer-evening") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#09090B", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 12) * dur).toFixed(2));
    const gridStart = sc(1.8);

    const cols = 2;
    const rows = 4;
    const stagger = (dur - gridStart - 1.2) / (cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const idx = r * cols + c;
        const s = Number((gridStart + idx * stagger).toFixed(2));
        const cx = c === 0 ? 0.265 : 0.735;
        const cy = 0.145 + r * 0.235;
        layers.push({
          id: `se-tile-${idx + 1}`,
          kind: "media",
          zIndex: 20,
          startTimeSec: s,
          endTimeSec: dur,
          widthNorm: 0.445,
          heightNorm: 0.215,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: cx, y: cy, scale: 0.88, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.28, x: cx, y: cy, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: Math.max(0.35, dur - s), x: cx, y: cy, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    }

    layers.push(
      titleLayer("se-intro-gold", "summer", 0.15, gridStart, "#F5D76E", 0.50, 0.85, 65)
    );
    layers.push(
      titleLayer("se-title-main", titleText || "one summer evening", gridStart, dur, "#FFFFFF", 0.34, 0.72, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "one summer evening", gridStart),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01B11. 2026 Tunnel (tunnel-2026) — Concentric 3D photo tunnel around "THANKYOU / 2025" -> "WELCOME / 2026" -> rapid celebratory cuts
  if (styleId === "tunnel-2026") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#070709", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 15) * dur).toFixed(2));
    const tunnelEnd = sc(7.5);
    const morphAt = sc(3.8);

    const rings = [
      { count: 16, rx: 0.48, ry: 0.44, w: 0.21, h: 0.16 },
      { count: 14, rx: 0.32, ry: 0.29, w: 0.17, h: 0.13 },
      { count: 10, rx: 0.17, ry: 0.15, w: 0.125, h: 0.095 },
    ];
    rings.forEach((ring, rIdx) => {
      for (let i = 0; i < ring.count; i++) {
        const item = nextMediaItem(cursor);
        if (!item) break;
        const angle = (i / ring.count) * Math.PI * 2;
        const x1 = Number((0.5 + Math.cos(angle) * ring.rx * 0.72).toFixed(3));
        const y1 = Number((0.5 + Math.sin(angle) * ring.ry * 0.72).toFixed(3));
        const x2 = Number((0.5 + Math.cos(angle) * ring.rx * 1.12).toFixed(3));
        const y2 = Number((0.5 + Math.sin(angle) * ring.ry * 1.12).toFixed(3));
        const rot = Number((((angle * 180) / Math.PI) * 0.24).toFixed(1));
        layers.push({
          id: `tunnel-r${rIdx}-${i + 1}`,
          kind: "media",
          zIndex: 24 - rIdx * 2,
          startTimeSec: 0,
          endTimeSec: tunnelEnd,
          widthNorm: ring.w,
          heightNorm: ring.h,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
          keyframes: [
            { timeOffsetSec: 0, x: x1, y: y1, scale: 0.68, rotationDeg: rot, opacity: 0.45, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: tunnelEnd * 0.45, x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5, scale: 1.0, rotationDeg: rot, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: tunnelEnd, x: x2, y: y2, scale: 1.16, rotationDeg: rot, opacity: 0.95, clipProgress: 1, easing: "linear" },
          ],
        });
      }
    });

    layers.push(
      titleLayer("tunnel-sub-1", "THANKYOU", 0.15, morphAt, "rgba(255,255,255,0.85)", 0.455, 0.45, 60)
    );
    layers.push(
      titleLayer("tunnel-yr-1", "2025", 0.15, morphAt, "#FFFFFF", 0.51, 1.32, 60)
    );
    layers.push(
      titleLayer("tunnel-sub-2", "WELCOME", morphAt, tunnelEnd, "rgba(255,255,255,0.85)", 0.455, 0.45, 60)
    );
    layers.push(
      titleLayer("tunnel-yr-2", titleText || "2026", morphAt, tunnelEnd, "#FFFFFF", 0.51, 1.32, 60)
    );

    const cutCount = Math.max(8, Math.min(16, Math.max(mediaItems.length, 8)));
    const cutSpan = Math.max(1.5, dur - tunnelEnd);
    const slotDur = cutSpan / cutCount;
    for (let i = 0; i < cutCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((tunnelEnd + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.04).toFixed(2));
      layers.push({
        id: `tunnel-cut-${i + 1}`,
        kind: "media",
        zIndex: 28 + (i % 3),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.42, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.2, e - s), x: 0.5, y: 0.5, scale: 1.07, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "2026", tunnelEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [morphAt],
    };
  }

  // 01B12. Special Date (date-calendar) — Exact match: Black arch calendar ("Happy Anniversary / 11 / December" + Mo-Sa grid + 5 radial wedges + 3 white-bordered tiles) -> cream flash -> cross-dissolved "I love you." montage
  if (styleId === "date-calendar") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#000000", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const sc = (t: number) => Number(((t / 19) * dur).toFixed(2));
    const calEnd = sc(6.8);

    // 5 sequential radial arch wedges sweeping from top-left around to the right
    for (let w = 0; w < 5; w++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((0.2 + w * 0.62).toFixed(2));
      layers.push({
        id: `dc-wedge-${w + 1}`,
        kind: "media",
        zIndex: 20 + w,
        startTimeSec: s,
        endTimeSec: calEnd,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: "natural",
        filterIntensity: 1,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.96, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.30, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    // 3 white-bordered rectangular tiles on lower-right appearing after the arch
    const rightTiles = [
      { x: 0.66, y: 0.535, w: 0.20, h: 0.125, s: 3.35 },
      { x: 0.87, y: 0.545, w: 0.21, h: 0.155, s: 3.95 },
      { x: 0.87, y: 0.715, w: 0.21, h: 0.155, s: 4.55 },
    ];
    rightTiles.forEach((rt, idx) => {
      const item = nextMediaItem(cursor);
      if (!item) return;
      layers.push({
        id: `dc-rect-${idx + 1}`,
        kind: "media",
        zIndex: 28 + idx,
        startTimeSec: rt.s,
        endTimeSec: calEnd,
        widthNorm: rt.w,
        heightNorm: rt.h,
        mediaId: item.id,
        frameStyle: "editorial-border",
        mask: "none",
        filterPreset: "natural",
        filterIntensity: 1,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: rt.x, y: rt.y + 0.02, scale: 0.88, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.28, x: rt.x, y: rt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    });

    // Left-column typography & calendar grid ("11" pops in dramatically right before the flash!)
    layers.push({
      id: "dc-header",
      kind: "text",
      zIndex: 45,
      startTimeSec: 0.12,
      endTimeSec: calEnd,
      widthNorm: 0.44,
      heightNorm: 0.14,
      text: titleText || "Happy Anniversary",
      textStyle: { fontFamily: "serif", color: "#FFFFFF", position: "center", animation: "letter-reveal", sizeScale: 0.78 },
      keyframes: [
        { timeOffsetSec: 0, x: 0.24, y: 0.34, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.30, x: 0.24, y: 0.34, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    layers.push({
      id: "dc-day",
      kind: "text",
      zIndex: 46,
      startTimeSec: Math.max(1.2, calEnd - 1.1),
      endTimeSec: calEnd,
      widthNorm: 0.35,
      heightNorm: 0.12,
      text: dateLabel || "11",
      textStyle: { fontFamily: "serif", color: "#FFFFFF", position: "center", animation: "letter-reveal", sizeScale: 1.42 },
      keyframes: [
        { timeOffsetSec: 0, x: 0.24, y: 0.44, scale: 0.70, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.30, x: 0.24, y: 0.44, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    layers.push({
      id: "dc-month",
      kind: "text",
      zIndex: 45,
      startTimeSec: 0.18,
      endTimeSec: calEnd,
      widthNorm: 0.42,
      heightNorm: 0.10,
      text: "December",
      textStyle: { fontFamily: "serif", color: "rgba(255,255,255,0.90)", position: "center", animation: "letter-reveal", sizeScale: 0.72 },
      keyframes: [
        { timeOffsetSec: 0, x: 0.24, y: 0.52, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.30, x: 0.24, y: 0.52, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    layers.push({
      id: "dc-cal-grid",
      kind: "date-calendar-hud",
      zIndex: 46,
      startTimeSec: 0.22,
      endTimeSec: calEnd,
      widthNorm: 1,
      heightNorm: 1,
      text: dateLabel || "11",
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.30, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    // Warm cream flash bridging calendar arch into full-screen montage
    layers.push({
      id: "dc-flash",
      kind: "flash",
      zIndex: 70,
      startTimeSec: calEnd - 0.12,
      endTimeSec: calEnd + 0.25,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: 0.12, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 0.96, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.37, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
      ],
    });

    // Part 2: Full-screen golden-hour cuts with smooth 0.45s cross-dissolve overlaps + "I love you."
    const cutCount = Math.max(5, Math.min(8, Math.max(mediaItems.length, 5)));
    const cutSpan = Math.max(1.5, dur - calEnd);
    const slotDur = cutSpan / cutCount;
    for (let i = 0; i < cutCount; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((calEnd + i * slotDur).toFixed(2));
      const e = Number(Math.min(dur, s + slotDur + 0.45).toFixed(2));
      const span = Math.max(0.5, e - s);
      layers.push({
        id: `dc-cut-${i + 1}`,
        kind: "media",
        zIndex: 25 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity: 0.6,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: i === 0 ? 1 : 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.min(0.45, span * 0.35), x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: span, x: 0.5, y: 0.5, scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("dc-love-text", closingText || "I love you.", calEnd + 0.25, dur, "#FFFFFF", 0.50, 0.92, 65)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "Happy Anniversary", calEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [calEnd],
    };
  }

  // 01B13. Monthly Flip (polaroid-flip) — Sunset backdrop + "Our 2026 recap" + 12-month Polaroid deck flipping one-by-one
  if (styleId === "polaroid-flip") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [bg("#160F18", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];

    const bgItem = nextMediaItem(cursor);
    if (bgItem) {
      layers.push({
        id: "pf-backdrop",
        kind: "media",
        zIndex: 8,
        startTimeSec: 0,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: bgItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: "golden-glow",
        filterIntensity: 0.75,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.04, rotationDeg: 0, opacity: 0.85, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: dur, x: 0.5, y: 0.5, scale: 1.12, rotationDeg: 0, opacity: 0.85, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("pf-header", titleText || "Our 2026 recap", 0.15, dur, "#FFFFFF", 0.165, 1.05, 65)
    );

    // Fanned stack of Polaroids behind the active deck (matches reference card fan)
    for (let d = 0; d < 4; d++) {
      const fanItem = mediaItems[(d + 2) % Math.max(1, mediaItems.length)];
      if (!fanItem) continue;
      layers.push({
        id: `pf-fan-${d + 1}`,
        kind: "media",
        zIndex: 14 + d,
        startTimeSec: 0,
        endTimeSec: dur,
        widthNorm: 0.60,
        heightNorm: 0.50,
        mediaId: fanItem.id,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.53 + d * 0.024, y: 0.53 + d * 0.01, scale: 0.95 - d * 0.02, rotationDeg: 4 + d * 3, opacity: 0.92, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    const cardDur = dur / months.length;
    for (let i = 0; i < months.length; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const s = Number((i * cardDur).toFixed(2));
      const e = Number(Math.min(dur, s + cardDur + 0.28).toFixed(2));
      const span = Math.max(0.5, e - s);
      const tilt = ((i % 3) - 1) * 3.5;
      layers.push({
        id: `pf-card-${i + 1}`,
        kind: "media",
        zIndex: 25 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.62,
        heightNorm: 0.52,
        mediaId: item.id,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.52, y: 0.58, scale: 0.82, rotationDeg: tilt - 6, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.min(0.32, span * 0.28), x: 0.5, y: 0.52, scale: 1.02, rotationDeg: tilt, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.35, span - 0.28), x: 0.5, y: 0.52, scale: 1.0, rotationDeg: tilt, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: span, x: 0.42, y: 0.56, scale: 0.88, rotationDeg: tilt + 10, opacity: i === months.length - 1 ? 1 : 0, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
      layers.push({
        id: `pf-month-${i + 1}`,
        kind: "text",
        zIndex: 55,
        startTimeSec: s + 0.08,
        endTimeSec: Math.max(s + 0.25, e - 0.12),
        widthNorm: 0.50,
        heightNorm: 0.06,
        text: months[i],
        textStyle: { fontFamily: "serif", color: "#2A2130", position: "center", animation: "letter-reveal", sizeScale: 0.62 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.745, scale: 0.95, rotationDeg: tilt, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.22, x: 0.5, y: 0.745, scale: 1.0, rotationDeg: tilt, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText || "Our 2026 recap", dur * 0.35),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01C. Rolling Stack (rolling-stack) — Exact continuous upward-scrolling 3-panel stack + centered title
  if (styleId === "rolling-stack") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#0E0B12", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    const panelH = 0.34;
    const speed = 0.145;
    const yExit = -panelH * 0.55;
    const yEnter = 1 + panelH * 0.55;
    const totalScroll = Math.max(8, Math.ceil(dur / (panelH / speed)) + 3);

    for (let i = 0; i < totalScroll; i++) {
      const item = nextMediaItem(cursor);
      if (!item) break;
      const yAtZero = panelH * (i + 0.5);
      let sTime = 0;
      let startY = yAtZero;
      if (yAtZero > yEnter) {
        sTime = Number(((yAtZero - yEnter) / speed).toFixed(2));
        startY = yEnter;
      }
      if (sTime >= dur - 0.1) break;
      const eTime = Number(
        Math.min(dur, sTime + Math.abs(startY - yExit) / speed).toFixed(2)
      );
      const endY = Number((startY - (eTime - sTime) * speed).toFixed(3));

      layers.push({
        id: `rs-slot-${i + 1}`,
        kind: "media",
        zIndex: 10 + (i % 4),
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm: 1,
        heightNorm: panelH,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: Number(startY.toFixed(3)), scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: Number((eTime - sTime).toFixed(2)), x: 0.5, y: endY, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(
      titleLayer("text-main-title", titleText, 0.15, dur - 0.3, "#F7E59A", 0.48, 1.15, 45)
    );
    layers.push(
      titleLayer("closing-text", closingText, Math.max(0.5, dur - 2.2), dur, "#FAF6EF", 0.62, 0.85, 45)
    );
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, 1.5),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01D. Nocturne Collage (nocturne-collage) — Exact dark-canvas horizontal band progressive collage + center title
  if (styleId === "nocturne-collage") {
    const activeFilter = filterPreset ?? "cinematic";
    const layers: CompositionLayer[] = [bg("#070609", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const collageEnd = sc(12.2, 15);

    // 8 staggered panels assembling inside the horizontal center band (y: 0.28..0.60)
    const slots = [
      { x: 0.28, y: 0.38, w: 0.42, h: 0.18 },
      { x: 0.72, y: 0.54, w: 0.42, h: 0.18 },
      { x: 0.66, y: 0.38, w: 0.34, h: 0.18 },
      { x: 0.34, y: 0.54, w: 0.38, h: 0.18 },
      { x: 0.13, y: 0.38, w: 0.24, h: 0.18 },
      { x: 0.88, y: 0.38, w: 0.22, h: 0.18 },
      { x: 0.13, y: 0.54, w: 0.24, h: 0.18 },
      { x: 0.88, y: 0.54, w: 0.22, h: 0.18 },
    ];

    slots.forEach((sp, idx) => {
      const item = nextMediaItem(cursor);
      if (!item) return;
      const enterAt = sc(1.4 + idx * 1.15, 15);
      layers.push({
        id: `nc-panel-${idx + 1}`,
        kind: "media",
        zIndex: 12 + idx,
        startTimeSec: enterAt,
        endTimeSec: collageEnd,
        widthNorm: sp.w,
        heightNorm: sp.h,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: sp.x, y: sp.y, scale: 0.88, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.35, x: sp.x, y: sp.y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    });

    // Persistent warm-ivory editorial title in center
    layers.push(
      titleLayer("text-main-title", titleText, 0.2, collageEnd, "#F5E7C6", 0.46, 1.25, 40)
    );

    // Full-screen closing highlight
    const closeItem = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    if (closeItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "nc-closing-hl",
          mediaItem: closeItem,
          startTimeSec: collageEnd,
          endTimeSec: dur,
          filterPreset: activeFilter,
          zIndex: 45,
        })
      );
    }
    layers.push(titleLayer("closing-text", closingText, collageEnd + 0.2, dur, "#FAF6EF", 0.82, 0.95, 55));
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, sc(2.0, 15)),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01E. Storybook (storybook-scrapbook) — Textured cream paper scrapbook with torn paper & centered portrait
  if (styleId === "storybook-scrapbook") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#EBE3D5", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    // Textured paper journal backdrop + torn paper strip
    layers.push({
      id: "sb-paper-bg",
      kind: "journal-page",
      zIndex: 10,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });

    // Centered portrait hero + orbiting scrapbook frames
    const phase1End = sc(7.0, 20);
    const heroItem = nextMediaItem(cursor);
    if (heroItem) {
      layers.push({
        id: "sb-hero-portrait",
        kind: "media",
        zIndex: 24,
        startTimeSec: sc(1.2, 20),
        endTimeSec: phase1End,
        widthNorm: 0.56,
        heightNorm: 0.44,
        mediaId: heroItem.id,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.56, scale: 0.88, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.55, x: 0.5, y: 0.52, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    // Layered multi-photo scrapbook sequence
    const phase2End = sc(14.0, 20);
    layers.push(
      ...buildAsymmetricEditorialGrid({
        idPrefix: "sb-grid",
        cursor,
        startTimeSec: phase1End,
        endTimeSec: phase2End,
        filterPreset: activeFilter,
        frameStyle: "polaroid",
        zIndexBase: 28,
      })
    );

    // Full-screen highlight + closing Save-the-Date / Celebration card
    const phase3End = sc(17.5, 20);
    const hlItem = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    if (hlItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "sb-hl",
          mediaItem: hlItem,
          startTimeSec: phase2End,
          endTimeSec: phase3End,
          filterPreset: activeFilter,
          zIndex: 38,
        })
      );
    }

    layers.push({
      id: "sb-closing-env",
      kind: "envelope",
      zIndex: 48,
      startTimeSec: phase3End,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      stationeryTheme: "ivory",
      text: closingText,
      secondaryText: recipientName,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.96, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, sc(2.0, 20)),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01F. Beige Minimal (beige-grid) — 2-column staggered Pinterest masonry scroll + pill caption
  if (styleId === "beige-grid") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [bg("#F4F2E4", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    // 2-column staggered masonry cards scrolling gently upward
    const leftCards = [
      { y0: 0.24, h: 0.36 },
      { y0: 0.63, h: 0.38 },
      { y0: 1.04, h: 0.38 },
    ];
    const rightCards = [
      { y0: 0.22, h: 0.32 },
      { y0: 0.58, h: 0.36 },
      { y0: 0.98, h: 0.38 },
    ];

    const addCol = (cards: Array<{ y0: number; h: number }>, cx: number, colId: string) => {
      cards.forEach((c, idx) => {
        const item = nextMediaItem(cursor);
        if (!item) return;
        const enterAt = Number(Math.min(1.2, idx * 0.15).toFixed(2));
        layers.push({
          id: `bg-${colId}-${idx + 1}`,
          kind: "media",
          zIndex: 12 + idx,
          startTimeSec: enterAt,
          endTimeSec: dur,
          widthNorm: 0.45,
          heightNorm: c.h,
          mediaId: item.id,
          frameStyle: "none",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity: 0.88,
          keyframes: [
            { timeOffsetSec: 0, x: cx, y: c.y0, scale: 0.96, rotationDeg: 0, opacity: 0.2, clipProgress: 1, easing: "ease-out-cubic" },
            { timeOffsetSec: 0.5, x: cx, y: c.y0 - 0.02, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
            { timeOffsetSec: Math.max(1, dur - enterAt), x: cx, y: c.y0 - 0.28, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        });
      });
    };

    addCol(leftCards, 0.26, "L");
    addCol(rightCards, 0.74, "R");

    // Bottom minimalist pill caption
    layers.push({
      id: "bg-pill-bg",
      kind: "shape",
      zIndex: 45,
      startTimeSec: 0.4,
      endTimeSec: dur,
      widthNorm: 0.62,
      heightNorm: 0.055,
      backgroundColor: "#FAF8EE",
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.88, scale: 1, rotationDeg: 0, opacity: 0.94, clipProgress: 1, easing: "linear" },
      ],
    });
    layers.push(
      titleLayer("text-main-title", titleText.toUpperCase(), 0.4, dur, "#302536", 0.88, 0.82, 50)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, 1.5),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01G. Noir Editorial (noir-editorial) — Gold opening -> 2x3 B&W/Gold grid + dark milestone card -> monochrome closing
  if (styleId === "noir-editorial") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#161417", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    const openEnd = sc(3.0, 12.8);
    const gridEnd = sc(9.6, 12.8);

    // Opening golden full-screen highlight
    const openItem = nextMediaItem(cursor);
    if (openItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "ne-open",
          mediaItem: openItem,
          startTimeSec: 0,
          endTimeSec: openEnd,
          filterPreset: "golden-glow",
          zIndex: 14,
        })
      );
    }
    layers.push(
      titleLayer("text-main-title", titleText, 0.2, openEnd, "#FAF6EF", 0.48, 1.05, 40)
    );

    // 2x3 editorial grid (5 photos in B&W/Gold + 1 dark typography card at col 2, row 2)
    const cells = [
      { x: 0.25, y: 0.167, mono: false },
      { x: 0.75, y: 0.167, mono: true },
      { x: 0.25, y: 0.5, mono: true },
      // (0.75, 0.5) is the dark milestone card
      { x: 0.25, y: 0.833, mono: true },
      { x: 0.75, y: 0.833, mono: false },
    ];
    cells.forEach((cell, idx) => {
      const item = nextMediaItem(cursor);
      if (!item) return;
      const enterAt = Number((openEnd + idx * 0.18).toFixed(2));
      layers.push({
        id: `ne-cell-${idx + 1}`,
        kind: "media",
        zIndex: 20 + idx,
        startTimeSec: enterAt,
        endTimeSec: gridEnd,
        widthNorm: 0.495,
        heightNorm: 0.33,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: cell.mono ? "monochrome" : "golden-glow",
        filterIntensity: 0.95,
        keyframes: [
          { timeOffsetSec: 0, x: cell.x, y: cell.y, scale: 0.95, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.35, x: cell.x, y: cell.y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    });

    // Dark editorial typography tile at (0.75, 0.5)
    layers.push({
      id: "ne-typo-card",
      kind: "shape",
      zIndex: 26,
      startTimeSec: openEnd,
      endTimeSec: gridEnd,
      widthNorm: 0.495,
      heightNorm: 0.33,
      backgroundColor: "#1B191C",
      keyframes: [
        { timeOffsetSec: 0, x: 0.75, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    if (titleText.trim()) {
      layers.push({
        id: "ne-typo-text",
        kind: "text",
        zIndex: 32,
        startTimeSec: openEnd + 0.1,
        endTimeSec: gridEnd,
        widthNorm: 0.44,
        heightNorm: 0.28,
        text: titleText.trim(),
        textStyle: {
          fontFamily: "serif",
          color: "#EAE2D3",
          position: "center",
          animation: "fade-in",
          sizeScale: 1.05,
        },
        keyframes: [
          { timeOffsetSec: 0, x: 0.75, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    // Closing monochrome full-screen highlight
    const closeItem = nextMediaItem(cursor) ?? openItem;
    if (closeItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "ne-close",
          mediaItem: closeItem,
          startTimeSec: gridEnd,
          endTimeSec: dur,
          filterPreset: "monochrome",
          zIndex: 40,
        })
      );
    }
    layers.push(titleLayer("closing-text", closingText, gridEnd + 0.15, dur, "#FAF6EF", 0.5, 1.0, 50));

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, openEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01H. Polaroid Dump (polaroid-dump) — Textured paper + progressive polaroid collage + centered white script
  if (styleId === "polaroid-dump") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [bg("#F6F4EF", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    const spots = [
      { x: 0.24, y: 0.16, w: 0.44, h: 0.28 },
      { x: 0.74, y: 0.15, w: 0.48, h: 0.26 },
      { x: 0.72, y: 0.34, w: 0.46, h: 0.28 },
      { x: 0.26, y: 0.42, w: 0.44, h: 0.30 },
      { x: 0.72, y: 0.62, w: 0.48, h: 0.34 },
      { x: 0.25, y: 0.72, w: 0.46, h: 0.34 },
      { x: 0.74, y: 0.88, w: 0.46, h: 0.24 },
    ];

    spots.forEach((sp, idx) => {
      const item = nextMediaItem(cursor);
      if (!item) return;
      const enterAt = Number((0.4 + idx * sc(0.68, 6.6)).toFixed(2));
      layers.push({
        id: `pd-card-${idx + 1}`,
        kind: "media",
        zIndex: 14 + idx,
        startTimeSec: enterAt,
        endTimeSec: dur,
        widthNorm: sp.w,
        heightNorm: sp.h,
        mediaId: item.id,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity: 0.9,
        keyframes: [
          { timeOffsetSec: 0, x: sp.x, y: sp.y + 0.04, scale: 0.88, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "spring-pop" },
          { timeOffsetSec: 0.32, x: sp.x, y: sp.y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    });

    layers.push(
      titleLayer("text-main-title", titleText, 0.1, dur, "#FFFFFF", 0.5, 1.15, 55)
    );

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, 1.2),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01I. Flash Recap (flash-recap) — Continuing 3-band stacked full-width vintage 35mm flash panels with diagonal peel-out
  if (styleId === "flash-recap") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#0D0B0A", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const cycleCount = Math.max(3, Math.ceil(Math.max(1, mediaItems.length) / 3));
    const perCycle = dur / cycleCount;
    const bandYs = [0.168, 0.5, 0.832];

    for (let cIdx = 0; cIdx < cycleCount; cIdx++) {
      const cycStart = Number((cIdx * perCycle).toFixed(2));
      const cycEnd = Number(
        (cIdx === cycleCount - 1 ? dur : (cIdx + 1) * perCycle).toFixed(2)
      );
      const cycDur = Math.max(1.8, cycEnd - cycStart);
      const peelStart = Math.max(0.8, cycDur - 0.68);
      bandYs.forEach((by, bIdx) => {
        const item = nextMediaItem(cursor);
        if (!item) return;
        const peelDir = bIdx === 0 ? -1 : bIdx === 2 ? 1 : -0.6;
        layers.push({
          id: `fr-c${cIdx}-b${bIdx}`,
          kind: "media",
          zIndex: 10 + cIdx * 4 + bIdx,
          startTimeSec: cycStart,
          endTimeSec: cycEnd,
          widthNorm: 1.0,
          heightNorm: 0.334,
          mediaId: item.id,
          frameStyle: "none",
          mask: "none",
          filterPreset: activeFilter,
          filterIntensity,
          keyframes: [
            {
              timeOffsetSec: 0,
              x: 0.5,
              y: by,
              scale: 1.02,
              rotationDeg: 0,
              opacity: cIdx === 0 ? 1 : 0.88,
              clipProgress: 1,
              easing: "ease-out-cubic",
            },
            {
              timeOffsetSec: Math.min(0.45, peelStart * 0.3),
              x: 0.5,
              y: by,
              scale: 1.04,
              rotationDeg: 0,
              opacity: 1,
              clipProgress: 1,
              easing: "linear",
            },
            {
              timeOffsetSec: peelStart,
              x: 0.5,
              y: by,
              scale: 1.04,
              rotationDeg: 0,
              opacity: 1,
              clipProgress: 1,
              easing: "ease-in-out-sine",
            },
            {
              timeOffsetSec: cycDur,
              x: cIdx === cycleCount - 1 ? 0.5 : 0.5 + peelDir * 1.15,
              y: cIdx === cycleCount - 1 ? by : by + peelDir * 0.14,
              scale: 1.0,
              rotationDeg: cIdx === cycleCount - 1 ? 0 : peelDir * 14,
              opacity: cIdx === cycleCount - 1 ? 1 : 0.15,
              clipProgress: 1,
              easing: "ease-out-cubic",
            },
          ],
        });
      });

      if ((cIdx === 0 || cIdx === cycleCount - 1) && titleText.trim()) {
        layers.push(
          titleLayer(
            `fr-title-${cIdx}`,
            titleText,
            cycStart + 0.15,
            cycEnd - 0.45,
            "#F4EFE6",
            0.5,
            1.15,
            40
          )
        );
      }
    }

    layers.push(grain(dur));
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, perCycle),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: Array.from({ length: cycleCount }, (_, i) =>
        Number((i * perCycle + 0.1).toFixed(2))
      ),
    };
  }

  // 01J. Sunlit Days (sunlit-days) — Coastal linen cross-dissolves -> 2x3 progressive linen grid -> closing highlight
  if (styleId === "sunlit-days") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [bg("#EAE5DC", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const act1End = sc(9.2, 18.5);
    const act2End = sc(15.2, 18.5);

    // Act 1: 5 dreamy full-screen cross-dissolving coastal shots
    const act1Slices = 5;
    const sliceDur = act1End / act1Slices;
    for (let i = 0; i < act1Slices; i++) {
      const item = nextMediaItem(cursor);
      if (!item) continue;
      const st = Number((i * sliceDur).toFixed(2));
      const en = Number(Math.min(act1End + 0.35, (i + 1) * sliceDur + 0.35).toFixed(2));
      layers.push({
        id: `sd-a1-${i}`,
        kind: "media",
        zIndex: 8 + i,
        startTimeSec: st,
        endTimeSec: en,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: i === 0 ? 1 : 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: Math.max(0.5, en - st), x: 0.5, y: 0.5, scale: 1.09, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    // Act 2: Warm linen backdrop + 2x3 progressive grid cells popping in sequentially
    layers.push({
      id: "sd-grid-bg",
      kind: "background",
      zIndex: 20,
      startTimeSec: act1End,
      endTimeSec: act2End,
      widthNorm: 1,
      heightNorm: 1,
      backgroundColor: "#EAE5DC",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const gridOrder = [
      { cx: 0.25, cy: 0.168 },
      { cx: 0.75, cy: 0.5 },
      { cx: 0.25, cy: 0.832 },
      { cx: 0.75, cy: 0.168 },
      { cx: 0.75, cy: 0.832 },
      { cx: 0.25, cy: 0.5 },
    ];
    gridOrder.forEach((cell, idx) => {
      const item = nextMediaItem(cursor);
      if (!item) return;
      const enter = Number((act1End + idx * 0.42).toFixed(2));
      layers.push({
        id: `sd-grid-${idx}`,
        kind: "media",
        zIndex: 22 + idx,
        startTimeSec: enter,
        endTimeSec: act2End,
        widthNorm: 0.5,
        heightNorm: 0.334,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: cell.cx, y: cell.cy, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.28, x: cell.cx, y: cell.cy, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    });

    // Act 3: Closing full-screen sunlit highlight
    const closingItem = nextMediaItem(cursor);
    if (closingItem) {
      layers.push({
        id: "sd-closing",
        kind: "media",
        zIndex: 35,
        startTimeSec: act2End,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: closingItem.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: Math.max(0.5, dur - act2End), x: 0.5, y: 0.5, scale: 1.1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    if (titleText.trim()) {
      layers.push(
        titleLayer("sd-title", titleText, 0.2, dur - 0.2, "#FAF8F4", 0.5, 1.1, 45)
      );
    }
    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, sliceDur),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 01K. Vows & Trio (vows-trio) — Groom, Bride & Together scrapbook story with customizable names & text
  if (styleId === "vows-trio") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#EFE7DC", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);
    const groomItem = nextMediaItem(cursor);
    const brideItem = nextMediaItem(cursor) ?? groomItem;
    const togetherItem = nextMediaItem(cursor) ?? brideItem;

    const a1End = Number((dur * 0.16).toFixed(2));
    const a2End = Number((dur * 0.44).toFixed(2));
    const a3End = Number((dur * 0.58).toFixed(2));
    const a4End = Number((dur * 0.82).toFixed(2));

    // Subtle cream scrapbook paper texture across all acts
    layers.push({
      id: "vt-journal-paper",
      kind: "journal-page",
      zIndex: 4,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      stationeryTheme: "ivory",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 0.45, clipProgress: 1, easing: "linear" }],
    });

    if (titleText.trim()) {
      layers.push(
        titleLayer("vt-opening", titleText.trim(), 0.15, a1End, "#8E2438", 0.48, 1.05, 45)
      );
    }

    // Act 2: Groom Polaroid
    if (groomItem) {
      layers.push({
        id: "vt-groom-photo",
        kind: "media",
        zIndex: 14,
        startTimeSec: a1End,
        endTimeSec: a2End,
        widthNorm: 0.68,
        heightNorm: 0.52,
        mediaId: groomItem.id,
        frameStyle: "polaroid",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.54, scale: 0.9, rotationDeg: -3, opacity: 0.75, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.25, x: 0.5, y: 0.5, scale: 1, rotationDeg: -1.5, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.5, a2End - a1End), x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
      layers.push({
        id: "vt-groom-tape",
        kind: "washi-tape",
        zIndex: 18,
        startTimeSec: a1End + 0.1,
        endTimeSec: a2End,
        widthNorm: 0.24,
        heightNorm: 0.05,
        keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.24, scale: 1, rotationDeg: -4, opacity: 0.85, clipProgress: 1, easing: "linear" }],
      });
    }
    if (recipientName?.trim()) {
      layers.push(
        titleLayer("vt-groom-name", recipientName.trim(), a1End + 0.15, a2End, "#8E2438", 0.84, 0.95, 46)
      );
    }

    // Act 3: Heart / Torn Paper Meet Cut (using togetherItem softly masked in heart)
    if (togetherItem) {
      layers.push({
        id: "vt-meet-heart",
        kind: "media",
        zIndex: 20,
        startTimeSec: a2End,
        endTimeSec: a3End,
        widthNorm: 0.78,
        heightNorm: 0.46,
        mediaId: togetherItem.id,
        frameStyle: "none",
        mask: "heart",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.75, rotationDeg: 0, opacity: 0, clipProgress: 0.5, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    // Act 4: Bride Polaroid
    if (brideItem) {
      layers.push({
        id: "vt-bride-photo",
        kind: "media",
        zIndex: 24,
        startTimeSec: a3End,
        endTimeSec: a4End,
        widthNorm: 0.68,
        heightNorm: 0.52,
        mediaId: brideItem.id,
        frameStyle: "polaroid",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.56, scale: 0.86, rotationDeg: 3, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.4, x: 0.5, y: 0.5, scale: 1, rotationDeg: 1.5, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(0.5, a4End - a3End), x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }
    if (dateLabel?.trim()) {
      layers.push(
        titleLayer("vt-bride-name", dateLabel.trim(), a3End + 0.15, a4End, "#8E2438", 0.84, 0.95, 46)
      );
    }

    // Act 5: Together Finale (+ any extra uploaded photos!)
    const extraCount = Math.max(1, mediaItems.length - 2);
    const finaleSpan = (dur - a4End) / extraCount;
    for (let e = 0; e < extraCount; e++) {
      const fItem = e === 0 ? togetherItem : nextMediaItem(cursor);
      if (!fItem) continue;
      const st = Number((a4End + e * finaleSpan).toFixed(2));
      const en = Number((e === extraCount - 1 ? dur : a4End + (e + 1) * finaleSpan).toFixed(2));
      layers.push({
        id: `vt-together-${e}`,
        kind: "media",
        zIndex: 30 + e,
        startTimeSec: st,
        endTimeSec: en,
        widthNorm: 0.86,
        heightNorm: 0.68,
        mediaId: fItem.id,
        frameStyle: "polaroid",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.35, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }
    if (closingText.trim()) {
      layers.push(
        titleLayer("vt-closing", closingText.trim(), a4End + 0.2, dur, "#8E2438", 0.86, 0.95, 48)
      );
    }

    return {
      compositionLayers: layers,
      scenes: companionScenes(mediaItems, dur, titleText, a2End - a1End),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 02. Press Play — Realistic cassette + magnetic tape unspooling into a photo tape strip
  if (styleId === "press-play") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#18141C", dur)];
    const deckEnd = sc(3.6, 15);
    layers.push({
      id: "retro-cassette-deck",
      kind: "cassette",
      zIndex: 40,
      startTimeSec: 0,
      endTimeSec: deckEnd,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText || occasionLabel,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: deckEnd - 0.4, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: deckEnd, x: 0.5, y: 0.25, scale: 0.85, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });

    // Dark magnetic tape ribbon bar + continuous connected photo frames pulled by the tape
    const tapeEnd = sc(13.6, 15);
    const tapeStart = sc(2.7, 15);
    const slots = Math.max(5, Math.min(24, count));
    const travelDur = Math.max(1.8, (tapeEnd - tapeStart) * 0.36);
    const stagger = (tapeEnd - tapeStart) / slots;

    layers.push({
      id: "magnetic-tape-rail-top",
      kind: "shape",
      zIndex: 25,
      startTimeSec: tapeStart,
      endTimeSec: tapeEnd,
      widthNorm: 1,
      heightNorm: 0.035,
      backgroundColor: "#261F2B",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.24, scale: 1, rotationDeg: 0, opacity: 0.95, clipProgress: 1, easing: "linear" }],
    });
    layers.push({
      id: "magnetic-tape-rail-bot",
      kind: "shape",
      zIndex: 25,
      startTimeSec: tapeStart,
      endTimeSec: tapeEnd,
      widthNorm: 1,
      heightNorm: 0.035,
      backgroundColor: "#261F2B",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.76, scale: 1, rotationDeg: 0, opacity: 0.95, clipProgress: 1, easing: "linear" }],
    });

    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = tapeStart + i * stagger;
      layers.push({
        id: `pp-tape-frame-${i}`,
        kind: "media",
        zIndex: 20 + (i % 15),
        startTimeSec: s,
        endTimeSec: Math.min(tapeEnd, s + travelDur),
        widthNorm: 0.74,
        heightNorm: 0.48,
        mediaId: mId,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 1.42, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: travelDur, x: -0.42, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, tapeEnd - 0.15, dur, "#FAF6EF", 0.5, 1.1, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, deckEnd), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 03. Counting Memories — Dynamic Number/Word Photo Mosaic Engine
  if (styleId === "counting-memories") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    const mosaic = computeNumberMosaicLayout(milestoneNumber, count);
    const label = `${milestoneNumber} Years · ${titleText}`;

    layers.push(titleLayer("text-subtitle", label, sc(0.4, 20), sc(14.0, 20), "#5B3E96", 0.16, 0.92, 68));

    const mosaicEnd = sc(14.5, 20);
    if (mosaic.mode === "elegant-framed") {
      layers.push(titleLayer("text-main-title", `${milestoneNumber}`, 0, sc(5.5, 20), "#5B3E96", 0.49, 2.1, 65));
    }

    const mosaicPool = selectPhotosForMosaicSlots(mediaItems, mediaAnalyses, mosaic.mode === "mosaic");
    mosaic.slots.forEach((slot, i) => {
      const mId = mosaicPool.length > 0 ? mosaicPool[i % mosaicPool.length].id : pick(i);
      if (!mId) return;
      const enterAt = sc(0.6 + (i / Math.max(1, mosaic.slots.length)) * 5.8, 20);
      layers.push({
        id: `cm-tile-${i}`,
        kind: "media",
        zIndex: slot.zIndex,
        startTimeSec: enterAt,
        endTimeSec: mosaicEnd,
        widthNorm: slot.widthNorm,
        heightNorm: slot.heightNorm,
        mediaId: mId,
        frameStyle: mosaic.mode === "elegant-framed" ? "editorial-border" : "none",
        mask: "rounded",
        filterPreset: "monochrome",
        filterIntensity,
        filterTransitionTo: { preset: activeFilter, atTimeSec: sc(7.8, 20) },
        keyframes: [
          { timeOffsetSec: 0, x: slot.entryFromX, y: slot.entryFromY, scale: 0.65, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.5, x: slot.x, y: slot.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    });

    const hlEnd = sc(18.2, 20);
    const hlCount = Math.max(3, Math.min(10, count));
    const hlStep = (hlEnd - mosaicEnd) / hlCount;
    for (let i = 0; i < hlCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = mosaicEnd + i * hlStep;
      layers.push({
        id: `cm-hl-${i}`,
        kind: "media",
        zIndex: 55 + i,
        startTimeSec: s,
        endTimeSec: s + hlStep,
        widthNorm: 0.9,
        heightNorm: 0.72,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 0.3, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.35, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, hlEnd - 0.2, dur, "#302536", 0.5, 1.1, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, sc(2.0, 20)), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 04. A Letter for You — Clipped physical envelope -> letter slide -> layered stationery sheets
  if (styleId === "a-letter-for-you") {
    const activeFilter = filterPreset ?? "dreamy-pink";
    const layers: CompositionLayer[] = [bg("#F4EDE2", dur)];
    const envEnd = sc(4.0, 12);
    layers.push({
      id: "luxury-envelope",
      kind: "envelope",
      zIndex: 30,
      startTimeSec: 0,
      endTimeSec: envEnd,
      widthNorm: 1,
      heightNorm: 1,
      stationeryTheme,
      text: titleText,
      secondaryText: recipientName,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: envEnd - 0.3, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: envEnd, x: 0.5, y: 0.65, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });

    const bodyEnd = sc(10.6, 12);
    const slots = Math.max(3, Math.min(12, count));
    const step = (bodyEnd - sc(3.5, 12)) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = sc(3.5, 12) + i * step;
      layers.push({
        id: `letter-sheet-${i}`,
        kind: "media",
        zIndex: 35 + i,
        startTimeSec: s,
        endTimeSec: Math.min(bodyEnd, s + step * 1.35),
        widthNorm: 0.82,
        heightNorm: 0.64,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "wipe-up",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.58, scale: 0.94, rotationDeg: i % 2 === 0 ? -1.5 : 1.5, opacity: 0, clipProgress: 0.15, easing: "linear" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.49, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, bodyEnd - 0.15, dur, "#302536", 0.5, 1.1, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, envEnd), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 05. Heartscape — True vector heart silhouette + unified composition pulse
  if (styleId === "heart-full-of-memories") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    const slots = computeHeartMosaicLayout(count, mosaicShape);
    const openEnd = sc(2.0, 12);
    const mosaicEnd = sc(10.2, 12);
    const mosaicPool = selectPhotosForMosaicSlots(mediaItems, mediaAnalyses, true);

    // Opening individual full-screen memory
    const openId = pick(0);
    if (openId) {
      layers.push({
        id: "heart-opening-highlight",
        kind: "media",
        zIndex: 6,
        startTimeSec: 0,
        endTimeSec: openEnd + 0.4,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: openId,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: openEnd, x: 0.5, y: 0.5, scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: openEnd + 0.4, x: 0.5, y: 0.5, scale: 1.1, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    slots.forEach((pt, i) => {
      const mId = mosaicPool.length > 0 ? mosaicPool[i % mosaicPool.length].id : pick(i);
      if (!mId) return;
      const enterAt = sc(1.6 + (i / Math.max(1, slots.length)) * 4.4, 12);
      layers.push({
        id: `heart-tile-${i}`,
        kind: "media",
        zIndex: pt.zIndex,
        startTimeSec: enterAt,
        endTimeSec: mosaicEnd,
        widthNorm: pt.widthNorm,
        heightNorm: pt.heightNorm,
        mediaId: mId,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: pt.entryFromX, y: pt.entryFromY, scale: 0.65, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: pt.x, y: pt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    });

    // Closing full-screen memory reveal
    const closeId = pick(Math.max(0, count - 1));
    if (closeId) {
      layers.push({
        id: "heart-closing-highlight",
        kind: "media",
        zIndex: 60,
        startTimeSec: mosaicEnd - 0.3,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: closeId,
        frameStyle: "none",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: Math.max(0.5, dur - (mosaicEnd - 0.3)), x: 0.5, y: 0.5, scale: 1.09, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(titleLayer("text-main-title", titleText, sc(0.3, 12), sc(9.2, 12), "#70518F", 0.12, 0.96, 70));
    layers.push(titleLayer("closing-text", closingText, sc(10.0, 12), dur, "#FAF6EF", 0.86, 1.0, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 06. Filmorae (fast-film-roll) — Phase 10 Multi-Scene Analog Film Montage
  if (styleId === "fast-film-roll") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#120D14", dur)];
    const cursor = createMediaCursor(mediaItems, mediaAnalyses);

    // 0-4s: Film intro with glowing amber light leaks & expanding analog frame
    const introEnd = sc(4.0, 25);
    const introItem = nextMediaItem(cursor);
    if (introItem) {
      layers.push(
        buildExpandingFrameReveal({
          id: "filmorae-intro-frame",
          mediaItem: introItem,
          startTimeSec: 0,
          endTimeSec: introEnd,
          filterPreset: activeFilter,
          orientation: "vertical",
          zIndex: 18,
        })
      );
    }
    layers.push(titleLayer("text-main-title", titleText, 0.2, introEnd, "#FAF6EF", 0.14, 1.02, 75));
    layers.push(buildLightLeakOverlay("filmorae-leak-intro", 0.3, introEnd, 66));

    // 4-10s: Rolling vertical 35mm film strip frames + sprocket rails
    const vStripEnd = sc(10.2, 25);
    layers.push({
      id: "film-celluloid-v-band",
      kind: "shape",
      zIndex: 12,
      startTimeSec: introEnd,
      endTimeSec: vStripEnd,
      widthNorm: 0.74,
      heightNorm: 1,
      backgroundColor: "#0B080D",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });
    const vCount = Math.max(5, Math.min(12, Math.max(6, Math.floor(count * 0.35))));
    layers.push(
      ...buildContinuousFilmStrip({
        idPrefix: "filmorae-vstrip",
        cursor,
        startTimeSec: introEnd,
        endTimeSec: vStripEnd,
        direction: "vertical",
        frameCount: vCount,
        filterPreset: activeFilter,
        zIndexBase: 22,
      })
    );
    layers.push(buildLightLeakOverlay("filmorae-leak-v", introEnd, vStripEnd, 66));

    // 10-17s: Horizontal 35mm sprocket film strip + rapid photographic cut montage
    const hStripEnd = sc(17.2, 25);
    layers.push({
      id: "film-sprockets",
      kind: "film-strip-frame",
      zIndex: 62,
      startTimeSec: vStripEnd,
      endTimeSec: hStripEnd,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });
    layers.push({
      id: "film-celluloid-band",
      kind: "shape",
      zIndex: 10,
      startTimeSec: vStripEnd,
      endTimeSec: hStripEnd,
      widthNorm: 1,
      heightNorm: 0.58,
      backgroundColor: "#0F0C12",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });
    const hCount = Math.max(5, Math.min(16, Math.max(6, Math.floor(count * 0.4))));
    layers.push(
      ...buildContinuousFilmStrip({
        idPrefix: "filmorae-hstrip",
        cursor,
        startTimeSec: vStripEnd,
        endTimeSec: hStripEnd,
        direction: "horizontal",
        frameCount: hCount,
        filterPreset: activeFilter,
        zIndexBase: 24,
      })
    );

    // 17-22s: Full-screen highlight moment with subtle double exposure & light leak
    const hlEnd = sc(22.0, 25);
    const hlItem = nextMediaItem(cursor, "video") ?? nextMediaItem(cursor);
    const dblItem = nextMediaItem(cursor);
    if (hlItem) {
      layers.push(
        buildFullscreenHighlight({
          id: "filmorae-hl",
          mediaItem: hlItem,
          startTimeSec: hStripEnd,
          endTimeSec: hlEnd,
          filterPreset: activeFilter,
          zIndex: 30,
        })
      );
    }
    if (dblItem) {
      layers.push({
        id: "filmorae-double-exp",
        kind: "double-exposure",
        zIndex: 34,
        startTimeSec: hStripEnd + 0.4,
        endTimeSec: hlEnd,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: dblItem.id,
        blendMode: "screen",
        filterPreset: "golden-glow",
        filterIntensity: 0.8,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.08, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 1.2, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 0.36, clipProgress: 1, easing: "ease-in-out-sine" },
          { timeOffsetSec: Math.max(1.5, hlEnd - hStripEnd - 0.4), x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
        ],
      });
    }
    layers.push(buildLightLeakOverlay("filmorae-leak-hl", hStripEnd, hlEnd, 66));

    // 22-25s: Analog camera & scattered print outro
    layers.push({
      id: "filmorae-outro-cam",
      kind: "instant-camera",
      zIndex: 55,
      startTimeSec: hlEnd,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      ],
    });
    const outroPrint = nextMediaItem(cursor) ?? introItem;
    if (outroPrint) {
      layers.push({
        id: "filmorae-outro-print",
        kind: "media",
        zIndex: 50,
        startTimeSec: hlEnd,
        endTimeSec: dur,
        widthNorm: 0.64,
        heightNorm: 0.44,
        mediaId: outroPrint.id,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.35, scale: 0.85, rotationDeg: -2, opacity: 0.2, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: 0.7, x: 0.5, y: 0.55, scale: 1, rotationDeg: 2, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, hlEnd + 0.1, dur, "#FAF6EF", 0.86, 1.05, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, introEnd), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 07. Digital Camera — Camera startup, AF lock, shutter capture, and 2x2 gallery playback
  if (styleId === "digital-camera") {
    const activeFilter = filterPreset ?? "digital-camera";
    const layers: CompositionLayer[] = [bg("#101014", dur)];
    const galleryStart = sc(7.4, 10);
    layers.push({
      id: "cam-viewfinder",
      kind: "viewfinder",
      zIndex: 72,
      startTimeSec: 0,
      endTimeSec: galleryStart,
      widthNorm: 1,
      heightNorm: 1,
      text: dateLabel,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const slots = Math.max(4, Math.min(12, count));
    const step = (galleryStart - 0.4) / slots;
    const flashTimes: number[] = [];
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.4 + i * step;
      if (!reducedFlash) {
        flashTimes.push(Number(s.toFixed(2)));
        layers.push({
          id: `dc-flash-${i}`,
          kind: "flash",
          zIndex: 76,
          startTimeSec: s,
          endTimeSec: s + 0.11,
          widthNorm: 1,
          heightNorm: 1,
          keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
        });
      }
      layers.push({
        id: `dc-shot-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: s + step,
        widthNorm: 0.96,
        heightNorm: 0.88,
        mediaId: mId,
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: step, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    // 7.4..9.4s: 2x2 Camera-roll gallery playback
    const galleryEnd = sc(9.4, 10);
    const gridPos = [
      { x: 0.28, y: 0.33 },
      { x: 0.72, y: 0.33 },
      { x: 0.28, y: 0.65 },
      { x: 0.72, y: 0.65 },
    ];
    gridPos.forEach((gp, idx) => {
      const mId = pick(idx);
      if (!mId) return;
      layers.push({
        id: `dc-roll-${idx}`,
        kind: "media",
        zIndex: 45 + idx,
        startTimeSec: galleryStart,
        endTimeSec: galleryEnd,
        widthNorm: 0.41,
        heightNorm: 0.28,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: gp.x, y: gp.y, scale: 0.85, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.3, x: gp.x, y: gp.y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    });

    layers.push(titleLayer("closing-text", `${titleText} · ${closingText}`, galleryEnd - 0.1, dur, "#FAF6EF", 0.5, 1.0, 80));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 0.8), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: flashTimes };
  }

  // 08. Torn Memories — Animated torn-paper reveals tearing across the screen
  if (styleId === "torn-memories") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#EDE4D5", dur)];
    layers.push(titleLayer("text-main-title", titleText, 0, sc(10.5, 12), "#302536", 0.1, 1.0, 72));
    const slots = Math.max(4, Math.min(16, count));
    const step = (dur - 2.0) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.5 + i * step;
      layers.push({
        id: `torn-reveal-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.min(dur - 1.0, s + step * 1.85),
        widthNorm: 0.9,
        heightNorm: 0.66,
        mediaId: mId,
        mask: "torn-paper",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: i % 2 === 0 ? 0.5 : 0.54, scale: 1.02, rotationDeg: i % 2 === 0 ? -1.8 : 1.8, opacity: 1, clipProgress: 0.08, easing: "linear" },
          { timeOffsetSec: Math.min(0.65, step * 0.6), x: 0.5, y: 0.52, scale: 1.0, rotationDeg: i % 2 === 0 ? -1.2 : 1.2, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.5, dur, "#692D50", 0.5, 1.1, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 09. Breaking News — Animated front-page newspaper layout with multi-column story zoom
  if (styleId === "breaking-news") {
    const activeFilter = filterPreset ?? "monochrome";
    const layers: CompositionLayer[] = [bg("#F2ECE0", dur)];
    layers.push({
      id: "chronicle-masthead",
      kind: "newspaper",
      zIndex: 60,
      startTimeSec: 0,
      endTimeSec: dur - 1.2,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      secondaryText: dateLabel,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    // Front-page lead story + 2 side-column story cards, then full story zooms
    const frontEnd = sc(7.5, 15);
    const leadId = pick(0);
    if (leadId) {
      layers.push({
        id: "news-lead-story",
        kind: "media",
        zIndex: 30,
        startTimeSec: 0.6,
        endTimeSec: frontEnd,
        widthNorm: 0.84,
        heightNorm: 0.34,
        mediaId: leadId,
        frameStyle: "editorial-border",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.45, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.45, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: frontEnd - 1.6, x: 0.5, y: 0.45, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: frontEnd - 0.6, x: 0.5, y: 0.52, scale: 1.12, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    }
    const col1Id = pick(1);
    if (col1Id) {
      layers.push({
        id: "news-col-left",
        kind: "media",
        zIndex: 31,
        startTimeSec: 1.2,
        endTimeSec: frontEnd,
        widthNorm: 0.4,
        heightNorm: 0.24,
        mediaId: col1Id,
        frameStyle: "editorial-border",
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.28, y: 0.77, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.4, x: 0.28, y: 0.77, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    const col2Id = pick(2);
    if (col2Id) {
      layers.push({
        id: "news-col-right",
        kind: "media",
        zIndex: 32,
        startTimeSec: 1.6,
        endTimeSec: frontEnd,
        widthNorm: 0.4,
        heightNorm: 0.24,
        mediaId: col2Id,
        frameStyle: "editorial-border",
        mask: "none",
        filterPreset: "warm-editorial",
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.72, y: 0.77, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.4, x: 0.72, y: 0.77, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    // Remaining stories zoom sequentially
    const remStart = frontEnd;
    const remEnd = dur - 1.3;
    const remCount = Math.max(2, Math.min(10, count));
    const remStep = (remEnd - remStart) / remCount;
    for (let i = 0; i < remCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = remStart + i * remStep;
      layers.push({
        id: `news-zoom-${i}`,
        kind: "media",
        zIndex: 40 + i,
        startTimeSec: s,
        endTimeSec: s + remStep,
        widthNorm: 0.86,
        heightNorm: 0.56,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "none",
        filterPreset: i === remCount - 1 ? "warm-editorial" : activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.58, scale: 0.95, rotationDeg: 0, opacity: 0.25, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.35, x: 0.5, y: 0.58, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, dur - 1.5, dur, "#302536", 0.5, 1.1, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.4), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 10. Memory Carousel — True simultaneous 3D perspective elliptical gallery
  if (styleId === "memory-carousel") {
    const activeFilter = filterPreset ?? "neutral-luxury";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    layers.push(titleLayer("text-main-title", titleText, 0, dur - 1.4, "#302536", 0.1, 1.0, 72));

    const slots = Math.max(4, Math.min(18, count));
    const step = (dur - 2.0) / slots;
    const span = step * 2.4;

    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.2 + i * step;
      const end = Math.min(dur - 0.9, s + span);
      const localSpan = Math.max(0.6, end - s);
      layers.push({
        id: `carousel-3d-${i}`,
        kind: "media",
        zIndex: 20 + (i % 2 === 0 ? 5 : 4),
        startTimeSec: s,
        endTimeSec: end,
        widthNorm: 0.54,
        heightNorm: 0.48,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.88, y: 0.53, scale: 0.68, rotationDeg: 0, skewYDeg: -10, opacity: 0.72, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: localSpan * 0.5, x: 0.5, y: 0.51, scale: 1.08, rotationDeg: 0, skewYDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
          { timeOffsetSec: localSpan, x: 0.12, y: 0.53, scale: 0.68, rotationDeg: 0, skewYDeg: 10, opacity: 0.72, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, dur - 1.4, dur, "#692D50", 0.5, 1.1, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 11. Polaroid Memories — Instant camera ejection + gradual development + tabletop scatter
  if (styleId === "polaroid-memories") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#F6EFE6", dur)];
    layers.push({
      id: "instant-camera-top",
      kind: "instant-camera",
      zIndex: 65,
      startTimeSec: 0,
      endTimeSec: dur - 1.2,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const slots = Math.max(4, Math.min(12, count));
    const step = (dur - 2.2) / slots;
    const spots = [
      { x: 0.36, y: 0.46, r: -6 },
      { x: 0.64, y: 0.54, r: 5 },
      { x: 0.42, y: 0.68, r: -3 },
      { x: 0.58, y: 0.62, r: 4 },
    ];
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const sp = spots[i % spots.length];
      const s = 0.4 + i * step;
      layers.push({
        id: `pol-eject-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: dur - 0.9,
        widthNorm: 0.46,
        heightNorm: 0.34,
        mediaId: mId,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: "monochrome",
        filterIntensity,
        filterTransitionTo: { preset: activeFilter, atTimeSec: s + 0.9 },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.22, scale: 0.85, rotationDeg: 0, opacity: 0.55, clipProgress: 0.25, easing: "linear" },
          { timeOffsetSec: 0.55, x: sp.x, y: sp.y, scale: 1.0, rotationDeg: sp.r, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.3, dur, "#302536", 0.5, 1.1, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 0.9), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 12. Editorial Collage (birthday-collage-reveal)
  const activeFilter = filterPreset ?? "retro-flash";
  const res = buildBirthdayCollageRevealComposition({
    mediaItems,
    titleText,
    totalDurationSec: dur,
    filterPreset: activeFilter,
    filterIntensity,
    introSpeedMultiplier,
    globalSpeedMultiplier,
  });
  const layers = res.compositionLayers.map((l) =>
    l.id === "closing-text" ? { ...l, text: closingText || "" } : l
  );
  return {
    compositionLayers: layers,
    scenes: res.scenes,
    totalDurationSec: res.totalDurationSec,
    defaultFilter: activeFilter,
    flashTimesSec: res.flashTimesSec,
  };
}
