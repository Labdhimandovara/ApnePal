import {
  summarizeSegmentTrajectory,
  trackBlockMotion,
  type MotionVectorEstimate,
} from "@/features/reference-recreation/motionTracker";
import type {
  ExtractedLayer,
  ExtractedMaskGeometry,
  ExtractedTextOverlay,
  LayoutLockedSlot,
  LayoutSlotEvent,
  LayoutTimelineSample,
  ProgressiveCollagePanel,
  ReferenceLayoutPattern,
  ReferenceSceneSegment,
  UncertainExtractionInfo,
} from "@/types/referenceBlueprint";

export interface SplitBand {
  centerNorm: number;
  startNorm: number;
  endNorm: number;
  gapNorm: number;
  strength: number;
}

export interface LayoutExtractionResult {
  layoutLockedSlots: LayoutLockedSlot[];
  layoutTimelineSamples: LayoutTimelineSample[];
  extractedTextOverlays: ExtractedTextOverlay[];
  detectedLayoutPattern: ReferenceLayoutPattern;
  isTrueProgressiveCollage: boolean;
  uncertainExtraction: UncertainExtractionInfo;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function orientationFromDims(
  w: number,
  h: number
): "portrait" | "landscape" | "square" | "any" {
  const ratio = w / Math.max(0.001, h);
  if (ratio > 1.15) return "landscape";
  if (ratio < 0.85) return "portrait";
  return "square";
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [c(r), c(g), c(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/**
 * Computes persistent horizontal and vertical structural split boundaries across
 * sampled frames, combining:
 * 1. Full-span spatial edge discontinuity (catches 0px seam between adjacent photos)
 * 2. Solid-color gutter/border uniformity (catches gaps/frames of any thickness)
 * 3. Temporal change discontinuity across adjacent rows/cols (catches independent
 *    media changes or motion in one panel while neighbor stays stable)
 */
export function detectPersistentSplitBoundaries(
  frames: ImageData[],
  regionBox = { x0: 0, y0: 0, x1: 1, y1: 1 }
): {
  horizontalSplits: SplitBand[];
  verticalSplits: SplitBand[];
  boundaryConfidence: number;
} {
  if (frames.length === 0) {
    return { horizontalSplits: [], verticalSplits: [], boundaryConfidence: 0 };
  }

  const w = frames[0].width;
  const h = frames[0].height;
  if (w < 16 || h < 16) {
    return { horizontalSplits: [], verticalSplits: [], boundaryConfidence: 0 };
  }

  const rx0 = Math.max(0, Math.floor(regionBox.x0 * w));
  const rx1 = Math.min(w, Math.ceil(regionBox.x1 * w));
  const ry0 = Math.max(0, Math.floor(regionBox.y0 * h));
  const ry1 = Math.min(h, Math.ceil(regionBox.y1 * h));
  const rw = Math.max(8, rx1 - rx0);
  const rh = Math.max(8, ry1 - ry0);

  const rowEdge = new Float32Array(rh);
  const rowContrast = new Float32Array(rh);
  const rowUniform = new Float32Array(rh);
  const colEdge = new Float32Array(rw);
  const colContrast = new Float32Array(rw);
  const colUniform = new Float32Array(rw);

  const sampleStepX = Math.max(1, Math.floor(rw / 72));
  const sampleStepY = Math.max(1, Math.floor(rh / 72));

  for (let f = 0; f < frames.length; f++) {
    const data = frames[f].data;
    const prevData = f > 0 ? frames[f - 1].data : null;

    // Row analysis (uses 1px & 2px vertical span to catch H.264-feathered seams)
    for (let ry = 2; ry < rh - 2; ry++) {
      const y = ry0 + ry;
      let edgeHits = 0;
      let edgeTotal = 0;
      let uniformHits = 0;
      let tempJumpHits = 0;
      let aboveR = 0, aboveG = 0, aboveB = 0;
      let belowR = 0, belowG = 0, belowB = 0;

      const refIdx = (y * w + rx0 + Math.floor(rw * 0.1)) * 4;
      const refR = data[refIdx];
      const refG = data[refIdx + 1];
      const refB = data[refIdx + 2];

      for (let rx = 0; rx < rw; rx += sampleStepX) {
        const x = rx0 + rx;
        const idx = (y * w + x) * 4;
        const up1 = ((y - 1) * w + x) * 4;
        const up2 = ((y - 2) * w + x) * 4;
        const dn1 = ((y + 1) * w + x) * 4;
        const dn2 = ((y + 2) * w + x) * 4;

        const g1 =
          (Math.abs(data[idx] - data[up1]) +
            Math.abs(data[idx + 1] - data[up1 + 1]) +
            Math.abs(data[idx + 2] - data[up1 + 2])) /
          3;
        const g2 =
          (Math.abs(data[dn1] - data[up1]) +
            Math.abs(data[dn1 + 1] - data[up1 + 1]) +
            Math.abs(data[dn1 + 2] - data[up1 + 2])) /
          3;
        if (Math.max(g1, g2 * 0.9) > 14) edgeHits++;

        aboveR += data[up2];
        aboveG += data[up2 + 1];
        aboveB += data[up2 + 2];
        belowR += data[dn2];
        belowG += data[dn2 + 1];
        belowB += data[dn2 + 2];

        const uDiff =
          (Math.abs(data[idx] - refR) +
            Math.abs(data[idx + 1] - refG) +
            Math.abs(data[idx + 2] - refB)) /
          3;
        if (uDiff < 14) uniformHits++;

        if (prevData) {
          const dtCurr =
            (Math.abs(data[idx] - prevData[idx]) +
              Math.abs(data[idx + 1] - prevData[idx + 1]) +
              Math.abs(data[idx + 2] - prevData[idx + 2])) /
            3;
          const dtUp =
            (Math.abs(data[up2] - prevData[up2]) +
              Math.abs(data[up2 + 1] - prevData[up2 + 1]) +
              Math.abs(data[up2 + 2] - prevData[up2 + 2])) /
            3;
          if (Math.abs(dtCurr - dtUp) > 14) tempJumpHits++;
        }

        edgeTotal++;
      }

      const edgeRatio = edgeHits / Math.max(1, edgeTotal);
      const uRatio = uniformHits / Math.max(1, edgeTotal);
      const tRatio = prevData ? tempJumpHits / Math.max(1, edgeTotal) : 0;
      const bandColorDiff =
        (Math.abs(aboveR - belowR) +
          Math.abs(aboveG - belowG) +
          Math.abs(aboveB - belowB)) /
        Math.max(1, edgeTotal * 3);

      rowUniform[ry] += uRatio;
      rowContrast[ry] += Math.min(1, bandColorDiff / 36);
      rowEdge[ry] += Math.max(edgeRatio, tRatio * 0.95);
    }

    // Column analysis (uses 1px & 2px horizontal span)
    for (let rx = 2; rx < rw - 2; rx++) {
      const x = rx0 + rx;
      let edgeHits = 0;
      let edgeTotal = 0;
      let uniformHits = 0;
      let tempJumpHits = 0;
      let leftR = 0, leftG = 0, leftB = 0;
      let rightR = 0, rightG = 0, rightB = 0;

      const refIdx = ((ry0 + Math.floor(rh * 0.1)) * w + x) * 4;
      const refR = data[refIdx];
      const refG = data[refIdx + 1];
      const refB = data[refIdx + 2];

      for (let ry = 0; ry < rh; ry += sampleStepY) {
        const y = ry0 + ry;
        const idx = (y * w + x) * 4;
        const lf1 = (y * w + (x - 1)) * 4;
        const lf2 = (y * w + (x - 2)) * 4;
        const rt1 = (y * w + (x + 1)) * 4;
        const rt2 = (y * w + (x + 2)) * 4;

        const g1 =
          (Math.abs(data[idx] - data[lf1]) +
            Math.abs(data[idx + 1] - data[lf1 + 1]) +
            Math.abs(data[idx + 2] - data[lf1 + 2])) /
          3;
        const g2 =
          (Math.abs(data[rt1] - data[lf1]) +
            Math.abs(data[rt1 + 1] - data[lf1 + 1]) +
            Math.abs(data[rt1 + 2] - data[lf1 + 2])) /
          3;
        if (Math.max(g1, g2 * 0.9) > 14) edgeHits++;

        leftR += data[lf2];
        leftG += data[lf2 + 1];
        leftB += data[lf2 + 2];
        rightR += data[rt2];
        rightG += data[rt2 + 1];
        rightB += data[rt2 + 2];

        const uDiff =
          (Math.abs(data[idx] - refR) +
            Math.abs(data[idx + 1] - refG) +
            Math.abs(data[idx + 2] - refB)) /
          3;
        if (uDiff < 14) uniformHits++;

        if (prevData) {
          const dtCurr =
            (Math.abs(data[idx] - prevData[idx]) +
              Math.abs(data[idx + 1] - prevData[idx + 1]) +
              Math.abs(data[idx + 2] - prevData[idx + 2])) /
            3;
          const dtLeft =
            (Math.abs(data[lf2] - prevData[lf2]) +
              Math.abs(data[lf2 + 1] - prevData[lf2 + 1]) +
              Math.abs(data[lf2 + 2] - prevData[lf2 + 2])) /
            3;
          if (Math.abs(dtCurr - dtLeft) > 14) tempJumpHits++;
        }

        edgeTotal++;
      }

      const edgeRatio = edgeHits / Math.max(1, edgeTotal);
      const uRatio = uniformHits / Math.max(1, edgeTotal);
      const tRatio = prevData ? tempJumpHits / Math.max(1, edgeTotal) : 0;
      const bandColorDiff =
        (Math.abs(leftR - rightR) +
          Math.abs(leftG - rightG) +
          Math.abs(leftB - rightB)) /
        Math.max(1, edgeTotal * 3);

      colUniform[rx] += uRatio;
      colContrast[rx] += Math.min(1, bandColorDiff / 36);
      colEdge[rx] += Math.max(edgeRatio, tRatio * 0.95);
    }
  }

  const nFrames = frames.length;
  // Compute prominence-based split scores: a real panel seam is a sharp spike above
  // the surrounding ±6px photographic texture baseline.
  const buildProminence = (
    edges: Float32Array,
    contrasts: Float32Array,
    uniforms: Float32Array,
    len: number
  ) => {
    const out = new Float32Array(len);
    for (let i = 4; i < len - 4; i++) {
      const meanE = edges[i] / nFrames;
      const meanC = contrasts[i] / nFrames;
      let bgSum = 0;
      let bgCnt = 0;
      for (let d = 3; d <= 8; d++) {
        if (i - d >= 0) { bgSum += edges[i - d] / nFrames; bgCnt++; }
        if (i + d < len) { bgSum += edges[i + d] / nFrames; bgCnt++; }
      }
      const bg = bgCnt > 0 ? bgSum / bgCnt : 0;
      const prominence = Math.max(0, meanE - bg);
      const sideTextured =
        uniforms[i - 4] / nFrames < 0.8 && uniforms[i + 4] / nFrames < 0.8;
      // Full-span seam (>= 62% width/height) OR textured-photo feathered seam (>= 40% with prominence)
      if (
        meanE >= 0.62 ||
        (sideTextured && meanE >= 0.4 && prominence >= 0.16) ||
        (sideTextured && meanE >= 0.34 && meanC >= 0.32 && prominence >= 0.12)
      ) {
        out[i] = Math.min(1, Math.max(meanE, prominence * 1.6 + meanC * 0.35)) * nFrames;
      }
    }
    return out;
  };

  const rowScores = buildProminence(rowEdge, rowContrast, rowUniform, rh);
  const colScores = buildProminence(colEdge, colContrast, colUniform, rw);
  const extractPeaks = (
    scores: Float32Array,
    uniforms: Float32Array,
    len: number,
    offsetNorm: number,
    spanNorm: number
  ): SplitBand[] => {
    const bands: SplitBand[] = [];
    const margin = Math.max(3, Math.floor(len * 0.08));
    const threshold = nFrames * 0.45;

    let i = margin;
    while (i < len - margin) {
      if (scores[i] >= threshold) {
        let end = i;
        let maxScore = scores[i];
        while (end + 1 < len - margin && scores[end + 1] >= threshold * 0.7) {
          end++;
          if (scores[end] > maxScore) maxScore = scores[end];
        }
        // Only treat as gap if uniform band spans multiple pixels; otherwise 0px seam
        let uniformSpan = 0;
        for (let k = i; k <= end; k++) {
          if (uniforms[k] / nFrames > 0.82) uniformSpan++;
        }
        const centerLocal = (i + end) / 2 / len;
        const centerNorm = Number((offsetNorm + centerLocal * spanNorm).toFixed(3));
        const gapNorm =
          uniformSpan >= 2
            ? Number(((uniformSpan / len) * spanNorm).toFixed(3))
            : 0;
        const startNorm = Number(
          (offsetNorm + (i / len) * spanNorm).toFixed(3)
        );
        const endNorm = Number(
          (offsetNorm + ((end + 1) / len) * spanNorm).toFixed(3)
        );

        // Merge with previous band if closer than 12% of total dimension
        const prev = bands[bands.length - 1];
        if (prev && centerNorm - prev.centerNorm < 0.12) {
          if (maxScore / nFrames > prev.strength) {
            bands[bands.length - 1] = {
              centerNorm,
              startNorm,
              endNorm,
              gapNorm,
              strength: Number((maxScore / nFrames).toFixed(3)),
            };
          }
        } else {
          bands.push({
            centerNorm,
            startNorm,
            endNorm,
            gapNorm,
            strength: Number((maxScore / nFrames).toFixed(3)),
          });
        }
        i = end + 1;
      } else {
        i++;
      }
    }
    return bands;
  };

  const horizontalSplits = extractPeaks(
    rowScores,
    rowUniform,
    rh,
    regionBox.y0,
    regionBox.y1 - regionBox.y0
  );
  const verticalSplits = extractPeaks(
    colScores,
    colUniform,
    rw,
    regionBox.x0,
    regionBox.x1 - regionBox.x0
  );

  const allSplits = [...horizontalSplits, ...verticalSplits];
  const boundaryConfidence =
    allSplits.length > 0
      ? Number(
          (
            allSplits.reduce((a, b) => a + b.strength, 0) / allSplits.length
          ).toFixed(2)
        )
      : 0.75;

  return { horizontalSplits, verticalSplits, boundaryConfidence };
}

/**
 * Measures mean RGB difference inside a normalized rectangular region between two frames.
 */
export function measureRegionDelta(
  prev: ImageData,
  curr: ImageData,
  box: { x: number; y: number; widthNorm: number; heightNorm: number }
): number {
  const w = curr.width;
  const h = curr.height;
  const x0 = Math.max(0, Math.floor((box.x - box.widthNorm / 2) * w));
  const x1 = Math.min(w, Math.ceil((box.x + box.widthNorm / 2) * w));
  const y0 = Math.max(0, Math.floor((box.y - box.heightNorm / 2) * h));
  const y1 = Math.min(h, Math.ceil((box.y + box.heightNorm / 2) * h));

  let diffSum = 0;
  let count = 0;
  const stepX = Math.max(1, Math.floor((x1 - x0) / 24));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 24));

  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const i = (y * w + x) * 4;
      diffSum +=
        (Math.abs(curr.data[i] - prev.data[i]) +
          Math.abs(curr.data[i + 1] - prev.data[i + 1]) +
          Math.abs(curr.data[i + 2] - prev.data[i + 2])) /
        3;
      count++;
    }
  }
  return count > 0 ? diffSum / count : 0;
}

