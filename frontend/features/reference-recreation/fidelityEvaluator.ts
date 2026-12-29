import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import { extractFrameElements } from "@/features/reference-recreation/layerExtractor";
import type {
  CreativeStyleBlueprint,
  RecreationPreferences,
  ReferenceFidelityReport,
  TrackedElement,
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
  const kfs = layer.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      x: 0.5,
      y: 0.5,
      w: layer.widthNorm,
      h: layer.heightNorm,
      zIndex: layer.zIndex,
    };
  }
  if (kfs.length === 1 || relT <= kfs[0].timeOffsetSec) {
    const kf = kfs[0];
    return {
      x: kf.x,
      y: kf.y,
      w: kf.maskWidthNorm ?? layer.widthNorm * kf.scale,
      h: kf.maskHeightNorm ?? layer.heightNorm * kf.scale,
      zIndex: layer.zIndex,
    };
  }

  let idx = kfs.length - 1;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (relT < kfs[i + 1].timeOffsetSec) {
      idx = i;
      break;
    }
  }
  const a = kfs[idx];
  const b = kfs[Math.min(kfs.length - 1, idx + 1)];
  const span = Math.max(0.0001, b.timeOffsetSec - a.timeOffsetSec);
  const rawFrac = idx === kfs.length - 1 ? 0 : Math.max(0, Math.min(1, (relT - a.timeOffsetSec) / span));
  const frac =
    a.easing === "ease-out-cubic"
      ? 1 - Math.pow(1 - rawFrac, 3)
      : a.easing === "ease-in-out-sine"
        ? -(Math.cos(Math.PI * rawFrac) - 1) / 2
        : rawFrac;

  const aw = a.maskWidthNorm ?? layer.widthNorm * a.scale;
  const ah = a.maskHeightNorm ?? layer.heightNorm * a.scale;
  const bw = b.maskWidthNorm ?? layer.widthNorm * b.scale;
  const bh = b.maskHeightNorm ?? layer.heightNorm * b.scale;

  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    w: aw + (bw - aw) * frac,
    h: ah + (bh - ah) * frac,
    zIndex: layer.zIndex,
  };
}

export interface IndependentGroundTruth {
  scenes?: Array<{ startTimeSec: number; endTimeSec: number }>;
  samples: Array<{
    timeSec: number;
    regions: Array<{
      slotId: string;
      x: number;
      y: number;
      widthNorm: number;
      heightNorm: number;
      zIndex: number;
    }>;
  }>;
}

/**
 * Evaluates structural reconstruction fidelity between a CreativeStyleBlueprint
 * (or independent ground-truth annotations when supplied) and the compiled
 * VideoProjectTimeline across multiple synchronized timestamps.
 */
