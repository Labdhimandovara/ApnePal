import type {
  ReferenceLayoutPattern,
  ReferenceTransitionType,
  StylePalette,
  TemporalTransitionDetail,
} from "@/types/referenceBlueprint";
import type { EasingFunctionName, PhotoAnimationType } from "@/types/timeline";

export interface FrameDeltaMetrics {
  timestampSec: number;
  mae: number; // 0..1 normalized pixel difference
  histDiff: number; // 0..1 color histogram difference
  lumDelta: number; // signed -1..1
  flashScore: number; // 0..1
  centerDiff: number; // 0..1
  borderDiff: number; // 0..1
  dx: number; // -1..1 horizontal shift estimate
  dy: number; // -1..1 vertical shift estimate
  currLumMean: number; // 0..255
}

export interface DetectedBoundary {
  startTimeSec: number;
  endTimeSec: number;
  peakIndex: number;
  transitionIn: ReferenceTransitionType;
  confidence: number;
  transitionDetail?: TemporalTransitionDetail;
  overlappingWithPrevSec?: number;
}

export interface AdaptiveRefinementWindow {
  startTimeSec: number;
  endTimeSec: number;
  reason: "cut-candidate" | "fade-or-dissolve" | "motion-burst";
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) =>
    Math.round(clamp(n, 0, 255))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

/**
 * Computes frame-to-frame visual, histogram, luminance, center-vs-border,
 * and directional centroid shift metrics between two equal-sized ImageData frames.
 */
export function computeFrameDelta(
  prev: ImageData,
  curr: ImageData,
  timestampSec: number
): FrameDeltaMetrics {
  const { width, height, data: d1 } = prev;
  const d2 = curr.data;
  const n = Math.min(d1.length, d2.length) / 4;
  if (n === 0) {
    return {
      timestampSec,
      mae: 0,
      histDiff: 0,
      lumDelta: 0,
      flashScore: 0,
      centerDiff: 0,
      borderDiff: 0,
      dx: 0,
      dy: 0,
      currLumMean: 128,
    };
  }

  let absSum = 0;
  let lumSum1 = 0;
  let lumSum2 = 0;
  let centerSum = 0;
  let centerCount = 0;
  let borderSum = 0;
  let borderCount = 0;

  let cx1 = 0;
  let cy1 = 0;
  let cx2 = 0;
  let cy2 = 0;

  const h1 = new Float32Array(27);
  const h2 = new Float32Array(27);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const idx = i * 4;
      const r1 = d1[idx];
      const g1 = d1[idx + 1];
      const b1 = d1[idx + 2];
      const r2 = d2[idx];
      const g2 = d2[idx + 1];
      const b2 = d2[idx + 2];

      const diff =
        (Math.abs(r2 - r1) + Math.abs(g2 - g1) + Math.abs(b2 - b1)) / (3 * 255);
      absSum += diff;

      const y1 = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;
      const y2 = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
      lumSum1 += y1;
      lumSum2 += y2;

      const nx = x / Math.max(1, width - 1);
      const ny = y / Math.max(1, height - 1);
      cx1 += nx * y1;
      cy1 += ny * y1;
      cx2 += nx * y2;
      cy2 += ny * y2;

      const inCenter = nx >= 0.25 && nx <= 0.75 && ny >= 0.25 && ny <= 0.75;
      if (inCenter) {
        centerSum += diff;
        centerCount += 1;
      } else {
        borderSum += diff;
        borderCount += 1;
      }

      const bin1 =
        Math.min(2, Math.floor(r1 / 86)) * 9 +
        Math.min(2, Math.floor(g1 / 86)) * 3 +
        Math.min(2, Math.floor(b1 / 86));
      const bin2 =
        Math.min(2, Math.floor(r2 / 86)) * 9 +
        Math.min(2, Math.floor(g2 / 86)) * 3 +
        Math.min(2, Math.floor(b2 / 86));
      h1[bin1] += 1;
      h2[bin2] += 1;
    }
  }

  let histSum = 0;
  for (let b = 0; b < 27; b++) {
    histSum += Math.abs(h1[b] / n - h2[b] / n);
  }

  const mae = absSum / n;
  const histDiff = clamp(histSum / 2, 0, 1);
  const lumMean1 = lumSum1 / n;
  const lumMean2 = lumSum2 / n;
  const lumDelta = (lumMean2 - lumMean1) / 255;

  const flashScore =
    lumMean2 > 205 && lumDelta > 0.22
      ? clamp(lumDelta * 2.2, 0, 1)
      : 0;

  const dx = lumSum1 > 1 && lumSum2 > 1 ? cx2 / lumSum2 - cx1 / lumSum1 : 0;
  const dy = lumSum1 > 1 && lumSum2 > 1 ? cy2 / lumSum2 - cy1 / lumSum1 : 0;

  return {
    timestampSec,
    mae: Number(mae.toFixed(4)),
    histDiff: Number(histDiff.toFixed(4)),
    lumDelta: Number(lumDelta.toFixed(4)),
    flashScore: Number(flashScore.toFixed(3)),
    centerDiff: centerCount > 0 ? Number((centerSum / centerCount).toFixed(4)) : mae,
    borderDiff: borderCount > 0 ? Number((borderSum / borderCount).toFixed(4)) : mae,
    dx: Number(clamp(dx * 4, -1, 1).toFixed(3)),
    dy: Number(clamp(dy * 4, -1, 1).toFixed(3)),
    currLumMean: Number(lumMean2.toFixed(1)),
  };
}

