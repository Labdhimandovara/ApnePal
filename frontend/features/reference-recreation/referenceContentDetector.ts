import type {
  ContentBox,
  ContentRegionDetection,
} from "@/types/referenceBlueprint";
import type { AspectRatio } from "@/types/timeline";

function inferAspectFromDims(w: number, h: number): AspectRatio {
  if (h <= 0) return "9:16";
  const r = w / h;
  if (r > 1.2) return "16:9";
  if (Math.abs(r - 1) <= 0.18) return "1:1";
  return "9:16";
}

/**
 * Automatically detects screen-recorded social media UI, phone status bars,
 * black letterboxing, and right-edge action icons, isolating the actual
 * creative content bounding box.
 */
export function detectReferenceContentRegion(
  frames: ImageData[],
  sourceWidth: number,
  sourceHeight: number
): ContentRegionDetection {
  const fullBox: ContentBox = {
    xNorm: 0,
    yNorm: 0,
    widthNorm: 1,
    heightNorm: 1,
  };
  const baseAspect = inferAspectFromDims(sourceWidth, sourceHeight);

  if (frames.length < 3) {
    return {
      isScreenRecording: false,
      detectedPlatformHint: "none",
      contentBox: fullBox,
      contentAspectRatio: baseAspect,
      excludedRegions: [],
      confidence: 0.5,
    };
  }

  const w = frames[0].width;
  const h = frames[0].height;
  const rowDiff = new Float64Array(h);
  const rowMaxDiff = new Float64Array(h);
  const rowLum = new Float64Array(h);

  for (let y = 0; y < h; y++) {
    let lumSum = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      lumSum +=
        0.299 * frames[0].data[idx] +
        0.587 * frames[0].data[idx + 1] +
        0.114 * frames[0].data[idx + 2];
    }
    rowLum[y] = lumSum / w;
  }

  for (let f = 1; f < frames.length; f++) {
    const prev = frames[f - 1].data;
    const curr = frames[f].data;
    for (let y = 0; y < h; y++) {
      let d = 0;
      // Exclude far-right 14% when checking vertical motion so social icons don't skew rows
      const xLimit = sourceWidth / Math.max(1, sourceHeight) < 0.75 ? Math.floor(w * 0.86) : w;
      for (let x = 0; x < xLimit; x++) {
        const idx = (y * w + x) * 4;
        d +=
          Math.abs(curr[idx] - prev[idx]) +
          Math.abs(curr[idx + 1] - prev[idx + 1]) +
          Math.abs(curr[idx + 2] - prev[idx + 2]);
      }
      const meanD = d / Math.max(1, xLimit * 3);
      rowDiff[y] += meanD;
      if (meanD > rowMaxDiff[y]) rowMaxDiff[y] = meanD;
    }
  }

  const transitions = Math.max(1, frames.length - 1);
  let maxMeanDiff = 0;
  for (let y = 0; y < h; y++) {
    rowDiff[y] /= transitions;
    if (rowDiff[y] > maxMeanDiff) maxMeanDiff = rowDiff[y];
  }

  // If almost nothing changes across the entire video, return full frame
  if (maxMeanDiff < 1.0) {
    return {
      isScreenRecording: false,
      detectedPlatformHint: "none",
      contentBox: fullBox,
      contentAspectRatio: baseAspect,
      excludedRegions: [],
      confidence: 0.5,
    };
  }

  const activeThreshold = Math.max(1.15, maxMeanDiff * 0.08);
  // Ignore top 5% status bar and bottom 7% home indicator if portrait
  const isPortrait = sourceWidth / Math.max(1, sourceHeight) < 0.75;
  const searchYMin = isPortrait ? Math.floor(h * 0.05) : 0;
  const searchYMax = isPortrait ? Math.ceil(h * 0.93) : h - 1;

  // Find the largest contiguous active row band (allowing tiny 2-row gaps)
  let bestStart = -1;
  let bestEnd = -1;
  let curStart = -1;
  let gap = 0;

  for (let y = searchYMin; y <= searchYMax; y++) {
    const active = rowDiff[y] >= activeThreshold || rowMaxDiff[y] >= activeThreshold * 3.5;
    if (active) {
      if (curStart < 0) curStart = y;
      gap = 0;
      if (bestStart < 0 || y - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = y;
      }
    } else if (curStart >= 0) {
      gap++;
      if (gap > 3) {
        curStart = -1;
      }
    }
  }

  if (bestStart < 0 || bestEnd <= bestStart) {
    return {
      isScreenRecording: false,
      detectedPlatformHint: "none",
      contentBox: fullBox,
      contentAspectRatio: baseAspect,
      excludedRegions: [],
      confidence: 0.55,
    };
  }

  // Also measure horizontal column activity within the active row band to detect pillarboxes (e.g. 9:16 inside 16:9)
  const colDiff = new Float64Array(w);
  const colMaxDiff = new Float64Array(w);
  const activeRowsCount = Math.max(1, bestEnd - bestStart + 1);
  for (let f = 1; f < frames.length; f++) {
    const prev = frames[f - 1].data;
    const curr = frames[f].data;
    for (let x = 0; x < w; x++) {
      let d = 0;
      for (let y = bestStart; y <= bestEnd; y++) {
        const idx = (y * w + x) * 4;
        d +=
          Math.abs(curr[idx] - prev[idx]) +
          Math.abs(curr[idx + 1] - prev[idx + 1]) +
          Math.abs(curr[idx + 2] - prev[idx + 2]);
      }
      const meanD = d / (activeRowsCount * 3);
      colDiff[x] += meanD;
      if (meanD > colMaxDiff[x]) colMaxDiff[x] = meanD;
    }
  }
  let maxColMeanDiff = 0;
  for (let x = 0; x < w; x++) {
    colDiff[x] /= transitions;
    if (colDiff[x] > maxColMeanDiff) maxColMeanDiff = colDiff[x];
  }

  let bestXStart = 0;
  let bestXEnd = w - 1;
  if (maxColMeanDiff >= 1.0) {
    const colThresh = Math.max(1.15, maxColMeanDiff * 0.08);
    let cStart = -1;
    let cEnd = -1;
    let curX = -1;
    let xGap = 0;
    for (let x = 0; x < w; x++) {
      const active = colDiff[x] >= colThresh || colMaxDiff[x] >= colThresh * 3.5;
      if (active) {
        if (curX < 0) curX = x;
        xGap = 0;
        if (cStart < 0 || x - curX > cEnd - cStart) {
          cStart = curX;
          cEnd = x;
        }
      } else if (curX >= 0) {
        xGap++;
        if (xGap > 3) curX = -1;
      }
    }
    if (cStart >= 0 && cEnd > cStart) {
      bestXStart = cStart;
      bestXEnd = cEnd;
    }
  }

  const activeHeightNorm = (bestEnd - bestStart + 1) / h;
  const activeWidthNorm = (bestXEnd - bestXStart + 1) / w;
  const xNorm = Number((bestXStart / w).toFixed(3));
  const yNorm = Number((bestStart / h).toFixed(3));
  const widthNorm = Number(activeWidthNorm.toFixed(3));
  const heightNorm = Number(activeHeightNorm.toFixed(3));

  // Verify that excluded top/bottom margins actually contain stationary UI chrome / status bar
  // rather than pure dark negative space OR active full-frame video content.
  let topMarginMaxLum = 0;
  let topMarginMinLum = 255;
  let topDiffSum = 0;
  for (let y = 0; y < bestStart; y++) {
    if (rowLum[y] > topMarginMaxLum) topMarginMaxLum = rowLum[y];
    if (rowLum[y] < topMarginMinLum) topMarginMinLum = rowLum[y];
    topDiffSum += rowDiff[y];
  }
  const topMeanDiff = bestStart > 0 ? topDiffSum / bestStart : 0;
  let botMarginMaxLum = 0;
  let botMarginMinLum = 255;
  let botDiffSum = 0;
  for (let y = bestEnd + 1; y < h; y++) {
    if (rowLum[y] > botMarginMaxLum) botMarginMaxLum = rowLum[y];
    if (rowLum[y] < botMarginMinLum) botMarginMinLum = rowLum[y];
    botDiffSum += rowDiff[y];
  }
  const botRows = h - 1 - bestEnd;
  const botMeanDiff = botRows > 0 ? botDiffSum / botRows : 0;
  const maxMarginLum = Math.max(topMarginMaxLum, botMarginMaxLum);
  const minMarginLum = Math.min(topMarginMinLum, botMarginMinLum);
  const hasStaticChromeInMargins = maxMarginLum > 26 || maxMarginLum - minMarginLum > 14;
  const bothMarginsHaveChrome =
    bestStart > 0 &&
    bestEnd < h - 1 &&
    topMeanDiff < maxMeanDiff * 0.25 &&
    botMeanDiff < maxMeanDiff * 0.25 &&
    (topMarginMaxLum > 26 || topMarginMaxLum - topMarginMinLum > 14) &&
    (botMarginMaxLum > 26 || botMarginMaxLum - botMarginMinLum > 14);

  // Detect stationary UI / letterbox / pillarbox outside active band
  const isExtraTallPhoneScreen = sourceWidth / Math.max(1, sourceHeight) < 0.54;
  const hasTopStatusBar = yNorm >= 0.045;
  const hasTopLetterboxOrStatus = yNorm > 0.12;
  const hasBottomLetterboxOrUI = yNorm + heightNorm < (isExtraTallPhoneScreen ? 0.93 : 0.88);
  const hasPillarbox = activeWidthNorm < 0.78 && (xNorm > 0.08 || xNorm + widthNorm < 0.92);
  const hasStaticBlackLetterbox =
    bestStart > 0 &&
    bestEnd < h - 1 &&
    topMeanDiff < maxMeanDiff * 0.12 &&
    botMeanDiff < maxMeanDiff * 0.12 &&
    topMarginMaxLum < 12 &&
    botMarginMaxLum < 12 &&
    yNorm > 0.08 &&
    yNorm + heightNorm < 0.90 &&
    activeHeightNorm <= 0.72 &&
    activeWidthNorm >= 0.90;
  const isPortraitScreenRec =
    isPortrait &&
    (hasStaticChromeInMargins || hasStaticBlackLetterbox || isExtraTallPhoneScreen) &&
    (activeHeightNorm < 0.72 ||
      (hasTopLetterboxOrStatus && hasBottomLetterboxOrUI) ||
      (hasTopStatusBar && hasBottomLetterboxOrUI && bothMarginsHaveChrome) ||
      (isExtraTallPhoneScreen && (hasTopStatusBar || hasBottomLetterboxOrUI)));
  const isLetterboxedOrScreenRec = isPortraitScreenRec || hasPillarbox || hasStaticBlackLetterbox;

  if (!isLetterboxedOrScreenRec) {
    return {
      isScreenRecording: false,
      detectedPlatformHint: "none",
      contentBox: fullBox,
      contentAspectRatio: baseAspect,
      excludedRegions: [],
      confidence: 0.75,
    };
  }

  const excludedRegions: string[] = [];
  if (yNorm > 0.06) excludedRegions.push("Phone status bar & top header");
  if (hasTopLetterboxOrStatus || hasBottomLetterboxOrUI) {
    excludedRegions.push("Black letterboxing");
  }
  if (hasPillarbox) {
    excludedRegions.push("Side pillarbox / UI margins");
  }
  if (yNorm + heightNorm < 0.88) {
    excludedRegions.push("Caption & comment bar");
  }
  if (isPortraitScreenRec) {
    excludedRegions.push("Social media overlay icons");
  }

  const adjustedYNorm =
    isPortraitScreenRec && yNorm > 0.05 && yNorm < 0.14 ? 0.065 : yNorm;
  const adjustedHeightNorm = Number(
    Math.min(1 - adjustedYNorm, heightNorm + (yNorm - adjustedYNorm)).toFixed(3)
  );
  const contentBox: ContentBox = {
    xNorm: isPortraitScreenRec && xNorm <= 0.04 ? 0 : xNorm,
    yNorm: isPortraitScreenRec ? adjustedYNorm : hasTopLetterboxOrStatus || hasBottomLetterboxOrUI ? yNorm : 0,
    widthNorm: isPortraitScreenRec
      ? (widthNorm < 0.92 ? widthNorm : 0.94)
      : widthNorm,
    heightNorm: isPortraitScreenRec || hasTopLetterboxOrStatus || hasBottomLetterboxOrUI ? adjustedHeightNorm : 1,
  };

  const pixelW = contentBox.widthNorm * sourceWidth;
  const pixelH = contentBox.heightNorm * sourceHeight;
  const contentAspectRatio = inferAspectFromDims(pixelW, pixelH);

  return {
    isScreenRecording: true,
    detectedPlatformHint:
      isPortraitScreenRec && yNorm > 0.2 && yNorm + heightNorm < 0.72
        ? "instagram-reels"
        : "phone-screen",
    contentBox,
    contentAspectRatio,
    excludedRegions,
    confidence: 0.9,
  };
}