export function evaluateReconstructionFidelity(
  blueprint: CreativeStyleBlueprint,
  timeline: VideoProjectTimeline,
  groundTruth?: IndependentGroundTruth
): ReferenceFidelityReport {
  const deviations: string[] = [];
  const approximationsUsed = [...blueprint.recommendedApproximations];

  const refScenes = groundTruth?.scenes ?? blueprint.scenes;
  const sceneCountMatch = refScenes.length === timeline.scenes.length;
  if (!sceneCountMatch) {
    deviations.push(
      `Scene count differs (reference: ${refScenes.length}, compiled: ${timeline.scenes.length}).`
    );
  }

  let maxTimingDiff = 0;
  let sumBoundaryDiff = 0;
  const pairCount = Math.min(refScenes.length, timeline.scenes.length);
  for (let i = 0; i < pairCount; i++) {
    const startDiff = Math.abs(
      refScenes[i].startTimeSec - timeline.scenes[i].startTimeSec
    );
    const endDiff = Math.abs(
      refScenes[i].endTimeSec - timeline.scenes[i].endTimeSec
    );
    const diff = Math.max(startDiff, endDiff);
    sumBoundaryDiff += (startDiff + endDiff) / 2;
    if (diff > maxTimingDiff) maxTimingDiff = diff;
  }
  const sceneBoundaryErrorSec =
    pairCount > 0 ? Number((sumBoundaryDiff / pairCount).toFixed(3)) : 0;
  if (maxTimingDiff > 0.5) {
    deviations.push(
      `Max scene boundary offset is ${maxTimingDiff.toFixed(2)}s (due to duration adaptation).`
    );
  }

  const compMediaLayers = (timeline.compositionLayers ?? []).filter(
    (l) => l.kind === "media"
  );
  const lockedSlots = blueprint.layoutLockedSlots ?? [];
  const timelineSamples = groundTruth?.samples ?? blueprint.layoutTimelineSamples ?? [];

  let slotCountMatchRate = 1.0;
  let meanIoU = 1.0;
  let boundaryAccuracy = 1.0;
  let layerOrderScore = 1.0;
  let aspectRatioScore = 1.0;
  let slotPersistenceScore = 1.0;
  let mediaReplacementTimingScore = 1.0;
  let elementPositionError = 0;
  let elementSizeError = 0;
  let elementTimingErrorSec = 0;
  let motionTrajectoryError = 0;
  let duplicateDetectionCount = 0;
  let unresolvedIdentityConflicts = 0;
  const timestampDiagnostics: NonNullable<ReferenceFidelityReport["timestampDiagnostics"]> = [];

  const durScale =
    blueprint.referenceDurationSec > 0
      ? timeline.totalDurationSec / blueprint.referenceDurationSec
      : 1;

  if (timelineSamples.length > 0 && compMediaLayers.length > 0) {
    let countMatches = 0;
    let iouSum = 0;
    let iouPairs = 0;
    let boundaryErrSum = 0;
    let posErrSum = 0;
    let sizeErrSum = 0;
    let aspectErrSum = 0;
    let orderMatches = 0;
    let orderPairs = 0;

    for (const sample of timelineSamples) {
      const compT = sample.timeSec * durScale;
      const activeComp = compMediaLayers.filter(
        (l) => compT >= l.startTimeSec - 0.05 && compT <= l.endTimeSec + 0.05
      );
      // Expand composite/procedural layers that expose childElements of kind "media"
      const activeChildMedia: NormBox[] = [];
      for (const l of timeline.compositionLayers ?? []) {
        if (!l.childElements || l.childElements.length === 0) continue;
        if (compT < l.startTimeSec - 0.05 || compT > l.endTimeSec + 0.05) continue;
        for (const ce of l.childElements) {
          if (ce.kind === "media" && compT >= ce.startTimeSec - 0.05 && compT <= ce.endTimeSec + 0.05) {
            activeChildMedia.push({
              x: ce.x,
              y: ce.y,
              w: ce.widthNorm,
              h: ce.heightNorm,
              zIndex: ce.zIndex,
            });
          }
        }
      }

      const compBoxes: NormBox[] = [
        ...activeComp.map((l) => getCompiledBoxAtTime(l, compT)),
        ...activeChildMedia,
      ];

      // Count duplicate overlapping media detections (IoU > 0.65)
      const dupIds: string[] = [];
      for (let a = 0; a < compBoxes.length; a++) {
        for (let b = a + 1; b < compBoxes.length; b++) {
          if (computeIoU(compBoxes[a], compBoxes[b]) > 0.65) {
            duplicateDetectionCount++;
            dupIds.push(`${activeComp[a]?.id ?? `child-${a}`}~${activeComp[b]?.id ?? `child-${b}`}`);
          }
        }
      }

      if (compBoxes.length === sample.regions.length) {
        countMatches++;
      } else {
        unresolvedIdentityConflicts += Math.abs(compBoxes.length - sample.regions.length);
      }

      const detectedVisualElements = (blueprint.trackedElements ?? []).filter(
        (e) => compT >= e.startTimeSec - 0.05 && compT <= e.endTimeSec + 0.05
      ).length;
      const activeRenderLayers = (timeline.compositionLayers ?? []).filter(
        (l) => l.kind !== "background" && compT >= l.startTimeSec - 0.05 && compT <= l.endTimeSec + 0.05
      ).length;
      const matchedIdentities: string[] = [];
      const unmatchedElements: string[] = [];
      const mismatchReasons: string[] = [];

      // Match each reference region to best compiled layer at compT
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
        let bestIdx = -1;
        for (let cIdx = 0; cIdx < compBoxes.length; cIdx++) {
          const cb = compBoxes[cIdx];
          const iou = computeIoU(refBox, cb);
          if (iou > bestIoU) {
            bestIoU = iou;
            bestBox = cb;
            bestIdx = cIdx;
          }
        }
        iouSum += bestIoU;
        iouPairs++;
        if (bestBox && bestIoU >= 0.45) {
          matchedIdentities.push(`${r.slotId}->${activeComp[bestIdx]?.id ?? `child-${bestIdx}`}(IoU=${bestIoU.toFixed(2)})`);
        } else {
          unmatchedElements.push(r.slotId);
          mismatchReasons.push(
            bestBox
              ? `${r.slotId}: low IoU (${bestIoU.toFixed(2)}) against compiled box (${bestBox.x.toFixed(2)},${bestBox.y.toFixed(2)},${bestBox.w.toFixed(2)}x${bestBox.h.toFixed(2)})`
              : `${r.slotId}: no active compiled media slot at t=${sample.timeSec}s`
          );
        }
        if (bestBox) {
          posErrSum += Math.hypot(refBox.x - bestBox.x, refBox.y - bestBox.y);
          sizeErrSum += (Math.abs(refBox.w - bestBox.w) + Math.abs(refBox.h - bestBox.h)) / 2;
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

      if (compBoxes.length !== sample.regions.length) {
        mismatchReasons.push(
          `Slot count mismatch at t=${sample.timeSec}s: expected ${sample.regions.length}, got ${compBoxes.length}`
        );
      }
      timestampDiagnostics.push({
        timeSec: sample.timeSec,
        groundTruthVisualElements: sample.regions.length,
        detectedVisualElements,
        replaceableMediaSlots: compBoxes.length,
        renderingLayers: activeRenderLayers,
        matchedIdentities,
        unmatchedElements,
        duplicateOrConflictingIdentities: dupIds,
        mismatchReasons,
      });
    }

    slotCountMatchRate = countMatches / timelineSamples.length;
    meanIoU = iouPairs > 0 ? iouSum / iouPairs : 0;
    elementPositionError = iouPairs > 0 ? Number((posErrSum / iouPairs).toFixed(4)) : 0;
    elementSizeError = iouPairs > 0 ? Number((sizeErrSum / iouPairs).toFixed(4)) : 0;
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
    elementTimingErrorSec =
      timingCount > 0 ? Number((timingErr / timingCount).toFixed(3)) : 0;
    mediaReplacementTimingScore =
      timingCount > 0 ? Math.max(0, 1 - timingErr / (timingCount * 1.0)) : 0.9;
  }

  // Measure motion trajectory error on trackedElements vs compiled compositionLayers
  const trackedEls = blueprint.trackedElements ?? [];
  const allCompLayers = timeline.compositionLayers ?? [];
  if (trackedEls.length > 0 && allCompLayers.length > 0) {
    let trajErrSum = 0;
    let trajSamples = 0;
    for (const el of trackedEls) {
      if (el.motionPath.length === 0) continue;
      const matchingLayer =
        allCompLayers.find((l) => l.id === `tracked-${el.elementId}`) ??
        allCompLayers.find(
          (l) =>
            l.kind === "media" &&
            el.isReplaceableMedia &&
            Math.abs(l.startTimeSec - el.startTimeSec * durScale) <= 0.35
        );
      if (!matchingLayer) continue;
      for (const pt of el.motionPath) {
        const cb = getCompiledBoxAtTime(matchingLayer, pt.timeSec * durScale);
        trajErrSum += Math.hypot(pt.x - cb.x, pt.y - cb.y);
        trajSamples++;
      }
    }
    if (trajSamples > 0) {
      motionTrajectoryError = Number((trajErrSum / trajSamples).toFixed(4));
    }
  }

  const unsupportedElements = trackedEls
    .filter((e) => !e.supported)
    .map((e) => ({
      elementId: e.elementId,
      kind: e.kind,
      reason: e.unsupportedReason ?? "Unsupported visual element",
      confidence: e.confidence,
    }));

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

  const slotCreationReasons: NonNullable<ReferenceFidelityReport["slotCreationReasons"]> =
    lockedSlots.map((s) => ({
      slotId: s.slotId,
      reason: s.scrollDirection
        ? `Continuous scroll slot (${s.scrollDirection})`
        : s.clippingMask.maskType !== "none"
          ? `Masked region (${s.clippingMask.maskType})`
          : `Extracted media region (${s.widthNorm}x${s.heightNorm})`,
      startTimeSec: s.activeRange.startTimeSec,
      endTimeSec: s.activeRange.endTimeSec,
    }));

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
    elementDetectionScore: Number(slotCountMatchRate.toFixed(2)),
    elementPositionSizeScore: Number(((meanIoU + boundaryAccuracy) / 2).toFixed(2)),
    timingAccuracyScore: Number(mediaReplacementTimingScore.toFixed(2)),
    geometryInterpolationScore: Number(Math.max(0, 1 - motionTrajectoryError * 2).toFixed(2)),
    layerOrderOverlapScore: Number(layerOrderScore.toFixed(2)),
    duplicateDetectionCount,
    unresolvedIdentityConflicts,
    rawDetectionCount: (blueprint.extractedLayers?.length ?? 0) + (blueprint.trackedElements?.length ?? 0),
    uniqueVisualElementCount: blueprint.trackedElements?.length ?? 0,
    slotCreationReasons,
    timestampDiagnostics,
    evaluationMode: "blueprint",
    sceneBoundaryErrorSec,
    elementPositionError,
    elementSizeError,
    elementTimingErrorSec,
    motionTrajectoryError,
    unsupportedElements,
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

export interface FullFrameCompositionValidation {
  missingElementCount: number;
  spuriousElementCount: number;
  compositionCompletenessScore: number;
  backgroundColorError: number;
  missingRegions: Array<{
    timestampSec: number;
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
  }>;
}

/**
 * Compares complete original frames against rendered reconstruction frames
 * across a 12x16 spatial grid to detect missing visual elements, spurious
 * overlays, and background color mismatches.
 */
export function validateFullFrameComposition(params: {
  refFrames: ImageData[];
  renderedFrames: ImageData[];
  timestamps?: number[];
}): FullFrameCompositionValidation {
  const { refFrames, renderedFrames, timestamps = [] } = params;
  const pairCount = Math.min(refFrames.length, renderedFrames.length);
  if (pairCount === 0) {
    return {
      missingElementCount: 0,
      spuriousElementCount: 0,
      compositionCompletenessScore: 1,
      backgroundColorError: 0,
      missingRegions: [],
    };
  }

  const COLS = 12;
  const ROWS = 16;
  let totalRefActive = 0;
  let totalMissingCells = 0;
  let totalSpuriousCells = 0;
  let bgErrSum = 0;
  let missingElementCount = 0;
  let spuriousElementCount = 0;
  const missingRegions: FullFrameCompositionValidation["missingRegions"] = [];

  for (let f = 0; f < pairCount; f++) {
    const ref = refFrames[f];
    const ren = renderedFrames[f];
    const w = Math.min(ref.width, ren.width);
    const h = Math.min(ref.height, ren.height);
    const tSec = timestamps[f] ?? f;

    // Corner background colors
    const rBgR = ref.data[0], rBgG = ref.data[1], rBgB = ref.data[2];
    const nBgR = ren.data[0], nBgG = ren.data[1], nBgB = ren.data[2];
    bgErrSum += (Math.abs(rBgR - nBgR) + Math.abs(rBgG - nBgG) + Math.abs(rBgB - nBgB)) / (3 * 255);

    const cellW = w / COLS;
    const cellH = h / ROWS;
    const missingMap = new Uint8Array(ROWS * COLS);
    const spuriousMap = new Uint8Array(ROWS * COLS);

    for (let gy = 0; gy < ROWS; gy++) {
      const y0 = Math.floor(gy * cellH);
      const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
      for (let gx = 0; gx < COLS; gx++) {
        const x0 = Math.floor(gx * cellW);
        const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));
        let rDist = 0, nDist = 0, rLumSum = 0, rLumSq = 0, nLumSum = 0, nLumSq = 0, cnt = 0;
        for (let y = y0; y < y1; y += 2) {
          for (let x = x0; x < x1; x += 2) {
            const rp = (y * ref.width + x) * 4;
            const np = (y * ren.width + x) * 4;
            const rr = ref.data[rp], rg = ref.data[rp + 1], rb = ref.data[rp + 2];
            const nr = ren.data[np], ng = ren.data[np + 1], nb = ren.data[np + 2];
            rDist += (Math.abs(rr - rBgR) + Math.abs(rg - rBgG) + Math.abs(rb - rBgB)) / 3;
            nDist += (Math.abs(nr - nBgR) + Math.abs(ng - nBgG) + Math.abs(nb - nBgB)) / 3;
            const rl = 0.299 * rr + 0.587 * rg + 0.114 * rb;
            const nl = 0.299 * nr + 0.587 * ng + 0.114 * nb;
            rLumSum += rl; rLumSq += rl * rl;
            nLumSum += nl; nLumSq += nl * nl;
            cnt++;
          }
        }
        if (cnt === 0) continue;
        const rStd = Math.sqrt(Math.max(0, rLumSq / cnt - (rLumSum / cnt) ** 2));
        const nStd = Math.sqrt(Math.max(0, nLumSq / cnt - (nLumSum / cnt) ** 2));
        const refActive = rDist / cnt > 22 || rStd > 10;
        const renActive = nDist / cnt > 22 || nStd > 10;
        const cIdx = gy * COLS + gx;
        if (refActive) totalRefActive++;
        if (refActive && !renActive) {
          missingMap[cIdx] = 1;
          totalMissingCells++;
        } else if (!refActive && renActive) {
          spuriousMap[cIdx] = 1;
          totalSpuriousCells++;
        }
      }
    }

    // Cluster missing cells into distinct missing regions
    const visited = new Uint8Array(ROWS * COLS);
    for (let sy = 0; sy < ROWS; sy++) {
      for (let sx = 0; sx < COLS; sx++) {
        const sIdx = sy * COLS + sx;
        if (!missingMap[sIdx] || visited[sIdx]) continue;
        const q = [sIdx];
        visited[sIdx] = 1;
        let minX = COLS, maxX = 0, minY = ROWS, maxY = 0, sz = 0;
        while (q.length > 0) {
          const cur = q.shift()!;
          sz++;
          const cx = cur % COLS, cy = Math.floor(cur / COLS);
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          const ns = [
            cx + 1 < COLS ? cur + 1 : -1,
            cx - 1 >= 0 ? cur - 1 : -1,
            cy + 1 < ROWS ? cur + COLS : -1,
            cy - 1 >= 0 ? cur - COLS : -1,
          ];
          for (const ni of ns) {
            if (ni >= 0 && missingMap[ni] && !visited[ni]) {
              visited[ni] = 1;
              q.push(ni);
            }
          }
        }
        if (sz >= 2) {
          missingElementCount++;
          missingRegions.push({
            timestampSec: Number(tSec.toFixed(2)),
            x: Number(((minX + maxX + 1) / (2 * COLS)).toFixed(3)),
            y: Number(((minY + maxY + 1) / (2 * ROWS)).toFixed(3)),
            widthNorm: Number(((maxX - minX + 1) / COLS).toFixed(3)),
            heightNorm: Number(((maxY - minY + 1) / ROWS).toFixed(3)),
          });
        }
      }
    }
    if (totalSpuriousCells > 3) {
      spuriousElementCount += 1;
    }
  }

  const compositionCompletenessScore =
    totalRefActive > 0
      ? Number(Math.max(0, 1 - totalMissingCells / totalRefActive).toFixed(2))
      : 1;

  return {
    missingElementCount,
    spuriousElementCount,
    compositionCompletenessScore,
    backgroundColorError: Number((bgErrSum / pairCount).toFixed(3)),
    missingRegions,
  };
}

