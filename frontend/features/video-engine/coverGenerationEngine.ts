import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import { renderTimelineFrame, type MediaElement } from "@/features/video-engine/canvasRenderer";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  CompositionKeyframe,
  CompositionLayer,
  VideoProjectTimeline,
} from "@/types/timeline";

export interface CoverFrameScore {
  timeSec: number;
  compositionScore: number;
  photoVisibilityScore: number;
  mechanismVisibilityScore: number;
  textReadabilityScore: number;
  contrastScore: number;
  emptySpacePenalty: number;
  motionBlurPenalty: number;
  transitionPenalty: number;
  totalScore: number;
  isOverride: boolean;
}

export interface CoverGenerationResult {
  dataUrl: string | null;
  selectedTimeSec: number;
  score: CoverFrameScore;
  isReferenceDerived: boolean;
  isLocalOnly: boolean;
}

/**
 * Developer overrides for flagship styles where a specific curated moment
 * best showcases the signature animation mechanism.
 */
export const DEVELOPER_COVER_TIMESTAMP_OVERRIDES: Record<string, number> = {
  "now-streaming": 6.5,
  "year-in-grid": 5.8,
  "camera-rewind": 8.0,
  "this-is-your-sign": 3.4,
  "life-in-slices": 4.5,
  "lyric-story": 16.5,
  "bw-to-color-grid": 12.0,
  "life-in-365": 2.0,
  "memory-orbit": 8.5,
  "summer-evening": 7.5,
  "tunnel-2026": 5.2,
  "date-calendar": 3.2,
  "polaroid-flip": 4.2,
  "flash-recap": 3.0,
  "sunlit-days": 13.3,
  "vows-trio": 5.5,
  "beyond-the-frame": 3.8,
  "memoir": 2.4,
  "rolling-stack": 4.2,
  "nocturne-collage": 8.5,
  "storybook-scrapbook": 4.5,
  "beige-grid": 3.5,
  "noir-editorial": 6.2,
  "polaroid-dump": 5.2,
  "press-play": 3.05,
  "counting-memories": 8.6,
  "a-letter-for-you": 3.65,
  "heart-full-of-memories": 7.2,
  "fast-film-roll": 6.5,
  "digital-camera": 2.2,
  "torn-memories": 2.6,
  "breaking-news": 2.8,
  "memory-carousel": 3.2,
  "polaroid-memories": 3.4,
  "birthday-collage-reveal": 5.2,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function interpolateLayerAt(layer: CompositionLayer, timeSec: number): CompositionKeyframe {
  const kfs = layer.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      timeOffsetSec: 0,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      clipProgress: 1,
      easing: "linear",
    };
  }
  const localT = Math.max(0, timeSec - layer.startTimeSec);
  if (localT <= kfs[0].timeOffsetSec) return kfs[0];
  if (localT >= kfs[kfs.length - 1].timeOffsetSec) return kfs[kfs.length - 1];

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (localT >= a.timeOffsetSec && localT <= b.timeOffsetSec) {
      const span = Math.max(0.0001, b.timeOffsetSec - a.timeOffsetSec);
      const t = (localT - a.timeOffsetSec) / span;
      return {
        timeOffsetSec: localT,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        scale: a.scale + (b.scale - a.scale) * t,
        rotationDeg: a.rotationDeg + (b.rotationDeg - a.rotationDeg) * t,
        opacity: a.opacity + (b.opacity - a.opacity) * t,
        clipProgress: a.clipProgress + (b.clipProgress - a.clipProgress) * t,
        easing: b.easing,
      };
    }
  }
  return kfs[kfs.length - 1];
}

/**
 * Evaluates structural composition, photo visibility, creative mechanism visibility,
 * text readability, and transition completeness at a given timestamp.
 */
