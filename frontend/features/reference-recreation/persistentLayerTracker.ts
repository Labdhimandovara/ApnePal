import type {
  PersistentTitleSpec,
  ProgressiveCollagePanel,
} from "@/types/referenceBlueprint";
import {
  detectContinuousVerticalScroll,
  detectPersistentSplitBoundaries,
} from "@/features/reference-recreation/layoutExtractionEngine";

export interface PersistentCollageAnalysis {
  isProgressiveCollage: boolean;
  isDarkOpening: boolean;
  backgroundColor: string;
  persistentTitle?: PersistentTitleSpec;
  panels: ProgressiveCollagePanel[];
  closingClipStartSec?: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/**
 * Analyzes cropped content-region frames over time to detect:
 * 1. Dark opening + persistent foreground typography reveal
 * 2. Progressive rectangular photo panel entrances that remain visible simultaneously
 * 3. Final full-width closing cut/clip (if present)
 */
export function analyzePersistentLayersAndCollage(
  frames: ImageData[],
  timestamps: number[],
  durationSec: number
): PersistentCollageAnalysis {
  if (frames.length < 6) {
    return {
      isProgressiveCollage: false,
      isDarkOpening: false,
      backgroundColor: "#FAF6EF",
      panels: [],
    };
  }

  const w = frames[0].width;
  const h = frames[0].height;

  // Guard: if persistent structural split boundaries OR continuous vertical scroll stack
  // exist, this is a multi-panel layout, NOT a progressive collage.
  const { horizontalSplits, verticalSplits } = detectPersistentSplitBoundaries(frames);
  const verticalScroll = detectContinuousVerticalScroll(frames, timestamps);
  if (
    horizontalSplits.length > 0 ||
    verticalSplits.length > 0 ||
    verticalScroll.isVerticalScroll
  ) {
    return {
      isProgressiveCollage: false,
      isDarkOpening: false,
      backgroundColor: "#FAF6EF",
      panels: [],
    };
  }

  // 1. Measure frame-0 background darkness and early central text appearance
  let borderLum = 0;
  let borderCount = 0;
  const f0 = frames[0].data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < w * 0.12 || x > w * 0.88 || y < h * 0.15 || y > h * 0.85) {
        const i = (y * w + x) * 4;
        borderLum += 0.299 * f0[i] + 0.587 * f0[i + 1] + 0.114 * f0[i + 2];
        borderCount++;
      }
    }
  }
  const meanBorderLum = borderLum / Math.max(1, borderCount);
  const isDarkOpening = meanBorderLum < 38;
  const backgroundColor = isDarkOpening ? "#0B090A" : "#FAF6EF";

  // 2. Detect major closing full-width cut near the end (e.g. >75% of duration)
  let closingCutIdx = frames.length;
  let closingClipStartSec: number | undefined;
  let maxLateCut = 0;
  const lateStartIdx = Math.floor(frames.length * 0.65);

  for (let f = Math.max(2, lateStartIdx); f < frames.length; f++) {
    const prev = frames[f - 1].data;
    const curr = frames[f].data;
    let diffSum = 0;
    for (let i = 0; i < curr.length; i += 4) {
      diffSum +=
        Math.abs(curr[i] - prev[i]) +
        Math.abs(curr[i + 1] - prev[i + 1]) +
        Math.abs(curr[i + 2] - prev[i + 2]);
    }
    const meanDiff = diffSum / (w * h * 3);
    if (meanDiff > 32 && meanDiff > maxLateCut) {
      maxLateCut = meanDiff;
      closingCutIdx = f;
      closingClipStartSec = Number(timestamps[f].toFixed(2));
    }
  }

  const collageEndSec = closingClipStartSec ?? durationSec;

  // 3. Detect persistent opening title color & reveal timing (in first ~3.5s)
  let revealDoneIdx = Math.min(frames.length - 1, Math.floor(frames.length * 0.12));
  let titleR = 232;
  let titleG = 207;
  let titleB = 160;
  let titlePixelCount = 0;

  // Find frame around 1.5s..3.0s where central bright text is visible
  const earlyCheckIdx = Math.min(
    closingCutIdx - 1,
    Math.max(1, timestamps.findIndex((t) => t >= 1.7))
  );
  if (earlyCheckIdx > 0) {
    const fd = frames[earlyCheckIdx].data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let y = Math.floor(h * 0.25); y < Math.ceil(h * 0.75); y++) {
      for (let x = Math.floor(w * 0.2); x < Math.ceil(w * 0.8); x++) {
        const i = (y * w + x) * 4;
        const lum = 0.299 * fd[i] + 0.587 * fd[i + 1] + 0.114 * fd[i + 2];
        if (isDarkOpening ? lum > 110 : lum < 90) {
          rSum += fd[i];
          gSum += fd[i + 1];
          bSum += fd[i + 2];
          titlePixelCount++;
        }
      }
    }
    if (titlePixelCount > 8) {
      titleR = rSum / titlePixelCount;
      titleG = gSum / titlePixelCount;
      titleB = bSum / titlePixelCount;
      revealDoneIdx = earlyCheckIdx;
    }
  }

  // 4. Spatial grid occupancy tracking for progressive photo panels
  const COLS = 12;
  const ROWS = 8;
  const cellW = w / COLS;
  const cellH = h / ROWS;

  // Choose baseline frame right after opening title stabilizes (adapts to short or long intros)
  const targetBaselineSec = Math.min(1.8, Math.max(0.6, durationSec * 0.12));
  const foundBaselineIdx = timestamps.findIndex((t) => t >= targetBaselineSec);
  const baselineIdx = Math.min(
    closingCutIdx - 1,
    Math.max(revealDoneIdx, foundBaselineIdx >= 0 ? foundBaselineIdx : 1)
  );
  const baseFrame = frames[Math.max(0, baselineIdx)];

  const cellMeanRGB = (frame: ImageData, gx: number, gy: number) => {
    const x0 = Math.floor(gx * cellW);
    const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));
    const y0 = Math.floor(gy * cellH);
    const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
    let r = 0;
    let g = 0;
    let b = 0;
    let c = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        r += frame.data[i];
        g += frame.data[i + 1];
        b += frame.data[i + 2];
        c++;
      }
    }
    return c > 0 ? [r / c, g / c, b / c] : [0, 0, 0];
  };

  const baseGrid: number[][][] = [];
  for (let gy = 0; gy < ROWS; gy++) {
    baseGrid[gy] = [];
    for (let gx = 0; gx < COLS; gx++) {
      baseGrid[gy][gx] = cellMeanRGB(baseFrame, gx, gy);
    }
  }

  const occupied: boolean[][] = Array.from({ length: ROWS }, () =>
    Array(COLS).fill(false)
  );

  // Track previous frame grid to distinguish additive panel entrances from full-frame scene cuts
  let prevGrid: number[][][] = baseGrid;

  const panels: ProgressiveCollagePanel[] = [];
  let lastEntranceTime = -1;

  for (let f = baselineIdx + 1; f < closingCutIdx; f++) {
    const t = timestamps[f];
    if (t - lastEntranceTime < 0.4) continue; // debounce single entrance

    const currGrid: number[][][] = [];
    const activeMap: boolean[][] = Array.from({ length: ROWS }, () =>
      Array(COLS).fill(false)
    );
    const newlyActive: Array<[number, number]> = [];
    let occupiedCount = 0;
    let occupiedChangedCount = 0;

    for (let gy = 0; gy < ROWS; gy++) {
      currGrid[gy] = [];
      for (let gx = 0; gx < COLS; gx++) {
        const rgb = cellMeanRGB(frames[f], gx, gy);
        currGrid[gy][gx] = rgb;
        const [r, g, b] = rgb;
        if (occupied[gy][gx]) {
          occupiedCount++;
          const [pr, pg, pb] = prevGrid[gy][gx];
          const prevDiff = (Math.abs(r - pr) + Math.abs(g - pg) + Math.abs(b - pb)) / 3;
          if (prevDiff > 24) occupiedChangedCount++;
          continue;
        }
        const [br, bg, bb] = baseGrid[gy][gx];
        const diff = (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)) / 3;
        if (diff > 20) {
          activeMap[gy][gx] = true;
          newlyActive.push([gx, gy]);
        }
      }
    }

    prevGrid = currGrid;

    // Guard against full-frame scene cuts masquerading as additive panel entrances
    const isFullFrameCut =
      newlyActive.length >= Math.floor(COLS * ROWS * 0.68) &&
      (occupiedCount === 0 || occupiedChangedCount / occupiedCount > 0.5);
    if (isFullFrameCut) {
      continue;
    }

    // Cluster newly active cells into connected components so simultaneous or oddly-shaped panels stay distinct
    const visited: boolean[][] = Array.from({ length: ROWS }, () =>
      Array(COLS).fill(false)
    );
    const components: Array<Array<[number, number]>> = [];

    for (const [sx, sy] of newlyActive) {
      if (visited[sy][sx]) continue;
      const queue: Array<[number, number]> = [[sx, sy]];
      const comp: Array<[number, number]> = [];
      visited[sy][sx] = true;

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        comp.push([cx, cy]);
        const neighbors: Array<[number, number]> = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (
            nx >= 0 &&
            nx < COLS &&
            ny >= 0 &&
            ny < ROWS &&
            !visited[ny][nx] &&
            activeMap[ny][nx]
          ) {
            visited[ny][nx] = true;
            queue.push([nx, ny]);
          }
        }
      }
      if (comp.length >= 3) {
        components.push(comp);
      }
    }

    if (components.length > 0) {
      for (const comp of components) {
        let minX = COLS;
        let maxX = 0;
        let minY = ROWS;
        let maxY = 0;
        for (const [gx, gy] of comp) {
          if (gx < minX) minX = gx;
          if (gx > maxX) maxX = gx;
          if (gy < minY) minY = gy;
          if (gy > maxY) maxY = gy;
          occupied[gy][gx] = true;
        }

        const rawW = (maxX - minX + 1) / COLS;
        const rawH = (maxY - minY + 1) / ROWS;
        const widthNorm = Number(Math.max(0.18, Math.min(0.92, rawW)).toFixed(3));
        const heightNorm = Number(Math.max(0.2, Math.min(0.92, rawH)).toFixed(3));
        const cx = Number(
          Math.max(widthNorm / 2, Math.min(1 - widthNorm / 2, (minX + maxX + 1) / (2 * COLS))).toFixed(3)
        );
        const cy = Number(
          Math.max(heightNorm / 2, Math.min(1 - heightNorm / 2, (minY + maxY + 1) / (2 * ROWS))).toFixed(3)
        );

        panels.push({
          id: `panel-${panels.length + 1}`,
          slotIndex: panels.length,
          x: cx,
          y: cy,
          widthNorm,
          heightNorm,
          appearanceTimeSec: Number(t.toFixed(2)),
          disappearanceTimeSec: Number(collageEndSec.toFixed(2)),
          zIndex: 2 + panels.length,
          revealAnimation: panels.length % 2 === 0 ? "pop-in" : "fade-in",
          opacity: 1,
        });
      }
      lastEntranceTime = t;
    }
  }

  const isProgressiveCollage =
    panels.length >= 3 &&
    panels.some((p) => p.disappearanceTimeSec - p.appearanceTimeSec >= 0.5);
  const persistentTitle: PersistentTitleSpec | undefined =
    isDarkOpening && titlePixelCount > 24 && isProgressiveCollage
      ? {
          primaryText: "OUR",
          secondaryLine: "MEMORIES",
          subtitleText: "Moments we treasure",
          color: rgbToHex(titleR, titleG, titleB),
          fontCategory: "serif",
          startTimeSec: 0,
          endTimeSec: Number(collageEndSec.toFixed(2)),
          revealDurationSec: Number(
            Math.max(0.8, Math.min(2.2, timestamps[revealDoneIdx] || 1.6)).toFixed(2)
          ),
          xNorm: 0.5,
          yNorm: 0.5,
        }
      : undefined;

  return {
    isProgressiveCollage,
    isDarkOpening,
    backgroundColor,
    persistentTitle,
    panels,
    closingClipStartSec,
  };
}
