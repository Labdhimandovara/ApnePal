import type { LocalMediaItem } from "@/types/template";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type {
  CompositionLayer,
  FilterPreset,
  LayerFrameStyle,
  LayerMaskType,
} from "@/types/timeline";

export interface MediaCursor {
  items: LocalMediaItem[];
  index: number;
  usedIds: Set<string>;
}

/**
 * Creates a non-repeating media cursor that prioritizes unused suitable media
 * across 1..100+ photographs and video clips before cycling.
 */
export function createMediaCursor(
  mediaItems: LocalMediaItem[],
  mediaAnalyses?: Record<string, MediaAnalysisResult>
): MediaCursor {
  const deduped: LocalMediaItem[] = [];
  const seen = new Set<string>();
  for (const item of mediaItems) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      deduped.push(item);
    }
  }
  // Sort lightly so higher-quality / face-containing items appear prominently,
  // while preserving variety
  if (mediaAnalyses && deduped.length > 3) {
    deduped.sort((a, b) => {
      const aa = mediaAnalyses[a.id];
      const bb = mediaAnalyses[b.id];
      const sa = (aa?.faceCount ? 10 : 0) + (aa?.sharpnessScore ?? 50) * 0.1;
      const sb = (bb?.faceCount ? 10 : 0) + (bb?.sharpnessScore ?? 50) * 0.1;
      return sb - sa;
    });
  }
  return { items: deduped, index: 0, usedIds: new Set() };
}

export function nextMediaItem(
  cursor: MediaCursor,
  preferType?: "image" | "video"
): LocalMediaItem | undefined {
  if (cursor.items.length === 0) return undefined;

  if (preferType) {
    const unusedTyped = cursor.items.find(
      (it) => it.mediaType === preferType && !cursor.usedIds.has(it.id)
    );
    if (unusedTyped) {
      cursor.usedIds.add(unusedTyped.id);
      return unusedTyped;
    }
  }

  const unused = cursor.items.find((it) => !cursor.usedIds.has(it.id));
  if (unused) {
    cursor.usedIds.add(unused.id);
    return unused;
  }

  if (preferType) {
    const typedItems = cursor.items.filter((it) => it.mediaType === preferType);
    if (typedItems.length > 0) {
      const pickedTyped = typedItems[cursor.index % typedItems.length];
      cursor.index++;
      return pickedTyped;
    }
  }

  const picked = cursor.items[cursor.index % cursor.items.length];
  cursor.index++;
  return picked;
}

export function buildExpandingFrameReveal(params: {
  id: string;
  mediaItem: LocalMediaItem;
  startTimeSec: number;
  endTimeSec: number;
  filterPreset: FilterPreset;
  orientation?: "horizontal" | "vertical";
  zIndex?: number;
}): CompositionLayer {
  const {
    id,
    mediaItem,
    startTimeSec,
    endTimeSec,
    filterPreset,
    orientation = "horizontal",
    zIndex = 20,
  } = params;
  const dur = Math.max(0.4, endTimeSec - startTimeSec);
  const mask: LayerMaskType =
    orientation === "vertical" ? "vertical-window" : "horizontal-window";

  return {
    id,
    kind: "media",
    zIndex,
    startTimeSec,
    endTimeSec,
    widthNorm: 1,
    heightNorm: 1,
    mediaId: mediaItem.id,
    sourceTrimStartSec: mediaItem.trimStartSec,
    sourceTrimEndSec: mediaItem.trimEndSec,
    playbackRate: mediaItem.playbackRate ?? 1,
    originalAudioGain: mediaItem.muteOriginalAudio ? 0 : 0.85,
    frameStyle: "none",
    mask,
    filterPreset,
    filterIntensity: 0.9,
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.5,
        scale: 1.06,
        rotationDeg: 0,
        opacity: 0.9,
        clipProgress: 0.16,
        maskWidthNorm: orientation === "horizontal" ? 1 : 0.24,
        maskHeightNorm: orientation === "horizontal" ? 0.24 : 1,
        easing: "ease-out-cubic",
      },
      {
        timeOffsetSec: Number((dur * 0.72).toFixed(2)),
        x: 0.5,
        y: 0.5,
        scale: 1.0,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        maskWidthNorm: 1,
        maskHeightNorm: 1,
        easing: "ease-out-cubic",
      },
      {
        timeOffsetSec: Number(dur.toFixed(2)),
        x: 0.5,
        y: 0.5,
        scale: 1.03,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        maskWidthNorm: 1,
        maskHeightNorm: 1,
        easing: "linear",
      },
    ],
  };
}