export function evaluateTimelineFrameCandidate(
  timeline: VideoProjectTimeline,
  timeSec: number,
  isOverride = false
): CoverFrameScore {
  const layers = timeline.compositionLayers ?? [];
  const active = layers.filter(
    (l) => timeSec >= l.startTimeSec && timeSec < l.endTimeSec
  );

  if (layers.length === 0) {
    // Scene-based fallback timeline
    const activeScene = timeline.scenes.find(
      (s) => timeSec >= s.startTimeSec && timeSec < s.endTimeSec
    );
    const hasMedia = Boolean(activeScene && activeScene.mediaIds.length > 0);
    const hasText = Boolean(activeScene && activeScene.textOverlay.trim().length > 0);
    const photoVisibilityScore = hasMedia ? 0.85 : 0.1;
    const textReadabilityScore = hasText ? 0.8 : 0.55;
    const compositionScore = hasMedia ? 0.75 : 0.25;
    const totalScore = Number(
      (
        compositionScore * 0.35 +
        photoVisibilityScore * 0.4 +
        textReadabilityScore * 0.25
      ).toFixed(3)
    );
    return {
      timeSec: Number(timeSec.toFixed(2)),
      compositionScore,
      photoVisibilityScore,
      mechanismVisibilityScore: 0.45,
      textReadabilityScore,
      contrastScore: 0.7,
      emptySpacePenalty: hasMedia ? 0.05 : 0.5,
      motionBlurPenalty: 0,
      transitionPenalty: 0,
      totalScore,
      isOverride,
    };
  }

  const mediaLayers = active.filter((l) => l.kind === "media");
  const proceduralLayers = active.filter((l) =>
    ["cassette", "envelope", "viewfinder", "newspaper", "film-strip-frame"].includes(
      l.kind
    )
  );
  const textLayers = active.filter((l) => l.kind === "text");
  const flashLayers = active.filter((l) => l.kind === "flash");

  let visibleMediaCount = 0;
  let totalArea = 0;
  let incompletePenalty = 0;

  for (const ml of mediaLayers) {
    const kf = interpolateLayerAt(ml, timeSec);
    if (kf.opacity >= 0.55 && kf.clipProgress >= 0.4 && kf.scale >= 0.35) {
      visibleMediaCount++;
      totalArea += clamp01(ml.widthNorm * ml.heightNorm * kf.scale * kf.clipProgress);
    } else if (kf.opacity > 0.05) {
      incompletePenalty += 0.18;
    }
  }

  let readableTextCount = 0;
  for (const tl of textLayers) {
    const kf = interpolateLayerAt(tl, timeSec);
    if (kf.opacity >= 0.65 && kf.clipProgress >= 0.65) {
      readableTextCount++;
    }
  }

  const hasMask = mediaLayers.some(
    (m) => m.mask !== "none" && m.mask !== "rounded"
  );
  const hasFrame = mediaLayers.some((m) => m.frameStyle !== "none");

  const photoVisibilityScore = clamp01(
    visibleMediaCount === 0
      ? 0.05
      : Math.min(1, 0.55 + visibleMediaCount * 0.14 + Math.min(0.25, totalArea * 0.35))
  );
  const mechanismVisibilityScore = clamp01(
    (proceduralLayers.length > 0 ? 0.55 : 0) +
      (mediaLayers.length >= 2 ? 0.3 : 0) +
      (hasMask ? 0.25 : 0) +
      (hasFrame ? 0.2 : 0) +
      (visibleMediaCount > 0 ? 0.15 : 0)
  );
  const compositionScore = clamp01(
    0.25 +
      Math.min(0.4, visibleMediaCount * 0.12) +
      (proceduralLayers.length > 0 ? 0.2 : 0) +
      (readableTextCount > 0 ? 0.15 : 0)
  );
  const textReadabilityScore =
    textLayers.length === 0 ? 0.65 : readableTextCount > 0 ? 0.92 : 0.35;

  const emptySpacePenalty = visibleMediaCount === 0 && proceduralLayers.length === 0 ? 0.55 : 0.04;
  const transitionPenalty = clamp01(
    incompletePenalty + (flashLayers.length > 0 ? 0.35 : 0)
  );

  const totalScore = Number(
    clamp01(
      compositionScore * 0.28 +
        photoVisibilityScore * 0.32 +
        mechanismVisibilityScore * 0.28 +
        textReadabilityScore * 0.12 -
        emptySpacePenalty * 0.45 -
        transitionPenalty * 0.35
    ).toFixed(3)
  );

  return {
    timeSec: Number(timeSec.toFixed(2)),
    compositionScore: Number(compositionScore.toFixed(3)),
    photoVisibilityScore: Number(photoVisibilityScore.toFixed(3)),
    mechanismVisibilityScore: Number(mechanismVisibilityScore.toFixed(3)),
    textReadabilityScore: Number(textReadabilityScore.toFixed(3)),
    contrastScore: 0.78,
    emptySpacePenalty: Number(emptySpacePenalty.toFixed(3)),
    motionBlurPenalty: 0,
    transitionPenalty: Number(transitionPenalty.toFixed(3)),
    totalScore,
    isOverride,
  };
}

