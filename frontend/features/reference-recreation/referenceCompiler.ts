import { applyIntelligentFittingToLayers } from "@/features/media-analysis/photoFittingEngine";
import { getResolutionForAspectRatio } from "@/features/timeline/adaptiveEngine";
import { findMusicTrackByMood } from "@/features/music/tracks";
import { getOccasionPreset } from "@/features/templates/occasions";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type {
  CreativeStyleBlueprint,
  LayoutLockedSlot,
  RecreationPreferences,
  ReferenceLayoutPattern,
  ReferenceTransitionType,
  TrackedElement,
} from "@/types/referenceBlueprint";
import type { LocalMediaItem } from "@/types/template";
import type {
  ColorGradePreset,
  CompositionKeyframe,
  CompositionLayer,
  FilterPreset,
  PhotoAnimationType,
  SceneLayoutMode,
  TimelineScene,
  TransitionType,
  VideoProjectTimeline,
} from "@/types/timeline";

function mapRefLayoutToSceneLayout(pattern: ReferenceLayoutPattern): SceneLayoutMode {
  switch (pattern) {
    case "split-screen":
      return "split-screen";
    case "polaroid":
      return "scrapbook";
    case "framed":
      return "framed-blur";
    case "collage":
    case "multi-panel":
    case "photo-grid":
      return "collage";
    default:
      return "fullscreen";
  }
}

function mapRefTransitionToEngine(t: ReferenceTransitionType): TransitionType {
  switch (t) {
    case "flash":
    case "camera-shutter":
    case "hard-cut":
      return "hard-cut";
    case "horizontal-slide":
    case "vertical-slide":
      return "slide";
    case "zoom-in":
    case "zoom-out":
    case "expanding-frame":
      return "zoom";
    case "cross-dissolve":
      return "cross-dissolve";
    case "mask-reveal":
    case "paper-reveal":
      return "wipe";
    case "fade-in":
    case "fade-out":
    default:
      return "fade";
  }
}

/**
 * Generates a hierarchical multi-size heart mosaic layout inspired by classic
 * heart photo collages (larger hero photos in the center, smaller outer tiles).
 */
function buildHeartMosaicLayers(
  mediaIds: string[],
  startTimeSec: number,
  endTimeSec: number,
  filterPreset: FilterPreset
): CompositionLayer[] {
  const heroSlots = [
    { x: 0.37, y: 0.45, w: 0.24, h: 0.24 },
    { x: 0.63, y: 0.45, w: 0.24, h: 0.24 },
  ];
  const outerSlots = [
    { x: 0.26, y: 0.27, w: 0.14, h: 0.14 },
    { x: 0.42, y: 0.27, w: 0.14, h: 0.14 },
    { x: 0.58, y: 0.27, w: 0.14, h: 0.14 },
    { x: 0.74, y: 0.27, w: 0.14, h: 0.14 },
    { x: 0.18, y: 0.41, w: 0.13, h: 0.13 },
    { x: 0.82, y: 0.41, w: 0.13, h: 0.13 },
    { x: 0.24, y: 0.59, w: 0.14, h: 0.14 },
    { x: 0.5, y: 0.63, w: 0.15, h: 0.15 },
    { x: 0.76, y: 0.59, w: 0.14, h: 0.14 },
    { x: 0.37, y: 0.72, w: 0.13, h: 0.13 },
    { x: 0.63, y: 0.72, w: 0.13, h: 0.13 },
    { x: 0.5, y: 0.82, w: 0.12, h: 0.12 },
  ];

  const allSlots = [...heroSlots, ...outerSlots];
  return allSlots.map((slot, idx) => {
    const enterDelay = Math.min(2.2, idx * 0.14);
    const sTime = Number((startTimeSec + enterDelay).toFixed(2));
    return {
      id: `ref-heart-tile-${idx + 1}`,
      kind: "media",
      zIndex: idx < heroSlots.length ? 4 : 3,
      startTimeSec: sTime,
      endTimeSec,
      widthNorm: slot.w,
      heightNorm: slot.h,
      mediaId: mediaIds[idx % mediaIds.length],
      frameStyle: "editorial-border",
      mask: "rounded",
      filterPreset,
      filterIntensity: 0.85,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 0.6,
          rotationDeg: (idx % 2 === 0 ? -1 : 1) * 4,
          opacity: 0,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: 0.45,
          x: slot.x,
          y: slot.y,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    };
  });
}

export function makePlaceholderMediaId(
  slotIndex: number,
  isVideo = false
): string {
  return `placeholder-${isVideo ? "video" : "photo"}-${slotIndex + 1}`;
}

function pickLeastUsedMediaId(
  pool: string[],
  usageCounts: Map<string, number>,
  indexHint: number
): { mediaId: string; usageIndex: number } {
  let minUsage = Infinity;
  for (const id of pool) {
    const u = usageCounts.get(id) ?? 0;
    if (u < minUsage) minUsage = u;
  }
  const leastUsedPool = pool.filter((id) => (usageCounts.get(id) ?? 0) === minUsage);
  const chosenId = leastUsedPool[Math.abs(indexHint) % leastUsedPool.length];
  const usageIndex = usageCounts.get(chosenId) ?? 0;
  usageCounts.set(chosenId, usageIndex + 1);
  return { mediaId: chosenId, usageIndex };
}

/**
 * Matches personal photos to reference image slots and personal video clips to
 * reference video slots, falling back gracefully when only one media type is supplied.
 */
export function selectMediaForReferenceSlot(
  slot: Pick<LayoutLockedSlot, "isVideoSlot" | "mediaType">,
  mediaIndexHint: number,
  safeMediaIds: string[],
  mediaItems: LocalMediaItem[],
  usageCounts: Map<string, number>
): { mediaId: string; mediaItem?: LocalMediaItem; usageIndex: number } {
  const byId = new Map(mediaItems.map((m) => [m.id, m]));
  const wantsVideo = Boolean(slot.isVideoSlot || slot.mediaType === "video");
  const wantsImage = !wantsVideo && slot.mediaType === "image";

  const videoIds = safeMediaIds.filter((id) => byId.get(id)?.mediaType === "video");
  const imageIds = safeMediaIds.filter((id) => byId.get(id)?.mediaType === "image");

  let pool = safeMediaIds;
  if (wantsVideo && videoIds.length > 0) {
    pool = videoIds;
  } else if ((wantsImage || !wantsVideo) && imageIds.length > 0) {
    pool = imageIds;
  }

  const { mediaId: chosenId, usageIndex } = pickLeastUsedMediaId(
    pool,
    usageCounts,
    mediaIndexHint
  );
  return {
    mediaId: chosenId,
    mediaItem: byId.get(chosenId),
    usageIndex,
  };
}

/**
 * Selects a sensible trim segment from a longer personal video clip so it fits
 * the reference slot duration without starting every reused clip at 0.0s.
 */