/**
 * Tracks independent media replacement events inside an already-fixed slot
 * without ever creating a new slot or panel.
 */
function trackSlotMediaAssignments(
  frames: ImageData[],
  timestamps: number[],
  slotBox: { x: number; y: number; widthNorm: number; heightNorm: number },
  startTimeSec: number,
  endTimeSec: number,
  initialMediaIndex: number
): LayoutSlotEvent[] {
  if (frames.length < 2) {
    return [
      {
        timeSec: startTimeSec,
        endTimeSec,
        mediaIndex: initialMediaIndex,
        transitionIn: "fade-in",
        confidence: 0.9,
      },
    ];
  }

  const events: LayoutSlotEvent[] = [];
  let segStart = startTimeSec;
  let lastCutIdx = 0;
  let mediaCounter = initialMediaIndex;

  for (let f = 1; f < frames.length; f++) {
    const t = timestamps[f];
    if (t < startTimeSec + 0.35 || t > endTimeSec - 0.25) continue;
    if (t - segStart < 0.7) continue; // debounce single photo swap

    const deltaFromPrev = measureRegionDelta(frames[f - 1], frames[f], slotBox);
    const deltaFromAnchor = measureRegionDelta(
      frames[lastCutIdx],
      frames[f],
      slotBox
    );

    // Significant abrupt or sustained content change inside this fixed slot
    if (deltaFromPrev > 24 && deltaFromAnchor > 26) {
      events.push({
        timeSec: Number(segStart.toFixed(2)),
        endTimeSec: Number(t.toFixed(2)),
        mediaIndex: mediaCounter,
        transitionIn: events.length === 0 ? "fade-in" : "hard-cut",
        confidence: Number(Math.min(0.96, 0.72 + deltaFromPrev / 120).toFixed(2)),
      });
      segStart = t;
      lastCutIdx = f;
      mediaCounter += 3; // advance distinct media index across slots
    }
  }

  events.push({
    timeSec: Number(segStart.toFixed(2)),
    endTimeSec: Number(endTimeSec.toFixed(2)),
    mediaIndex: mediaCounter,
    transitionIn: events.length === 0 ? "fade-in" : "hard-cut",
    confidence: 0.88,
  });

  return events;
}

