import type { EasingFunctionName } from "@/types/timeline";

export interface MotionVectorEstimate {
  timestampSec: number;
  tx: number; // normalized -1..1 horizontal shift
  ty: number; // normalized -1..1 vertical shift
  scaleDelta: number; // >0 zoom in, <0 zoom out
  rotationDegDelta: number;
  velocity: number; // magnitude 0..1
  centerVsBorderDivergence: number;
  confidence: number; // 0..1
}

export interface SegmentTrajectorySummary {
  totalTx: number;
  totalTy: number;
  netScale: number;
  totalRotationDeg: number;
  easing: EasingFunctionName;
  hasIndependentForegroundMotion: boolean;
  vectors: MotionVectorEstimate[];
}

/**
 * Block-matching optical flow estimator on medium-res (e.g. 160-360px) frames.
 * Uses a 4x4 grid with bounded SAD search to estimate translation, zoom
 * divergence, rotation curl, and foreground-vs-background separation.
 */
export function trackBlockMotion(
  prev: ImageData,
  curr: ImageData,
  timestampSec: number
): MotionVectorEstimate {
  const { width, height, data: d1 } = prev;
  const d2 = curr.data;
  if (width < 24 || height < 24 || d1.length !== d2.length) {
    return {
      timestampSec,
      tx: 0,
      ty: 0,
      scaleDelta: 0,
      rotationDegDelta: 0,
      velocity: 0,
      centerVsBorderDivergence: 0,
      confidence: 0.2,
    };
  }

  const gridCols = 4;
  const gridRows = 4;
  const searchRadius = Math.max(3, Math.min(8, Math.floor(width * 0.04)));
  const blockW = Math.floor((width - searchRadius * 2) / gridCols);
  const blockH = Math.floor((height - searchRadius * 2) / gridRows);

  const vxs: number[] = [];
  const vys: number[] = [];
  const centerVxs: number[] = [];
  const borderVxs: number[] = [];
  let radialSum = 0;
  let radialCount = 0;
  let curlSum = 0;

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const bx = searchRadius + gx * blockW;
      const by = searchRadius + gy * blockH;

      // Skip low-texture flat blocks
      let varSum = 0;
      const baseIdx = (by * width + bx) * 4;
      const baseLum = d1[baseIdx];
      for (let py = 0; py < blockH; py += 2) {
        for (let px = 0; px < blockW; px += 2) {
          const i = ((by + py) * width + (bx + px)) * 4;
          varSum += Math.abs(d1[i] - baseLum);
        }
      }
      if (varSum / Math.max(1, (blockW * blockH) / 4) < 4) {
        continue;
      }

      let bestDx = 0;
      let bestDy = 0;
      let bestSad = Infinity;

      for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
        for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
          let sad = 0;
          for (let py = 0; py < blockH; py += 3) {
            for (let px = 0; px < blockW; px += 3) {
              const i1 = ((by + py) * width + (bx + px)) * 4;
              const i2 = ((by + py + dy) * width + (bx + px + dx)) * 4;
              sad +=
                Math.abs(d1[i1] - d2[i2]) +
                Math.abs(d1[i1 + 1] - d2[i2 + 1]) +
                Math.abs(d1[i1 + 2] - d2[i2 + 2]);
            }
          }
          if (sad < bestSad) {
            bestSad = sad;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }

      const nvx = bestDx / width;
      const nvy = bestDy / height;
      vxs.push(nvx);
      vys.push(nvy);

      const isCenter = gx >= 1 && gx <= 2 && gy >= 1 && gy <= 2;
      if (isCenter) centerVxs.push(nvx);
      else borderVxs.push(nvx);

      const rx = (gx + 0.5) / gridCols - 0.5;
      const ry = (gy + 0.5) / gridRows - 0.5;
      radialSum += rx * nvx + ry * nvy;
      curlSum += rx * nvy - ry * nvx;
      radialCount += 1;
    }
  }

  if (vxs.length === 0) {
    return {
      timestampSec,
      tx: 0,
      ty: 0,
      scaleDelta: 0,
      rotationDegDelta: 0,
      velocity: 0,
      centerVsBorderDivergence: 0,
      confidence: 0.25,
    };
  }

  const sortedX = [...vxs].sort((a, b) => a - b);
  const sortedY = [...vys].sort((a, b) => a - b);
  const tx = sortedX[Math.floor(sortedX.length / 2)];
  const ty = sortedY[Math.floor(sortedY.length / 2)];

  const scaleDelta = radialCount > 0 ? (radialSum / radialCount) * 4 : 0;
  const rotationDegDelta =
    radialCount > 0 ? ((curlSum / radialCount) * 180) / Math.PI : 0;
  const velocity = Math.min(1, Math.hypot(tx, ty) * 6);

  const meanCenter =
    centerVxs.length > 0
      ? centerVxs.reduce((a, b) => a + b, 0) / centerVxs.length
      : 0;
  const meanBorder =
    borderVxs.length > 0
      ? borderVxs.reduce((a, b) => a + b, 0) / borderVxs.length
      : 0;

  return {
    timestampSec,
    tx: Number(tx.toFixed(4)),
    ty: Number(ty.toFixed(4)),
    scaleDelta: Number(scaleDelta.toFixed(4)),
    rotationDegDelta: Number(rotationDegDelta.toFixed(2)),
    velocity: Number(velocity.toFixed(3)),
    centerVsBorderDivergence: Number(
      Math.abs(meanCenter - meanBorder).toFixed(4)
    ),
    confidence: Number(Math.min(0.92, 0.35 + vxs.length * 0.04).toFixed(2)),
  };
}