export function computeSmartVideoTrim(
  mediaItem: LocalMediaItem | undefined,
  slotDurationSec: number,
  usageIndex = 0
): {
  sourceTrimStartSec?: number;
  sourceTrimEndSec?: number;
  playbackRate?: number;
  originalAudioGain?: number;
} {
  if (!mediaItem || mediaItem.mediaType !== "video") {
    return {};
  }

  const playbackRate = mediaItem.playbackRate ?? 1;
  const originalAudioGain = mediaItem.muteOriginalAudio
    ? 0
    : (mediaItem.clipVolume ?? 0.35);

  if (
    typeof mediaItem.trimStartSec === "number" &&
    typeof mediaItem.trimEndSec === "number" &&
    mediaItem.trimEndSec > mediaItem.trimStartSec
  ) {
    return {
      sourceTrimStartSec: Number(mediaItem.trimStartSec.toFixed(2)),
      sourceTrimEndSec: Number(mediaItem.trimEndSec.toFixed(2)),
      playbackRate,
      originalAudioGain,
    };
  }

  const clipDur = mediaItem.durationSec;
  if (typeof clipDur !== "number" || !Number.isFinite(clipDur) || clipDur <= 0) {
    return { playbackRate, originalAudioGain };
  }

  const neededSourceDur = Math.min(clipDur, Math.max(0.25, slotDurationSec * playbackRate));
  const slack = Math.max(0, clipDur - neededSourceDur);
  // Pick a balanced highlight window (skipping the first 15% settle when slack exists)
  const strideFrac = slack > 0.4 ? Math.min(0.75, 0.15 + usageIndex * 0.28) : 0;
  const startSec = Number(Math.min(slack, slack * strideFrac).toFixed(2));
  const endSec = Number(Math.min(clipDur, startSec + neededSourceDur).toFixed(2));

  return {
    sourceTrimStartSec: startSec,
    sourceTrimEndSec: endSec,
    playbackRate,
    originalAudioGain,
  };
}

function buildTrackedDesignLayers(params: {
  trackedElements: TrackedElement[];
  durationScale: number;
  totalDur: number;
  videoTitle?: string;
}): CompositionLayer[] {
  const { trackedElements, durationScale, totalDur, videoTitle } = params;
  const out: CompositionLayer[] = [];

  for (const el of trackedElements) {
    if (el.isReplaceableMedia || el.kind === "background") continue;
    const sTime = Number(Math.max(0, el.startTimeSec * durationScale).toFixed(2));
    const eTime = Number(
      Math.min(totalDur, Math.max(sTime + 0.15, el.endTimeSec * durationScale)).toFixed(2)
    );
    const keyframes: CompositionKeyframe[] =
      el.motionPath.length > 0
        ? el.motionPath.map((pt) => ({
            timeOffsetSec: Number(Math.max(0, (pt.timeSec - el.startTimeSec) * durationScale).toFixed(2)),
            x: pt.x,
            y: pt.y,
            scale: pt.scaleX,
            rotationDeg: pt.rotationDeg,
            opacity: pt.opacity,
            clipProgress: 1,
            maskWidthNorm: pt.widthNorm,
            maskHeightNorm: pt.heightNorm,
            easing: pt.easing,
          }))
        : [
            {
              timeOffsetSec: 0,
              x: el.x,
              y: el.y,
              scale: el.scale,
              rotationDeg: el.rotationDeg,
              opacity: el.opacity,
              clipProgress: 1,
              easing: "linear",
            },
          ];

    if (el.kind === "text") {
      out.push({
        id: `tracked-${el.elementId}`,
        kind: "text",
        zIndex: el.layerOrder,
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm: el.widthNorm,
        heightNorm: el.heightNorm,
        text: videoTitle?.trim() || el.textHint || "",
        textStyle: {
          fontFamily: "sans",
          color: el.dominantColor ?? "#FFFFFF",
          position: el.y < 0.35 ? "top" : el.y > 0.65 ? "bottom" : "center",
          animation: el.entryAnimation.type === "slide" ? "slide-up" : "fade-in",
          sizeScale: 1,
        },
        keyframes,
      });
    } else {
      // Decorative shapes, UI bars, and non-media objects compile as design shape layers (never media slots)
      out.push({
        id: `tracked-${el.elementId}`,
        kind: "shape",
        zIndex: el.layerOrder,
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm: el.widthNorm,
        heightNorm: el.heightNorm,
        backgroundColor: el.dominantColor ?? "#1F1F24",
        mask: el.maskType ?? "none",
        keyframes,
      });
    }
  }
  return out;
}

/**
 * Compiles extracted LayoutLockedSlot[] into CompositionLayer[] while strictly
 * preserving slot coordinates, aspect ratios, layer order, clipping masks,
 * and independent media replacement events inside each fixed slot.
 */