/**
 * Extracts genuine high-contrast text-like overlay bands (captions/titles)
 * without fabricating generic centered titles.
 */
export function extractTextOverlays(
  frames: ImageData[],
  timestamps: number[],
  durationSec: number
): ExtractedTextOverlay[] {
  if (frames.length === 0) return [];
  const f = frames[Math.min(frames.length - 1, Math.floor(frames.length * 0.35))];
  const w = f.width;
  const h = f.height;
  if (w < 24 || h < 24) return [];

  // Check top, center, and bottom bands (avoiding platform UI already cropped out)
  const bands = [
    { id: "text-top", y0: 0.04, y1: 0.16, yNorm: 0.1 },
    { id: "text-center", y0: 0.42, y1: 0.58, yNorm: 0.5 },
    { id: "text-bottom", y0: 0.84, y1: 0.96, yNorm: 0.9 },
  ];

  const overlays: ExtractedTextOverlay[] = [];
  for (const b of bands) {
    const yStart = Math.floor(b.y0 * h);
    const yEnd = Math.ceil(b.y1 * h);
    let brightStrokes = 0;
    let total = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;

    for (let y = yStart; y < yEnd; y++) {
      for (let x = Math.floor(w * 0.15); x < Math.ceil(w * 0.85); x++) {
        const i = (y * w + x) * 4;
        const left = (y * w + Math.max(0, x - 1)) * 4;
        const lum = 0.299 * f.data[i] + 0.587 * f.data[i + 1] + 0.114 * f.data[i + 2];
        const lumL =
          0.299 * f.data[left] + 0.587 * f.data[left + 1] + 0.114 * f.data[left + 2];
        if (Math.abs(lum - lumL) > 58 && lum > 175) {
          brightStrokes++;
          rSum += f.data[i];
          gSum += f.data[i + 1];
          bSum += f.data[i + 2];
        }
        total++;
      }
    }

    const strokeRatio = brightStrokes / Math.max(1, total);
    // Genuine text bands have localized crisp high-contrast strokes (1.5%..14%), not solid photo textures
    if (strokeRatio >= 0.015 && strokeRatio <= 0.14 && brightStrokes >= 12) {
      overlays.push({
        id: b.id,
        text: "",
        xNorm: 0.5,
        yNorm: b.yNorm,
        widthNorm: 0.72,
        heightNorm: 0.1,
        fontCategory: "sans",
        fontSizeNorm: 0.042,
        color: rgbToHex(rSum / brightStrokes, gSum / brightStrokes, bSum / brightStrokes),
        alignment: "center",
        opacity: 1,
        startTimeSec: 0,
        endTimeSec: Number(durationSec.toFixed(2)),
        animation: "fade-in",
        confidence: 0.68,
      });
    }
  }

  return overlays;
}

