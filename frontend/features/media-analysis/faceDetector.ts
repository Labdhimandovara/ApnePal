import { computeIntelligentPhotoFit } from "@/features/media-analysis/photoFittingEngine";
import type { CropRegion, FaceBoundingBox } from "@/types/mediaAnalysis";

interface BrowserFaceDetectorResult {
  boundingBox: { x: number; y: number; width: number; height: number };
}

interface BrowserFaceDetector {
  detect(
    image: ImageBitmap | HTMLImageElement | HTMLCanvasElement
  ): Promise<BrowserFaceDetectorResult[]>;
}

declare global {
  interface Window {
    FaceDetector?: new (options?: {
      fastMode?: boolean;
      maxDetectedFaces?: number;
    }) => BrowserFaceDetector;
  }
}

/**
 * Detects face bounding boxes locally on-device.
 * Uses the browser's native Shape Detection API when available, and falls back
 * to a fast skin-chroma & upper-center saliency estimator on ImageData so it
 * works offline and across all browsers without external uploads.
 */
export async function detectFacesLocally(
  source: HTMLCanvasElement | HTMLImageElement,
  width: number,
  height: number,
  imageData?: ImageData
): Promise<{ faces: FaceBoundingBox[]; confidence: number }> {
  if (
    typeof window !== "undefined" &&
    typeof window.FaceDetector === "function"
  ) {
    try {
      const detector = new window.FaceDetector({
        fastMode: true,
        maxDetectedFaces: 12,
      });
      const detected = await detector.detect(source);
      if (Array.isArray(detected) && detected.length > 0 && width > 0 && height > 0) {
        const faces: FaceBoundingBox[] = detected.map((d) => ({
          x: Math.max(0, Math.min(1, d.boundingBox.x / width)),
          y: Math.max(0, Math.min(1, d.boundingBox.y / height)),
          width: Math.max(0.04, Math.min(1, d.boundingBox.width / width)),
          height: Math.max(0.04, Math.min(1, d.boundingBox.height / height)),
          confidence: 0.9,
        }));
        return { faces, confidence: 0.9 };
      }
    } catch {
      // Fall through to local saliency estimator
    }
  }

  if (imageData) {
    return estimateSubjectFromImageData(imageData);
  }

  return { faces: [], confidence: 0.4 };
}

/**
 * Lightweight deterministic multi-region face/subject estimator.
 * Combines edge/contrast saliency with skin-chroma cues on a 24x24 grid and
 * clusters connected components so multiple separated people (e.g. 2 people
 * standing apart or a family group) are detected as distinct regions.
 * Never infers identity or biometrics—runs 100% locally on-device.
 */
export function estimateSubjectFromImageData(imageData: ImageData): {
  faces: FaceBoundingBox[];
  confidence: number;
} {
  const { data, width, height } = imageData;
  if (width < 8 || height < 8) {
    return { faces: [], confidence: 0.2 };
  }

  const COLS = 24;
  const ROWS = 24;
  const cellW = width / COLS;
  const cellH = height / ROWS;
  const active: boolean[][] = Array.from({ length: ROWS }, () =>
    Array(COLS).fill(false)
  );
  let activeCellCount = 0;

  // Only scan upper 82% of frame for faces/heads
  const maxRow = Math.floor(ROWS * 0.84);
  const cellEdges: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  const cellWarm: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(0));

  for (let gy = 0; gy < maxRow; gy++) {
    for (let gx = 0; gx < COLS; gx++) {
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.min(width - 1, Math.ceil((gx + 1) * cellW));
      const y0 = Math.floor(gy * cellH);
      const y1 = Math.min(height - 1, Math.ceil((gy + 1) * cellH));

      let warmHits = 0;
      let edgeSum = 0;
      let samples = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const rightIdx = (y * width + Math.min(width - 1, x + 2)) * 4;
          const rLum = 0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2];
          edgeSum += Math.abs(lum - rLum);

          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          if (
            r > 45 &&
            g > 30 &&
            b > 20 &&
            r >= g &&
            cb >= 77 &&
            cb <= 127 &&
            cr >= 133 &&
            cr <= 173
          ) {
            warmHits++;
          }
          samples++;
        }
      }

      const warmRatio = samples > 0 ? warmHits / samples : 0;
      const meanEdge = samples > 0 ? edgeSum / samples : 0;
      cellWarm[gy][gx] = warmRatio;
      cellEdges[gy][gx] = meanEdge;
      if (warmRatio >= 0.22 && meanEdge >= 3.5) {
        active[gy][gx] = true;
        activeCellCount++;
      }
    }
  }

  // If warm walls/clothing pushed activeCellCount > 65%, raise edge threshold to isolate faces
  if (activeCellCount > COLS * maxRow * 0.65) {
    activeCellCount = 0;
    for (let gy = 0; gy < maxRow; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        const isSharpFace = cellWarm[gy][gx] >= 0.25 && cellEdges[gy][gx] >= 9.0;
        active[gy][gx] = isSharpFace;
        if (isSharpFace) activeCellCount++;
      }
    }
  }

  if (activeCellCount < 2 || activeCellCount > COLS * maxRow * 0.65) {
    return { faces: [], confidence: 0.35 };
  }

  // Cluster connected cells into distinct face/subject bounding boxes
  const visited: boolean[][] = Array.from({ length: ROWS }, () =>
    Array(COLS).fill(false)
  );
  const faces: FaceBoundingBox[] = [];

  for (let sy = 0; sy < maxRow; sy++) {
    for (let sx = 0; sx < COLS; sx++) {
      if (!active[sy][sx] || visited[sy][sx]) continue;
      const queue: Array<[number, number]> = [[sx, sy]];
      visited[sy][sx] = true;
      let minX = sx;
      let maxX = sx;
      let minY = sy;
      let maxY = sy;
      let compSize = 0;

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        compSize++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (
              nx >= 0 &&
              nx < COLS &&
              ny >= 0 &&
              ny < maxRow &&
              !visited[ny][nx] &&
              active[ny][nx]
            ) {
              visited[ny][nx] = true;
              queue.push([nx, ny]);
            }
          }
        }
      }

      if (compSize >= 2) {
        const x = minX / COLS;
        const y = minY / ROWS;
        const w = Math.max(0.08, Math.min(0.85, (maxX - minX + 1) / COLS));
        const h = Math.max(0.08, Math.min(0.8, (maxY - minY + 1) / ROWS));
        faces.push({
          x: Number(x.toFixed(3)),
          y: Number(y.toFixed(3)),
          width: Number(w.toFixed(3)),
          height: Number(h.toFixed(3)),
          confidence: 0.68,
        });
      }
    }
  }

  return {
    faces: faces.slice(0, 12),
    confidence: faces.length > 0 ? 0.68 : 0.35,
  };
}

/**
 * Computes a face-aware CropRegion for a target aspect ratio using the centralized
 * Intelligent Photo-Fitting Engine.
 */
export function computeSmartCrop(
  imageWidth: number,
  imageHeight: number,
  targetAspectRatio: number,
  faces: FaceBoundingBox[]
): CropRegion {
  return computeIntelligentPhotoFit({
    imageWidth,
    imageHeight,
    canvasAspectRatio: targetAspectRatio,
    faces,
  }).cropRegion;
}