function buildLayoutLockedCompositionLayers(params: {
  slots: LayoutLockedSlot[];
  safeMediaIds: string[];
  hasUserMedia: boolean;
  slotMediaMap?: Record<string, string>;
  mediaItems: LocalMediaItem[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  durationScale: number;
  totalDur: number;
  filterPreset: FilterPreset;
  customSlotBounds?: RecreationPreferences["customSlotBounds"];
}): CompositionLayer[] {
  const {
    slots,
    safeMediaIds,
    hasUserMedia,
    slotMediaMap,
    mediaItems,
    mediaAnalyses,
    durationScale,
    totalDur,
    filterPreset,
    customSlotBounds,
  } = params;

  const layers: CompositionLayer[] = [];
  const usageCounts = new Map<string, number>();

  for (const slot of slots) {
    const override = customSlotBounds?.[slot.slotId];
    const cx = override ? Number((override.xNorm + override.widthNorm / 2).toFixed(3)) : slot.x;
    const cy = override ? Number((override.yNorm + override.heightNorm / 2).toFixed(3)) : slot.y;
    const widthNorm = override ? override.widthNorm : slot.widthNorm;
    const heightNorm = override ? override.heightNorm : slot.heightNorm;

    const assignments =
      slot.mediaAssignments.length > 0
        ? slot.mediaAssignments
        : [
            {
              timeSec: slot.activeRange.startTimeSec,
              endTimeSec: slot.activeRange.endTimeSec,
              mediaIndex: slot.slotIndex,
              transitionIn: slot.transitionIn,
              confidence: slot.confidence,
            },
          ];

    assignments.forEach((ev, aIdx) => {
      const sTime = Number(Math.max(0, ev.timeSec * durationScale).toFixed(2));
      const eTime = Number(
        Math.min(totalDur, Math.max(sTime + 0.25, ev.endTimeSec * durationScale)).toFixed(2)
      );
      const dur = Math.max(0.25, eTime - sTime);
      const isVideoSlot = Boolean(slot.isVideoSlot || slot.mediaType === "video");
      const explicitMediaId = slotMediaMap?.[slot.slotId];
      const byId = new Map(mediaItems.map((m) => [m.id, m]));

      let mediaId: string;
      let matchedItem: LocalMediaItem | undefined;
      let usageIdx = 0;

      if (explicitMediaId && byId.has(explicitMediaId)) {
        mediaId = explicitMediaId;
        matchedItem = byId.get(explicitMediaId);
        usageIdx = usageCounts.get(mediaId) ?? 0;
        usageCounts.set(mediaId, usageIdx + 1);
      } else if (hasUserMedia && !slotMediaMap) {
        const matched = selectMediaForReferenceSlot(
          slot,
          ev.mediaIndex,
          safeMediaIds,
          mediaItems,
          usageCounts
        );
        mediaId = matched.mediaId;
        matchedItem = matched.mediaItem;
        usageIdx = matched.usageIndex;
      } else {
        mediaId = makePlaceholderMediaId(slot.slotIndex, isVideoSlot);
      }

      const analysis = mediaAnalyses[mediaId];
      const videoTrim = computeSmartVideoTrim(matchedItem, dur, usageIdx);

      const hasScrollKeyframes =
        Boolean(slot.scrollDirection) &&
        slot.geometryKeyframes.length >= 2 &&
        assignments.length === 1;

      const hasMeasuredMotion =
        !hasScrollKeyframes &&
        (Math.abs(slot.motionTrajectory.tx) > 0.01 ||
          Math.abs(slot.motionTrajectory.ty) > 0.01 ||
          Math.abs(slot.motionTrajectory.scale - 1) > 0.01);

      const startX = Number((cx - slot.motionTrajectory.tx * 0.5).toFixed(3));
      const endX = Number((cx + slot.motionTrajectory.tx * 0.5).toFixed(3));
      const startY = Number((cy - slot.motionTrajectory.ty * 0.5).toFixed(3));
      const endY = Number((cy + slot.motionTrajectory.ty * 0.5).toFixed(3));

      const isWindowMask =
        slot.clippingMask.maskType === "horizontal-window" ||
        slot.clippingMask.maskType === "vertical-window";
      const interpGeoAt = (tSec: number) => {
        const gks = [...slot.geometryKeyframes].sort((a, b) => a.timeSec - b.timeSec);
        if (tSec <= gks[0].timeSec) return gks[0];
        if (tSec >= gks[gks.length - 1].timeSec) return gks[gks.length - 1];
        for (let gi = 0; gi < gks.length - 1; gi++) {
          const a = gks[gi];
          const b = gks[gi + 1];
          if (tSec >= a.timeSec && tSec <= b.timeSec) {
            const p = (tSec - a.timeSec) / Math.max(0.001, b.timeSec - a.timeSec);
            return {
              ...a,
              timeSec: tSec,
              widthNorm: a.widthNorm + (b.widthNorm - a.widthNorm) * p,
              heightNorm: a.heightNorm + (b.heightNorm - a.heightNorm) * p,
              opacity: a.opacity + (b.opacity - a.opacity) * p,
              clipProgress: a.clipProgress + (b.clipProgress - a.clipProgress) * p,
            };
          }
        }
        return gks[gks.length - 1];
      };
      const kfs: CompositionKeyframe[] =
        hasScrollKeyframes
          ? slot.geometryKeyframes.map((gk) => ({
              timeOffsetSec: Number(
                Math.max(0, Math.min(dur, gk.timeSec * durationScale - sTime)).toFixed(2)
              ),
              x: gk.x,
              y: gk.y,
              scale: 1,
              rotationDeg: gk.rotationDeg,
              opacity: gk.opacity,
              clipProgress: gk.clipProgress,
              maskWidthNorm: gk.widthNorm,
              maskHeightNorm: gk.heightNorm,
              easing: "linear",
            }))
          : isWindowMask && slot.geometryKeyframes.length >= 2
          ? (() => {
              const sRef = sTime / Math.max(0.01, durationScale);
              const eRef = eTime / Math.max(0.01, durationScale);
              const gStart = interpGeoAt(sRef);
              const gEnd = interpGeoAt(eRef);
              const midKfs = slot.geometryKeyframes
                .filter((gk) => gk.timeSec > sRef + 0.02 && gk.timeSec < eRef - 0.02)
                .map((gk) => ({
                  timeOffsetSec: Number((gk.timeSec * durationScale - sTime).toFixed(2)),
                  x: cx,
                  y: cy,
                  scale: 1,
                  rotationDeg: gk.rotationDeg,
                  opacity: gk.opacity,
                  clipProgress: gk.clipProgress,
                  maskWidthNorm: gk.widthNorm,
                  maskHeightNorm: gk.heightNorm,
                  easing: gk.easing,
                }));
              return [
                {
                  timeOffsetSec: 0,
                  x: cx,
                  y: cy,
                  scale: 1,
                  rotationDeg: gStart.rotationDeg,
                  opacity: gStart.opacity,
                  clipProgress: gStart.clipProgress,
                  maskWidthNorm: gStart.widthNorm,
                  maskHeightNorm: gStart.heightNorm,
                  easing: gStart.easing,
                },
                ...midKfs,
                {
                  timeOffsetSec: Number(dur.toFixed(2)),
                  x: cx,
                  y: cy,
                  scale: 1,
                  rotationDeg: gEnd.rotationDeg,
                  opacity: gEnd.opacity,
                  clipProgress: gEnd.clipProgress,
                  maskWidthNorm: gEnd.widthNorm,
                  maskHeightNorm: gEnd.heightNorm,
                  easing: gEnd.easing,
                },
              ];
            })()
          : !hasMeasuredMotion && slot.geometryKeyframes.length >= 2 && assignments.length === 1
          ? slot.geometryKeyframes.map((gk) => ({
              timeOffsetSec: Number(
                Math.max(0, Math.min(dur, gk.timeSec * durationScale - sTime)).toFixed(2)
              ),
              x: cx,
              y: cy,
              scale: 1,
              rotationDeg: gk.rotationDeg,
              opacity: gk.opacity,
              clipProgress: gk.clipProgress,
              maskWidthNorm: gk.widthNorm,
              maskHeightNorm: gk.heightNorm,
              easing: gk.easing,
            }))
          : [
              {
                timeOffsetSec: 0,
                x: startX,
                y: startY,
                scale: 1,
                rotationDeg: slot.rotationDeg,
                opacity: aIdx === 0 ? 1 : 0.92,
                clipProgress: 1,
                easing: slot.motionTrajectory.easing ?? "linear",
              },
              {
                timeOffsetSec: Number(dur.toFixed(2)),
                x: endX,
                y: endY,
                scale: slot.motionTrajectory.scale || 1,
                rotationDeg: slot.rotationDeg + (slot.motionTrajectory.rotationDeg || 0),
                opacity: 1,
                clipProgress: 1,
                easing: slot.motionTrajectory.easing ?? "linear",
              },
            ];

      layers.push({
        id: `locked-${slot.slotId}-m${aIdx + 1}`,
        sourceElementId: `el-${slot.slotId}`,
        slotId: slot.slotId,
        kind: "media",
        zIndex: slot.zIndex,
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm:
          slot.clippingMask.maskType === "vertical-window" && slot.geometryKeyframes.length > 0
            ? 1
            : widthNorm,
        heightNorm:
          slot.clippingMask.maskType === "horizontal-window" && slot.geometryKeyframes.length > 0
            ? 1
            : heightNorm,
        mediaId,
        ...videoTrim,
        crop: {
          mode:
            analysis?.recommendedCrop?.mode === "contain-blur"
              ? "contain"
              : "cover",
          focalX: analysis?.recommendedCrop?.focalX ?? 0.5,
          focalY: analysis?.recommendedCrop?.focalY ?? 0.4,
          scale: 1,
        },
        frameStyle: "none",
        mask: slot.clippingMask.maskType,
        filterPreset,
        filterIntensity: 0.88,
        keyframes: kfs,
      });
    });
  }

  return layers;
}

/**
 * Reusable Progressive Collage Assembly capability:
 * Populates arbitrary rectangular photo panels at their measured positions and
 * appearance timestamps while keeping previously visible panels on screen,
 * optionally ending with a full-width highlight clip.
 */
function buildProgressiveCollageLayers(params: {
  blueprint: CreativeStyleBlueprint;
  safeMediaIds: string[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  slotMediaMap?: Record<string, string>;
  durationScale: number;
  totalDur: number;
  filterPreset: FilterPreset;
}): CompositionLayer[] {
  const {
    blueprint,
    safeMediaIds,
    mediaAnalyses,
    slotMediaMap,
    durationScale,
    totalDur,
    filterPreset,
  } = params;
  const panels = blueprint.progressivePanels ?? [];
  const layers: CompositionLayer[] = [];

  panels.forEach((panel, idx) => {
    const mediaId = slotMediaMap?.[panel.id] ?? safeMediaIds[panel.slotIndex % safeMediaIds.length];
    const analysis = mediaAnalyses[mediaId];
    const sTime = Number((panel.appearanceTimeSec * durationScale).toFixed(2));
    const eTime = Number(
      Math.min(
        totalDur,
        Math.max(sTime + 0.5, panel.disappearanceTimeSec * durationScale)
      ).toFixed(2)
    );
    const localEnd = Math.max(0.5, Number((eTime - sTime).toFixed(2)));
    const enterDur = Math.min(0.28, localEnd * 0.3);

    layers.push({
      id: `ref-collage-${panel.id}`,
      sourceElementId: `el-${panel.id}`,
      slotId: panel.id,
      kind: "media",
      zIndex: panel.zIndex,
      startTimeSec: sTime,
      endTimeSec: eTime,
      widthNorm: panel.widthNorm,
      heightNorm: panel.heightNorm,
      mediaId,
      crop: {
        mode:
          analysis?.recommendedCrop?.mode === "contain-blur"
            ? "contain"
            : "cover",
        focalX: analysis?.recommendedCrop?.focalX ?? 0.5,
        focalY: analysis?.recommendedCrop?.focalY ?? 0.38,
        scale: 1,
      },
      frameStyle: "none",
      mask: "none",
      filterPreset,
      filterIntensity: 0.88,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: panel.x,
          y: panel.y,
          scale: panel.revealAnimation === "pop-in" ? 0.9 : 0.96,
          rotationDeg: 0,
          opacity: 0,
          clipProgress: panel.revealAnimation === "fade-in" || panel.revealAnimation === "pop-in" ? 1 : 0.45,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: Number(enterDur.toFixed(2)),
          x: panel.x,
          y: panel.y,
          scale: 1.0,
          rotationDeg: 0,
          opacity: panel.opacity,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: localEnd,
          x: panel.x,
          y: panel.y,
          scale: 1.03,
          rotationDeg: 0,
          opacity: panel.opacity,
          clipProgress: 1,
          easing: "ease-in-out-sine",
        },
      ],
    });
  });

  if (blueprint.closingClipStartSec !== undefined) {
    const closeStart = Number(
      Math.min(
        totalDur - 0.6,
        Math.max(0.5, blueprint.closingClipStartSec * durationScale)
      ).toFixed(2)
    );
    const closeMediaId = safeMediaIds[panels.length % safeMediaIds.length];
    const analysis = mediaAnalyses[closeMediaId];
    const closeDur = Math.max(0.5, Number((totalDur - closeStart).toFixed(2)));
    layers.push({
      id: "ref-collage-closing-clip",
      kind: "media",
      zIndex: 30,
      startTimeSec: closeStart,
      endTimeSec: totalDur,
      widthNorm: 1,
      heightNorm: 1,
      mediaId: closeMediaId,
      crop: {
        mode:
          analysis?.recommendedCrop?.mode === "contain-blur"
            ? "contain"
            : "cover",
        focalX: analysis?.recommendedCrop?.focalX ?? 0.5,
        focalY: analysis?.recommendedCrop?.focalY ?? 0.4,
        scale: 1,
      },
      frameStyle: "none",
      mask: "none",
      filterPreset,
      filterIntensity: 0.85,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1.06,
          rotationDeg: 0,
          opacity: 0,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: Math.min(0.22, closeDur * 0.3),
          x: 0.5,
          y: 0.5,
          scale: 1.02,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: closeDur,
          x: 0.5,
          y: 0.5,
          scale: 1.0,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-in-out-sine",
        },
      ],
    });
  }

  return layers;
}

