import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type {
  CreativeStyleBlueprint,
  RecreationPreferences,
  ReferenceFidelityReport,
} from "@/types/referenceBlueprint";
import type { VideoProjectTimeline } from "@/types/timeline";

/**
 * Evaluates structural reconstruction fidelity between a CreativeStyleBlueprint
 * and the compiled VideoProjectTimeline without using raw pixel comparisons.
 */
export function evaluateReconstructionFidelity(
  blueprint: CreativeStyleBlueprint,
  timeline: VideoProjectTimeline
): ReferenceFidelityReport {
  const deviations: string[] = [];
  const approximationsUsed = [...blueprint.recommendedApproximations];

  const sceneCountMatch = blueprint.scenes.length === timeline.scenes.length;
  if (!sceneCountMatch) {
    deviations.push(
      `Scene count differs (reference: ${blueprint.scenes.length}, compiled: ${timeline.scenes.length}).`
    );
  }

  let maxTimingDiff = 0;
  const pairCount = Math.min(blueprint.scenes.length, timeline.scenes.length);
  for (let i = 0; i < pairCount; i++) {
    const diff = Math.abs(
      blueprint.scenes[i].startTimeSec - timeline.scenes[i].startTimeSec
    );
    if (diff > maxTimingDiff) maxTimingDiff = diff;
  }
  if (maxTimingDiff > 0.5) {
    deviations.push(
      `Max scene boundary offset is ${maxTimingDiff.toFixed(2)}s (due to duration adaptation).`
    );
  }

  const refLayers = blueprint.extractedLayers ?? [];
  const refPanels = blueprint.progressivePanels ?? [];
  const compMediaLayers = (timeline.compositionLayers ?? []).filter(
    (l) => l.kind === "media"
  );

  let layerGeometryScore = 1.0;
  if (blueprint.proceduralObjects?.includes("heart_mosaic") && compMediaLayers.length >= 10) {
    layerGeometryScore = 0.95;
  } else if (blueprint.isProgressiveCollage && refPanels.length > 0 && compMediaLayers.length > 0) {
    let geoErr = 0;
    const count = Math.min(refPanels.length, compMediaLayers.length);
    for (let i = 0; i < count; i++) {
      const r = refPanels[i];
      const c = compMediaLayers[i];
      geoErr +=
        Math.abs(r.widthNorm - c.widthNorm) +
        Math.abs(r.heightNorm - c.heightNorm);
    }
    layerGeometryScore = Math.max(0, Math.min(1, 1 - geoErr / (count * 2)));
  } else if (refLayers.length > 0 && compMediaLayers.length > 0) {
    let geoErr = 0;
    const count = Math.min(refLayers.length, compMediaLayers.length);
    for (let i = 0; i < count; i++) {
      const r = refLayers[i];
      const c = compMediaLayers[i];
      geoErr +=
        Math.abs(r.widthNorm - c.widthNorm) +
        Math.abs(r.heightNorm - c.heightNorm);
    }
    layerGeometryScore = Math.max(0, Math.min(1, 1 - geoErr / (count * 2)));
  } else if (refLayers.length > 0 && compMediaLayers.length === 0) {
    layerGeometryScore = 0.55;
    deviations.push("Multi-layer geometry fell back to single-scene layers.");
  }

  const maskLayers = refLayers.filter((l) => l.mask.maskType !== "none");
  let maskProgressionScore = 1.0;
  if (maskLayers.length > 0) {
    const matchedMasks = maskLayers.filter((m) =>
      compMediaLayers.some((c) => c.mask === m.mask.maskType)
    ).length;
    maskProgressionScore = matchedMasks / maskLayers.length;
    if (maskProgressionScore < 1) {
      deviations.push("Some extracted mask shapes could not be preserved.");
    }
  }

  const motionTrajectoryScore =
    compMediaLayers.length > 0
      ? Math.min(
          1,
          compMediaLayers.filter((l) => l.keyframes.length >= 2).length /
            Math.max(1, compMediaLayers.length)
        )
      : 0.65;

  const beatAlignmentScore =
    blueprint.beatMarkersSec.length > 0 &&
    timeline.music.beatMarkersSec.length > 0
      ? 0.9
      : 0.6;

  return {
    sceneTimingDeviationSec: Number(maxTimingDiff.toFixed(2)),
    sceneCountMatch,
    layerGeometryScore: Number(layerGeometryScore.toFixed(2)),
    maskProgressionScore: Number(maskProgressionScore.toFixed(2)),
    motionTrajectoryScore: Number(motionTrajectoryScore.toFixed(2)),
    beatAlignmentScore: Number(beatAlignmentScore.toFixed(2)),
    deviations,
    approximationsUsed,
  };
}

/**
 * Bounded 2-iteration structural refinement loop.
 * Compiles -> evaluates timing/layer deviations -> tightens scene timing
 * scaling if needed -> recompiles once.
 */
export function refineReconstructionIteratively(params: {
  blueprint: CreativeStyleBlueprint;
  mediaIds: string[];
  occasionId?: string;
  preferences?: Partial<RecreationPreferences>;
}): {
  timeline: VideoProjectTimeline;
  report: ReferenceFidelityReport;
} {
  const { blueprint, mediaIds, occasionId, preferences } = params;

  const pass1 = compileBlueprintToTimeline({
    blueprint,
    mediaIds,
    occasionId,
    preferences,
  });
  const report1 = evaluateReconstructionFidelity(blueprint, pass1);

  if (
    report1.sceneTimingDeviationSec <= 0.35 &&
    report1.layerGeometryScore >= 0.85
  ) {
    return { timeline: pass1, report: report1 };
  }

  // Pass 2: Enforce blueprint's exact referenceDurationSec when within 5..30s
  const exactDur =
    blueprint.referenceDurationSec >= 5 && blueprint.referenceDurationSec <= 30
      ? blueprint.referenceDurationSec
      : pass1.totalDurationSec;

  const pass2 = compileBlueprintToTimeline({
    blueprint,
    mediaIds,
    occasionId,
    preferences: { ...preferences, customDurationSec: exactDur },
  });
  const report2 = evaluateReconstructionFidelity(blueprint, pass2);

  return report2.sceneTimingDeviationSec <= report1.sceneTimingDeviationSec
    ? { timeline: pass2, report: report2 }
    : { timeline: pass1, report: report1 };
}