/**
 * Detects whether the reference is a continuous vertical scrolling stack
 * (e.g. 3 stacked horizontal panels scrolling upward continuously while new
 * panels enter from the bottom and old panels exit the top).
 * Uses 1D row-profile cross-correlation + per-frame horizontal seam spacing.
 */
export function detectContinuousVerticalScroll(
  frames: ImageData[],
  timestamps: number[]
): {
  isVerticalScroll: boolean;
  direction: "up" | "down";
  speedNormPerSec: number;
  panelHeightNorm: number;
  activeStartIdx: number;
} {
  if (frames.length < 4) {
    return {
      isVerticalScroll: false,
      direction: "up",
      speedNormPerSec: 0,
      panelHeightNorm: 0.34,
      activeStartIdx: 0,
    };
  }

  const w = frames[0].width;
  const h = frames[0].height;
  if (w < 16 || h < 32) {
    return {
      isVerticalScroll: false,
      direction: "up",
      speedNormPerSec: 0,
      panelHeightNorm: 0.34,
      activeStartIdx: 0,
    };
  }

  // Compute 1D horizontal-mean RGB profile per frame (excluding far-right 14% social icons)
  const xLimit = Math.max(8, Math.floor(w * 0.85));
  const profiles: Float32Array[] = frames.map((frame) => {
    const prof = new Float32Array(h * 3);
    for (let y = 0; y < h; y++) {
      let r = 0, g = 0, b = 0;
      for (let x = 0; x < xLimit; x++) {
        const i = (y * w + x) * 4;
        r += frame.data[i];
        g += frame.data[i + 1];
        b += frame.data[i + 2];
      }
      prof[y * 3] = r / xLimit;
      prof[y * 3 + 1] = g / xLimit;
      prof[y * 3 + 2] = b / xLimit;
    }
    return prof;
  });

  // Skip an opening UI-navigation cut (e.g. tapping from Search into Reel in first 25% of frames)
  let activeStartIdx = 0;
  const maxEarlyCutIdx = Math.floor(frames.length * 0.3);
  for (let f = 1; f <= maxEarlyCutIdx; f++) {
    let diff = 0;
    for (let y = Math.floor(h * 0.15); y < Math.floor(h * 0.85); y++) {
      diff +=
        Math.abs(profiles[f][y * 3] - profiles[f - 1][y * 3]) +
        Math.abs(profiles[f][y * 3 + 1] - profiles[f - 1][y * 3 + 1]) +
        Math.abs(profiles[f][y * 3 + 2] - profiles[f - 1][y * 3 + 2]);
    }
    const meanDiff = diff / (Math.max(1, Math.floor(h * 0.7)) * 3);
    if (meanDiff > 28) {
      activeStartIdx = f;
    }
  }

  // Measure vertical shift dy between consecutive active frames using 1D row-profile matching
  const maxShift = Math.max(6, Math.floor(h * 0.32));
  const yMin = Math.floor(h * 0.14);
  const yMax = Math.floor(h * 0.84);
  const velocities: number[] = [];

  for (let f = activeStartIdx + 1; f < frames.length; f++) {
    const dt = Math.max(0.1, (timestamps[f] ?? f) - (timestamps[f - 1] ?? f - 1));
    const p1 = profiles[f - 1];
    const p2 = profiles[f];

    let bestDy = 0;
    let bestErr = Infinity;
    let zeroErr = 0;

    for (let dy = -maxShift; dy <= maxShift; dy++) {
      let err = 0;
      let cnt = 0;
      for (let y = yMin; y < yMax; y++) {
        const y2 = y + dy;
        if (y2 < 0 || y2 >= h) continue;
        err +=
          Math.abs(p1[y * 3] - p2[y2 * 3]) +
          Math.abs(p1[y * 3 + 1] - p2[y2 * 3 + 1]) +
          Math.abs(p1[y * 3 + 2] - p2[y2 * 3 + 2]);
        cnt++;
      }
      const meanErr = cnt > 0 ? err / (cnt * 3) : Infinity;
      if (dy === 0) zeroErr = meanErr;
      if (meanErr < bestErr) {
        bestErr = meanErr;
        bestDy = dy;
      }
    }

    // Only accept shift if it meaningfully improves over static (dy=0)
    if (Math.abs(bestDy) >= 2 && bestErr < zeroErr * 0.82) {
      velocities.push((bestDy / h) / dt);
    }
  }

  if (velocities.length < Math.max(2, Math.floor((frames.length - activeStartIdx) * 0.4))) {
    return {
      isVerticalScroll: false,
      direction: "up",
      speedNormPerSec: 0,
      panelHeightNorm: 0.34,
      activeStartIdx,
    };
  }

  const upCount = velocities.filter((v) => v < -0.025).length;
  const downCount = velocities.filter((v) => v > 0.025).length;
  const isUp = upCount >= downCount && upCount >= Math.max(2, Math.floor(velocities.length * 0.6));
  const isDown = downCount > upCount && downCount >= Math.max(2, Math.floor(velocities.length * 0.6));

  if (!isUp && !isDown) {
    return {
      isVerticalScroll: false,
      direction: "up",
      speedNormPerSec: 0,
      panelHeightNorm: 0.34,
      activeStartIdx,
    };
  }

  const dirVels = velocities.filter((v) => (isUp ? v < -0.025 : v > 0.025)).sort((a, b) => a - b);
  const medianVel = dirVels[Math.floor(dirVels.length / 2)];
  const speedNormPerSec = Number(Math.max(0.08, Math.min(0.45, Math.abs(medianVel))).toFixed(3));

  // Estimate panel height from per-frame horizontal seam spacing in active frames
  const spacings: number[] = [];
  for (let f = activeStartIdx; f < frames.length; f++) {
    const data = frames[f].data;
    const seamRows: number[] = [];
    for (let y = Math.floor(h * 0.08); y < Math.floor(h * 0.92); y++) {
      let hits = 0;
      let tot = 0;
      for (let x = 0; x < xLimit; x += 2) {
        const i = (y * w + x) * 4;
        const up = ((y - 2) * w + x) * 4;
        const g =
          (Math.abs(data[i] - data[up]) +
            Math.abs(data[i + 1] - data[up + 1]) +
            Math.abs(data[i + 2] - data[up + 2])) /
          3;
        if (g > 18) hits++;
        tot++;
      }
      if (hits / Math.max(1, tot) >= 0.48) {
        if (seamRows.length === 0 || (y - seamRows[seamRows.length - 1]) / h >= 0.16) {
          seamRows.push(y);
        }
      }
    }
    for (let k = 1; k < seamRows.length; k++) {
      const sp = (seamRows[k] - seamRows[k - 1]) / h;
      if (sp >= 0.2 && sp <= 0.55) spacings.push(sp);
    }
  }

  spacings.sort((a, b) => a - b);
  const panelHeightNorm =
    spacings.length > 0
      ? Number(spacings[Math.floor(spacings.length / 2)].toFixed(3))
      : 0.34;

  return {
    isVerticalScroll: true,
    direction: isUp ? "up" : "down",
    speedNormPerSec,
    panelHeightNorm,
    activeStartIdx,
  };
}