/**
 * Summarizes a segment's motion vectors and infers temporal easing from
 * observed velocity progression (fast-start -> ease-out, symmetric -> ease-in-out).
 */
export function summarizeSegmentTrajectory(
  vectors: MotionVectorEstimate[]
): SegmentTrajectorySummary {
  if (vectors.length === 0) {
    return {
      totalTx: 0,
      totalTy: 0,
      netScale: 1,
      totalRotationDeg: 0,
      easing: "ease-in-out-sine",
      hasIndependentForegroundMotion: false,
      vectors: [],
    };
  }

  const totalTx = vectors.reduce((a, v) => a + v.tx, 0);
  const totalTy = vectors.reduce((a, v) => a + v.ty, 0);
  const netScale = Math.max(
    0.75,
    Math.min(1.45, 1 + vectors.reduce((a, v) => a + v.scaleDelta, 0))
  );
  const totalRotationDeg = Math.max(
    -20,
    Math.min(20, vectors.reduce((a, v) => a + v.rotationDegDelta, 0))
  );

  const maxDiv = Math.max(...vectors.map((v) => v.centerVsBorderDivergence));
  const firstHalfVel =
    vectors
      .slice(0, Math.max(1, Math.floor(vectors.length / 2)))
      .reduce((a, v) => a + v.velocity, 0) /
    Math.max(1, Math.floor(vectors.length / 2));
  const secondHalfVel =
    vectors
      .slice(Math.floor(vectors.length / 2))
      .reduce((a, v) => a + v.velocity, 0) /
    Math.max(1, vectors.length - Math.floor(vectors.length / 2));

  let easing: EasingFunctionName = "linear";
  if (firstHalfVel > secondHalfVel * 1.4 && firstHalfVel > 0.05) {
    easing = "ease-out-cubic";
  } else if (vectors.length >= 3) {
    easing = "ease-in-out-sine";
  }

  return {
    totalTx: Number(totalTx.toFixed(4)),
    totalTy: Number(totalTy.toFixed(4)),
    netScale: Number(netScale.toFixed(3)),
    totalRotationDeg: Number(totalRotationDeg.toFixed(2)),
    easing,
    hasIndependentForegroundMotion: maxDiv > 0.015,
    vectors,
  };
}