/**
 * Classifies a transition event from local temporal delta evidence.
 */
export function classifyTransition(
  delta: FrameDeltaMetrics,
  prevDelta?: FrameDeltaMetrics,
  isFirst = false
): { transition: ReferenceTransitionType; confidence: number } {
  if (isFirst) {
    if (delta.currLumMean < 35) return { transition: "fade-in", confidence: 0.78 };
    return { transition: "fade-in", confidence: 0.65 };
  }

  if (delta.flashScore >= 0.45) {
    return { transition: "flash", confidence: Number(clamp(delta.flashScore, 0.5, 0.92).toFixed(2)) };
  }

  if (Math.abs(delta.lumDelta) > 0.16 && delta.currLumMean < 45) {
    return { transition: "fade-out", confidence: 0.72 };
  }

  if (
    delta.centerDiff > delta.borderDiff * 1.45 &&
    delta.mae > 0.1
  ) {
    return { transition: "expanding-frame", confidence: 0.68 };
  }

  if (Math.abs(delta.dx) > 0.22 && Math.abs(delta.dx) > Math.abs(delta.dy) * 1.4) {
    return { transition: "horizontal-slide", confidence: 0.7 };
  }

  if (Math.abs(delta.dy) > 0.22 && Math.abs(delta.dy) > Math.abs(delta.dx) * 1.4) {
    return { transition: "vertical-slide", confidence: 0.7 };
  }

  // Gradual cross-dissolve if moderate consecutive changes
  if (
    prevDelta &&
    delta.mae >= 0.08 &&
    delta.mae < 0.22 &&
    prevDelta.mae >= 0.07
  ) {
    return { transition: "cross-dissolve", confidence: 0.66 };
  }

  if (delta.mae >= 0.2 || delta.histDiff >= 0.24) {
    return { transition: "hard-cut", confidence: 0.82 };
  }

  if (delta.histDiff >= 0.12 && delta.mae >= 0.06) {
    return { transition: "hard-cut", confidence: 0.74 };
  }

  if (delta.mae >= 0.035 && (delta.histDiff >= 0.04 || Math.abs(delta.lumDelta) >= 0.03)) {
    return { transition: "cross-dissolve", confidence: 0.65 };
  }

  return { transition: "unknown", confidence: 0.35 };
}

/**
 * Identifies local time windows around candidate cuts, fades/dissolves, or motion
 * bursts so the decoder can sample densely only where temporal precision matters.
 */
export function findAdaptiveRefinementWindows(
  deltas: FrameDeltaMetrics[],
  totalDurationSec: number
): AdaptiveRefinementWindow[] {
  if (deltas.length < 3) return [];

  const sortedMaes = deltas
    .slice(1)
    .map((d) => d.mae)
    .sort((a, b) => a - b);
  const medianMae =
    sortedMaes.length > 0 ? sortedMaes[Math.floor(sortedMaes.length / 2)] : 0.04;
  const candidateThresh = clamp(Math.max(0.04, medianMae * 2.0), 0.04, 0.14);

  const rawWindows: AdaptiveRefinementWindow[] = [];
  for (let i = 1; i < deltas.length; i++) {
    const d = deltas[i];
    const isCut = d.mae >= candidateThresh || d.histDiff >= 0.11 || d.flashScore >= 0.35;
    const isFade = Math.abs(d.lumDelta) >= 0.05 && d.mae >= 0.025;
    const isMotion = Math.hypot(d.dx, d.dy) >= 0.16;
    if (!isCut && !isFade && !isMotion) continue;

    const reason: AdaptiveRefinementWindow["reason"] = isCut
      ? "cut-candidate"
      : isFade
        ? "fade-or-dissolve"
        : "motion-burst";
    const pad = reason === "fade-or-dissolve" ? 0.4 : 0.28;
    rawWindows.push({
      startTimeSec: Number(Math.max(0, d.timestampSec - pad).toFixed(3)),
      endTimeSec: Number(Math.min(totalDurationSec, d.timestampSec + pad).toFixed(3)),
      reason,
    });
  }

  // Merge overlapping windows
  rawWindows.sort((a, b) => a.startTimeSec - b.startTimeSec);
  const merged: AdaptiveRefinementWindow[] = [];
  for (const w of rawWindows) {
    const prev = merged[merged.length - 1];
    if (prev && w.startTimeSec <= prev.endTimeSec + 0.08) {
      prev.endTimeSec = Math.max(prev.endTimeSec, w.endTimeSec);
      if (w.reason === "cut-candidate") prev.reason = "cut-candidate";
    } else {
      merged.push({ ...w });
    }
  }
  return merged;
}

