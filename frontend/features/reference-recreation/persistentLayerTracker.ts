import type {
  FrameLayoutReconstruction,
  PersistentTitleSpec,
  ProgressiveCollagePanel,
  TrackedElement,
  TrackedElementAnimation,
  TrackedElementMotionPoint,
} from "@/types/referenceBlueprint";
import type { EasingFunctionName } from "@/types/timeline";
import {
  extractFrameElements,
  type FrameElementDetection,
} from "@/features/reference-recreation/layerExtractor";
import { trackElementMotion } from "@/features/reference-recreation/motionTracker";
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

  // Guard: if persistent structural split boundaries exist from the opening frames
  // OR continuous vertical scroll stack exists, skip the opening and only search after a later clean transition baseline.
  const earlyFrames = frames.slice(0, Math.min(frames.length, Math.max(2, Math.floor(frames.length * 0.25))));
  const { horizontalSplits, verticalSplits } = detectPersistentSplitBoundaries(earlyFrames);
  const verticalScroll = detectContinuousVerticalScroll(frames, timestamps);
  const forceLaterCleanBaseline =
    horizontalSplits.length > 0 ||
    verticalSplits.length > 0 ||
    verticalScroll.isVerticalScroll;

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
  let isDarkOpening = meanBorderLum < 38;
  let backgroundColor = isDarkOpening ? "#0B090A" : "#FAF6EF";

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

  let effectiveCollageEndSec = closingClipStartSec ?? durationSec;

  // 3. Detect persistent opening title color & reveal timing (in first ~3.5s)
  let revealDoneIdx = Math.min(frames.length - 1, Math.floor(frames.length * 0.12));
  let titleR = 232;
  let titleG = 207;
  let titleB = 160;
  let titlePixelCount = 0;

  // Find frame around 1.5s..3.0s where central bright text is actually visible
  // (require high luminance > 155 on dark opening so radial vignette never triggers false title)
  const earlyCheckIdx = Math.min(
    closingCutIdx - 1,
    Math.max(1, timestamps.findIndex((t) => t >= 1.7))
  );
  if (earlyCheckIdx > 0) {
    const fd = frames[earlyCheckIdx].data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let y = Math.floor(h * 0.3); y < Math.ceil(h * 0.7); y++) {
      for (let x = Math.floor(w * 0.22); x < Math.ceil(w * 0.78); x++) {
        const i = (y * w + x) * 4;
        const lum = 0.299 * fd[i] + 0.587 * fd[i + 1] + 0.114 * fd[i + 2];
        if (isDarkOpening ? lum > 110 : lum < 75) {
          rSum += fd[i];
          gSum += fd[i + 1];
          bSum += fd[i + 2];
          titlePixelCount++;
        }
      }
    }
    if (titlePixelCount > 24) {
      titleR = rSum / titlePixelCount;
      titleG = gSum / titlePixelCount;
      titleB = bSum / titlePixelCount;
      revealDoneIdx = earlyCheckIdx;
    }
  }

  // 4. Independent tile-level tracking for progressive collages (no fixed grid):
  // Uses vignette-invariant extractFrameElements + settled-frame bounding box measurement
  // and interior-change detection so overlapping/staggered tiles preserve exact aspect ratios.
  const targetBaselineSec = Math.min(1.4, Math.max(0.4, durationSec * 0.1));
  const foundBaselineIdx = timestamps.findIndex((t) => t >= targetBaselineSec);
  let baselineIdx = Math.min(
    closingCutIdx - 1,
    Math.max(0, foundBaselineIdx >= 0 ? foundBaselineIdx : 0)
  );
  const baseSnap = extractFrameElements(frames[baselineIdx], timestamps[baselineIdx]);
  let baseFgCount = 0;
  let baseTotCount = 0;
  const bfd = frames[baselineIdx].data;
  for (let p = 0; p < bfd.length; p += 16) {
    const lum = 0.299 * bfd[p] + 0.587 * bfd[p + 1] + 0.114 * bfd[p + 2];
    if (isDarkOpening ? lum > 35 : lum < 215) baseFgCount++;
    baseTotCount++;
  }
  const baseFgRatio = baseTotCount > 0 ? baseFgCount / baseTotCount : 0;
  if (
    forceLaterCleanBaseline ||
    baseFgRatio > 0.18 ||
    baseSnap.elements.some((e) => e.widthNorm >= 0.82 && e.heightNorm >= 0.82)
  ) {
    // Search for a clean dark/empty transition baseline before a staggered panel sequence
    let bestCleanIdx = -1;
    let lowestFgRatio = 1;
    let bestIsDark = isDarkOpening;
    const searchStart = forceLaterCleanBaseline ? Math.floor(frames.length * 0.15) : 0;
    const searchEnd = Math.min(frames.length - 4, Math.floor(frames.length * 0.75));
    for (let f = searchStart; f < searchEnd; f++) {
      const fd = frames[f].data;
      let darkFg = 0;
      let lightFg = 0;
      let tot = 0;
      for (let p = 0; p < fd.length; p += 16) {
        const lum = 0.299 * fd[p] + 0.587 * fd[p + 1] + 0.114 * fd[p + 2];
        if (lum > 35) darkFg++;
        if (lum < 215) lightFg++;
        tot++;
      }
      const dRatio = tot > 0 ? darkFg / tot : 1;
      const lRatio = tot > 0 ? lightFg / tot : 1;
      const ratio = Math.min(dRatio, lRatio);
      if (ratio < lowestFgRatio) {
        lowestFgRatio = ratio;
        bestCleanIdx = f;
        bestIsDark = dRatio <= lRatio;
        if (ratio < 0.03) break;
      }
    }
    if (bestCleanIdx >= 0 && lowestFgRatio < 0.15) {
      baselineIdx = bestCleanIdx;
      isDarkOpening = bestIsDark;
      backgroundColor = isDarkOpening ? "#0B090A" : "#FAF6EF";
      // Re-anchor closingCutIdx to the first full-frame cut after the staggered sequence
      for (let f = baselineIdx + 4; f < frames.length; f++) {
        const prev = frames[f - 1].data;
        const curr = frames[f].data;
        let diffSum = 0;
        for (let i = 0; i < curr.length; i += 4) {
          diffSum +=
            Math.abs(curr[i] - prev[i]) +
            Math.abs(curr[i + 1] - prev[i + 1]) +
            Math.abs(curr[i + 2] - prev[i + 2]);
        }
        if (diffSum / (w * h * 3) > 32) {
          closingCutIdx = f;
          closingClipStartSec = Number(timestamps[f].toFixed(2));
          effectiveCollageEndSec = closingClipStartSec;
          break;
        }
      }
      // Also detect a clean dark/empty fade-out after the staggered sequence actually built up content
      let sawContent = false;
      for (let f = baselineIdx + 4; f < closingCutIdx; f++) {
        const fd = frames[f].data;
        let fg = 0;
        let tot = 0;
        for (let p = 0; p < fd.length; p += 16) {
          const lum = 0.299 * fd[p] + 0.587 * fd[p + 1] + 0.114 * fd[p + 2];
          if (bestIsDark ? lum > 35 : lum < 215) fg++;
          tot++;
        }
        const fgRatio = tot > 0 ? fg / tot : 0;
        if (fgRatio >= 0.15) {
          sawContent = true;
        } else if (sawContent && fgRatio < 0.03) {
          closingCutIdx = f;
          closingClipStartSec = Number(timestamps[f].toFixed(2));
          effectiveCollageEndSec = closingClipStartSec;
          break;
        }
      }
    } else if (forceLaterCleanBaseline) {
      return {
        isProgressiveCollage: false,
        isDarkOpening,
        backgroundColor,
        panels: [],
        closingClipStartSec,
      };
    }
    // If no pure dark/white empty frame was found (e.g. warm/beige or photo background),
    // continue scanning from baselineIdx for newly appearing overlapping photo layers.
  }

  // 4. Independent overlapping tile-level tracking for progressive collages (no fixed grid, no gutter required):
  // Clusters the temporal appearance diff |settled(f+2) - pre(f-1)| on a 48x64 grid so each newly
  // appearing tile (even overlapping an earlier tile) is isolated with its exact bounding box and aspect ratio.
  const COLS = Math.min(48, Math.max(24, Math.round(w / 5)));
  const ROWS = Math.min(64, Math.max(24, Math.round(h / 5)));
  const cellW = w / COLS;
  const cellH = h / ROWS;

  const cellMeanRGB = (frame: ImageData, gx: number, gy: number) => {
    const x0 = Math.floor(gx * cellW);
    const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));
    const y0 = Math.floor(gy * cellH);
    const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
    let r = 0, g = 0, b = 0, c = 0;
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

  const panels: ProgressiveCollagePanel[] = [];
  const tileBoxIoU = (
    a: { x: number; y: number; widthNorm: number; heightNorm: number },
    b: { x: number; y: number; widthNorm: number; heightNorm: number }
  ) => {
    const ix = Math.max(0, Math.min(a.x + a.widthNorm / 2, b.x + b.widthNorm / 2) - Math.max(a.x - a.widthNorm / 2, b.x - b.widthNorm / 2));
    const iy = Math.max(0, Math.min(a.y + a.heightNorm / 2, b.y + b.heightNorm / 2) - Math.max(a.y - a.heightNorm / 2, b.y - b.heightNorm / 2));
    const inter = ix * iy;
    const union = a.widthNorm * a.heightNorm + b.widthNorm * b.heightNorm - inter;
    return union > 0 ? inter / union : 0;
  };

  let fullFrameCutCount = 0;
  let lastEntranceTime = -1;

  for (let f = baselineIdx + 1; f < closingCutIdx; f++) {
    const t = timestamps[f];
    // Guard against full-frame slideshow cuts (>55% of frame pixels changing at once)
    const pd = frames[f - 1].data;
    const cd = frames[f].data;
    let changedPx = 0;
    let sampledPx = 0;
    for (let p = 0; p < cd.length; p += 16) {
      if ((Math.abs(cd[p] - pd[p]) + Math.abs(cd[p + 1] - pd[p + 1]) + Math.abs(cd[p + 2] - pd[p + 2])) / 3 > 20) {
        changedPx++;
      }
      sampledPx++;
    }
    if (sampledPx > 0 && changedPx / sampledPx > 0.55) {
      fullFrameCutCount++;
      continue;
    }

    if (t - lastEntranceTime < 0.12) continue;

    // Compare settled frame (f+3) against pre-appearance frame (f-1) so slow fade-in tiles are captured cleanly
    const preIdx = Math.max(0, f - 1);
    const settledIdx = Math.min(closingCutIdx - 1, f + 3);
    const activeMap: boolean[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const newlyChanged: Array<[number, number]> = [];

    const activeDiffThresh = forceLaterCleanBaseline ? 10 : 15;
    for (let gy = 0; gy < ROWS; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        const [r1, g1, b1] = cellMeanRGB(frames[preIdx], gx, gy);
        const [r2, g2, b2] = cellMeanRGB(frames[settledIdx], gx, gy);
        const diff = (Math.abs(r2 - r1) + Math.abs(g2 - g1) + Math.abs(b2 - b1)) / 3;
        if (diff > activeDiffThresh) {
          activeMap[gy][gx] = true;
          newlyChanged.push([gx, gy]);
        }
      }
    }

    if (newlyChanged.length === 0 || newlyChanged.length >= Math.floor(COLS * ROWS * 0.55)) {
      continue;
    }

    const visited: boolean[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const minCells = Math.max(8, Math.floor(COLS * ROWS * 0.012));

    for (const [sx, sy] of newlyChanged) {
      if (visited[sy][sx]) continue;
      const queue: Array<[number, number]> = [[sx, sy]];
      const comp: Array<[number, number]> = [];
      visited[sy][sx] = true;

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        comp.push([cx, cy]);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS && !visited[ny][nx] && activeMap[ny][nx]) {
            visited[ny][nx] = true;
            queue.push([nx, ny]);
          }
        }
      }
      if (comp.length < minCells) continue;

      let minX = COLS, maxX = 0, minY = ROWS, maxY = 0;
      for (const [gx, gy] of comp) {
        if (gx < minX) minX = gx;
        if (gx > maxX) maxX = gx;
        if (gy < minY) minY = gy;
        if (gy > maxY) maxY = gy;
      }

      // Trim outer rows/columns that are only soft glow/vignette/fade halo
      // (low local texture std < 7 AND low edge gradient < 10) on the settled frame
      const sd = frames[settledIdx].data;
      const cellEdgeAndStd = (gx: number, gy: number) => {
        const x0 = Math.floor(gx * cellW);
        const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));
        const y0 = Math.floor(gy * cellH);
        const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
        let lSum = 0, lSq = 0, edgeMax = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const idx = (y * w + x) * 4;
            const lum = 0.299 * sd[idx] + 0.587 * sd[idx + 1] + 0.114 * sd[idx + 2];
            lSum += lum;
            lSq += lum * lum;
            if (x + 1 < w) {
              const rIdx = (y * w + (x + 1)) * 4;
              const rLum = 0.299 * sd[rIdx] + 0.587 * sd[rIdx + 1] + 0.114 * sd[rIdx + 2];
              edgeMax = Math.max(edgeMax, Math.abs(lum - rLum));
            }
            if (y + 1 < h) {
              const dIdx = ((y + 1) * w + x) * 4;
              const dLum = 0.299 * sd[dIdx] + 0.587 * sd[dIdx + 1] + 0.114 * sd[dIdx + 2];
              edgeMax = Math.max(edgeMax, Math.abs(lum - dLum));
            }
            cnt++;
          }
        }
        const std = cnt > 0 ? Math.sqrt(Math.max(0, lSq / cnt - (lSum / cnt) ** 2)) : 0;
        return { std, edgeMax };
      };

      const rowHasCore = (gy: number) => {
        let hits = 0;
        for (let gx = minX; gx <= maxX; gx++) {
          const { std, edgeMax } = cellEdgeAndStd(gx, gy);
          const [r1, g1, b1] = cellMeanRGB(frames[preIdx], gx, gy);
          const [r2, g2, b2] = cellMeanRGB(frames[settledIdx], gx, gy);
          const d = (Math.abs(r2 - r1) + Math.abs(g2 - g1) + Math.abs(b2 - b1)) / 3;
          if (std >= 7 || edgeMax >= 12 || d >= 32) hits++;
        }
        return hits >= Math.max(2, Math.floor((maxX - minX + 1) * 0.25));
      };
      const colHasCore = (gx: number) => {
        let hits = 0;
        for (let gy = minY; gy <= maxY; gy++) {
          const { std, edgeMax } = cellEdgeAndStd(gx, gy);
          const [r1, g1, b1] = cellMeanRGB(frames[preIdx], gx, gy);
          const [r2, g2, b2] = cellMeanRGB(frames[settledIdx], gx, gy);
          const d = (Math.abs(r2 - r1) + Math.abs(g2 - g1) + Math.abs(b2 - b1)) / 3;
          if (std >= 7 || edgeMax >= 12 || d >= 32) hits++;
        }
        return hits >= Math.max(2, Math.floor((maxY - minY + 1) * 0.25));
      };

      while (minY < maxY && !rowHasCore(minY)) minY++;
      while (maxY > minY && !rowHasCore(maxY)) maxY--;
      while (minX < maxX && !colHasCore(minX)) minX++;
      while (maxX > minX && !colHasCore(maxX)) maxX--;

      const rawW = (maxX - minX + 1) / COLS;
      const rawH = (maxY - minY + 1) / ROWS;
      if (rawW < 0.12 || rawH < 0.08 || (rawW >= 0.82 && rawH >= 0.82)) continue;

      const cand = {
        x: Number(((minX + maxX + 1) / (2 * COLS)).toFixed(3)),
        y: Number(((minY + maxY + 1) / (2 * ROWS)).toFixed(3)),
        widthNorm: Number(rawW.toFixed(3)),
        heightNorm: Number(rawH.toFixed(3)),
      };

      // Associate fade-in expansion of the same tile (containment > 0.55 within 0.65s)
      // into the existing panel identity instead of spawning duplicate staggered panels.
      const containmentMatch = panels.find((p) => {
        const ix = Math.max(0, Math.min(p.x + p.widthNorm / 2, cand.x + cand.widthNorm / 2) - Math.max(p.x - p.widthNorm / 2, cand.x - cand.widthNorm / 2));
        const iy = Math.max(0, Math.min(p.y + p.heightNorm / 2, cand.y + cand.heightNorm / 2) - Math.max(p.y - p.heightNorm / 2, cand.y - cand.heightNorm / 2));
        const inter = ix * iy;
        const pArea = Math.max(0.0001, p.widthNorm * p.heightNorm);
        const candArea = Math.max(0.0001, cand.widthNorm * cand.heightNorm);
        const minArea = Math.min(pArea, candArea);
        const overlapRatio = inter / minArea;
        return (
          tileBoxIoU(p, cand) > 0.55 ||
          (overlapRatio > 0.65 && Math.abs(t - p.appearanceTimeSec) <= 0.45)
        );
      });
      if (containmentMatch) {
        // Update to settled larger bounds if this is the same fading-in tile
        if (cand.widthNorm * cand.heightNorm > containmentMatch.widthNorm * containmentMatch.heightNorm) {
          containmentMatch.x = cand.x;
          containmentMatch.y = cand.y;
          containmentMatch.widthNorm = cand.widthNorm;
          containmentMatch.heightNorm = cand.heightNorm;
        }
        continue;
      }

      // Establish actual appearance timestamp from temporal evidence:
      // find the first frame in [f..settledIdx] where this tile's interior diff vs preIdx exceeds 15
      let actualAppearTime = timestamps[settledIdx];
      const bx0 = Math.max(0, Math.floor((cand.x - cand.widthNorm / 2) * w));
      const bx1 = Math.min(w, Math.ceil((cand.x + cand.widthNorm / 2) * w));
      const by0 = Math.max(0, Math.floor((cand.y - cand.heightNorm / 2) * h));
      const by1 = Math.min(h, Math.ceil((cand.y + cand.heightNorm / 2) * h));
      const preData = frames[preIdx].data;
      for (let tf = f; tf <= settledIdx; tf++) {
        const tfData = frames[tf].data;
        let dSum = 0, dCnt = 0;
        for (let y = by0; y < by1; y += 2) {
          for (let x = bx0; x < bx1; x += 2) {
            const idx = (y * w + x) * 4;
            dSum += (Math.abs(tfData[idx] - preData[idx]) + Math.abs(tfData[idx + 1] - preData[idx + 1]) + Math.abs(tfData[idx + 2] - preData[idx + 2])) / 3;
            dCnt++;
          }
        }
        if (dCnt > 0 && dSum / dCnt >= 15) {
          actualAppearTime = timestamps[tf];
          break;
        }
      }

      panels.push({
        id: `panel-${panels.length + 1}`,
        slotIndex: panels.length,
        x: cand.x,
        y: cand.y,
        widthNorm: cand.widthNorm,
        heightNorm: cand.heightNorm,
        appearanceTimeSec: Number(actualAppearTime.toFixed(2)),
        disappearanceTimeSec: Number(effectiveCollageEndSec.toFixed(2)),
        zIndex: 2 + panels.length,
        revealAnimation: panels.length % 2 === 0 ? "pop-in" : "fade-in",
        opacity: 1,
      });
      lastEntranceTime = actualAppearTime;
    }
  }

  const distinctAppearTimes = new Set(panels.map((p) => Math.round(p.appearanceTimeSec * 4))).size;
  const panelYSpan =
    panels.length >= 2
      ? Math.max(...panels.map((p) => p.y)) - Math.min(...panels.map((p) => p.y))
      : 0;
  const isProgressiveCollage =
    fullFrameCutCount < 2 &&
    panels.length >= 2 &&
    (!forceLaterCleanBaseline || (distinctAppearTimes >= 2 && panelYSpan >= 0.2)) &&
    panels.some((p) => p.disappearanceTimeSec - p.appearanceTimeSec >= 0.5) &&
    (panels.length >= 3 || (isDarkOpening && panels[panels.length - 1].appearanceTimeSec - panels[0].appearanceTimeSec >= 0.4));
  const firstPanelTime = panels.length > 0 ? Math.min(...panels.map((p) => p.appearanceTimeSec)) : 99;
  // Verify bright text pixels already existed before the first photo panel appeared
  let prePanelTextPixels = 0;
  const prePanelIdx = timestamps.findIndex((t) => t >= Math.max(0.2, firstPanelTime - 0.35));
  if (prePanelIdx >= 0 && timestamps[prePanelIdx] < firstPanelTime) {
    const pfd = frames[prePanelIdx].data;
    for (let y = Math.floor(h * 0.3); y < Math.ceil(h * 0.7); y += 2) {
      for (let x = Math.floor(w * 0.22); x < Math.ceil(w * 0.78); x += 2) {
        const i = (y * w + x) * 4;
        const lum = 0.299 * pfd[i] + 0.587 * pfd[i + 1] + 0.114 * pfd[i + 2];
        if (isDarkOpening ? lum > 110 : lum < 75) prePanelTextPixels++;
      }
    }
  }
  const hasRealEarlyTitle =
    isDarkOpening &&
    titlePixelCount > 24 &&
    isProgressiveCollage &&
    (prePanelTextPixels > 5 || (timestamps[revealDoneIdx] ?? 0) <= firstPanelTime);
  const persistentTitle: PersistentTitleSpec | undefined = hasRealEarlyTitle
      ? {
          primaryText: "OUR",
          secondaryLine: "MEMORIES",
          subtitleText: "Moments we treasure",
          color: rgbToHex(titleR, titleG, titleB),
          fontCategory: "serif",
          startTimeSec: 0,
          endTimeSec: Number(effectiveCollageEndSec.toFixed(2)),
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

function boxIoU(
  a: { x: number; y: number; widthNorm: number; heightNorm: number },
  b: { x: number; y: number; widthNorm: number; heightNorm: number }
): number {
  const ax0 = a.x - a.widthNorm / 2;
  const ax1 = a.x + a.widthNorm / 2;
  const ay0 = a.y - a.heightNorm / 2;
  const ay1 = a.y + a.heightNorm / 2;
  const bx0 = b.x - b.widthNorm / 2;
  const bx1 = b.x + b.widthNorm / 2;
  const by0 = b.y - b.heightNorm / 2;
  const by1 = b.y + b.heightNorm / 2;

  const ix0 = Math.max(ax0, bx0);
  const iy0 = Math.max(ay0, by0);
  const ix1 = Math.min(ax1, bx1);
  const iy1 = Math.min(ay1, by1);
  const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
  const union = a.widthNorm * a.heightNorm + b.widthNorm * b.heightNorm - inter;
  return union > 0 ? inter / union : 0;
}

function inferAnimationFromMotion(
  points: TrackedElementMotionPoint[],
  isEntry: boolean
): TrackedElementAnimation {
  if (points.length < 2) {
    const t = points[0]?.timeSec ?? 0;
    return {
      type: "none",
      startTimeSec: t,
      endTimeSec: t,
      durationSec: 0,
      easing: "linear",
      params: {},
    };
  }

  const a = isEntry ? points[0] : points[points.length - 2];
  const b = isEntry ? points[1] : points[points.length - 1];
  const dur = Number(Math.max(0.05, b.timeSec - a.timeSec).toFixed(3));
  const dx = Number((b.x - a.x).toFixed(3));
  const dy = Number((b.y - a.y).toFixed(3));
  const scaleDiff = Number((b.scaleX - a.scaleX).toFixed(3));
  const opDiff = Number((b.opacity - a.opacity).toFixed(2));

  let type: TrackedElementAnimation["type"] = "none";
  let easing: EasingFunctionName = "ease-out-cubic";
  if (Math.hypot(dx, dy) > 0.04) {
    type = "slide";
  } else if (Math.abs(scaleDiff) > 0.08) {
    type = Math.abs(scaleDiff) > 0.25 ? "pop" : "zoom";
    easing = type === "pop" ? "spring-pop" : "ease-out-cubic";
  } else if (Math.abs(opDiff) > 0.18) {
    type = "fade";
    easing = "ease-in-out-sine";
  }

  return {
    type,
    startTimeSec: a.timeSec,
    endTimeSec: b.timeSec,
    durationSec: dur,
    easing,
    params: {
      dx,
      dy,
      fromScale: a.scaleX,
      toScale: b.scaleX,
      fromOpacity: a.opacity,
      toOpacity: b.opacity,
      fromRotationDeg: a.rotationDeg,
      toRotationDeg: b.rotationDeg,
    },
  };
}

/**
 * Tracks individual elements across all sampled frames with persistent IDs,
 * reconstructs their motion paths, entry/exit animations, and produces
 * frame-by-frame layout reconstructions.
 */
export function trackElementsAcrossFrames(params: {
  frames: ImageData[];
  timestamps: number[];
  durationSec: number;
  precisionMode?: "source-frame" | "estimated";
  sceneBoundaryTimesSec?: number[];
}): {
  trackedElements: TrackedElement[];
  frameLayouts: FrameLayoutReconstruction[];
} {
  const {
    frames,
    timestamps,
    durationSec,
    precisionMode = "estimated",
    sceneBoundaryTimesSec = [],
  } = params;
  if (frames.length === 0) {
    return { trackedElements: [], frameLayouts: [] };
  }

  interface ActiveTrack {
    elementId: string;
    kind: FrameElementDetection["kind"];
    isReplaceableMedia: boolean;
    lastSeenTime: number;
    lastDet: FrameElementDetection;
    baseW: number;
    baseH: number;
    layerOrderSum: number;
    obsCount: number;
    confSum: number;
    dominantColor: string;
    motionPath: TrackedElementMotionPoint[];
  }

  const activeTracks: ActiveTrack[] = [];
  const completedTracks: ActiveTrack[] = [];
  const snapshots: Array<{
    timestampSec: number;
    backgroundColor: string;
    assignments: Array<{ track: ActiveTrack; det: FrameElementDetection }>;
  }> = [];

  let nextId = 1;

  for (let f = 0; f < frames.length; f++) {
    const t = Number((timestamps[f] ?? 0).toFixed(3));
    const prevFrame = f > 0 ? frames[f - 1] : undefined;
    const snap = extractFrameElements(frames[f], t, prevFrame);

    // Detect scene cut (either from boundary list or frame-diff) so previous-scene decorative shapes/UI do not bleed
    const prevT = f > 0 ? Number((timestamps[f - 1] ?? 0).toFixed(3)) : -1;
    let isSceneCut = sceneBoundaryTimesSec.some((bt) => bt > prevT && bt <= t + 0.02);
    if (!isSceneCut && prevFrame && prevFrame.data.length === frames[f].data.length) {
      let diffSum = 0;
      const d1 = prevFrame.data;
      const d2 = frames[f].data;
      const step = 16;
      let cnt = 0;
      for (let p = 0; p < d1.length; p += step) {
        diffSum += (Math.abs(d1[p] - d2[p]) + Math.abs(d1[p + 1] - d2[p + 1]) + Math.abs(d1[p + 2] - d2[p + 2])) / 3;
        cnt++;
      }
      if (diffSum / Math.max(1, cnt) > 16) {
        isSceneCut = true;
      }
    }

    // Close tracks that have been missing for > 0.38s (or non-media tracks on scene cuts)
    for (let i = activeTracks.length - 1; i >= 0; i--) {
      const tr = activeTracks[i];
      if (t - tr.lastSeenTime > 0.38 || (isSceneCut && tr.kind !== "media")) {
        completedTracks.push(tr);
        activeTracks.splice(i, 1);
      }
    }

    const usedTrackIndices = new Set<number>();
    const frameAssignments: Array<{ track: ActiveTrack; det: FrameElementDetection }> = [];

    for (const det of snap.elements) {
      let bestIdx = -1;
      let bestScore = 0;

      for (let ti = 0; ti < activeTracks.length; ti++) {
        if (usedTrackIndices.has(ti)) continue;
        const tr = activeTracks[ti];
        const iou = boxIoU(tr.lastDet, det);
        const dist = Math.hypot(tr.lastDet.x - det.x, tr.lastDet.y - det.y);
        const kindMatch = tr.kind === det.kind ? 0.15 : 0;
        const score = iou + Math.max(0, 0.35 - dist) + kindMatch;
        if ((iou >= 0.18 || dist <= 0.14) && score > bestScore) {
          bestScore = score;
          bestIdx = ti;
        }
      }

      if (bestIdx >= 0) {
        usedTrackIndices.add(bestIdx);
        const tr = activeTracks[bestIdx];
        const localMotion = prevFrame
          ? trackElementMotion(prevFrame, frames[f], det, t)
          : null;
        const scaleX = Number(Math.max(0.4, Math.min(2.2, det.widthNorm / Math.max(0.03, tr.baseW))).toFixed(3));
        const scaleY = Number(Math.max(0.4, Math.min(2.2, det.heightNorm / Math.max(0.03, tr.baseH))).toFixed(3));

        tr.lastSeenTime = t;
        tr.lastDet = det;
        tr.layerOrderSum += det.layerOrder;
        tr.obsCount += 1;
        tr.confSum += det.confidence;
        tr.motionPath.push({
          timeSec: t,
          x: det.x,
          y: det.y,
          widthNorm: det.widthNorm,
          heightNorm: det.heightNorm,
          scaleX,
          scaleY,
          rotationDeg: 0,
          opacity: localMotion ? localMotion.opacityEst : det.opacity,
          easing: "linear",
        });
        frameAssignments.push({ track: tr, det });
      } else {
        const newTrack: ActiveTrack = {
          elementId: `el-${nextId++}`,
          kind: det.kind,
          isReplaceableMedia: det.isReplaceableMedia,
          lastSeenTime: t,
          lastDet: det,
          baseW: det.widthNorm,
          baseH: det.heightNorm,
          layerOrderSum: det.layerOrder,
          obsCount: 1,
          confSum: det.confidence,
          dominantColor: det.dominantColor,
          motionPath: [
            {
              timeSec: t,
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
        };
        activeTracks.push(newTrack);
        usedTrackIndices.add(activeTracks.length - 1);
        frameAssignments.push({ track: newTrack, det });
      }
    }

    snapshots.push({
      timestampSec: t,
      backgroundColor: snap.backgroundColor,
      assignments: frameAssignments,
    });
  }

  completedTracks.push(...activeTracks);

  // Filter out 1-frame transient noise unless video is very short
  const minObs = frames.length >= 8 ? 2 : 1;
  const validTracks = completedTracks.filter((tr) => tr.obsCount >= minObs);
  const validIds = new Set(validTracks.map((tr) => tr.elementId));

  let mediaSlotIdx = 0;
  const trackedElements: TrackedElement[] = validTracks.map((tr) => {
    const start = tr.motionPath[0].timeSec;
    const rawEnd = tr.motionPath[tr.motionPath.length - 1].timeSec;
    const end = Number(
      Math.min(durationSec, Math.max(start + 0.1, rawEnd)).toFixed(3)
    );
    const dur = Number((end - start).toFixed(3));
    const avgConf = Number((tr.confSum / Math.max(1, tr.obsCount)).toFixed(2));
    const firstPt = tr.motionPath[0];
    const supported = tr.kind !== "object" || avgConf >= 0.65;

    return {
      elementId: tr.elementId,
      kind: tr.kind,
      isReplaceableMedia: tr.isReplaceableMedia,
      slotIndex: tr.isReplaceableMedia ? mediaSlotIdx++ : undefined,
      startTimeSec: start,
      endTimeSec: end,
      durationSec: dur,
      x: firstPt.x,
      y: firstPt.y,
      widthNorm: firstPt.widthNorm,
      heightNorm: firstPt.heightNorm,
      layerOrder: Math.round(tr.layerOrderSum / Math.max(1, tr.obsCount)),
      opacity: firstPt.opacity,
      scale: 1,
      rotationDeg: 0,
      motionPath: tr.motionPath,
      entryAnimation: inferAnimationFromMotion(tr.motionPath, true),
      exitAnimation: inferAnimationFromMotion(tr.motionPath, false),
      dominantColor: tr.dominantColor,
      maskType: tr.kind === "media" && firstPt.widthNorm < 0.95 ? "rounded" : "none",
      confidence: avgConf,
      supported,
      unsupportedReason: supported
        ? undefined
        : "Low-confidence non-standard animated object approximated as a shape/overlay",
    };
  });

  const frameLayouts: FrameLayoutReconstruction[] = snapshots.map((snap) => ({
    timestampSec: snap.timestampSec,
    precision: precisionMode,
    background: {
      color: snap.backgroundColor,
      isGradient: false,
    },
    visibleElements: snap.assignments
      .filter((a) => validIds.has(a.track.elementId))
      .map((a) => ({
        elementId: a.track.elementId,
        kind: a.det.kind,
        x: a.det.x,
        y: a.det.y,
        widthNorm: a.det.widthNorm,
        heightNorm: a.det.heightNorm,
        layerOrder: a.det.layerOrder,
        opacity: a.det.opacity,
        scale: 1,
        rotationDeg: 0,
        clipped: a.det.widthNorm < 0.95 || a.det.heightNorm < 0.95,
        maskType: a.det.kind === "media" && a.det.widthNorm < 0.95 ? "rounded" : "none",
      })),
  }));

  return { trackedElements, frameLayouts };
}