export function buildStackedMultiPanelSequence(params: {
  idPrefix: string;
  cursor: MediaCursor;
  startTimeSec: number;
  endTimeSec: number;
  panelCount: 2 | 3;
  changesPerPanel: number;
  filterPreset: FilterPreset;
  diagonalAngleDeg?: number;
  zIndexBase?: number;
}): CompositionLayer[] {
  const {
    idPrefix,
    cursor,
    startTimeSec,
    endTimeSec,
    panelCount,
    changesPerPanel,
    filterPreset,
    diagonalAngleDeg = 0,
    zIndexBase = 22,
  } = params;

  const layers: CompositionLayer[] = [];
  const totalDur = Math.max(0.6, endTimeSec - startTimeSec);
  const gap = 0.014;
  const panelH = Number(((1 - gap * (panelCount + 1)) / panelCount).toFixed(3));
  const widthNorm = diagonalAngleDeg !== 0 ? 1.08 : 0.96;

  for (let p = 0; p < panelCount; p++) {
    const cy = Number((gap + panelH * 0.5 + p * (panelH + gap)).toFixed(3));
    const subCount = Math.max(1, changesPerPanel);
    const step = totalDur / subCount;

    for (let c = 0; c < subCount; c++) {
      const item = nextMediaItem(cursor);
      if (!item) continue;
      const s = Number((startTimeSec + c * step).toFixed(2));
      const e = Number(Math.min(endTimeSec, s + step).toFixed(2));
      const segDur = Math.max(0.25, e - s);
      const slideOffset = c === 0 ? (p % 2 === 0 ? -0.14 : 0.14) : 0;

      layers.push({
        id: `${idPrefix}-p${p + 1}-c${c + 1}`,
        kind: "media",
        zIndex: zIndexBase + p,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm,
        heightNorm: panelH,
        mediaId: item.id,
        sourceTrimStartSec: item.trimStartSec,
        sourceTrimEndSec: item.trimEndSec,
        playbackRate: item.playbackRate ?? 1,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset,
        filterIntensity: 0.9,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 0.5 + slideOffset,
            y: cy,
            scale: c === 0 ? 0.98 : 1.03,
            rotationDeg: diagonalAngleDeg,
            opacity: c === 0 ? 0.35 : 0.9,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
          {
            timeOffsetSec: Math.min(0.35, segDur * 0.45),
            x: 0.5,
            y: cy,
            scale: 1,
            rotationDeg: diagonalAngleDeg,
            opacity: 1,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
          {
            timeOffsetSec: Number(segDur.toFixed(2)),
            x: 0.5,
            y: cy,
            scale: 1.03,
            rotationDeg: diagonalAngleDeg,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
      });
    }
  }

  return layers;
}

export function buildFullscreenHighlight(params: {
  id: string;
  mediaItem: LocalMediaItem;
  startTimeSec: number;
  endTimeSec: number;
  filterPreset: FilterPreset;
  slowMotion?: boolean;
  zIndex?: number;
}): CompositionLayer {
  const {
    id,
    mediaItem,
    startTimeSec,
    endTimeSec,
    filterPreset,
    slowMotion = false,
    zIndex = 24,
  } = params;
  const dur = Math.max(0.4, endTimeSec - startTimeSec);

  return {
    id,
    kind: "media",
    zIndex,
    startTimeSec,
    endTimeSec,
    widthNorm: 1,
    heightNorm: 1,
    mediaId: mediaItem.id,
    sourceTrimStartSec: mediaItem.trimStartSec,
    sourceTrimEndSec: mediaItem.trimEndSec,
    playbackRate: slowMotion ? 0.72 : (mediaItem.playbackRate ?? 1),
    originalAudioGain: mediaItem.muteOriginalAudio ? 0 : 0.9,
    frameStyle: "none",
    mask: "none",
    filterPreset,
    filterIntensity: 0.92,
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.5,
        scale: slowMotion ? 1.02 : 1.06,
        rotationDeg: 0,
        opacity: 0.25,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
      {
        timeOffsetSec: Math.min(0.45, dur * 0.35),
        x: 0.5,
        y: 0.5,
        scale: slowMotion ? 1.05 : 1.02,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "ease-in-out-sine",
      },
      {
        timeOffsetSec: Number(dur.toFixed(2)),
        x: 0.5,
        y: 0.5,
        scale: slowMotion ? 1.08 : 1.0,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "linear",
      },
    ],
  };
}

export function buildRhythmicMontage(params: {
  idPrefix: string;
  cursor: MediaCursor;
  startTimeSec: number;
  endTimeSec: number;
  cutCount: number;
  filterPreset: FilterPreset;
  zIndex?: number;
}): CompositionLayer[] {
  const {
    idPrefix,
    cursor,
    startTimeSec,
    endTimeSec,
    cutCount,
    filterPreset,
    zIndex = 26,
  } = params;
  const totalDur = Math.max(0.5, endTimeSec - startTimeSec);
  const count = Math.max(2, cutCount);
  const step = totalDur / count;
  const layers: CompositionLayer[] = [];

  for (let i = 0; i < count; i++) {
    const item = nextMediaItem(cursor);
    if (!item) continue;
    const s = Number((startTimeSec + i * step).toFixed(2));
    const e = Number(Math.min(endTimeSec, s + step).toFixed(2));
    const d = Math.max(0.18, e - s);
    const panDir = i % 2 === 0 ? 0.025 : -0.025;

    layers.push({
      id: `${idPrefix}-${i + 1}`,
      kind: "media",
      zIndex,
      startTimeSec: s,
      endTimeSec: e,
      widthNorm: 1,
      heightNorm: 1,
      mediaId: item.id,
      frameStyle: "none",
      mask: "none",
      filterPreset,
      filterIntensity: 0.88,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5 - panDir,
          y: 0.5,
          scale: 1.06,
          rotationDeg: 0,
          opacity: 0.85,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: Number(d.toFixed(2)),
          x: 0.5 + panDir,
          y: 0.5,
          scale: 1.0,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "linear",
        },
      ],
    });
  }
  return layers;
}