export interface ElementBoxNorm {
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
}

export interface ElementMotionSample {
  timestampSec: number;
  dx: number;
  dy: number;
  scaleDelta: number;
  rotationDegDelta: number;
  opacityEst: number;
  confidence: number;
}

/**
 * Tracks local block motion inside a specific normalized element bounding box
 * between two consecutive frames, avoiding global-frame background washout.
 */
export function trackElementMotion(
  prev: ImageData,
  curr: ImageData,
  box: ElementBoxNorm,
  timestampSec: number
): ElementMotionSample {
  const { width: w, height: h, data: d1 } = prev;
  const d2 = curr.data;
  if (w < 16 || h < 16 || d1.length !== d2.length) {
    return {
      timestampSec,
      dx: 0,
      dy: 0,
      scaleDelta: 0,
      rotationDegDelta: 0,
      opacityEst: 1,
      confidence: 0.2,
    };
  }

  const x0 = Math.max(2, Math.floor((box.x - box.widthNorm / 2) * w));
  const x1 = Math.min(w - 2, Math.ceil((box.x + box.widthNorm / 2) * w));
  const y0 = Math.max(2, Math.floor((box.y - box.heightNorm / 2) * h));
  const y1 = Math.min(h - 2, Math.ceil((box.y + box.heightNorm / 2) * h));
  const bw = x1 - x0;
  const bh = y1 - y0;

  if (bw < 6 || bh < 6) {
    return {
      timestampSec,
      dx: 0,
      dy: 0,
      scaleDelta: 0,
      rotationDegDelta: 0,
      opacityEst: 1,
      confidence: 0.25,
    };
  }

  const searchR = Math.max(2, Math.min(6, Math.floor(Math.min(bw, bh) * 0.15)));
  const stepX = Math.max(1, Math.floor(bw / 10));
  const stepY = Math.max(1, Math.floor(bh / 10));

  let bestDx = 0;
  let bestDy = 0;
  let bestSad = Infinity;
  let lum1Sum = 0;
  let lum2Sum = 0;
  let sampleCnt = 0;

  for (let py = y0 + searchR; py < y1 - searchR; py += stepY) {
    for (let px = x0 + searchR; px < x1 - searchR; px += stepX) {
      const i1 = (py * w + px) * 4;
      lum1Sum += 0.299 * d1[i1] + 0.587 * d1[i1 + 1] + 0.114 * d1[i1 + 2];
      lum2Sum += 0.299 * d2[i1] + 0.587 * d2[i1 + 1] + 0.114 * d2[i1 + 2];
      sampleCnt++;
    }
  }

  for (let dy = -searchR; dy <= searchR; dy++) {
    for (let dx = -searchR; dx <= searchR; dx++) {
      let sad = 0;
      for (let py = y0 + searchR; py < y1 - searchR; py += stepY) {
        for (let px = x0 + searchR; px < x1 - searchR; px += stepX) {
          const i1 = (py * w + px) * 4;
          const i2 = ((py + dy) * w + (px + dx)) * 4;
          sad +=
            Math.abs(d1[i1] - d2[i2]) +
            Math.abs(d1[i1 + 1] - d2[i2 + 1]) +
            Math.abs(d1[i1 + 2] - d2[i2 + 2]);
        }
      }
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  const meanLum1 = sampleCnt > 0 ? lum1Sum / sampleCnt : 128;
  const meanLum2 = sampleCnt > 0 ? lum2Sum / sampleCnt : 128;
  const opacityEst = Number(
    Math.max(0.1, Math.min(1, meanLum2 / Math.max(24, meanLum1))).toFixed(2)
  );

  return {
    timestampSec,
    dx: Number((bestDx / w).toFixed(4)),
    dy: Number((bestDy / h).toFixed(4)),
    scaleDelta: 0,
    rotationDegDelta: 0,
    opacityEst,
    confidence: Number(Math.min(0.92, 0.45 + sampleCnt * 0.01).toFixed(2)),
  };
}