/**
 * Pixel-level quality evaluator for rendered cover candidates:
 * measures contrast, empty/uniform space, and edge sharpness (anti-motion-blur).
 */
export function scoreRenderedFramePixels(imageData: ImageData): {
  contrastScore: number;
  emptySpacePenalty: number;
  motionBlurPenalty: number;
} {
  const { width, height, data } = imageData;
  if (width < 4 || height < 4 || data.length === 0) {
    return { contrastScore: 0.5, emptySpacePenalty: 0.2, motionBlurPenalty: 0.1 };
  }

  let lumSum = 0;
  let lumSqSum = 0;
  let edgeSum = 0;
  let sampleCount = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 48));

  for (let y = 0; y < height - step; y += step) {
    for (let x = 0; x < width - step; x += step) {
      const i = (y * width + x) * 4;
      const ir = (y * width + (x + step)) * 4;
      const id = ((y + step) * width + x) * 4;

      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const lr = 0.299 * data[ir] + 0.587 * data[ir + 1] + 0.114 * data[ir + 2];
      const ld = 0.299 * data[id] + 0.587 * data[id + 1] + 0.114 * data[id + 2];

      lumSum += l;
      lumSqSum += l * l;
      edgeSum += Math.abs(l - lr) + Math.abs(l - ld);
      sampleCount++;
    }
  }

  const n = Math.max(1, sampleCount);
  const mean = lumSum / n;
  const variance = Math.max(0, lumSqSum / n - mean * mean);
  const stdDev = Math.sqrt(variance);
  const meanEdge = edgeSum / (n * 2);

  const isBlankOrFlash = mean < 14 || mean > 242;
  const contrastScore = clamp01(stdDev / 68);
  const emptySpacePenalty = isBlankOrFlash
    ? 0.65
    : stdDev < 18
      ? 0.45
      : clamp01(0.2 - stdDev / 250);
  const motionBlurPenalty = meanEdge < 4 ? 0.35 : 0;

  return {
    contrastScore: Number(contrastScore.toFixed(3)),
    emptySpacePenalty: Number(emptySpacePenalty.toFixed(3)),
    motionBlurPenalty: Number(motionBlurPenalty.toFixed(3)),
  };
}

/**
 * Selects the single most representative timestamp for a timeline cover,
 * honoring developer overrides or scoring evenly-spaced candidate frames.
 */
export function selectRepresentativeTimestamp(
  timeline: VideoProjectTimeline,
  styleId?: string,
  overrideTimeSec?: number
): CoverFrameScore {
  const dur = Math.max(1, timeline.totalDurationSec);
  const explicitOverride =
    overrideTimeSec ??
    (styleId ? DEVELOPER_COVER_TIMESTAMP_OVERRIDES[styleId] : undefined);

  if (typeof explicitOverride === "number" && Number.isFinite(explicitOverride)) {
    const clamped = Math.max(0.15, Math.min(dur - 0.15, explicitOverride));
    return evaluateTimelineFrameCandidate(timeline, clamped, true);
  }

  const candidateCount = 12;
  const minT = Math.min(dur * 0.12, 1.2);
  const maxT = Math.max(minT + 0.2, dur * 0.88);
  let best: CoverFrameScore | null = null;

  for (let i = 0; i < candidateCount; i++) {
    const t = minT + ((maxT - minT) * i) / (candidateCount - 1);
    const score = evaluateTimelineFrameCandidate(timeline, t, false);
    if (!best || score.totalScore > best.totalScore) {
      best = score;
    }
  }

  return best ?? evaluateTimelineFrameCandidate(timeline, dur * 0.35, false);
}