/**
 * High-Fidelity Reference-to-Composition Compiler.
 * Reconstructs multi-layer CompositionLayer[] with exact measured timings,
 * mask progressions, keyframes, procedural objects, and Phase 5 safe cropping
 * while honoring Reference Fidelity Lock in Match Reference mode.
 */
export function compileBlueprintToTimeline(params: {
  blueprint: CreativeStyleBlueprint;
  mediaIds: string[];
  mediaItems?: LocalMediaItem[];
  mediaAnalyses?: Record<string, MediaAnalysisResult>;
  slotMediaMap?: Record<string, string>;
  occasionId?: string;
  videoTitle?: string;
  closingText?: string;
  preferences?: Partial<RecreationPreferences>;
}): VideoProjectTimeline {
  const {
    blueprint,
    mediaIds,
    mediaItems = [],
    mediaAnalyses = {},
    slotMediaMap,
    occasionId = "custom",
    videoTitle,
    closingText,
    preferences,
  } = params;

  const prefs: RecreationPreferences = {
    keepTransitions: true,
    keepSpeed: true,
    keepColors: true,
    keepLayout: true,
    keepOpening: true,
    keepEnding: true,
    simplerMode: false,
    ...preferences,
  };

  const occasionPreset = getOccasionPreset(occasionId);
  const titleText =
    videoTitle?.trim() || occasionPreset.suggestedTitle || "Our Memories";
  const endText =
    closingText?.trim() || occasionPreset.closingMessage || "Made with love";

  // Preserve reference duration directly when in 0.5..30s range
  const targetDuration = Math.max(
    0.5,
    Math.min(
      30,
      prefs.customDurationSec ?? blueprint.recommendedOutputDurationSec
    )
  );
  const durationScale =
    targetDuration / Math.max(0.5, blueprint.referenceDurationSec);

  const mood = prefs.moodOverride ?? blueprint.visualMood;
  const track = findMusicTrackByMood(
    mood === "energetic"
      ? "Energetic"
      : mood === "nostalgic"
        ? "Nostalgic"
        : mood === "fun"
          ? "Joyful"
          : "Emotional"
  );

  const hasUserMedia = mediaIds.length > 0;
  const placeholderCount = Math.max(
    1,
    blueprint.editingBlueprint?.mediaSlots.length ?? 0,
    blueprint.layoutLockedSlots?.length ?? 0,
    blueprint.scenes.length
  );
  const safeMediaIds = hasUserMedia
    ? mediaIds
    : Array.from({ length: placeholderCount }, (_, i) =>
        makePlaceholderMediaId(i, false)
      );
  const colorGrade: ColorGradePreset = !prefs.keepColors
    ? "none"
    : blueprint.stylePalette.isVintage
      ? "nostalgic-film"
      : blueprint.stylePalette.temperature === "warm"
        ? "warm-golden"
        : blueprint.stylePalette.isDarkCinematic
          ? "direct-flash"
          : "soft-ivory";

  const filterPreset: FilterPreset = !prefs.keepColors
    ? "natural"
    : blueprint.stylePalette.isMonochrome
      ? "monochrome"
      : blueprint.stylePalette.isVintage
        ? "vintage-film"
        : blueprint.stylePalette.isPastel
          ? "soft-pastel"
          : blueprint.stylePalette.isDarkCinematic
            ? "cinematic"
            : "golden-glow";

  const globalUsageCounts = new Map<string, number>();

  // 1. Build TimelineScene[] (for QuickEdit & AI Director compatibility)
  const rawTotal = blueprint.scenes.reduce((s, sc) => s + sc.durationSec, 0) || 1;
  let runningTime = 0;

  const scenes: TimelineScene[] = blueprint.scenes.map((refScene, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === blueprint.scenes.length - 1;
    const mediaId = pickLeastUsedMediaId(safeMediaIds, globalUsageCounts, idx).mediaId;
    const mediaItem = mediaItems.find((m) => m.id === mediaId);
    const analysis = mediaAnalyses[mediaId];

    const dur = Number(
      Math.max(0.5, (refScene.durationSec / rawTotal) * targetDuration).toFixed(2)
    );
    const startTimeSec = Number(runningTime.toFixed(2));
    const endTimeSec = Number((startTimeSec + dur).toFixed(2));
    runningTime = endTimeSec;

    const layout: SceneLayoutMode =
      prefs.keepLayout
        ? mapRefLayoutToSceneLayout(refScene.layoutPattern)
        : "fullscreen";
    const anim: PhotoAnimationType = prefs.simplerMode
      ? "slow-zoom-in"
      : refScene.motionType;
    const transition: TransitionType = prefs.keepTransitions
      ? mapRefTransitionToEngine(refScene.transitionIn)
      : "cross-dissolve";

    const focalX = analysis?.recommendedCrop?.focalX ?? 0.5;
    const focalY = analysis?.recommendedCrop?.focalY ?? 0.42;
    const containBlur = analysis?.recommendedCrop?.mode === "contain-blur";

    return {
      id: `ref-scene-${idx + 1}`,
      role: isFirst ? "intro" : isLast ? "outro" : "photo",
      mediaIds: [mediaId],
      startTimeSec,
      endTimeSec,
      durationSec: dur,
      animation: anim,
      animationSpeed: prefs.simplerMode ? 0.85 : prefs.keepSpeed ? refScene.motionIntensity : 1.0,
      transition,
      transitionDurationSec: transition === "hard-cut" ? 0.08 : 0.4,
      textOverlay: isFirst ? titleText : isLast ? endText : "",
      textStyle: {
        fontFamily: blueprint.typography.fontCategory,
        color: prefs.keepColors ? blueprint.typography.textColor : "#FAF6EF",
        position: blueprint.typography.position,
        animation: isFirst ? "cinematic-reveal" : "fade-in",
        sizeScale: isFirst ? 1.08 : 0.95,
      },
      backgroundColor: prefs.keepColors
        ? blueprint.stylePalette.backgroundColor
        : "#FAF6EF",
      crop: {
        mode: containBlur ? "contain" : "cover",
        focalX,
        focalY,
        scale: 1,
      },
      focalX,
      focalY,
      containBlur,
      colorAdjustment: analysis?.recommendedColorAdjustment,
      locked: blueprint.recreationMode === "match_reference",
      layout,
      colorGrade,
      filmGrain: prefs.keepColors && blueprint.stylePalette.isVintage,
      flashOnEntry: !prefs.simplerMode && refScene.transitionIn === "flash",
      trimStartSec: mediaItem?.trimStartSec,
      trimEndSec: mediaItem?.trimEndSec,
      playbackRate: mediaItem?.playbackRate,
    };
  });

  const totalDur = Number(
    (scenes.length > 0 ? Math.max(0.5, runningTime) : targetDuration).toFixed(2)
  );
  if (scenes.length > 0) {
    scenes[scenes.length - 1].endTimeSec = totalDur;
  }

  // 2. Build Multi-Layer CompositionLayer[] from extractedLayers + procedural objects
  const compositionLayers: CompositionLayer[] = [
    {
      id: "ref-bg",
      kind: "background",
      zIndex: 0,
      startTimeSec: 0,
      endTimeSec: totalDur,
      widthNorm: 1,
      heightNorm: 1,
      backgroundColor: prefs.keepColors
        ? blueprint.stylePalette.backgroundColor
        : "#FAF6EF",
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "linear",
        },
      ],
    },
  ];

  // Reconstruct procedural objects if detected
  const objects = blueprint.proceduralObjects ?? [];
  if (objects.includes("cassette_player")) {
    compositionLayers.push({
      id: "ref-obj-cassette",
      kind: "cassette",
      zIndex: 10,
      startTimeSec: 0,
      endTimeSec: Math.min(3.2, totalDur * 0.3),
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }
  if (objects.includes("envelope_letter")) {
    compositionLayers.push({
      id: "ref-obj-envelope",
      kind: "envelope",
      zIndex: 10,
      startTimeSec: 0,
      endTimeSec: Math.min(3.6, totalDur * 0.35),
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      secondaryText: endText,
      stationeryTheme: blueprint.stylePalette.isDarkCinematic ? "dark" : "ivory",
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }
  if (objects.includes("digital_camera")) {
    compositionLayers.push({
      id: "ref-obj-viewfinder",
      kind: "viewfinder",
      zIndex: 12,
      startTimeSec: 0,
      endTimeSec: totalDur,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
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
  if (objects.includes("newspaper")) {
    compositionLayers.push({
      id: "ref-obj-newspaper",
      kind: "newspaper",
      zIndex: 12,
      startTimeSec: 0,
      endTimeSec: Math.min(4.0, totalDur * 0.4),
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      secondaryText: "SPECIAL EDITION",
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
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
  if (objects.includes("film_strip")) {
    compositionLayers.push({
      id: "ref-obj-filmstrip",
      kind: "film-strip-frame",
      zIndex: 11,
      startTimeSec: 0,
      endTimeSec: totalDur,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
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

  const isMatchReference =
    (prefs.recreationMode ?? blueprint.recreationMode ?? "match_reference") ===
    "match_reference";

  // Reconstruct procedural design & HUD overlays (e.g. staggered red intro bars, cursor + spinner HUD, hero HUD)
  for (let i = 0; i < (blueprint.proceduralOverlays ?? []).length; i++) {
    const ov = blueprint.proceduralOverlays![i];
    const sTime = Number(Math.max(0, ov.startTimeSec * durationScale).toFixed(2));
    const eTime = Number(Math.min(totalDur, Math.max(sTime + 0.25, ov.endTimeSec * durationScale)).toFixed(2));
    const span = Math.max(0.2, eTime - sTime);
    const zoomStart = Number((sTime + span * 0.52).toFixed(2));
    const childElements =
      ov.kind === "streaming-profile-hud"
        ? [
            {
              id: `ref-proc-${ov.kind}-${i + 1}-heading`,
              kind: "text" as const,
              x: 0.5,
              y: 0.37,
              widthNorm: 0.32,
              heightNorm: 0.05,
              zIndex: ov.zIndex,
              startTimeSec: sTime,
              endTimeSec: zoomStart,
            },
            {
              id: `ref-proc-${ov.kind}-${i + 1}-spinner`,
              kind: "ui" as const,
              x: 0.5,
              y: 0.6,
              widthNorm: 0.08,
              heightNorm: 0.05,
              zIndex: ov.zIndex,
              startTimeSec: zoomStart,
              endTimeSec: eTime,
            },
          ]
        : undefined;
    compositionLayers.push({
      id: `ref-proc-${ov.kind}-${i + 1}`,
      kind: ov.kind,
      zIndex: ov.zIndex,
      startTimeSec: sTime,
      endTimeSec: eTime,
      widthNorm: 1,
      heightNorm: 1,
      text: videoTitle?.trim() || ov.text || undefined,
      childElements,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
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

  // Reconstruct non-media tracked design elements (shapes, UI, text) as design layers,
  // skipping any shape that overlaps an already-compiled media slot/panel.
  if (blueprint.trackedElements && blueprint.trackedElements.length > 0 && isMatchReference) {
    const existingMediaBoxes = (blueprint.layoutLockedSlots ?? []).map((s) => ({
      x0: s.x - s.widthNorm / 2,
      x1: s.x + s.widthNorm / 2,
      y0: s.y - s.heightNorm / 2,
      y1: s.y + s.heightNorm / 2,
      start: s.activeRange.startTimeSec,
      end: s.activeRange.endTimeSec,
    }));
    const procRanges = (blueprint.proceduralOverlays ?? []).map((o) => ({
      start: o.startTimeSec,
      end: o.endTimeSec,
    }));
    const nonOverlapping = blueprint.trackedElements.filter((el) => {
      if (el.isReplaceableMedia || el.kind === "background") return false;
      if (el.kind === "text" || el.kind === "ui") return true;
      if (
        el.kind === "shape" &&
        procRanges.some((pr) => el.startTimeSec < pr.end + 0.1 && el.endTimeSec > pr.start - 0.1)
      ) {
        return false;
      }
      const ex0 = el.x - el.widthNorm / 2;
      const ex1 = el.x + el.widthNorm / 2;
      const ey0 = el.y - el.heightNorm / 2;
      const ey1 = el.y + el.heightNorm / 2;
      return !existingMediaBoxes.some((mb) => {
        if (el.endTimeSec < mb.start || el.startTimeSec > mb.end) return false;
        const ix = Math.max(0, Math.min(ex1, mb.x1) - Math.max(ex0, mb.x0));
        const iy = Math.max(0, Math.min(ey1, mb.y1) - Math.max(ey0, mb.y0));
        const inter = ix * iy;
        const elArea = Math.max(0.0001, el.widthNorm * el.heightNorm);
        return inter / elArea > 0.45;
      });
    });
    compositionLayers.push(
      ...buildTrackedDesignLayers({
        trackedElements: nonOverlapping,
        durationScale,
        totalDur,
        videoTitle,
      })
    );

    // Also compile any replaceable-media trackedElements not already covered by layoutLockedSlots or progressivePanels
    if (!blueprint.isProgressiveCollage) {
      const coveredBoxes = [
        ...(blueprint.layoutLockedSlots ?? []).map((s) => ({
          x0: s.x - s.widthNorm / 2,
          x1: s.x + s.widthNorm / 2,
          y0: s.y - s.heightNorm / 2,
          y1: s.y + s.heightNorm / 2,
          start: s.activeRange.startTimeSec,
          end: s.activeRange.endTimeSec,
          isFullscreen: s.widthNorm >= 0.92 && s.heightNorm >= 0.92,
        })),
      ];
      const hudProcRanges = (blueprint.proceduralOverlays ?? [])
        .filter((o) => o.kind === "streaming-intro" || o.kind === "streaming-profile-hud")
        .map((o) => ({ start: o.startTimeSec, end: o.endTimeSec }));
      const uncoveredMedia = blueprint.trackedElements.filter((el) => {
        if (!el.isReplaceableMedia) return false;
        if (
          hudProcRanges.some(
            (pr) => el.startTimeSec < pr.end - 0.1 && el.endTimeSec > pr.start + 0.1
          )
        ) {
          return false;
        }
        const ex0 = el.x - el.widthNorm / 2;
        const ex1 = el.x + el.widthNorm / 2;
        const ey0 = el.y - el.heightNorm / 2;
        const ey1 = el.y + el.heightNorm / 2;
        return !coveredBoxes.some((mb) => {
          if (el.endTimeSec < mb.start - 0.05 || el.startTimeSec > mb.end + 0.05) return false;
          const ix = Math.max(0, Math.min(ex1, mb.x1) - Math.max(ex0, mb.x0));
          const iy = Math.max(0, Math.min(ey1, mb.y1) - Math.max(ey0, mb.y0));
          const elArea = Math.max(0.0001, el.widthNorm * el.heightNorm);
          if ((ix * iy) / elArea > 0.45) return true;
          return false;
        });
      });

      const trackedUsage = new Map<string, number>();
      uncoveredMedia.forEach((el, idx) => {
        const sTime = Number(Math.max(0, el.startTimeSec * durationScale).toFixed(2));
        const eTime = Number(
          Math.min(totalDur, Math.max(sTime + 0.15, el.endTimeSec * durationScale)).toFixed(2)
        );
        const mediaId = pickLeastUsedMediaId(safeMediaIds, trackedUsage, el.slotIndex ?? idx).mediaId;
        const analysis = mediaAnalyses[mediaId];
        compositionLayers.push({
          id: `tracked-media-${el.elementId}`,
          sourceElementId: el.elementId,
          slotId: el.slotIndex !== undefined ? `slot-${el.slotIndex + 1}` : el.elementId,
          kind: "media",
          zIndex: Math.max(2, el.layerOrder),
          startTimeSec: sTime,
          endTimeSec: eTime,
          widthNorm: el.widthNorm,
          heightNorm: el.heightNorm,
          mediaId,
          crop: {
            mode: analysis?.recommendedCrop?.mode === "contain-blur" ? "contain" : "cover",
            focalX: analysis?.recommendedCrop?.focalX ?? 0.5,
            focalY: analysis?.recommendedCrop?.focalY ?? 0.42,
            scale: 1,
          },
          mask: el.maskType ?? "rounded",
          filterPreset,
          filterIntensity: 0.85,
          keyframes:
            el.motionPath.length > 0
              ? el.motionPath.map((pt) => ({
                  timeOffsetSec: Number(Math.max(0, (pt.timeSec - el.startTimeSec) * durationScale).toFixed(2)),
                  x: pt.x,
                  y: pt.y,
                  scale: pt.scaleX,
                  rotationDeg: pt.rotationDeg,
                  opacity: pt.opacity,
                  clipProgress: 1,
                  maskWidthNorm: pt.widthNorm,
                  maskHeightNorm: pt.heightNorm,
                  easing: pt.easing,
                }))
              : [
                  {
                    timeOffsetSec: 0,
                    x: el.x,
                    y: el.y,
                    scale: 1,
                    rotationDeg: el.rotationDeg,
                    opacity: el.opacity,
                    clipProgress: 1,
                    easing: "ease-out-cubic",
                  },
                ],
        });
      });
    }
  }

  // Heart Mosaic, Layout-Locked Slots, Progressive Collage, or Extracted Layers
  if (objects.includes("heart_mosaic") && !isMatchReference) {
    compositionLayers.push(
      ...buildHeartMosaicLayers(safeMediaIds, 0.3, totalDur - 1.5, filterPreset)
    );
  } else if (
    blueprint.isProgressiveCollage &&
    blueprint.progressivePanels &&
    blueprint.progressivePanels.length > 0
  ) {
    compositionLayers.push(
      ...buildProgressiveCollageLayers({
        blueprint,
        safeMediaIds,
        mediaAnalyses,
        slotMediaMap,
        durationScale,
        totalDur,
        filterPreset,
      })
    );
  } else if (
    blueprint.layoutLockedSlots &&
    blueprint.layoutLockedSlots.length > 0 &&
    (isMatchReference || prefs.keepLayout)
  ) {
    compositionLayers.push(
      ...buildLayoutLockedCompositionLayers({
        slots: blueprint.layoutLockedSlots,
        safeMediaIds,
        hasUserMedia,
        slotMediaMap,
        mediaItems,
        mediaAnalyses,
        durationScale,
        totalDur,
        filterPreset,
        customSlotBounds: prefs.customSlotBounds,
      })
    );
  } else if (blueprint.extractedLayers && blueprint.extractedLayers.length > 0) {
    // Reconstruct every extracted layer with its measured mask & motion keyframes
    const extractedUsage = new Map<string, number>();
    blueprint.extractedLayers.forEach((exLayer, lIdx) => {
      if (exLayer.layerType !== "media") return;
      const slot = exLayer.slotIndex ?? lIdx;
      const mediaId = pickLeastUsedMediaId(safeMediaIds, extractedUsage, slot).mediaId;
      const analysis = mediaAnalyses[mediaId];

      const sTime = Number((exLayer.startTimeSec * durationScale).toFixed(2));
      const eTime = Number(
        Math.min(totalDur, Math.max(sTime + 0.35, exLayer.endTimeSec * durationScale)).toFixed(2)
      );

      const keyframes: CompositionKeyframe[] =
        exLayer.keyframes.length > 0 && !prefs.simplerMode
          ? exLayer.keyframes.map((kf) => ({
              timeOffsetSec: Number((kf.timeSec * durationScale).toFixed(2)),
              x: kf.x,
              y: kf.y,
              scale: kf.scaleX,
              rotationDeg: kf.rotationDeg,
              skewYDeg: kf.skewYDeg,
              opacity: kf.opacity,
              clipProgress: kf.clipProgress,
              maskWidthNorm: kf.maskWidthNorm,
              maskHeightNorm: kf.maskHeightNorm,
              easing: kf.easing,
            }))
          : [
              {
                timeOffsetSec: 0,
                x: exLayer.x,
                y: exLayer.y,
                scale: 1,
                rotationDeg: exLayer.rotationDeg,
                opacity: 1,
                clipProgress: 1,
                easing: "ease-in-out-sine",
              },
              {
                timeOffsetSec: Number((eTime - sTime).toFixed(2)),
                x: exLayer.x,
                y: exLayer.y,
                scale: 1.06,
                rotationDeg: exLayer.rotationDeg,
                opacity: 1,
                clipProgress: 1,
                easing: "ease-in-out-sine",
              },
            ];

      compositionLayers.push({
        id: `comp-${exLayer.id}`,
        kind: "media",
        zIndex: exLayer.zIndex,
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm: exLayer.widthNorm,
        heightNorm: exLayer.heightNorm,
        mediaId,
        crop: {
          mode:
            analysis?.recommendedCrop?.mode === "contain-blur"
              ? "contain"
              : "cover",
          focalX: analysis?.recommendedCrop?.focalX ?? 0.5,
          focalY: analysis?.recommendedCrop?.focalY ?? 0.4,
          scale: 1,
        },
        frameStyle: prefs.keepLayout ? exLayer.frameStyle : "none",
        mask: prefs.keepLayout ? exLayer.mask.maskType : "none",
        filterPreset,
        filterIntensity: 0.9,
        keyframes,
      });
    });
  }

  // Opening & Closing typography layers (or persistent foreground title for Progressive Collage)
  if (blueprint.isProgressiveCollage && blueprint.persistentTitle) {
    const pt = blueprint.persistentTitle;
    const titleEnd = Number(
      Math.min(
        totalDur,
        Math.max(1.5, pt.endTimeSec * durationScale)
      ).toFixed(2)
    );
    const revealDur = Number(
      Math.min(titleEnd * 0.4, Math.max(0.6, pt.revealDurationSec * durationScale)).toFixed(2)
    );
    const customTrimmed = videoTitle?.trim();
    const formattedTitle = customTrimmed
      ? customTrimmed.includes(" ")
        ? `${customTrimmed.split(/\s+/)[0].toUpperCase()}\n${customTrimmed
            .split(/\s+/)
            .slice(1)
            .join(" ")
            .toUpperCase()}`
        : customTrimmed.toUpperCase()
      : occasionId === "anniversary"
        ? "HAPPY\nANNIVERSARY"
        : occasionId === "wedding"
          ? "OUR\nWEDDING"
          : `${pt.primaryText}\n${pt.secondaryLine ?? "MEMORIES"}`;

    compositionLayers.push({
      id: "ref-persistent-title",
      kind: "text",
      zIndex: 25,
      startTimeSec: 0,
      endTimeSec: titleEnd,
      widthNorm: 0.86,
      heightNorm: 0.36,
      text: formattedTitle,
      secondaryText: closingText?.trim() || pt.subtitleText,
      textStyle: {
        fontFamily: pt.fontCategory === "sans" ? "sans" : "serif",
        color: prefs.keepColors ? pt.color : "#FAF6EF",
        position: "center",
        animation: "cinematic-reveal",
        sizeScale: 1.25,
      },
      keyframes: [
        {
          timeOffsetSec: 0,
          x: pt.xNorm,
          y: pt.yNorm,
          scale: 0.96,
          rotationDeg: 0,
          opacity: 0.25,
          clipProgress: 0.08,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: revealDur,
          x: pt.xNorm,
          y: pt.yNorm,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: titleEnd,
          x: pt.xNorm,
          y: pt.yNorm,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "linear",
        },
      ],
    });
  } else if (
    blueprint.extractedTextOverlays &&
    blueprint.extractedTextOverlays.length > 0 &&
    (videoTitle?.trim() || !isMatchReference)
  ) {
    const extText = blueprint.extractedTextOverlays[0];
    compositionLayers.push({
      id: "ref-text-extracted",
      kind: "text",
      zIndex: 20,
      startTimeSec: Number((extText.startTimeSec * durationScale).toFixed(2)),
      endTimeSec: Number(Math.min(totalDur, extText.endTimeSec * durationScale).toFixed(2)),
      widthNorm: extText.widthNorm,
      heightNorm: extText.heightNorm,
      text: videoTitle?.trim() || extText.text || titleText,
      textStyle: {
        fontFamily: extText.fontCategory === "sans" ? "sans" : "serif",
        color: prefs.keepColors ? extText.color : "#FAF6EF",
        position: extText.yNorm < 0.35 ? "top" : extText.yNorm > 0.65 ? "bottom" : "center",
        animation: "fade-in",
        sizeScale: 1.0,
      },
      keyframes: [
        {
          timeOffsetSec: 0,
          x: extText.xNorm,
          y: extText.yNorm,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  } else if (blueprint.typography.hasOpeningTitle && (!isMatchReference || Boolean(videoTitle?.trim()))) {
    compositionLayers.push({
      id: "ref-text-open",
      kind: "text",
      zIndex: 20,
      startTimeSec: 0,
      endTimeSec: Math.min(2.8, totalDur * 0.45),
      widthNorm: 0.88,
      heightNorm: 0.2,
      text: titleText,
      textStyle: {
        fontFamily: blueprint.typography.fontCategory,
        color: prefs.keepColors ? blueprint.typography.textColor : "#FAF6EF",
        position: blueprint.typography.position,
        animation: "cinematic-reveal",
        sizeScale: 1.1,
      },
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: blueprint.typography.position === "top" ? 0.16 : 0.78,
          scale: 0.94,
          rotationDeg: 0,
          opacity: 0,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: 0.45,
          x: 0.5,
          y: blueprint.typography.position === "top" ? 0.16 : 0.78,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }

  if (blueprint.typography.hasClosingMessage) {
    const closeStart = Math.max(0.5, totalDur - 2.2);
    compositionLayers.push({
      id: "ref-text-close",
      kind: "text",
      zIndex: 20,
      startTimeSec: closeStart,
      endTimeSec: totalDur,
      widthNorm: 0.88,
      heightNorm: 0.2,
      text: endText,
      textStyle: {
        fontFamily: blueprint.typography.fontCategory,
        color: prefs.keepColors ? blueprint.typography.textColor : "#FAF6EF",
        position: "bottom",
        animation: "fade-in",
        sizeScale: 1.0,
      },
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.82,
          scale: 0.96,
          rotationDeg: 0,
          opacity: 0,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
        {
          timeOffsetSec: 0.4,
          x: 0.5,
          y: 0.82,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }

  // If a profile-selection HUD is active, close the multi-card media layers at zoomStart
  // and represent the single zoomed card independently from zoomStart..eTime.
  const profileHud = compositionLayers.find((l) => l.kind === "streaming-profile-hud");
  if (profileHud) {
    const hudSpan = Math.max(0.2, profileHud.endTimeSec - profileHud.startTimeSec);
    const zoomStart = Number((profileHud.startTimeSec + hudSpan * 0.52).toFixed(2));
    const hudCards = compositionLayers.filter(
      (l) =>
        l.kind === "media" &&
        l.startTimeSec >= profileHud.startTimeSec - 0.15 &&
        l.endTimeSec <= profileHud.endTimeSec + 0.15
    );
    if (hudCards.length >= 2) {
      for (const c of hudCards) {
        c.endTimeSec = zoomStart;
      }
      const chosen = hudCards[hudCards.length - 1];
      compositionLayers.push({
        ...chosen,
        id: `${chosen.id}-zoomed`,
        startTimeSec: zoomStart,
        endTimeSec: profileHud.endTimeSec,
        widthNorm: 0.25,
        heightNorm: 0.16,
        zIndex: chosen.zIndex + 1,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 0.54,
            y: 0.46,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
        ],
      });
    }
  }

  const targetAspectRatio = prefs.aspectRatioOverride ?? blueprint.aspectRatio;
  const fallbackRes = getResolutionForAspectRatio(targetAspectRatio);
  const srcMeta = blueprint.editingBlueprint?.source;
  const isCroppedScreenRec = Boolean(blueprint.detectedContentRegion?.isScreenRecording);
  const rawW = !prefs.aspectRatioOverride
    ? ((isCroppedScreenRec ? srcMeta?.contentWidth : undefined) ?? srcMeta?.width ?? blueprint.sourceWidth)
    : undefined;
  const rawH = !prefs.aspectRatioOverride
    ? ((isCroppedScreenRec ? srcMeta?.contentHeight : undefined) ?? srcMeta?.height ?? blueprint.sourceHeight)
    : undefined;
  const evenDim = (v: number) => Math.max(16, Math.round(v / 2) * 2);
  const targetRes =
    rawW && rawH && rawW >= 16 && rawH >= 16
      ? { width: evenDim(rawW), height: evenDim(rawH) }
      : fallbackRes;
  const targetFps =
    srcMeta?.fps ?? blueprint.temporalPrecision?.sourceFps ?? 30;
  const fittedCompositionLayers = applyIntelligentFittingToLayers(
    compositionLayers,
    mediaAnalyses,
    targetRes.width / Math.max(1, targetRes.height)
  );

  return {
    projectId: `ref-proj-${Date.now()}`,
    templateId: `reference:${blueprint.blueprintId}`,
    occasion: occasionId,
    videoTitle: titleText,
    mood,
    aspectRatio: targetAspectRatio,
    resolution: targetRes,
    fps: targetFps,
    totalDurationSec: totalDur,
    adaptationMode: "smart_adjust",
    adaptationNotice: null,
    globalSpeed: prefs.simplerMode ? "slow" : "normal",
    introSpeedMultiplier: prefs.simplerMode ? 0.9 : 1.1,
    filterPreset,
    filterIntensity: 0.85,
    scenes,
    compositionLayers:
      fittedCompositionLayers.length > 1 ? fittedCompositionLayers : undefined,
    music: {
      trackId: track.id,
      trackTitle: track.title,
      sourceUrl: track.fileUrl,
      isCustomUpload: false,
      volume: 0.75,
      fadeOutSec: 2.0,
      beatMarkersSec:
        blueprint.beatMarkersSec.length > 0
          ? blueprint.beatMarkersSec
          : track.beatMarkersSec,
    },
  };
}