/**
 * Independent pixel/structure fidelity evaluator comparing actual rendered
 * reconstruction frames against sampled reference frames at synchronized timestamps.
 */
export function evaluateRenderedFramesFidelity(params: {
  refFrames: ImageData[];
  renderedFrames: ImageData[];
  timestamps?: number[];
  blueprint: CreativeStyleBlueprint;
  timeline: VideoProjectTimeline;
  groundTruth?: IndependentGroundTruth;
}): ReferenceFidelityReport {
  const { refFrames, renderedFrames, timestamps, blueprint, timeline, groundTruth } = params;
  const base = evaluateReconstructionFidelity(blueprint, timeline, groundTruth);
  const pairCount = Math.min(refFrames.length, renderedFrames.length);
  if (pairCount === 0) {
    return base;
  }

  const compVal = validateFullFrameComposition({
    refFrames,
    renderedFrames,
    timestamps,
  });

  let edgeOverlapSum = 0;
  let activeIoUSum = 0;
  let pixelSimSum = 0;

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
    let absDiffSum = 0;
    let sampleCount = 0;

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
        absDiffSum +=
          (Math.abs(ref.data[rp] - ren.data[np]) +
            Math.abs(ref.data[rp + 1] - ren.data[np + 1]) +
            Math.abs(ref.data[rp + 2] - ren.data[np + 2])) /
          (3 * 255);
        sampleCount++;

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
    pixelSimSum += sampleCount > 0 ? 1 - absDiffSum / sampleCount : 0.5;
  }

  const frameEdgeOverlap = Number((edgeOverlapSum / pairCount).toFixed(2));
  const framePixelIoU = Number((activeIoUSum / pairCount).toFixed(2));
  const visualSimilarity = Number((pixelSimSum / pairCount).toFixed(2));
  const completenessPenalty =
    compVal.missingElementCount > 0
      ? Math.min(0.35, (1 - compVal.compositionCompletenessScore) * 0.45)
      : 0;
  const combinedOverall = Number(
    Math.max(
      0,
      Math.min(
        base.overallStructuralFidelity ?? 0.85,
        0.5 * (base.overallStructuralFidelity ?? 0.85) +
          0.2 * framePixelIoU +
          0.1 * frameEdgeOverlap +
          0.2 * compVal.compositionCompletenessScore -
          completenessPenalty
      )
    ).toFixed(2)
  );

  const deviations = [...base.deviations];
  if (framePixelIoU < 0.55) {
    deviations.push(
      `Rendered active-region IoU against reference frames is low (${framePixelIoU.toFixed(2)}).`
    );
  }
  if (compVal.missingElementCount > 0) {
    deviations.push(
      `Full-frame composition check detected ${compVal.missingElementCount} missing region(s) (completeness ${(compVal.compositionCompletenessScore * 100).toFixed(0)}%).`
    );
  }

  return {
    ...base,
    frameEdgeOverlap,
    framePixelIoU,
    visualSimilarity,
    missingElementCount: compVal.missingElementCount,
    spuriousElementCount: compVal.spuriousElementCount,
    compositionCompletenessScore: compVal.compositionCompletenessScore,
    backgroundColorError: compVal.backgroundColorError,
    missingRegions: compVal.missingRegions,
    evaluationMode: "rendered-frames",
    overallStructuralFidelity: combinedOverall,
    passed:
      Boolean(base.passed) &&
      framePixelIoU >= 0.55 &&
      compVal.compositionCompletenessScore >= 0.72 &&
      combinedOverall >= 0.72,
    deviations,
  };
}