function estimateTransitionDetail(
  deltas: FrameDeltaMetrics[],
  peakIdx: number,
  transition: ReferenceTransitionType,
  confidence: number
): TemporalTransitionDetail {
  const peak = deltas[peakIdx];
  const peakTime = peak?.timestampSec ?? 0;

  // Walk backward and forward while frame-to-frame delta remains elevated
  const baseNoise = 0.018;
  let startIdx = peakIdx;
  let endIdx = peakIdx;
  while (startIdx > 1 && deltas[startIdx - 1].mae > Math.max(baseNoise, peak.mae * 0.28)) {
    startIdx--;
    if (peakIdx - startIdx >= 8) break;
  }
  while (
    endIdx + 1 < deltas.length &&
    deltas[endIdx + 1].mae > Math.max(baseNoise, peak.mae * 0.28)
  ) {
    endIdx++;
    if (endIdx - peakIdx >= 8) break;
  }

  const rawStart = deltas[Math.max(0, startIdx - 1)]?.timestampSec ?? peakTime;
  const rawEnd = deltas[endIdx]?.timestampSec ?? peakTime;
  const isHardCut = transition === "hard-cut" || transition === "flash";
  const startTimeSec = Number((isHardCut ? peakTime : rawStart).toFixed(3));
  const endTimeSec = Number(
    (isHardCut ? Math.max(peakTime + 0.033, rawEnd) : Math.max(startTimeSec + 0.08, rawEnd)).toFixed(3)
  );
  const durationSec = Number(Math.max(0.033, endTimeSec - startTimeSec).toFixed(3));

  let direction: TemporalTransitionDetail["direction"];
  if (transition === "horizontal-slide") {
    direction = (peak?.dx ?? 0) >= 0 ? "right" : "left";
  } else if (transition === "vertical-slide") {
    direction = (peak?.dy ?? 0) >= 0 ? "down" : "up";
  } else if (transition === "expanding-frame" || transition === "zoom-in") {
    direction = "in";
  } else if (transition === "zoom-out") {
    direction = "out";
  }

  const isGradual =
    transition === "cross-dissolve" ||
    transition === "fade-in" ||
    transition === "fade-out";
  const easing: EasingFunctionName = isHardCut
    ? "linear"
    : isGradual
      ? "ease-in-out-sine"
      : "ease-out-cubic";

  const hasOverlap =
    (transition === "cross-dissolve" ||
      transition === "horizontal-slide" ||
      transition === "vertical-slide") &&
    durationSec >= 0.12;

  return {
    type: transition,
    startTimeSec,
    endTimeSec,
    durationSec,
    overlapStartSec: hasOverlap ? startTimeSec : undefined,
    overlapEndSec: hasOverlap ? endTimeSec : undefined,
    direction,
    easing,
    confidence,
  };
}

/**
 * Segments sampled frames into scenes using adaptive thresholds on MAE and histogram change,
 * and parameterizes transition start/end/duration and scene overlap.
 */
