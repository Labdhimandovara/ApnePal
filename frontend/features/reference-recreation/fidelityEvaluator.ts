import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type {
  CreativeStyleBlueprint,
  RecreationPreferences,
  ReferenceFidelityReport,
} from "@/types/referenceBlueprint";
import type { CompositionLayer, VideoProjectTimeline } from "@/types/timeline";

interface NormBox {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

function computeIoU(a: NormBox, b: NormBox): number {
  const ax0 = a.x - a.w / 2;
  const ax1 = a.x + a.w / 2;
  const ay0 = a.y - a.h / 2;
  const ay1 = a.y + a.h / 2;

  const bx0 = b.x - b.w / 2;
  const bx1 = b.x + b.w / 2;
  const by0 = b.y - b.h / 2;
  const by1 = b.y + b.h / 2;

  const ix0 = Math.max(ax0, bx0);
  const iy0 = Math.max(ay0, by0);
  const ix1 = Math.min(ax1, bx1);
  const iy1 = Math.min(ay1, by1);

  const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function getCompiledBoxAtTime(layer: CompositionLayer, t: number): NormBox {
  const relT = Math.max(0, t - layer.startTimeSec);
  const kf =
    layer.keyframes.find((k, idx) => {
      const next = layer.keyframes[idx + 1];
      return !next || relT < next.timeOffsetSec;
    }) ?? layer.keyframes[0];

  return {
    x: kf?.x ?? 0.5,
    y: kf?.y ?? 0.5,
    w: kf?.maskWidthNorm ?? layer.widthNorm,
    h: kf?.maskHeightNorm ?? layer.heightNorm,
    zIndex: layer.zIndex,
  };
}

/**
 * Evaluates structural reconstruction fidelity between a CreativeStyleBlueprint
 * and the compiled VideoProjectTimeline across multiple synchronized timestamps,
 * completely independent of replacement photographs.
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

  const compMediaLayers = (timeline.compositionLayers ?? []).filter(
    (l) => l.kind === "media"
  );
  const lockedSlots = blueprint.layoutLockedSlots ?? [];
  const timelineSamples = blueprint.layoutTimelineSamples ?? [];

  let slotCountMatchRate = 1.0;
  let meanIoU = 1.0;
  let boundaryAccuracy = 1.0;
  let layerOrderScore = 1.0;
  let aspectRatioScore = 1.0;
  let slotPersistenceScore = 1.0;
  let mediaReplacementTimingScore = 1.0;

  const durScale =
    blueprint.referenceDurationSec > 0
      ? timeline.totalDurationSec / blueprint.referenceDurationSec
      : 1;

  if (timelineSamples.length > 0 && compMediaLayers.length > 0) {
    let countMatches = 0;
    let iouSum = 0;
    let iouPairs = 0;
    let boundaryErrSum = 0;
    let aspectErrSum = 0;
    let orderMatches = 0;
    let orderPairs = 0;

    for (const sample of timelineSamples) {
      const compT = sample.timeSec * durScale;
      const activeComp = compMediaLayers.filter(
        (l) => compT >= l.startTimeSec - 0.05 && compT <= l.endTimeSec + 0.05
      );

      if (activeComp.length === sample.regions.length) {
        countMatches++;
      }

      // Match each reference region to best compiled layer at compT
      const compBoxes = activeComp.map((l) => getCompiledBoxAtTime(l, compT));
      for (const r of sample.regions) {
        const refBox: NormBox = {
          x: r.x,
          y: r.y,
          w: r.widthNorm,
          h: r.heightNorm,
          zIndex: r.zIndex,
        };
        let bestIoU = 0;
        let bestBox: NormBox | null = null;
        for (const cb of compBoxes) {
          const iou = computeIoU(refBox, cb);
          if (iou > bestIoU) {
            bestIoU = iou;
            bestBox = cb;
          }
        }
        iouSum += bestIoU;
        iouPairs++;
        if (bestBox) {
          boundaryErrSum +=
            Math.abs(refBox.x - bestBox.x) +
            Math.abs(refBox.y - bestBox.y) +
            Math.abs(refBox.w - bestBox.w) +
            Math.abs(refBox.h - bestBox.h);
          const refAr = refBox.w / Math.max(0.01, refBox.h);
          const compAr = bestBox.w / Math.max(0.01, bestBox.h);
          aspectErrSum += Math.abs(refAr - compAr) / Math.max(refAr, compAr);
          if (Math.abs(refBox.zIndex - bestBox.zIndex) <= 1) {
            orderMatches++;
          }
          orderPairs++;
        } else {
          boundaryErrSum += 1;
          aspectErrSum += 1;
          orderPairs++;
        }
      }
    }

    slotCountMatchRate = countMatches / timelineSamples.length;
    meanIoU = iouPairs > 0 ? iouSum / iouPairs : 0;
    boundaryAccuracy = Math.max(
      0,
      Math.min(1, 1 - boundaryErrSum / Math.max(1, iouPairs * 1.5))
    );
    aspectRatioScore = Math.max(
      0,
      Math.min(1, 1 - aspectErrSum / Math.max(1, iouPairs))
    );
    layerOrderScore = orderPairs > 0 ? orderMatches / orderPairs : 1;

    if (slotCountMatchRate < 0.85) {
      deviations.push(
        `Visible slot count mismatch across timestamps (match rate ${(slotCountMatchRate * 100).toFixed(0)}%).`
      );
    }
    if (meanIoU < 0.72) {
      deviations.push(`Region IoU below threshold (${meanIoU.toFixed(2)}).`);
    }
  } else if (lockedSlots.length > 0 && compMediaLayers.length === 0) {
    slotCountMatchRate = 0;
    meanIoU = 0;
    boundaryAccuracy = 0;
    deviations.push("Layout-locked slots were not compiled into composition layers.");
  }

  // Check slot persistence & media replacement timing
  if (lockedSlots.length > 0) {
    let matchedSlots = 0;
    let timingErr = 0;
    let timingCount = 0;
    for (const slot of lockedSlots) {
      const slotLayers = compMediaLayers.filter((l) =>
        l.id.startsWith(`locked-${slot.slotId}-`)
      );
      if (slotLayers.length > 0 || compMediaLayers.length === lockedSlots.length) {
        matchedSlots++;
      }
      for (let i = 0; i < Math.min(slot.mediaAssignments.length, slotLayers.length); i++) {
        const expectedStart = slot.mediaAssignments[i].timeSec * durScale;
        timingErr += Math.abs(expectedStart - slotLayers[i].startTimeSec);
        timingCount++;
      }
    }
    slotPersistenceScore = matchedSlots / lockedSlots.length;
    mediaReplacementTimingScore =
      timingCount > 0 ? Math.max(0, 1 - timingErr / (timingCount * 1.0)) : 0.9;
  }

  const refLayers = blueprint.extractedLayers ?? [];
  const refPanels = blueprint.progressivePanels ?? [];
  let layerGeometryScore =
    timelineSamples.length > 0
      ? Number(((meanIoU + boundaryAccuracy) / 2).toFixed(2))
      : 1.0;

  if (timelineSamples.length === 0) {
    if (blueprint.isProgressiveCollage && refPanels.length > 0 && compMediaLayers.length > 0) {
      let geoErr = 0;
      const count = Math.min(refPanels.length, compMediaLayers.length);
      for (let i = 0; i < count; i++) {
        geoErr +=
          Math.abs(refPanels[i].widthNorm - compMediaLayers[i].widthNorm) +
          Math.abs(refPanels[i].heightNorm - compMediaLayers[i].heightNorm);
      }
      layerGeometryScore = Math.max(0, Math.min(1, 1 - geoErr / (count * 2)));
    } else if (refLayers.length > 0 && compMediaLayers.length > 0) {
      let geoErr = 0;
      const count = Math.min(refLayers.length, compMediaLayers.length);
      for (let i = 0; i < count; i++) {
        geoErr +=
          Math.abs(refLayers[i].widthNorm - compMediaLayers[i].widthNorm) +
          Math.abs(refLayers[i].heightNorm - compMediaLayers[i].heightNorm);
      }
      layerGeometryScore = Math.max(0, Math.min(1, 1 - geoErr / (count * 2)));
    } else if (refLayers.length > 0 && compMediaLayers.length === 0) {
      layerGeometryScore = 0.55;
      deviations.push("Multi-layer geometry fell back to single-scene layers.");
    }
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

  // Text placement check: penalize unrequested centered title on non-progressive multi-panel layouts
  const compTexts = (timeline.compositionLayers ?? []).filter((l) => l.kind === "text");
  const hasUnrequestedCenterText =
    !blueprint.isProgressiveCollage &&
    (blueprint.extractedTextOverlays?.length ?? 0) === 0 &&
    compTexts.some((t) => t.id === "ref-persistent-title");
  const textPlacementScore = hasUnrequestedCenterText ? 0.3 : 1.0;

  const unsupportedPenalty =
    (blueprint.uncertainExtraction?.unsupportedEffects.length ?? 0) > 0 ? 0.12 : 0;

  const layoutFidelity = Number(
    (0.38 * slotCountMatchRate + 0.38 * meanIoU + 0.24 * boundaryAccuracy).toFixed(2)
  );
  const motionFidelity = Number(motionTrajectoryScore.toFixed(2));
  const timingFidelity = Number(
    Math.max(0, Math.min(1, 0.55 * mediaReplacementTimingScore + 0.45 * slotPersistenceScore)).toFixed(2)
  );
  const transitionFidelity = Number(
    Math.max(0, Math.min(1, blueprint.confidenceScores?.transitionClassification ?? 0.8)).toFixed(2)
  );
  const textFidelity = Number(textPlacementScore.toFixed(2));

  const rawOverall =
    0.28 * slotCountMatchRate +
    0.28 * meanIoU +
    0.16 * boundaryAccuracy +
    0.12 * aspectRatioScore +
    0.08 * slotPersistenceScore +
    0.08 * textPlacementScore;
  const overallStructuralFidelity = Number(
    Math.max(0, rawOverall - unsupportedPenalty).toFixed(2)
  );

  const passed =
    overallStructuralFidelity >= 0.8 &&
    slotCountMatchRate >= 0.85 &&
    meanIoU >= 0.72;

  return {
    sceneTimingDeviationSec: Number(maxTimingDiff.toFixed(2)),
    sceneCountMatch,
    layerGeometryScore: Number(layerGeometryScore.toFixed(2)),
    maskProgressionScore: Number(maskProgressionScore.toFixed(2)),
    motionTrajectoryScore: Number(motionTrajectoryScore.toFixed(2)),
    beatAlignmentScore: Number(beatAlignmentScore.toFixed(2)),
    slotCountMatchRate: Number(slotCountMatchRate.toFixed(2)),
    meanIoU: Number(meanIoU.toFixed(2)),
    boundaryAccuracy: Number(boundaryAccuracy.toFixed(2)),
    layerOrderScore: Number(layerOrderScore.toFixed(2)),
    aspectRatioScore: Number(aspectRatioScore.toFixed(2)),
    slotPersistenceScore: Number(slotPersistenceScore.toFixed(2)),
    mediaReplacementTimingScore: Number(mediaReplacementTimingScore.toFixed(2)),
    textPlacementScore: Number(textPlacementScore.toFixed(2)),
    layoutFidelity,
    motionFidelity,
    timingFidelity,
    transitionFidelity,
    textFidelity,
    evaluationMode: "blueprint",
    overallStructuralFidelity,
    passed,
    deviations,
    approximationsUsed,
  };
}

function computeSobelEdgeMap(frame: ImageData): Float32Array {
  const { width: w, height: h, data } = frame;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    lum[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
  }
  const edges = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -lum[(y - 1) * w + (x - 1)] +
        lum[(y - 1) * w + (x + 1)] -
        2 * lum[y * w + (x - 1)] +
        2 * lum[y * w + (x + 1)] -
        lum[(y + 1) * w + (x - 1)] +
        lum[(y + 1) * w + (x + 1)];
      const gy =
        -lum[(y - 1) * w + (x - 1)] -
        2 * lum[(y - 1) * w + x] -
        lum[(y - 1) * w + (x + 1)] +
        lum[(y + 1) * w + (x - 1)] +
        2 * lum[(y + 1) * w + x] +
        lum[(y + 1) * w + (x + 1)];
      edges[y * w + x] = Math.min(1, Math.hypot(gx, gy));
    }
  }
  return edges;
}

/**
 * Independent pixel/structure fidelity evaluator comparing actual rendered
 * reconstruction frames against sampled reference frames at synchronized timestamps.
 */
export function evaluateRenderedFramesFidelity(params: {
  refFrames: ImageData[];
  renderedFrames: ImageData[];
  blueprint: CreativeStyleBlueprint;
  timeline: VideoProjectTimeline;
}): ReferenceFidelityReport {
  const { refFrames, renderedFrames, blueprint, timeline } = params;
  const base = evaluateReconstructionFidelity(blueprint, timeline);
  const pairCount = Math.min(refFrames.length, renderedFrames.length);
  if (pairCount === 0) {
    return base;
  }

  let edgeOverlapSum = 0;
  let activeIoUSum = 0;

  for (let f = 0; f < pairCount; f++) {
    const ref = refFrames[f];
    const ren = renderedFrames[f];
    const refEdges = computeSobelEdgeMap(ref);
    const renEdges = computeSobelEdgeMap(ren);

    const refBgR = ref.data[0];
    const refBgG = ref.data[1];
    const refBgB = ref.data[2];
    const renBgR = ren.data[0];
    const renBgG = ren.data[1];
    const renBgB = ren.data[2];

    let edgeInter = 0;
    let edgeUnion = 0;
    let fgInter = 0;
    let fgUnion = 0;

    const w = Math.min(ref.width, ren.width);
    const h = Math.min(ref.height, ren.height);

    for (let y = 1; y < h - 1; y += 2) {
      for (let x = 1; x < w - 1; x += 2) {
        const refIdx = y * ref.width + x;
        const renIdx = y * ren.width + x;
        const rEdge = refEdges[refIdx] > 0.16;
        const nEdge = renEdges[renIdx] > 0.16;
        if (rEdge && nEdge) edgeInter++;
        if (rEdge || nEdge) edgeUnion++;

        const rp = refIdx * 4;
        const np = renIdx * 4;
        const refFg =
          Math.abs(ref.data[rp] - refBgR) +
            Math.abs(ref.data[rp + 1] - refBgG) +
            Math.abs(ref.data[rp + 2] - refBgB) >
          28;
        const renFg =
          Math.abs(ren.data[np] - renBgR) +
            Math.abs(ren.data[np + 1] - renBgG) +
            Math.abs(ren.data[np + 2] - renBgB) >
          28;
        if (refFg && renFg) fgInter++;
        if (refFg || renFg) fgUnion++;
      }
    }

    edgeOverlapSum += edgeUnion > 0 ? edgeInter / edgeUnion : 0.5;
    activeIoUSum += fgUnion > 0 ? fgInter / fgUnion : 1.0;
  }

  const frameEdgeOverlap = Number((edgeOverlapSum / pairCount).toFixed(2));
  const framePixelIoU = Number((activeIoUSum / pairCount).toFixed(2));
  const combinedOverall = Number(
    Math.min(
      base.overallStructuralFidelity ?? 0.85,
      0.65 * (base.overallStructuralFidelity ?? 0.85) +
        0.25 * framePixelIoU +
        0.1 * frameEdgeOverlap
    ).toFixed(2)
  );

  const deviations = [...base.deviations];
  if (framePixelIoU < 0.55) {
    deviations.push(
      `Rendered active-region IoU against reference frames is low (${framePixelIoU.toFixed(2)}).`
    );
  }

  return {
    ...base,
    frameEdgeOverlap,
    framePixelIoU,
    evaluationMode: "rendered-frames",
    overallStructuralFidelity: combinedOverall,
    passed: Boolean(base.passed) && framePixelIoU >= 0.55,
    deviations,
  };
}

/**
 * Bounded 2-iteration structural refinement loop.
 * Compiles -> evaluates timing/layer deviations -> tightens layout-locked
 * enforcement & exact duration scaling if needed -> recompiles once.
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
    report1.passed !== false &&
    report1.sceneTimingDeviationSec <= 0.35 &&
    report1.layerGeometryScore >= 0.85
  ) {
    return { timeline: pass1, report: report1 };
  }

  // Pass 2: Enforce strict layout_locked mode and exact referenceDurationSec when within 5..30s
  const exactDur =
    blueprint.referenceDurationSec >= 5 && blueprint.referenceDurationSec <= 30
      ? blueprint.referenceDurationSec
      : undefined;

  const pass2 = compileBlueprintToTimeline({
    blueprint,
    mediaIds,
    occasionId,
    preferences: {
      ...preferences,
      recreationMode: "match_reference",
      keepLayout: true,
      customDurationSec: preferences?.customDurationSec ?? exactDur,
    },
  });
  const report2 = evaluateReconstructionFidelity(blueprint, pass2);
  return { timeline: pass2, report: report2 };
}