/**
 * Crops an ImageData buffer to a normalized ContentBox without DOM dependencies.
 */
export function cropImageDataToRegion(
  frame: ImageData,
  box: ContentBox
): ImageData {
  if (
    box.xNorm <= 0.005 &&
    box.yNorm <= 0.005 &&
    box.widthNorm >= 0.99 &&
    box.heightNorm >= 0.99
  ) {
    return frame;
  }

  const sx = Math.max(0, Math.min(frame.width - 2, Math.round(box.xNorm * frame.width)));
  const sy = Math.max(0, Math.min(frame.height - 2, Math.round(box.yNorm * frame.height)));
  const cw = Math.max(16, Math.min(frame.width - sx, Math.round(box.widthNorm * frame.width)));
  const ch = Math.max(16, Math.min(frame.height - sy, Math.round(box.heightNorm * frame.height)));

  const outData = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const srcRowStart = ((sy + y) * frame.width + sx) * 4;
    const dstRowStart = y * cw * 4;
    outData.set(
      frame.data.subarray(srcRowStart, srcRowStart + cw * 4),
      dstRowStart
    );
  }

  return typeof ImageData !== "undefined"
    ? new ImageData(outData, cw, ch)
    : ({ width: cw, height: ch, data: outData } as unknown as ImageData);
}