export function detectSceneBoundaries(
  deltas: FrameDeltaMetrics[],
  totalDurationSec: number
): DetectedBoundary[] {
  if (deltas.length === 0) {
    return [
      {
        startTimeSec: 0,
        endTimeSec: Math.max(5, totalDurationSec),
        peakIndex: 0,
        transitionIn: "fade-in",
        confidence: 0.5,
      },
    ];
  }

  const sortedMaes = deltas
    .slice(1)
    .map((d) => d.mae)
    .sort((a, b) => a - b);
  const medianMae =
    sortedMaes.length > 0 ? sortedMaes[Math.floor(sortedMaes.length / 2)] : 0.05;
  const isSparseForeground = medianMae < 0.025;
  const adaptiveMaeThresh = isSparseForeground
    ? clamp(Math.max(0.042, medianMae * 4.0), 0.042, 0.12)
    : clamp(Math.max(0.12, medianMae * 2.4), 0.12, 0.24);
  const adaptiveHistThresh = isSparseForeground ? 0.08 : 0.22;

  const cutIndices: number[] = [0];
  let lastCutTime = 0;

  for (let i = 1; i < deltas.length; i++) {
    const d = deltas[i];
    const prev = deltas[i - 1];
    const twoFrameTransition =
      isSparseForeground &&
      prev.mae >= 0.025 &&
      d.mae >= 0.025 &&
      prev.mae + d.mae >= 0.062;

    const isCut =
      d.mae >= adaptiveMaeThresh ||
      d.histDiff >= adaptiveHistThresh ||
      d.flashScore >= 0.45 ||
      twoFrameTransition;
    if (isCut && d.timestampSec - lastCutTime >= 0.42) {
      // Pick the local peak within ±2 samples so dense adaptive sampling snaps to exact cut frame
      let bestIdx = i;
      for (let k = i + 1; k < Math.min(deltas.length, i + 3); k++) {
        if (deltas[k].mae > deltas[bestIdx].mae) {
          bestIdx = k;
        }
      }
      cutIndices.push(bestIdx);
      lastCutTime = deltas[bestIdx].timestampSec;
      i = bestIdx;
    }
  }

  const segments: DetectedBoundary[] = [];
  for (let s = 0; s < cutIndices.length; s++) {
    const idx = cutIndices[s];
    const nextIdx = s + 1 < cutIndices.length ? cutIndices[s + 1] : -1;
    const start = s === 0 ? 0 : deltas[idx].timestampSec;
    const end =
      nextIdx >= 0 ? deltas[nextIdx].timestampSec : Math.max(start + 0.5, totalDurationSec);

    const { transition, confidence } = classifyTransition(
      deltas[idx],
      idx > 0 ? deltas[idx - 1] : undefined,
      s === 0
    );
    const transitionDetail = estimateTransitionDetail(deltas, idx, transition, confidence);
    const overlappingWithPrevSec =
      s > 0 && transitionDetail.overlapStartSec !== undefined
        ? Number(Math.max(0, start - transitionDetail.overlapStartSec).toFixed(3))
        : 0;

    segments.push({
      startTimeSec: Number(start.toFixed(3)),
      endTimeSec: Number(end.toFixed(3)),
      peakIndex: idx,
      transitionIn: transition,
      confidence,
      transitionDetail,
      overlappingWithPrevSec,
    });
  }

  return segments;
}

/**
 * Maps segment frame deltas to the closest programmable PhotoAnimationType.
 */
export function estimateSegmentMotion(
  segmentDeltas: FrameDeltaMetrics[]
): { motionType: PhotoAnimationType; intensity: number } {
  if (segmentDeltas.length === 0) {
    return { motionType: "ken-burns", intensity: 1.0 };
  }

  const avgDx =
    segmentDeltas.reduce((a, d) => a + d.dx, 0) / segmentDeltas.length;
  const avgDy =
    segmentDeltas.reduce((a, d) => a + d.dy, 0) / segmentDeltas.length;
  const avgMae =
    segmentDeltas.reduce((a, d) => a + d.mae, 0) / segmentDeltas.length;
  const avgCenterVsBorder =
    segmentDeltas.reduce((a, d) => a + (d.centerDiff - d.borderDiff), 0) /
    segmentDeltas.length;

  const intensity = Number(clamp(0.75 + avgMae * 3.5, 0.7, 1.8).toFixed(2));

  if (Math.abs(avgDx) > 0.14 && Math.abs(avgDx) > Math.abs(avgDy)) {
    return {
      motionType: avgDx > 0 ? "pan-right" : "pan-left",
      intensity,
    };
  }
  if (Math.abs(avgDy) > 0.14 && Math.abs(avgDy) > Math.abs(avgDx)) {
    return {
      motionType: avgDy > 0 ? "pan-down" : "pan-up",
      intensity,
    };
  }
  if (avgCenterVsBorder > 0.03) {
    return { motionType: "slow-zoom-in", intensity };
  }
  if (avgMae > 0.12) {
    return { motionType: "gentle-spring", intensity };
  }
  return { motionType: "ken-burns", intensity };
}

/**
 * Estimates layout pattern, dominant colours, and aesthetic StylePalette from a frame.
 */