export function buildAsymmetricEditorialGrid(params: {
  idPrefix: string;
  cursor: MediaCursor;
  startTimeSec: number;
  endTimeSec: number;
  filterPreset: FilterPreset;
  frameStyle?: LayerFrameStyle;
  zIndexBase?: number;
}): CompositionLayer[] {
  const {
    idPrefix,
    cursor,
    startTimeSec,
    endTimeSec,
    filterPreset,
    frameStyle = "editorial-border",
    zIndexBase = 28,
  } = params;
  const dur = Math.max(0.5, endTimeSec - startTimeSec);
  const regions = [
    { x: 0.34, y: 0.38, w: 0.58, h: 0.44, rot: -1.2 },
    { x: 0.77, y: 0.28, w: 0.32, h: 0.28, rot: 1.5 },
    { x: 0.74, y: 0.61, w: 0.36, h: 0.32, rot: -1.0 },
    { x: 0.3, y: 0.76, w: 0.48, h: 0.28, rot: 1.1 },
  ];

  const layers: CompositionLayer[] = [];
  regions.forEach((reg, idx) => {
    const item = nextMediaItem(cursor);
    if (!item) return;
    const enter = Number((startTimeSec + idx * Math.min(0.28, dur * 0.12)).toFixed(2));
    layers.push({
      id: `${idPrefix}-slot-${idx + 1}`,
      kind: "media",
      zIndex: zIndexBase + idx,
      startTimeSec: enter,
      endTimeSec,
      widthNorm: reg.w,
      heightNorm: reg.h,
      mediaId: item.id,
      frameStyle,
      mask: "rounded",
      filterPreset,
      filterIntensity: 0.9,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: reg.x,
          y: reg.y + 0.06,
          scale: 0.9,
          rotationDeg: reg.rot * 2,
          opacity: 0,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: 0.42,
          x: reg.x,
          y: reg.y,
          scale: 1,
          rotationDeg: reg.rot,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  });

  return layers;
}

export function buildContinuousFilmStrip(params: {
  idPrefix: string;
  cursor: MediaCursor;
  startTimeSec: number;
  endTimeSec: number;
  direction: "vertical" | "horizontal";
  frameCount: number;
  filterPreset: FilterPreset;
  zIndexBase?: number;
}): CompositionLayer[] {
  const {
    idPrefix,
    cursor,
    startTimeSec,
    endTimeSec,
    direction,
    frameCount,
    filterPreset,
    zIndexBase = 20,
  } = params;
  const totalDur = Math.max(1.0, endTimeSec - startTimeSec);
  const count = Math.max(4, frameCount);
  const layers: CompositionLayer[] = [];

  if (direction === "vertical") {
    const frameW = 0.68;
    const frameH = 0.28;
    const travelDist = 1.45;
    const travelDur = Math.max(2.2, totalDur * 0.48);
    const stagger = totalDur / count;

    for (let i = 0; i < count; i++) {
      const item = nextMediaItem(cursor);
      if (!item) continue;
      const s = Number((startTimeSec + i * stagger * 0.72).toFixed(2));
      if (s >= endTimeSec - 0.15) break;
      const e = Number(Math.min(endTimeSec, s + travelDur).toFixed(2));
      const d = Math.max(0.3, e - s);
      const endY = Number((1.18 - (d / travelDur) * travelDist).toFixed(3));

      layers.push({
        id: `${idPrefix}-v-${i + 1}`,
        kind: "media",
        zIndex: zIndexBase + (i % 6),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: frameW,
        heightNorm: frameH,
        mediaId: item.id,
        frameStyle: "none",
        mask: "rounded",
        filterPreset: i % 4 === 0 ? "monochrome" : filterPreset,
        filterIntensity: 0.92,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 0.5,
            y: 1.18,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
          {
            timeOffsetSec: Number(d.toFixed(2)),
            x: 0.5,
            y: endY,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
      });
    }
  } else {
    const frameW = 0.72;
    const frameH = 0.5;
    const travelDur = Math.max(1.8, totalDur * 0.36);
    const stagger = totalDur / count;
    for (let i = 0; i < count; i++) {
      const item = nextMediaItem(cursor);
      if (!item) continue;
      const s = Number((startTimeSec + i * stagger).toFixed(2));
      const e = Number(Math.min(endTimeSec, s + travelDur).toFixed(2));
      const d = Math.max(0.3, e - s);
      layers.push({
        id: `${idPrefix}-h-${i + 1}`,
        kind: "media",
        zIndex: zIndexBase + (i % 6),
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: frameW,
        heightNorm: frameH,
        mediaId: item.id,
        frameStyle: "none",
        mask: "none",
        filterPreset: i % 4 === 0 ? "monochrome" : filterPreset,
        filterIntensity: 0.92,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 1.4,
            y: 0.5,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
          {
            timeOffsetSec: Number(d.toFixed(2)),
            x: -0.4,
            y: 0.5,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
      });
    }
  }

  return layers;
}

export function buildLightLeakOverlay(
  id: string,
  startTimeSec: number,
  endTimeSec: number,
  zIndex = 65
): CompositionLayer {
  return {
    id,
    kind: "light-leak",
    zIndex,
    startTimeSec,
    endTimeSec,
    widthNorm: 1,
    heightNorm: 1,
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 0.78,
        clipProgress: 1,
        easing: "linear",
      },
    ],
  };
}
