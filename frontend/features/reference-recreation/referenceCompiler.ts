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

/**
 * Compiles extracted LayoutLockedSlot[] into CompositionLayer[] while strictly
 * preserving slot coordinates, aspect ratios, layer order, clipping masks,
 * and independent media replacement events inside each fixed slot.
 */
function buildLayoutLockedCompositionLayers(params: {
  slots: LayoutLockedSlot[];
  safeMediaIds: string[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  durationScale: number;
  totalDur: number;
  filterPreset: FilterPreset;
  customSlotBounds?: RecreationPreferences["customSlotBounds"];
}): CompositionLayer[] {
  const {
    slots,
    safeMediaIds,
    mediaAnalyses,
    durationScale,
    totalDur,
    filterPreset,
    customSlotBounds,
  } = params;

  const layers: CompositionLayer[] = [];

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
      const mediaId = safeMediaIds[ev.mediaIndex % safeMediaIds.length];
      const analysis = mediaAnalyses[mediaId];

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
              easing: "linear",
            }))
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
        kind: "media",
        zIndex: slot.zIndex,
        startTimeSec: sTime,
        endTimeSec: eTime,
        widthNorm,
        heightNorm,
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
  durationScale: number;
  totalDur: number;
  filterPreset: FilterPreset;
}): CompositionLayer[] {
  const {
    blueprint,
    safeMediaIds,
    mediaAnalyses,
    durationScale,
    totalDur,
    filterPreset,
  } = params;
  const panels = blueprint.progressivePanels ?? [];
  const layers: CompositionLayer[] = [];

  panels.forEach((panel, idx) => {
    const mediaId = safeMediaIds[panel.slotIndex % safeMediaIds.length];
    const analysis = mediaAnalyses[mediaId];
    const sTime = Number((panel.appearanceTimeSec * durationScale).toFixed(2));
    const eTime = Number(
      Math.min(
        totalDur,
        Math.max(sTime + 0.5, panel.disappearanceTimeSec * durationScale)
      ).toFixed(2)
    );
    const localEnd = Math.max(0.5, Number((eTime - sTime).toFixed(2)));
    const enterDur = Math.min(0.45, localEnd * 0.4);

    layers.push({
      id: `ref-collage-${panel.id}`,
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
          clipProgress: 0.15,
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

  // Preserve reference duration directly when in 5..30s range
  const targetDuration = Math.max(
    5,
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

  const safeMediaIds = mediaIds.length > 0 ? mediaIds : ["sample-1"];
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

  // 1. Build TimelineScene[] (for QuickEdit & AI Director compatibility)
  const rawTotal = blueprint.scenes.reduce((s, sc) => s + sc.durationSec, 0) || 1;
  let runningTime = 0;

  const scenes: TimelineScene[] = blueprint.scenes.map((refScene, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === blueprint.scenes.length - 1;
    const mediaId = safeMediaIds[idx % safeMediaIds.length];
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
    (scenes.length > 0 ? Math.max(5, runningTime) : targetDuration).toFixed(2)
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
        mediaAnalyses,
        durationScale,
        totalDur,
        filterPreset,
        customSlotBounds: prefs.customSlotBounds,
      })
    );
  } else if (blueprint.extractedLayers && blueprint.extractedLayers.length > 0) {
    // Reconstruct every extracted layer with its measured mask & motion keyframes
    blueprint.extractedLayers.forEach((exLayer, lIdx) => {
      if (exLayer.layerType !== "media") return;
      const slot = exLayer.slotIndex ?? lIdx;
      const mediaId = safeMediaIds[slot % safeMediaIds.length];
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

  const targetAspectRatio = prefs.aspectRatioOverride ?? blueprint.aspectRatio;
  const targetRes = getResolutionForAspectRatio(targetAspectRatio);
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
    fps: 30,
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