/**
 * Main Layout-Locked Reference Template Extraction Engine.
 * Converts sampled frames + scene boundaries into an editable LayoutLockedSlot[]
 * template that exists independently of user replacement media.
 */
export function measureSlotInternalMotion(
  frames: ImageData[],
  timestamps: number[],
  box: { x: number; y: number; widthNorm: number; heightNorm: number },
  startTimeSec: number,
  endTimeSec: number
): { isVideoSlot: boolean; internalMotionScore: number; mediaType: "video" | "image" } {
  const indices: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    const t = timestamps[i] ?? 0;
    if (t >= startTimeSec - 0.08 && t <= endTimeSec + 0.08) {
      indices.push(i);
    }
  }
  if (indices.length < 3) {
    return { isVideoSlot: false, internalMotionScore: 0, mediaType: "image" };
  }

  let continuousMotionPairs = 0;
  let totalDelta = 0;
  let pairCount = 0;

  for (let k = 1; k < indices.length; k++) {
    const prev = frames[indices[k - 1]];
    const curr = frames[indices[k]];
    const w = curr.width;
    const h = curr.height;
    const x0 = Math.max(0, Math.floor((box.x - box.widthNorm / 2) * w));
    const x1 = Math.min(w, Math.ceil((box.x + box.widthNorm / 2) * w));
    const y0 = Math.max(0, Math.floor((box.y - box.heightNorm / 2) * h));
    const y1 = Math.min(h, Math.ceil((box.y + box.heightNorm / 2) * h));

    let sumDiff = 0;
    let samples = 0;
    for (let y = y0; y < y1; y += 3) {
      for (let x = x0; x < x1; x += 3) {
        const idx = (y * w + x) * 4;
        const l1 = 0.299 * prev.data[idx] + 0.587 * prev.data[idx + 1] + 0.114 * prev.data[idx + 2];
        const l2 = 0.299 * curr.data[idx] + 0.587 * curr.data[idx + 1] + 0.114 * curr.data[idx + 2];
        sumDiff += Math.abs(l2 - l1) / 255;
        samples++;
      }
    }
    const delta = samples > 0 ? sumDiff / samples : 0;
    totalDelta += delta;
    pairCount++;
    if (delta >= 0.022 && delta <= 0.16) {
      continuousMotionPairs++;
    }
  }

  const avgDelta = pairCount > 0 ? totalDelta / pairCount : 0;
  const continuousRatio = pairCount > 0 ? continuousMotionPairs / pairCount : 0;
  const isVideoSlot = continuousRatio >= 0.45 && avgDelta >= 0.02;
  return {
    isVideoSlot,
    internalMotionScore: Number(Math.min(1, avgDelta * 5).toFixed(3)),
    mediaType: isVideoSlot ? "video" : "image",
  };
}

