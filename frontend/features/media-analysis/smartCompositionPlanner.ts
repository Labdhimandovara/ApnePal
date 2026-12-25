import { selectSmartPhotos } from "@/features/media-analysis/smartSelector";
import { sequenceStory } from "@/features/media-analysis/smartSequencer";
import type {
  AudioAnalysisResult,
  ColorAdjustment,
  CropRegion,
  MediaAnalysisResult,
  SmartCompositionPlan,
  SmartPreferences,
} from "@/types/mediaAnalysis";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  PhotoAnimationType,
  VideoProjectTimeline,
} from "@/types/timeline";

function pickAnimationForMedia(
  analysis: MediaAnalysisResult | undefined,
  pacingStyle: SmartCompositionPlan["pacingStyle"],
  index: number,
  isHighlight: boolean
): PhotoAnimationType {
  if (isHighlight) return "soft-focus-reveal";
  if (analysis?.orientation === "landscape") {
    return index % 2 === 0 ? "pan-right" : "smooth-parallax";
  }
  if (analysis && analysis.faceCount >= 3) {
    return "slow-zoom-out";
  }
  if (pacingStyle === "fast-energetic") {
    const fastSet: PhotoAnimationType[] = [
      "film-shutter",
      "gentle-spring",
      "pop-in",
      "sliding-panel",
    ];
    return fastSet[index % fastSet.length];
  }
  if (pacingStyle === "slow-emotional") {
    const slowSet: PhotoAnimationType[] = [
      "slow-zoom-in",
      "floating",
      "ken-burns",
      "paper-unfold",
    ];
    return slowSet[index % slowSet.length];
  }
  const medSet: PhotoAnimationType[] = [
    "ken-burns",
    "photo-stack",
    "gentle-spring",
    "smooth-parallax",
  ];
  return medSet[index % medSet.length];
}

/**
 * Combines media analysis, audio beat analysis, template capabilities, and
 * user preferences into a deterministic SmartCompositionPlan.
 */
export function buildSmartCompositionPlan(params: {
  items: LocalMediaItem[];
  analyses: Record<string, MediaAnalysisResult>;
  audioAnalysis?: AudioAnalysisResult;
  template: Template;
  occasion: string;
  promptText?: string;
  targetDurationSec: number;
  preferences: SmartPreferences;
}): SmartCompositionPlan {
  const {
    items,
    analyses,
    audioAnalysis,
    template,
    occasion,
    promptText,
    targetDurationSec,
    preferences,
  } = params;

  const selection = selectSmartPhotos(
    items,
    analyses,
    targetDurationSec,
    template,
    { removeDuplicates: preferences.removeDuplicates }
  );

  const selectedItems = selection.selectedIds
    .map((id) => items.find((i) => i.id === id))
    .filter((i): i is LocalMediaItem => Boolean(i));

  const sequence = sequenceStory(selectedItems, analyses, {
    occasion,
    promptText,
    chronologicalOrder: preferences.chronologicalOrder,
  });

  const pacingText = `${template.animation_settings?.pacing ?? "lively"} ${template.mood} ${preferences.moodOverride ?? ""}`.toLowerCase();
  const pacingStyle: SmartCompositionPlan["pacingStyle"] =
    /fast|energetic|beat|fun/.test(pacingText)
      ? "fast-energetic"
      : /slow|emotional|gentle|romantic|nostalgic/.test(pacingText)
        ? "slow-emotional"
        : "medium-cinematic";

  const cropRegionsByMediaId: Record<string, CropRegion> = {};
  const colorAdjustmentsByMediaId: Record<string, ColorAdjustment> = {};
  const animationsByMediaId: Record<string, PhotoAnimationType> = {};
  const sceneDurationsSec: Record<string, number> = {};

  const orderedCount = Math.max(1, sequence.orderedIds.length);
  const baseDur = Number(
    Math.max(0.8, targetDurationSec / orderedCount).toFixed(2)
  );

  sequence.orderedIds.forEach((id, idx) => {
    const analysis = analyses[id];
    const isHighlight =
      id === sequence.highlightMediaId || analysis?.importance === "favourite";

    if (preferences.smartCropping && analysis) {
      cropRegionsByMediaId[id] = analysis.recommendedCrop;
    }

    if (
      preferences.autoEnhance &&
      !preferences.keepOriginalColors &&
      analysis
    ) {
      colorAdjustmentsByMediaId[id] = analysis.recommendedColorAdjustment;
    }

    animationsByMediaId[id] = pickAnimationForMedia(
      analysis,
      pacingStyle,
      idx,
      isHighlight
    );

    sceneDurationsSec[id] = isHighlight
      ? Number((baseDur * 1.2).toFixed(2))
      : baseDur;
  });

  const beatMarkersSec =
    preferences.musicSync && audioAnalysis
      ? audioAnalysis.beatTimestampsSec
      : [];

  const warnings: string[] = [];
  if (selection.reason) warnings.push(selection.reason);

  return {
    selectedMediaIds: selection.selectedIds,
    orderedMediaIds: sequence.orderedIds,
    excludedMediaIds: selection.proposedExcludedIds,
    openingMediaId: sequence.openingMediaId,
    closingMediaId: sequence.closingMediaId,
    sceneDurationsSec,
    cropRegionsByMediaId,
    colorAdjustmentsByMediaId,
    animationsByMediaId,
    beatMarkersSec,
    pacingStyle,
    storytellingPattern: sequence.pattern,
    warnings,
  };
}