/**
 * Builds a neutral or personalized VideoProjectTimeline for cover/preview rendering
 * without altering the underlying animation style.
 */
export function buildCoverTimelineForStyle(params: {
  template: Template;
  mediaItems: LocalMediaItem[];
  mediaAnalyses?: Record<string, MediaAnalysisResult>;
  occasionId?: string;
  titleText?: string;
  closingText?: string;
  recipientName?: string;
  milestoneNumber?: number;
}): VideoProjectTimeline {
  const neutralTitle = params.titleText?.trim() || "Our Story";
  const neutralClosing = params.closingText?.trim() || "Moments to Keep";
  return buildAdaptiveTimeline({
    template: params.template,
    mediaItems: params.mediaItems,
    mediaAnalyses: params.mediaAnalyses,
    occasionId: params.occasionId ?? "custom",
    adaptationMode: "smart_adjust",
    videoTitle: neutralTitle,
    closingText: neutralClosing,
    recipientName: params.recipientName,
    milestoneNumber: params.milestoneNumber,
    music: {
      trackId: null,
      trackTitle: params.template.music_metadata.mood,
      sourceUrl: null,
      isCustomUpload: false,
      volume: 0.75,
      fadeOutSec: 2,
      beatMarkersSec: [],
    },
  });
}

async function loadImageMap(
  imageSources: Record<string, string>
): Promise<Map<string, MediaElement>> {
  const map = new Map<string, MediaElement>();
  if (typeof Image === "undefined") return map;

  await Promise.all(
    Object.entries(imageSources).map(
      ([id, src]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            map.set(id, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    )
  );
  return map;
}

/**
 * Generates an optimized local WebP cover data URL directly from the Canvas
 * rendering engine for either a flagship/dynamic style or a reference-derived timeline.
 */
export async function generateCoverDataUrlFromTimeline(params: {
  timeline: VideoProjectTimeline;
  imageSources: Record<string, string>;
  styleId?: string;
  overrideTimeSec?: number;
  width?: number;
  height?: number;
  isReferenceDerived?: boolean;
}): Promise<CoverGenerationResult> {
  const {
    timeline,
    imageSources,
    styleId,
    overrideTimeSec,
    width = 360,
    height = 640,
    isReferenceDerived = false,
  } = params;

  const bestScore = selectRepresentativeTimestamp(timeline, styleId, overrideTimeSec);

  if (typeof document === "undefined") {
    return {
      dataUrl: null,
      selectedTimeSec: bestScore.timeSec,
      score: bestScore,
      isReferenceDerived,
      isLocalOnly: true,
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      dataUrl: null,
      selectedTimeSec: bestScore.timeSec,
      score: bestScore,
      isReferenceDerived,
      isLocalOnly: true,
    };
  }

  const mediaMap = await loadImageMap(imageSources);
  const scaledTimeline: VideoProjectTimeline = {
    ...timeline,
    resolution: { width, height },
  };

  renderTimelineFrame(ctx, scaledTimeline, bestScore.timeSec, mediaMap);

  let dataUrl: string | null = null;
  try {
    dataUrl = canvas.toDataURL("image/webp", 0.86);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    }
  } catch {
    dataUrl = null;
  }

  return {
    dataUrl,
    selectedTimeSec: bestScore.timeSec,
    score: bestScore,
    isReferenceDerived,
    isLocalOnly: true,
  };
}

/**
 * Generates a strictly session-local cover for a reference-derived composition.
 * Never uploads or publishes private user media.
 */
export async function generateReferenceCoverDataUrl(params: {
  blueprint: CreativeStyleBlueprint;
  timeline: VideoProjectTimeline;
  imageSources: Record<string, string>;
}): Promise<CoverGenerationResult> {
  return generateCoverDataUrlFromTimeline({
    timeline: params.timeline,
    imageSources: params.imageSources,
    styleId: params.blueprint.blueprintId,
    isReferenceDerived: true,
  });
}