export function extractLayoutLockedTemplate(params: {
  frames: ImageData[];
  timestamps: number[];
  durationSec: number;
  scenes: ReferenceSceneSegment[];
  extractedLayers: ExtractedLayer[];
  progressivePanels?: ProgressiveCollagePanel[];
  isProgressiveCollageCandidate?: boolean;
}): LayoutExtractionResult {
  const {
    frames,
    timestamps,
    durationSec,
    scenes,
    extractedLayers,
    progressivePanels = [],
    isProgressiveCollageCandidate = false,
  } = params;

  const { horizontalSplits, verticalSplits, boundaryConfidence } =
    detectPersistentSplitBoundaries(frames);

  // If there are multiple scenes, verify whether splits are truly global across scenes
  // or if layout varies per scene (e.g. fullscreen -> 2x3 grid -> fullscreen).
  let useGlobalSplits = horizontalSplits.length > 0 || verticalSplits.length > 0;
  if (useGlobalSplits && scenes.length >= 2) {
    let scenesWithSplits = 0;
    for (const s of scenes) {
      const sFrames = frames.filter((_, idx) => {
        const t = timestamps[idx] ?? 0;
        return t >= s.startTimeSec - 0.1 && t <= s.endTimeSec + 0.1;
      });
      if (sFrames.length >= 2) {
        const ls = detectPersistentSplitBoundaries(sFrames);
        if (ls.horizontalSplits.length > 0 || ls.verticalSplits.length > 0) {
          scenesWithSplits++;
        }
      }
    }
    if (scenesWithSplits > 0 && scenesWithSplits < scenes.length) {
      useGlobalSplits = false;
    }
  }

  const verticalScroll = detectContinuousVerticalScroll(frames, timestamps);

  // Measure overall frame-to-frame optical flow trajectory (e.g. upward scroll ty < 0)
  const motionVectors: MotionVectorEstimate[] = [];
  for (let f = 1; f < frames.length; f++) {
    motionVectors.push(
      trackBlockMotion(frames[f - 1], frames[f], timestamps[f] ?? f * 0.5)
    );
  }
  const globalTraj = summarizeSegmentTrajectory(motionVectors);
  const avgMotionConf =
    motionVectors.length > 0
      ? motionVectors.reduce((a, v) => a + v.confidence, 0) / motionVectors.length
      : 0;
  const hasUpwardScene = scenes.some((s) => s.motionType === "pan-up");
  const highConfVectors = motionVectors.filter((v) => v.confidence >= 0.72).length;
  const hasRealMotion = avgMotionConf >= 0.7 && highConfVectors >= 2;
  const measuredTy =
    hasRealMotion && Math.abs(globalTraj.totalTy) > 0.06
      ? Number(Math.max(-0.55, Math.min(0.55, globalTraj.totalTy * 1.8)).toFixed(3))
      : hasUpwardScene
        ? -0.22
        : 0;
  const measuredTx =
    hasRealMotion && Math.abs(globalTraj.totalTx) > 0.06
      ? Number(Math.max(-0.45, Math.min(0.45, globalTraj.totalTx * 1.8)).toFixed(3))
      : 0;
  const measuredScale =
    hasRealMotion && Math.abs(globalTraj.netScale - 1) > 0.04
      ? Number(Math.max(0.9, Math.min(1.18, globalTraj.netScale)).toFixed(3))
      : 1;

  const slots: LayoutLockedSlot[] = [];
  let detectedLayoutPattern: ReferenceLayoutPattern = "fullscreen";
  let isTrueProgressiveCollage = false;

  // Case 0: Continuous Vertical Scrolling Multi-Frame Stack (e.g. 3+ stacked panels
  // scrolling continuously upward as new frames enter from the bottom)
  if (verticalScroll.isVerticalScroll && verticalSplits.length === 0) {
    detectedLayoutPattern = "multi-panel";
    const panelH = verticalScroll.panelHeightNorm;
    const speed = verticalScroll.speedNormPerSec;
    const isUp = verticalScroll.direction === "up";
    const slotInterval = Number((panelH / Math.max(0.08, speed)).toFixed(2));

    // Start with 3 visible panels at t=0 (centered at panelH*0.5, panelH*1.5, panelH*2.5)
    // and continue spawning new frames seamlessly edge-to-edge through durationSec
    const initialCount = Math.ceil(1 / panelH);
    const futureCount = Math.ceil(durationSec / Math.max(0.4, slotInterval)) + 1;
    const totalScrollSlots = Math.max(6, Math.min(18, initialCount + futureCount));

    for (let i = 0; i < totalScrollSlots; i++) {
      const yAtZero = isUp
        ? panelH * (i + 0.5)
        : 1 - panelH * (i + 0.5);
      const yExit = isUp ? -panelH * 0.55 : 1 + panelH * 0.55;
      const yEnter = isUp ? 1 + panelH * 0.55 : -panelH * 0.55;

      let startTimeSec = 0;
      let startY = yAtZero;
      if (isUp && yAtZero > yEnter) {
        startTimeSec = Number(((yAtZero - yEnter) / speed).toFixed(2));
        startY = yEnter;
      } else if (!isUp && yAtZero < yEnter) {
        startTimeSec = Number(((yEnter - yAtZero) / speed).toFixed(2));
        startY = yEnter;
      }

      if (startTimeSec >= durationSec - 0.1) break;

      const distToExit = Math.abs(startY - yExit);
      const endTimeSec = Number(
        Math.min(durationSec, startTimeSec + distToExit / speed).toFixed(2)
      );
      const actualEndY = isUp
        ? Number((startY - (endTimeSec - startTimeSec) * speed).toFixed(3))
        : Number((startY + (endTimeSec - startTimeSec) * speed).toFixed(3));

      slots.push({
        slotId: `scroll-slot-${i + 1}`,
        slotIndex: i,
        x: 0.5,
        y: Number(((startY + actualEndY) / 2).toFixed(3)),
        widthNorm: 1,
        heightNorm: panelH,
        aspectRatio: Number((1 / Math.max(0.05, panelH)).toFixed(3)),
        rotationDeg: 0,
        activeRange: {
          startTimeSec,
          endTimeSec,
        },
        geometryKeyframes: [
          {
            timeSec: startTimeSec,
            x: 0.5,
            y: Number(startY.toFixed(3)),
            widthNorm: 1,
            heightNorm: panelH,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
          {
            timeSec: endTimeSec,
            x: 0.5,
            y: actualEndY,
            widthNorm: 1,
            heightNorm: panelH,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
        mediaAssignments: [
          {
            timeSec: startTimeSec,
            endTimeSec,
            mediaIndex: i,
            transitionIn: "fade-in",
            confidence: 0.92,
          },
        ],
        clippingMask: {
          maskType: "none",
          progression: [{ timeSec: startTimeSec, widthNorm: 1, heightNorm: panelH, clipProgress: 1 }],
        },
        zIndex: 2 + (i % 4),
        parentCompositionId: "root",
        motionTrajectory: {
          tx: 0,
          ty: Number((actualEndY - startY).toFixed(3)),
          scale: 1,
          rotationDeg: 0,
          easing: "linear",
        },
        transitionIn: "fade-in",
        transitionOut: "fade-out",
        preferredOrientation: "landscape",
        confidence: 0.9,
        scrollDirection: verticalScroll.direction,
      });
    }
  } else if (useGlobalSplits && (horizontalSplits.length > 0 || verticalSplits.length > 0)) {
    const yEdges = [0, ...horizontalSplits.map((s) => s.centerNorm), 1];
    const xEdges = [0, ...verticalSplits.map((s) => s.centerNorm), 1];

    const yGaps = [0, ...horizontalSplits.map((s) => s.gapNorm), 0];
    const xGaps = [0, ...verticalSplits.map((s) => s.gapNorm), 0];

    let slotCounter = 0;
    for (let r = 0; r < yEdges.length - 1; r++) {
      const yTop = yEdges[r] + yGaps[r] / 2;
      const yBot = yEdges[r + 1] - yGaps[r + 1] / 2;
      const rowH = Math.max(0.08, yBot - yTop);

      // Check for nested vertical splits inside this horizontal band if no global vertical splits
      let localXEdges = xEdges;
      let localXGaps = xGaps;
      if (verticalSplits.length === 0 && horizontalSplits.length > 0) {
        const nested = detectPersistentSplitBoundaries(frames, {
          x0: 0,
          y0: yTop,
          x1: 1,
          y1: yBot,
        });
        if (nested.verticalSplits.length > 0) {
          localXEdges = [0, ...nested.verticalSplits.map((s) => s.centerNorm), 1];
          localXGaps = [0, ...nested.verticalSplits.map((s) => s.gapNorm), 0];
        }
      }

      for (let c = 0; c < localXEdges.length - 1; c++) {
        const xLeft = localXEdges[c] + localXGaps[c] / 2;
        const xRight = localXEdges[c + 1] - localXGaps[c + 1] / 2;
        const colW = Math.max(0.08, xRight - xLeft);
        const cx = Number(((xLeft + xRight) / 2).toFixed(3));
        const cy = Number(((yTop + yBot) / 2).toFixed(3));
        const widthNorm = Number(clamp01(colW).toFixed(3));
        const heightNorm = Number(clamp01(rowH).toFixed(3));

        const slotIdx = slotCounter++;
        const box = { x: cx, y: cy, widthNorm, heightNorm };
        const mediaAssignments = trackSlotMediaAssignments(
          frames,
          timestamps,
          box,
          0,
          durationSec,
          slotIdx
        );
        const slotMotion = measureSlotInternalMotion(
          frames,
          timestamps,
          box,
          0,
          durationSec
        );

        const defaultMask: ExtractedMaskGeometry = {
          maskType: horizontalSplits.some((s) => s.gapNorm > 0) ||
            verticalSplits.some((s) => s.gapNorm > 0)
            ? "rounded"
            : "none",
          progression: [
            { timeSec: 0, widthNorm, heightNorm, clipProgress: 1 },
          ],
        };

        slots.push({
          slotId: `slot-${slotIdx + 1}`,
          slotIndex: slotIdx,
          x: cx,
          y: cy,
          widthNorm,
          heightNorm,
          aspectRatio: Number((widthNorm / Math.max(0.01, heightNorm)).toFixed(3)),
          rotationDeg: 0,
          activeRange: {
            startTimeSec: 0,
            endTimeSec: Number(durationSec.toFixed(2)),
          },
          geometryKeyframes: [
            {
              timeSec: 0,
              x: cx,
              y: cy,
              widthNorm,
              heightNorm,
              rotationDeg: 0,
              opacity: 1,
              clipProgress: 1,
              easing: "linear",
            },
            {
              timeSec: Number(durationSec.toFixed(2)),
              x: cx,
              y: cy,
              widthNorm,
              heightNorm,
              rotationDeg: 0,
              opacity: 1,
              clipProgress: 1,
              easing: "linear",
            },
          ],
          mediaAssignments,
          clippingMask: defaultMask,
          zIndex: 2 + slotIdx,
          parentCompositionId: "root",
          motionTrajectory: {
            tx: measuredTx,
            ty: measuredTy,
            scale: measuredScale,
            rotationDeg: 0,
            easing: "linear",
          },
          transitionIn: "fade-in",
          transitionOut: "fade-out",
          preferredOrientation: orientationFromDims(widthNorm, heightNorm),
          confidence: boundaryConfidence,
          isVideoSlot: slotMotion.isVideoSlot,
          internalMotionScore: slotMotion.internalMotionScore,
          mediaType: slotMotion.mediaType,
        });
      }
    }

    if (slots.length === 2 && verticalSplits.length === 1) {
      detectedLayoutPattern = "split-screen";
    } else if (slots.length >= 4 && horizontalSplits.length >= 1 && verticalSplits.length >= 1) {
      detectedLayoutPattern = "photo-grid";
    } else {
      detectedLayoutPattern = "multi-panel";
    }
  } else if (isProgressiveCollageCandidate && progressivePanels.length >= 3) {
    // Case 2: Verified progressive collage (no persistent full-span split lines)
    isTrueProgressiveCollage = true;
    detectedLayoutPattern = "collage";

    for (let i = 0; i < progressivePanels.length; i++) {
      const p = progressivePanels[i];
      slots.push({
        slotId: `slot-${i + 1}`,
        slotIndex: p.slotIndex,
        x: p.x,
        y: p.y,
        widthNorm: p.widthNorm,
        heightNorm: p.heightNorm,
        aspectRatio: Number((p.widthNorm / Math.max(0.01, p.heightNorm)).toFixed(3)),
        rotationDeg: 0,
        activeRange: {
          startTimeSec: p.appearanceTimeSec,
          endTimeSec: p.disappearanceTimeSec,
        },
        geometryKeyframes: [
          {
            timeSec: p.appearanceTimeSec,
            x: p.x,
            y: p.y,
            widthNorm: p.widthNorm,
            heightNorm: p.heightNorm,
            rotationDeg: 0,
            opacity: 0,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
          {
            timeSec: Number(Math.min(p.disappearanceTimeSec, p.appearanceTimeSec + 0.35).toFixed(2)),
            x: p.x,
            y: p.y,
            widthNorm: p.widthNorm,
            heightNorm: p.heightNorm,
            rotationDeg: 0,
            opacity: p.opacity,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
        ],
        mediaAssignments: [
          {
            timeSec: p.appearanceTimeSec,
            endTimeSec: p.disappearanceTimeSec,
            mediaIndex: p.slotIndex,
            transitionIn: "fade-in",
            confidence: 0.85,
          },
        ],
        clippingMask: {
          maskType: "rounded",
          progression: [
            {
              timeSec: p.appearanceTimeSec,
              widthNorm: p.widthNorm,
              heightNorm: p.heightNorm,
              clipProgress: 1,
            },
          ],
        },
        zIndex: p.zIndex,
        parentCompositionId: "root",
        motionTrajectory: {
          tx: 0,
          ty: 0,
          scale: 1,
          rotationDeg: 0,
          easing: "ease-out-cubic",
        },
        transitionIn: "fade-in",
        transitionOut: "fade-out",
        preferredOrientation: orientationFromDims(p.widthNorm, p.heightNorm),
        confidence: 0.85,
      });
    }
  } else {
    // Case 3: Per-scene layout extraction (supports time-varying layouts: e.g. fullscreen -> 2x3 grid -> fullscreen)
    const mediaLayers = extractedLayers.filter((l) => l.layerType === "media");
    let globalSlotCounter = 0;

    for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
      const s = scenes[sIdx];
      const sceneFrameIndices: number[] = [];
      for (let fIdx = 0; fIdx < frames.length; fIdx++) {
        const t = timestamps[fIdx] ?? 0;
        if (t >= s.startTimeSec - 0.1 && t <= s.endTimeSec + 0.1) {
          sceneFrameIndices.push(fIdx);
        }
      }
      const sceneFrames = sceneFrameIndices.map((idx) => frames[idx]);
      const sceneTimestamps = sceneFrameIndices.map((idx) => timestamps[idx]);

      const localSplits =
        sceneFrames.length >= 2
          ? detectPersistentSplitBoundaries(sceneFrames)
          : { horizontalSplits: [], verticalSplits: [], boundaryConfidence: 0 };

      if (localSplits.horizontalSplits.length > 0 || localSplits.verticalSplits.length > 0) {
        const yEdges = [0, ...localSplits.horizontalSplits.map((sp) => sp.centerNorm), 1];
        const xEdges = [0, ...localSplits.verticalSplits.map((sp) => sp.centerNorm), 1];
        const yGaps = [0, ...localSplits.horizontalSplits.map((sp) => sp.gapNorm), 0];
        const xGaps = [0, ...localSplits.verticalSplits.map((sp) => sp.gapNorm), 0];

        for (let r = 0; r < yEdges.length - 1; r++) {
          const yTop = yEdges[r] + yGaps[r] / 2;
          const yBot = yEdges[r + 1] - yGaps[r + 1] / 2;
          const rowH = Math.max(0.08, yBot - yTop);
          for (let c = 0; c < xEdges.length - 1; c++) {
            const xLeft = xEdges[c] + xGaps[c] / 2;
            const xRight = xEdges[c + 1] - xGaps[c + 1] / 2;
            const colW = Math.max(0.08, xRight - xLeft);
            const cx = Number(((xLeft + xRight) / 2).toFixed(3));
            const cy = Number(((yTop + yBot) / 2).toFixed(3));
            const widthNorm = Number(clamp01(colW).toFixed(3));
            const heightNorm = Number(clamp01(rowH).toFixed(3));
            const slotIdx = globalSlotCounter++;
            const box = { x: cx, y: cy, widthNorm, heightNorm };
            const mediaAssignments = trackSlotMediaAssignments(
              sceneFrames,
              sceneTimestamps,
              box,
              s.startTimeSec,
              s.endTimeSec,
              slotIdx
            );
            const slotMotion = measureSlotInternalMotion(
              sceneFrames,
              sceneTimestamps,
              box,
              s.startTimeSec,
              s.endTimeSec
            );
            slots.push({
              slotId: `slot-${slotIdx + 1}`,
              slotIndex: slotIdx,
              x: cx,
              y: cy,
              widthNorm,
              heightNorm,
              aspectRatio: Number((widthNorm / Math.max(0.01, heightNorm)).toFixed(3)),
              rotationDeg: 0,
              activeRange: { startTimeSec: s.startTimeSec, endTimeSec: s.endTimeSec },
              geometryKeyframes: [
                {
                  timeSec: s.startTimeSec,
                  x: cx,
                  y: cy,
                  widthNorm,
                  heightNorm,
                  rotationDeg: 0,
                  opacity: 1,
                  clipProgress: 1,
                  easing: "linear",
                },
                {
                  timeSec: s.endTimeSec,
                  x: cx,
                  y: cy,
                  widthNorm,
                  heightNorm,
                  rotationDeg: 0,
                  opacity: 1,
                  clipProgress: 1,
                  easing: "linear",
                },
              ],
              mediaAssignments,
              clippingMask: {
                maskType:
                  localSplits.horizontalSplits.some((sp) => sp.gapNorm > 0) ||
                  localSplits.verticalSplits.some((sp) => sp.gapNorm > 0)
                    ? "rounded"
                    : "none",
                progression: [{ timeSec: s.startTimeSec, widthNorm, heightNorm, clipProgress: 1 }],
              },
              zIndex: 2 + (slotIdx % 6),
              parentCompositionId: "root",
              motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
              transitionIn: s.transitionIn,
              transitionOut: "fade-out",
              preferredOrientation: orientationFromDims(widthNorm, heightNorm),
              confidence: localSplits.boundaryConfidence,
              isVideoSlot: slotMotion.isVideoSlot,
              internalMotionScore: slotMotion.internalMotionScore,
              mediaType: slotMotion.mediaType,
            });
          }
        }
        continue;
      }

      const sceneLayers = mediaLayers.filter(
        (l) => l.startTimeSec < s.endTimeSec - 0.05 && l.endTimeSec > s.startTimeSec + 0.05
      );
      const fallbackLayers: ExtractedLayer[] =
        sceneLayers.length > 0
          ? sceneLayers
          : [
              {
                id: `fallback-slot-${sIdx + 1}`,
                slotIndex: globalSlotCounter,
                layerType: "media" as const,
                x: 0.5,
                y: 0.5,
                widthNorm: 1,
                heightNorm: 1,
                rotationDeg: 0,
                opacity: 1,
                zIndex: 2,
                startTimeSec: s.startTimeSec,
                endTimeSec: s.endTimeSec,
                frameStyle: "none" as const,
                mask: {
                  maskType: "none" as const,
                  progression: [
                    { timeSec: s.startTimeSec, widthNorm: 1, heightNorm: 1, clipProgress: 1 },
                  ],
                },
                keyframes: [],
                confidence: 0.72,
              },
            ];

      fallbackLayers.forEach((l) => {
        const slotIdx = globalSlotCounter++;
        const slotMotion = measureSlotInternalMotion(
          frames,
          timestamps,
          { x: l.x, y: l.y, widthNorm: l.widthNorm, heightNorm: l.heightNorm },
          l.startTimeSec,
          l.endTimeSec
        );
        slots.push({
          slotId: `slot-${slotIdx + 1}`,
          slotIndex: slotIdx,
          x: l.x,
          y: l.y,
          widthNorm: l.widthNorm,
          heightNorm: l.heightNorm,
          aspectRatio: Number((l.widthNorm / Math.max(0.01, l.heightNorm)).toFixed(3)),
          rotationDeg: l.rotationDeg,
          activeRange: {
            startTimeSec: l.startTimeSec,
            endTimeSec: l.endTimeSec,
          },
          geometryKeyframes:
            l.keyframes.length > 0
              ? l.keyframes.map((k) => ({
                  timeSec: Number((l.startTimeSec + k.timeSec).toFixed(2)),
                  x: k.x,
                  y: k.y,
                  widthNorm: k.maskWidthNorm ?? l.widthNorm,
                  heightNorm: k.maskHeightNorm ?? l.heightNorm,
                  rotationDeg: k.rotationDeg,
                  opacity: k.opacity,
                  clipProgress: k.clipProgress,
                  easing: k.easing,
                }))
              : [
                  {
                    timeSec: l.startTimeSec,
                    x: l.x,
                    y: l.y,
                    widthNorm: l.widthNorm,
                    heightNorm: l.heightNorm,
                    rotationDeg: l.rotationDeg,
                    opacity: l.opacity,
                    clipProgress: 1,
                    easing: "ease-out-cubic",
                  },
                ],
          mediaAssignments: [
            {
              timeSec: l.startTimeSec,
              endTimeSec: l.endTimeSec,
              mediaIndex: slotIdx,
              transitionIn: s.transitionIn,
              confidence: l.confidence,
            },
          ],
          clippingMask: l.mask,
          zIndex: l.zIndex,
          parentCompositionId: "root",
          motionTrajectory: {
            tx: 0,
            ty: 0,
            scale: 1,
            rotationDeg: l.rotationDeg,
            easing: "ease-out-cubic",
          },
          transitionIn: s.transitionIn,
          transitionOut: "fade-out",
          preferredOrientation: orientationFromDims(l.widthNorm, l.heightNorm),
          confidence: l.confidence,
          isVideoSlot: slotMotion.isVideoSlot,
          internalMotionScore: slotMotion.internalMotionScore,
          mediaType: slotMotion.mediaType,
        });
      });
    }

    if (slots.some((s) => s.clippingMask.maskType !== "none")) {
      detectedLayoutPattern = "framed";
    } else if (slots.some((s) => s.widthNorm < 0.92 && s.heightNorm < 0.92)) {
      detectedLayoutPattern = "layered";
    } else {
      detectedLayoutPattern = "fullscreen";
    }
  }

  // Build synchronized layoutTimelineSamples for structural fidelity verification
  const sampleCount = Math.max(4, Math.min(12, Math.ceil(durationSec * 1.5)));
  const layoutTimelineSamples: LayoutTimelineSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = Number(((i / Math.max(1, sampleCount - 1)) * durationSec).toFixed(2));
    const active = slots.filter(
      (s) => t >= s.activeRange.startTimeSec - 0.05 && t <= s.activeRange.endTimeSec + 0.05
    );
    layoutTimelineSamples.push({
      timeSec: t,
      visibleSlotIds: active.map((s) => s.slotId),
      regions: active.map((s) => ({
        slotId: s.slotId,
        x: s.x,
        y: s.y,
        widthNorm: s.widthNorm,
        heightNorm: s.heightNorm,
        zIndex: s.zIndex,
      })),
    });
  }

  const extractedTextOverlays = extractTextOverlays(frames, timestamps, durationSec);

  const avgConf =
    slots.length > 0
      ? slots.reduce((a, s) => a + s.confidence, 0) / slots.length
      : 0.5;
  const isUncertain = avgConf < 0.58 || slots.length === 0;

  return {
    layoutLockedSlots: slots,
    layoutTimelineSamples,
    extractedTextOverlays,
    detectedLayoutPattern,
    isTrueProgressiveCollage,
    uncertainExtraction: {
      isUncertain,
      reason: isUncertain
        ? "Some complex optical transitions or overlapping regions had low boundary confidence; retained highest-confidence measured regions."
        : "",
      unsupportedEffects: isUncertain
        ? ["Complex non-rectangular optical warps or particle overlays"]
        : [],
      allowManualBoundaryEdit: true,
    },
  };
}
