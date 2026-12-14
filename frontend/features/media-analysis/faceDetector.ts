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
 * Lightweight deterministic skin-chroma & upper-frame saliency estimator.
 * Never infers identity, age, or biometrics—only locates likely portrait regions
 * so important faces are not clipped during aspect-ratio reframing.
 */
export function estimateSubjectFromImageData(imageData: ImageData): {
  faces: FaceBoundingBox[];
  confidence: number;
} {
  const { data, width, height } = imageData;
  if (width === 0 || height === 0) {
    return { faces: [], confidence: 0.2 };
  }

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let y = 0; y < Math.floor(height * 0.78); y += 2) {
    for (let x = 0; x < width; x += 2) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Broad, inclusive skin-tone chroma range in RGB + YCbCr
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const isWarmSubject =
        r > 45 &&
        g > 30 &&
        b > 20 &&
        r >= g &&
        cb >= 77 &&
        cb <= 127 &&
        cr >= 133 &&
        cr <= 173;

      if (isWarmSubject) {
        sumX += x;
        sumY += y;
        count += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const totalSampled = Math.floor((width / 2) * ((height * 0.78) / 2));
  const ratio = totalSampled > 0 ? count / totalSampled : 0;

  if (count < 12 || ratio < 0.015 || ratio > 0.75) {
    return { faces: [], confidence: 0.35 };
  }

  const boxW = Math.max(0.14, Math.min(0.8, (maxX - minX) / width));
  const boxH = Math.max(0.16, Math.min(0.75, (maxY - minY) / height));
  const cx = sumX / count / width;
  const cy = sumY / count / height;

  return {
    faces: [
      {
        x: Math.max(0, Math.min(1 - boxW, cx - boxW / 2)),
        y: Math.max(0, Math.min(1 - boxH, cy - boxH / 2)),
        width: boxW,
        height: boxH,
        confidence: 0.65,
      },
    ],
    confidence: 0.65,
  };
}

/**
 * Computes a face-aware CropRegion for a target aspect ratio (e.g. 9:16 = 0.5625).
 * Wide group photos that cannot fit a narrow vertical frame without clipping faces
 * automatically switch to `contain-blur`.
 */
export function computeSmartCrop(
  imageWidth: number,
  imageHeight: number,
  targetAspectRatio: number,
  faces: FaceBoundingBox[]
): CropRegion {
  if (imageWidth <= 0 || imageHeight <= 0) {
    return {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      focalX: 0.5,
      focalY: 0.4,
      mode: "fill",
    };
  }

  const srcAspect = imageWidth / imageHeight;

  if (faces.length === 0) {
    // Upper-third friendly default for portraits/memories without detected faces
    return {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      focalX: 0.5,
      focalY: srcAspect < 1 ? 0.38 : 0.45,
      mode: "fill",
    };
  }

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const f of faces) {
    minX = Math.min(minX, f.x);
    minY = Math.min(minY, f.y);
    maxX = Math.max(maxX, f.x + f.width);
    maxY = Math.max(maxY, f.y + f.height);
  }

  const spanW = maxX - minX;
  const spanH = maxY - minY;
  const focalX = Math.max(0.15, Math.min(0.85, (minX + maxX) / 2));
  const focalY = Math.max(0.15, Math.min(0.85, (minY + maxY) / 2));

  // If a wide group photo (3+ faces or wide face span) is placed into a tall frame,
  // use contain-blur so nobody on the edges gets cropped out.
  const visibleWidthFraction =
    srcAspect > targetAspectRatio ? targetAspectRatio / srcAspect : 1;

  if (
    (faces.length >= 3 || spanW > visibleWidthFraction * 0.92) &&
    srcAspect > targetAspectRatio * 1.25
  ) {
    return {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      focalX,
      focalY,
      mode: "contain-blur",
    };
  }

  const cropW = Math.min(1, Math.max(spanW * 1.35, visibleWidthFraction));
  const cropH = Math.min(
    1,
    Math.max(spanH * 1.45, srcAspect < targetAspectRatio ? srcAspect / targetAspectRatio : 1)
  );

  return {
    x: Math.max(0, Math.min(1 - cropW, focalX - cropW / 2)),
    y: Math.max(0, Math.min(1 - cropH, focalY - cropH / 2)),
    width: cropW,
    height: cropH,
    focalX,
    focalY,
    mode: "fill",
  };
}