/**
 * Applies a SmartCompositionPlan onto an existing VideoProjectTimeline
 * non-destructively while respecting locked scenes and locked layers.
 */
export function applySmartPlanToTimeline(
  timeline: VideoProjectTimeline,
  plan: SmartCompositionPlan
): VideoProjectTimeline {
  const beatMarkers =
    plan.beatMarkersSec.length > 0
      ? plan.beatMarkersSec
      : timeline.music.beatMarkersSec;

  const updatedScenes = timeline.scenes.map((scene) => {
    if (scene.locked) return scene;
    const primaryMediaId = scene.mediaIds[0];
    if (!primaryMediaId) return scene;

    const smartCrop = plan.cropRegionsByMediaId[primaryMediaId];
    const smartAnim = plan.animationsByMediaId[primaryMediaId];
    const smartColor = plan.colorAdjustmentsByMediaId[primaryMediaId];

    // Snap scene start/end gently to nearest beat within 0.25s if musicSync enabled
    let snappedStart = scene.startTimeSec;
    if (plan.beatMarkersSec.length > 0 && scene.role === "photo") {
      const nearBeat = plan.beatMarkersSec.find(
        (b) => Math.abs(b - scene.startTimeSec) <= 0.22
      );
      if (typeof nearBeat === "number") {
        snappedStart = nearBeat;
      }
    }

    const updatedLayers = scene.layers?.map((layer) => {
      if (layer.locked || !layer.mediaId) return layer;
      const layerCrop = plan.cropRegionsByMediaId[layer.mediaId] ?? smartCrop;
      const layerColor =
        plan.colorAdjustmentsByMediaId[layer.mediaId] ?? smartColor;
      return {
        ...layer,
        focalX: layerCrop?.focalX ?? layer.focalX,
        focalY: layerCrop?.focalY ?? layer.focalY,
        containBlur: layerCrop?.mode === "contain-blur",
        colorAdjustment: layerColor,
      };
    });

    return {
      ...scene,
      startTimeSec: snappedStart,
      animation: smartAnim ?? scene.animation,
      focalX: smartCrop?.focalX ?? scene.focalX,
      focalY: smartCrop?.focalY ?? scene.focalY,
      containBlur: smartCrop?.mode === "contain-blur",
      colorAdjustment: smartColor,
      layers: updatedLayers,
    };
  });

  const updatedCompositionLayers = timeline.compositionLayers?.map((layer) => {
    if (layer.kind !== "media" || !layer.mediaId) return layer;
    const crop = plan.cropRegionsByMediaId[layer.mediaId];
    if (!crop) return layer;
    return {
      ...layer,
      crop: {
        mode: crop.mode === "contain-blur" ? ("contain" as const) : ("cover" as const),
        focalX: crop.focalX,
        focalY: crop.focalY,
        scale: layer.crop?.scale ?? 1,
      },
    };
  });

  return {
    ...timeline,
    compositionLayers: updatedCompositionLayers,
    music: {
      ...timeline.music,
      beatMarkersSec: beatMarkers,
    },
    scenes: updatedScenes,
  };
}