/**
 * Bounded iterative refinement loop (up to `maxIterations`, default 3).
 * Compiles -> evaluates full-frame composition & timing/layer deviations ->
 * when missing regions are detected and source frames are available, re-examines
 * nearby source frames to recover missed elements -> recompiles, re-renders,
 * and recalculates fidelity until quality threshold is met or no improvement occurs.
 */
export function refineReconstructionIteratively(params: {
  blueprint: CreativeStyleBlueprint;
  mediaIds: string[];
  mediaItems?: import("@/types/template").LocalMediaItem[];
  occasionId?: string;
  preferences?: Partial<RecreationPreferences>;
  refFrames?: ImageData[];
  timestamps?: number[];
  evalIndices?: number[];
  renderFrameFn?: (timeline: VideoProjectTimeline, timeSec: number) => ImageData;
  groundTruth?: IndependentGroundTruth;
  maxIterations?: number;
}): {
  blueprint: CreativeStyleBlueprint;
  timeline: VideoProjectTimeline;
  report: ReferenceFidelityReport;
  iterationsRun: number;
} {
  const {
    blueprint,
    mediaIds,
    mediaItems,
    occasionId,
    preferences,
    refFrames,
    timestamps,
    evalIndices,
    renderFrameFn,
    groundTruth,
    maxIterations = 3,
  } = params;

  const exactDur =
    blueprint.referenceDurationSec >= 5 && blueprint.referenceDurationSec <= 30
      ? blueprint.referenceDurationSec
      : undefined;

  let currentBp: CreativeStyleBlueprint = {
    ...blueprint,
    trackedElements: blueprint.trackedElements ? [...blueprint.trackedElements] : [],
  };

  const evaluatePass = (bp: CreativeStyleBlueprint, strict = false) => {
    const tl = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds,
      mediaItems,
      occasionId,
      preferences: strict
        ? {
            ...preferences,
            recreationMode: "match_reference",
            keepLayout: true,
            customDurationSec: preferences?.customDurationSec ?? exactDur,
          }
        : preferences,
    });

    if (refFrames && timestamps && evalIndices && renderFrameFn && evalIndices.length > 0) {
      const refEval = evalIndices.map((idx) => refFrames[idx]);
      const tsEval = evalIndices.map((idx) => timestamps[idx]);
      const renEval = tsEval.map((t) => renderFrameFn(tl, t));
      const rep = evaluateRenderedFramesFidelity({
        refFrames: refEval,
        renderedFrames: renEval,
        timestamps: tsEval,
        blueprint: bp,
        timeline: tl,
        groundTruth,
      });
      return { timeline: tl, report: rep };
    }

    return {
      timeline: tl,
      report: evaluateReconstructionFidelity(bp, tl, groundTruth),
    };
  };

  let best = evaluatePass(currentBp, false);
  let iterationsRun = 1;

  for (let iter = 1; iter < Math.max(1, maxIterations); iter++) {
    const rep = best.report;
    const isGood =
      rep.passed === true &&
      (rep.missingElementCount ?? 0) === 0 &&
      (rep.compositionCompletenessScore ?? 1) >= 0.85;
    if (isGood) break;

    let improved = false;
    const missing = rep.missingRegions ?? [];

    if (missing.length > 0 && refFrames && timestamps && refFrames.length > 0) {
      const existingEls: TrackedElement[] = [...(currentBp.trackedElements ?? [])];
      let nextElId = existingEls.length + 100;

      for (const mr of missing) {
        // Find source frame closest to missing region timestamp
        let bestFrameIdx = 0;
        let bestDt = Infinity;
        for (let i = 0; i < timestamps.length; i++) {
          const dt = Math.abs(timestamps[i] - mr.timestampSec);
          if (dt < bestDt) {
            bestDt = dt;
            bestFrameIdx = i;
          }
        }
        const prevFrame = bestFrameIdx > 0 ? refFrames[bestFrameIdx - 1] : undefined;
        const snap = extractFrameElements(
          refFrames[bestFrameIdx],
          timestamps[bestFrameIdx],
          prevFrame
        );

        for (const det of snap.elements) {
          const iouWithMissing = computeIoU(
            { x: det.x, y: det.y, w: det.widthNorm, h: det.heightNorm, zIndex: det.layerOrder },
            { x: mr.x, y: mr.y, w: mr.widthNorm, h: mr.heightNorm, zIndex: 1 }
          );
          if (iouWithMissing < 0.15) continue;

          // Estimate span across nearby frames where this region remains present
          let sTime = timestamps[bestFrameIdx];
          let eTime = Math.min(currentBp.referenceDurationSec, sTime + 0.6);
          for (let f = bestFrameIdx - 1; f >= 0; f--) {
            const sub = extractFrameElements(refFrames[f], timestamps[f]);
            if (sub.elements.some((e) => computeIoU(
              { x: e.x, y: e.y, w: e.widthNorm, h: e.heightNorm, zIndex: 1 },
              { x: det.x, y: det.y, w: det.widthNorm, h: det.heightNorm, zIndex: 1 }
            ) > 0.4)) {
              sTime = timestamps[f];
            } else break;
          }
          for (let f = bestFrameIdx + 1; f < refFrames.length; f++) {
            const sub = extractFrameElements(refFrames[f], timestamps[f]);
            if (sub.elements.some((e) => computeIoU(
              { x: e.x, y: e.y, w: e.widthNorm, h: e.heightNorm, zIndex: 1 },
              { x: det.x, y: det.y, w: det.widthNorm, h: det.heightNorm, zIndex: 1 }
            ) > 0.4)) {
              eTime = timestamps[f];
            } else break;
          }

          // Merge into an existing overlapping slot/track if it represents the same underlying element
          const matchingSlot = (currentBp.layoutLockedSlots ?? []).find((s) => {
            if (s.activeRange.endTimeSec < sTime - 0.15 || s.activeRange.startTimeSec > eTime + 0.15) {
              return false;
            }
            const iou = computeIoU(
              { x: s.x, y: s.y, w: s.widthNorm, h: s.heightNorm, zIndex: s.zIndex },
              { x: det.x, y: det.y, w: det.widthNorm, h: det.heightNorm, zIndex: 1 }
            );
            const ix = Math.max(
              0,
              Math.min(s.x + s.widthNorm / 2, det.x + det.widthNorm / 2) -
                Math.max(s.x - s.widthNorm / 2, det.x - det.widthNorm / 2)
            );
            const iy = Math.max(
              0,
              Math.min(s.y + s.heightNorm / 2, det.y + det.heightNorm / 2) -
                Math.max(s.y - s.heightNorm / 2, det.y - det.heightNorm / 2)
            );
            const minA = Math.max(0.0001, Math.min(s.widthNorm * s.heightNorm, det.widthNorm * det.heightNorm));
            const containment = (ix * iy) / minA;
            return (
              iou > 0.25 ||
              containment > 0.35 ||
              (s.widthNorm >= 0.8 && det.widthNorm >= 0.8 && Math.abs(s.x - det.x) < 0.1)
            );
          });
          if (matchingSlot) {
            matchingSlot.activeRange.endTimeSec = Math.max(matchingSlot.activeRange.endTimeSec, eTime);
            matchingSlot.geometryKeyframes.push({
              timeSec: Number(sTime.toFixed(3)),
              x: det.x,
              y: det.y,
              widthNorm: det.widthNorm,
              heightNorm: det.heightNorm,
              rotationDeg: 0,
              opacity: det.opacity,
              clipProgress: 1,
              easing: "linear",
            });
            improved = true;
            continue;
          }

          const existingMatch = existingEls.find(
            (e) =>
              e.endTimeSec >= sTime - 0.15 &&
              e.startTimeSec <= eTime + 0.15 &&
              computeIoU(
                { x: e.x, y: e.y, w: e.widthNorm, h: e.heightNorm, zIndex: 1 },
                { x: det.x, y: det.y, w: det.widthNorm, h: det.heightNorm, zIndex: 1 }
              ) > 0.35
          );
          if (existingMatch) {
            existingMatch.endTimeSec = Math.max(existingMatch.endTimeSec, eTime);
            existingMatch.durationSec = Number((existingMatch.endTimeSec - existingMatch.startTimeSec).toFixed(3));
            existingMatch.motionPath.push({
              timeSec: Number(sTime.toFixed(3)),
              x: det.x,
              y: det.y,
              widthNorm: det.widthNorm,
              heightNorm: det.heightNorm,
              scaleX: 1,
              scaleY: 1,
              rotationDeg: 0,
              opacity: det.opacity,
              easing: "linear",
            });
            improved = true;
            continue;
          }

          // In progressive collages, do not spawn extra media slots during refinement
          if (currentBp.isProgressiveCollage) {
            continue;
          }

          existingEls.push({
            elementId: `refined-el-${nextElId++}`,
            kind: det.kind,
            isReplaceableMedia: det.isReplaceableMedia,
            slotIndex: det.isReplaceableMedia ? nextElId : undefined,
            startTimeSec: Number(sTime.toFixed(3)),
            endTimeSec: Number(Math.max(sTime + 0.2, eTime).toFixed(3)),
            durationSec: Number(Math.max(0.2, eTime - sTime).toFixed(3)),
            x: det.x,
            y: det.y,
            widthNorm: det.widthNorm,
            heightNorm: det.heightNorm,
            layerOrder: det.layerOrder,
            opacity: det.opacity,
            scale: 1,
            rotationDeg: 0,
            motionPath: [
              {
                timeSec: Number(sTime.toFixed(3)),
                x: det.x,
                y: det.y,
                widthNorm: det.widthNorm,
                heightNorm: det.heightNorm,
                scaleX: 1,
                scaleY: 1,
                rotationDeg: 0,
                opacity: det.opacity,
                easing: "ease-out-cubic",
              },
            ],
            entryAnimation: {
              type: "fade",
              startTimeSec: sTime,
              endTimeSec: Math.min(eTime, sTime + 0.25),
              durationSec: 0.25,
              easing: "ease-out-cubic",
              params: { fromOpacity: 0, toOpacity: 1 },
            },
            exitAnimation: {
              type: "none",
              startTimeSec: eTime,
              endTimeSec: eTime,
              durationSec: 0,
              easing: "linear",
              params: {},
            },
            dominantColor: det.dominantColor,
            maskType: det.kind === "media" ? "rounded" : "none",
            confidence: det.confidence,
            supported: true,
          });
          improved = true;
        }
      }

      if (improved) {
        currentBp = { ...currentBp, trackedElements: existingEls };
      }
    }

    const candidate = evaluatePass(currentBp, true);
    iterationsRun++;
    const prevScore = best.report.overallStructuralFidelity ?? 0;
    const nextScore = candidate.report.overallStructuralFidelity ?? 0;
    const prevComp = best.report.compositionCompletenessScore ?? 0;
    const nextComp = candidate.report.compositionCompletenessScore ?? 0;

    if (nextScore > prevScore || nextComp > prevComp || improved) {
      best = candidate;
    } else {
      break;
    }
  }

  return {
    blueprint: currentBp,
    timeline: best.timeline,
    report: best.report,
    iterationsRun,
  };
}
