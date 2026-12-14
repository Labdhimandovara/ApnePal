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
      { timeOffsetSec: Math.min(0.35, span * 0.3), x: 0.5, y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
      { timeOffsetSec: Math.max(0.38, span - 0.18), x: 0.5, y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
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

  // 01. Beyond the Frame — Expanding panoramic cinema strip + connected camera pan
  if (styleId === "beyond-the-frame") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#0B090D", dur)];
    const openEnd = sc(4.8, 12);
    layers.push(titleLayer("text-main-title", titleText, 0, openEnd, "#FAF6EF", 0.14, 1.05, 72));

    // Narrow horizontal strip expanding progressively into full-frame panorama
    const stripSlots = Math.max(3, Math.min(8, Math.max(count, 3)));
    const winStep = openEnd / stripSlots;
    for (let i = 0; i < stripSlots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = i * winStep;
      const hStart = 0.16 + (i / stripSlots) * 0.64;
      const hEnd = Math.min(1.0, 0.28 + ((i + 1) / stripSlots) * 0.72);
      layers.push({
        id: `btf-win-${i}`,
        kind: "media",
        zIndex: 15 + i,
        startTimeSec: s,
        endTimeSec: s + winStep,
        widthNorm: 1.08,
        heightNorm: 1,
        mediaId: mId,
        mask: "horizontal-window",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.54, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: hStart, easing: "linear" },
          { timeOffsetSec: winStep, x: 0.46, y: 0.5, scale: 1.01, rotationDeg: 0, opacity: 1, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: hEnd, easing: "ease-out-cubic" },
        ],
      });
    }

    // Connected panoramic side-by-side sweep across all remaining photos
    const bodyEnd = sc(10.6, 12);
    const bodyCount = Math.max(3, Math.min(18, count));
    const bodyStep = (bodyEnd - openEnd) / bodyCount;
    for (let i = 0; i < bodyCount; i++) {
      const mId = pick(stripSlots + i);
      if (!mId) continue;
      const s = openEnd + i * bodyStep;
      const panDir = i % 2 === 0 ? 1 : -1;
      layers.push({
        id: `btf-pano-${i}`,
        kind: "media",
        zIndex: 30 + i,
        startTimeSec: s,
        endTimeSec: Math.min(bodyEnd, s + bodyStep * 1.15),
        widthNorm: 1.12,
        heightNorm: 1,
        mediaId: mId,
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5 + panDir * 0.04, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 0.85, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: bodyStep, x: 0.5 - panDir * 0.04, y: 0.5, scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    }

    const lastId = pick(Math.max(0, count - 1));
    if (lastId) {
      layers.push({
        id: "btf-final",
        kind: "media",
        zIndex: 50,
        startTimeSec: bodyEnd,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 0.52,
        mediaId: lastId,
        mask: "horizontal-window",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.04, rotationDeg: 0, opacity: 0.9, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: 1, easing: "linear" },
          { timeOffsetSec: dur - bodyEnd, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 0.4, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: 0.26, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, bodyEnd - 0.1, dur, "#FAF6EF", 0.5, 1.08, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, sc(2.8, 12)), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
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
      text: occasionLabel || titleText,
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

    layers.push(titleLayer("text-subtitle", label, sc(0.4, 20), sc(14.0, 20), "#692D50", 0.16, 0.92, 68));

    const mosaicEnd = sc(14.5, 20);
    if (mosaic.mode === "elegant-framed") {
      layers.push(titleLayer("text-main-title", `${milestoneNumber}`, 0, sc(5.5, 20), "#692D50", 0.49, 2.1, 65));
    }

    mosaic.slots.forEach((slot, i) => {
      const mosaicPool = selectPhotosForMosaicSlots(mediaItems, mediaAnalyses, mosaic.mode === "mosaic");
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

  // 05. Heart Full of Memories — True mathematical heart silhouette + synchronized pulse
  if (styleId === "heart-full-of-memories") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    const slots = computeHeartMosaicLayout(count, mosaicShape);
    const mosaicEnd = sc(10.8, 12);
    const pulseAt = sc(8.4, 12);

    slots.forEach((pt, i) => {
      const mosaicPool = selectPhotosForMosaicSlots(mediaItems, mediaAnalyses, true);
      const mId = mosaicPool.length > 0 ? mosaicPool[i % mosaicPool.length].id : pick(i);
      if (!mId) return;
      const enterAt = sc(0.4 + (i / Math.max(1, slots.length)) * 5.8, 12);
      const pulseOffset = Math.max(0.5, pulseAt - enterAt);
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
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: pt.entryFromX, y: pt.entryFromY, scale: 0.55, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: pt.x, y: pt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
          { timeOffsetSec: pulseOffset, x: pt.x, y: pt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: pulseOffset + 0.35, x: pt.x, y: pt.y, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
          { timeOffsetSec: pulseOffset + 0.7, x: pt.x, y: pt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    });

    layers.push(titleLayer("text-main-title", titleText, sc(0.3, 12), sc(9.2, 12), "#692D50", 0.14, 0.96, 70));
    layers.push(titleLayer("closing-text", closingText, sc(10.0, 12), dur, "#692D50", 0.84, 1.0, 75));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 06. Fast Film Roll — Connected continuous 35mm film strip with variable speed & pauses
  if (styleId === "fast-film-roll") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#120F15", dur)];
    layers.push({
      id: "film-sprockets",
      kind: "film-strip-frame",
      zIndex: 60,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    // Dark continuous celluloid backing band behind connected frames
    layers.push({
      id: "film-celluloid-band",
      kind: "shape",
      zIndex: 10,
      startTimeSec: 0,
      endTimeSec: dur - 1.0,
      widthNorm: 1,
      heightNorm: 0.58,
      backgroundColor: "#0F0C12",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    layers.push(titleLayer("text-main-title", titleText, 0, sc(1.6, 10), "#FAF6EF", 0.1, 0.95, 75));

    const stripEnd = sc(8.8, 10);
    const total = Math.max(6, Math.min(28, count));
    const travelDur = Math.max(1.8, stripEnd * 0.34);
    const stagger = (stripEnd - 0.3) / total;
    for (let i = 0; i < total; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.2 + i * stagger;
      const isPauseFrame = i === Math.floor(total * 0.5);
      layers.push({
        id: `ffr-cell-${i}`,
        kind: "media",
        zIndex: 20 + (i % 15),
        startTimeSec: s,
        endTimeSec: Math.min(stripEnd, s + travelDur),
        widthNorm: 0.72,
        heightNorm: 0.5,
        mediaId: mId,
        frameStyle: "none",
        mask: "none",
        filterPreset: i % 4 === 0 ? "monochrome" : activeFilter,
        filterIntensity,
        keyframes: isPauseFrame
          ? [
              { timeOffsetSec: 0, x: 1.4, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
              { timeOffsetSec: travelDur * 0.35, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
              { timeOffsetSec: travelDur * 0.65, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
              { timeOffsetSec: travelDur, x: -0.4, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
            ]
          : [
              { timeOffsetSec: 0, x: 1.4, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
              { timeOffsetSec: travelDur, x: -0.4, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
            ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, stripEnd - 0.1, dur, "#FAF6EF", 0.5, 1.1, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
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
    l.id === "closing-text" ? { ...l, text: closingText || "Made with love" } : l
  );
  return {
    compositionLayers: layers,
    scenes: res.scenes,
    totalDurationSec: res.totalDurationSec,
    defaultFilter: activeFilter,
    flashTimesSec: res.flashTimesSec,
  };
}
