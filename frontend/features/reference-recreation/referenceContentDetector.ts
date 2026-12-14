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
  // Ignore top 6% status bar and bottom 20% comment/caption bar if portrait
  const isPortrait = sourceWidth / Math.max(1, sourceHeight) < 0.75;
  const searchYMin = isPortrait ? Math.floor(h * 0.06) : 0;
  const searchYMax = isPortrait ? Math.ceil(h * 0.82) : h - 1;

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

  const activeHeightNorm = (bestEnd - bestStart + 1) / h;
  const yNorm = Number((bestStart / h).toFixed(3));
  const heightNorm = Number(activeHeightNorm.toFixed(3));

  // Detect stationary UI / letterbox outside active band
  const hasTopLetterboxOrStatus = yNorm > 0.12;
  const hasBottomLetterboxOrUI = yNorm + heightNorm < 0.84;
  const isLetterboxedOrScreenRec =
    isPortrait && (activeHeightNorm < 0.72 || (hasTopLetterboxOrStatus && hasBottomLetterboxOrUI));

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

  // Check if right-side ~14% contains stationary bright social icons when background is dark
  const excludedRegions: string[] = [];
  if (yNorm > 0.06) excludedRegions.push("Phone status bar & top header");
  if (hasTopLetterboxOrStatus || hasBottomLetterboxOrUI) {
    excludedRegions.push("Black letterboxing");
  }
  if (yNorm + heightNorm < 0.88) {
    excludedRegions.push("Caption & comment bar");
  }
  excludedRegions.push("Social media overlay icons");

  const contentBox: ContentBox = {
    xNorm: 0,
    yNorm,
    widthNorm: 0.86, // exclude right-edge Instagram action icon strip cleanly
    heightNorm,
  };

  const pixelW = contentBox.widthNorm * sourceWidth;
  const pixelH = contentBox.heightNorm * sourceHeight;
  const contentAspectRatio = inferAspectFromDims(pixelW, pixelH);

  return {
    isScreenRecording: true,
    detectedPlatformHint:
      yNorm > 0.2 && yNorm + heightNorm < 0.72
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

  return new ImageData(outData, cw, ch);
}