export function extractStylePaletteAndLayout(frames: ImageData[]): {
  stylePalette: StylePalette;
  layoutPattern: ReferenceLayoutPattern;
  textPosition: "top" | "center" | "bottom";
} {
  if (frames.length === 0) {
    return {
      stylePalette: {
        dominantColors: ["#FAF6EF", "#692D50"],
        backgroundColor: "#FAF6EF",
        textColor: "#302536",
        temperature: "warm",
        brightness: 60,
        contrast: 55,
        saturation: 50,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: false,
      },
      layoutPattern: "fullscreen",
      textPosition: "bottom",
    };
  }

  let lumSum = 0;
  let lumSqSum = 0;
  let chromaSum = 0;
  let warmDiffSum = 0;
  let totalPixels = 0;
  let darkBorderPixels = 0;
  let lightBorderPixels = 0;
  let borderPixels = 0;
  let midSeamDiff = 0;
  let midSeamCount = 0;

  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (const frame of frames) {
    const { width, height, data } = frame;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += lum;
        lumSqSum += lum * lum;
        chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
        warmDiffSum += r - b;
        totalPixels += 1;

        const isBorder =
          y < height * 0.08 ||
          y > height * 0.92 ||
          x < width * 0.08 ||
          x > width * 0.92;
        if (isBorder) {
          borderPixels += 1;
          if (lum < 32) darkBorderPixels += 1;
          if (lum > 225) lightBorderPixels += 1;
        }

        if (x === Math.floor(width / 2) && y % 2 === 0 && x > 1) {
          const leftIdx = (y * width + x - 1) * 4;
          const seam =
            Math.abs(r - data[leftIdx]) +
            Math.abs(g - data[leftIdx + 1]) +
            Math.abs(b - data[leftIdx + 2]);
          midSeamDiff += seam / 3;
          midSeamCount += 1;
        }

        if (totalPixels % 6 === 0) {
          const key = `${Math.floor(r / 64)}-${Math.floor(g / 64)}-${Math.floor(b / 64)}`;
          const entry = buckets.get(key);
          if (entry) {
            entry.count += 1;
            entry.r += r;
            entry.g += g;
            entry.b += b;
          } else {
            buckets.set(key, { count: 1, r, g, b });
          }
        }
      }
    }
  }

  const meanLum = totalPixels > 0 ? lumSum / totalPixels : 128;
  const stdLum =
    totalPixels > 0
      ? Math.sqrt(Math.max(0, lumSqSum / totalPixels - meanLum * meanLum))
      : 50;
  const meanChroma = totalPixels > 0 ? chromaSum / totalPixels : 30;
  const meanWarm = totalPixels > 0 ? warmDiffSum / totalPixels : 0;

  const isMonochrome = meanChroma < 10;
  const isDarkCinematic = meanLum < 78;
  const isPastel = meanLum > 165 && meanChroma < 45 && !isMonochrome;
  const isVintage = meanWarm > 14 && meanChroma < 65 && !isMonochrome;

  const dominantColors = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));

  const darkBorderRatio = borderPixels > 0 ? darkBorderPixels / borderPixels : 0;
  const lightBorderRatio = borderPixels > 0 ? lightBorderPixels / borderPixels : 0;
  const avgMidSeam = midSeamCount > 0 ? midSeamDiff / midSeamCount : 0;

  let layoutPattern: ReferenceLayoutPattern = "fullscreen";
  if (lightBorderRatio > 0.65) {
    layoutPattern = "polaroid";
  } else if (avgMidSeam > 38) {
    layoutPattern = "split-screen";
  } else if (darkBorderRatio > 0.72) {
    layoutPattern = "framed";
  }

  const backgroundColor = isDarkCinematic
    ? "#1B1420"
    : isPastel
      ? "#FAF6EF"
      : dominantColors[0] || "#FAF6EF";
  const textColor = isDarkCinematic ? "#FAF6EF" : "#302536";

  return {
    stylePalette: {
      dominantColors: dominantColors.length > 0 ? dominantColors : ["#FAF6EF", "#692D50"],
      backgroundColor,
      textColor,
      temperature: meanWarm > 10 ? "warm" : meanWarm < -10 ? "cool" : "neutral",
      brightness: Math.round(clamp((meanLum / 255) * 100, 0, 100)),
      contrast: Math.round(clamp((stdLum / 72) * 100, 0, 100)),
      saturation: Math.round(clamp((meanChroma / 110) * 100, 0, 100)),
      isMonochrome,
      isPastel,
      isVintage,
      isDarkCinematic,
    },
    layoutPattern,
    textPosition: isDarkCinematic ? "center" : "bottom",
  };
}
