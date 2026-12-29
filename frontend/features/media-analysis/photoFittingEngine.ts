import type { CompositionLayer } from "@/types/timeline";
import type { CropRegion, FaceBoundingBox, MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { LocalMediaItem } from "@/types/template";
import type { LayerMaskType, SceneCrop } from "@/types/timeline";

export interface PhotoFitInput {
  imageWidth: number;
  imageHeight: number;
  frameWidthNorm?: number;
  frameHeightNorm?: number;
  canvasAspectRatio?: number;
  maskType?: LayerMaskType;
  maxAnimationScale?: number;
  faces: FaceBoundingBox[];
  manualOverride?: {
    focalX?: number;
    focalY?: number;
    scale?: number;
    mode?: "cover" | "contain" | "contain-blur";
  };
}

export interface PhotoFitOutput {
  crop: SceneCrop;
  cropRegion: CropRegion;
  containBlur: boolean;
  safeMaxScale: number;
  preservedFaceCount: number;
  usedFallbackContain: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Centralized Intelligent Photo-Fitting Engine.
 * Computes the safe visible region from detected faces, head-room padding,
 * original aspect ratio, destination layer/mask geometry, and animation zoom.
 */
export function computeIntelligentPhotoFit(input: PhotoFitInput): PhotoFitOutput {
  const {
    imageWidth,
    imageHeight,
    frameWidthNorm = 1,
    frameHeightNorm = 1,
    canvasAspectRatio = 9 / 16,
    maskType = "none",
    maxAnimationScale = 1.0,
    faces,
    manualOverride,
  } = input;

  if (imageWidth <= 0 || imageHeight <= 0) {
    return {
      crop: { mode: "cover", focalX: 0.5, focalY: 0.38, scale: 1 },
      cropRegion: { x: 0, y: 0, width: 1, height: 1, focalX: 0.5, focalY: 0.38, mode: "fill" },
      containBlur: false,
      safeMaxScale: 1,
      preservedFaceCount: 0,
      usedFallbackContain: false,
    };
  }

  // Respect explicit manual override when user adjusts a photo
  if (manualOverride && (manualOverride.mode === "contain" || manualOverride.mode === "contain-blur")) {
    const fx = clamp(manualOverride.focalX ?? 0.5, 0, 1);
    const fy = clamp(manualOverride.focalY ?? 0.45, 0, 1);
    const sc = clamp(manualOverride.scale ?? 1, 0.85, 2.0);
    return {
      crop: { mode: "contain", focalX: fx, focalY: fy, scale: sc },
      cropRegion: { x: 0, y: 0, width: 1, height: 1, focalX: fx, focalY: fy, mode: "contain-blur" },
      containBlur: true,
      safeMaxScale: sc,
      preservedFaceCount: faces.length,
      usedFallbackContain: true,
    };
  }

  const srcAspect = imageWidth / imageHeight;
  const effectiveW = Math.max(0.08, frameWidthNorm);
  const effectiveH =
    maskType === "horizontal-window"
      ? Math.max(0.28, frameHeightNorm)
      : Math.max(0.08, frameHeightNorm);
  const destAspect = canvasAspectRatio * (effectiveW / effectiveH);

  // Fraction of source image visible in "cover" mode (at extraScale = 1)
  const visW = srcAspect > destAspect ? destAspect / srcAspect : 1;
  const visH = srcAspect < destAspect ? srcAspect / destAspect : 1;

  // No detected faces -> preserve upper-third portrait composition or centered landscape
  if (faces.length === 0) {
    const fx = clamp(manualOverride?.focalX ?? 0.5, 0, 1);
    const fy = clamp(manualOverride?.focalY ?? (srcAspect < 1 ? 0.36 : 0.45), 0, 1);
    const sc = clamp(manualOverride?.scale ?? 1, 0.85, 2.0);
    return {
      crop: { mode: "cover", focalX: fx, focalY: fy, scale: sc },
      cropRegion: {
        x: clamp(fx - visW * 0.5, 0, Math.max(0, 1 - visW)),
        y: clamp(fy - visH * 0.5, 0, Math.max(0, 1 - visH)),
        width: visW,
        height: visH,
        focalX: fx,
        focalY: fy,
        mode: "fill",
      },
      containBlur: false,
      safeMaxScale: Math.min(maxAnimationScale, 1.12),
      preservedFaceCount: 0,
      usedFallbackContain: false,
    };
  }

  // Union bounding box of all detected faces + head-room / side padding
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

  // Generous head-room above top face (8% of image height) and side breathing room (5%)
  const padMinX = clamp(minX - 0.05, 0, 1);
  const padMaxX = clamp(maxX + 0.05, 0, 1);
  const padMinY = clamp(minY - 0.08, 0, 1);
  const padMaxY = clamp(maxY + 0.04, 0, 1);

  const spanW = padMaxX - padMinX;
  const spanH = padMaxY - padMinY;

  // Check if all faces + padding fit inside cover mode (accounting for peak animation zoom!)
  const animFactor = Math.max(1, Math.min(1.12, maxAnimationScale));
  const effVisW = visW / animFactor;
  const effVisH = visH / animFactor;

  const cannotFitHorizontal = spanW > effVisW * 0.96;
  const cannotFitVertical = spanH > effVisH * 0.96;

  // Switch to contain-with-blur when cover mode would clip faces OR crop >52% of the main image
  const excessiveDetailCrop = visW < 0.48 || visH < 0.48;
  if (
    manualOverride?.mode !== "cover" &&
    (excessiveDetailCrop ||
      ((cannotFitHorizontal || cannotFitVertical) &&
        (faces.length >= 1 || spanW > 0.4 || spanH > 0.4)))
  ) {
    const fx = clamp(manualOverride?.focalX ?? (padMinX + padMaxX) * 0.5, 0, 1);
    const fy = clamp(manualOverride?.focalY ?? (padMinY + padMaxY) * 0.5, 0, 1);
    return {
      crop: { mode: "contain", focalX: fx, focalY: fy, scale: 1 },
      cropRegion: {
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        focalX: fx,
        focalY: fy,
        mode: "contain-blur",
      },
      containBlur: true,
      safeMaxScale: 1.0,
      preservedFaceCount: faces.length,
      usedFallbackContain: true,
    };
  }

  // Compute focalX/focalY so [padMinX..padMaxX] and [padMinY..padMaxY] stay inside [cx - visW/2 .. cx + visW/2]
  const rawCenterX = (padMinX + padMaxX) * 0.5;
  const rawCenterY = (padMinY + padMaxY) * 0.5;

  // Clamp window center so the face box is never pushed outside the cropped viewport
  const minCenterX = Math.max(effVisW * 0.5, padMaxX - effVisW * 0.5);
  const maxCenterX = Math.min(1 - effVisW * 0.5, padMinX + effVisW * 0.5);
  const minCenterY = Math.max(effVisH * 0.5, padMaxY - effVisH * 0.5);
  const maxCenterY = Math.min(1 - effVisH * 0.5, padMinY + effVisH * 0.5);

  const safeCenterX =
    minCenterX <= maxCenterX ? clamp(rawCenterX, minCenterX, maxCenterX) : rawCenterX;
  const safeCenterY =
    minCenterY <= maxCenterY ? clamp(rawCenterY, minCenterY, maxCenterY) : rawCenterY;

  // In drawImageCover, focalX/focalY represents the desired point in the source image
  // (0..1) to center in the destination viewport, clamped by drawImageCover to avoid blank edges.
  const focalX =
    manualOverride?.focalX !== undefined
      ? clamp(manualOverride.focalX, 0, 1)
      : clamp(safeCenterX, 0, 1);

  const focalY =
    manualOverride?.focalY !== undefined
      ? clamp(manualOverride.focalY, 0, 1)
      : clamp(safeCenterY, 0, 1);

  // Cap zoom so faces remain inside even at peak animation scale
  const maxSafeZoomW = spanW > 0.05 ? Math.min(1.12, (visW * 0.92) / spanW) : 1.12;
  const maxSafeZoomH = spanH > 0.05 ? Math.min(1.12, (visH * 0.92) / spanH) : 1.12;
  const safeMaxScale = Number(Math.max(1.0, Math.min(maxSafeZoomW, maxSafeZoomH)).toFixed(2));
  const scale = clamp(manualOverride?.scale ?? 1, 0.85, 2.0);

  return {
    crop: { mode: "cover", focalX: Number(focalX.toFixed(3)), focalY: Number(focalY.toFixed(3)), scale },
    cropRegion: {
      x: clamp(safeCenterX - visW * 0.5, 0, Math.max(0, 1 - visW)),
      y: clamp(safeCenterY - visH * 0.5, 0, Math.max(0, 1 - visH)),
      width: visW,
      height: visH,
      focalX: Number(focalX.toFixed(3)),
      focalY: Number(focalY.toFixed(3)),
      mode: "fill",
    },
    containBlur: false,
    safeMaxScale,
    preservedFaceCount: faces.length,
    usedFallbackContain: false,
  };
}

/**
 * Prioritizes single-portrait / 1–2 face photos for small mosaic tiles
 * (Heart Full of Memories, Counting Memories) while reserving wide group
 * photos for larger highlight scenes.
 */
export function selectPhotosForMosaicSlots(
  mediaItems: LocalMediaItem[],
  mediaAnalyses?: Record<string, MediaAnalysisResult>,
  isSmallTile = true
): LocalMediaItem[] {
  if (!mediaAnalyses || mediaItems.length <= 1 || !isSmallTile) {
    return mediaItems;
  }

  const portraits: LocalMediaItem[] = [];
  const other: LocalMediaItem[] = [];
  const groups: LocalMediaItem[] = [];

  for (const item of mediaItems) {
    const a = mediaAnalyses[item.id];
    if (!a) {
      other.push(item);
    } else if (a.faceCount >= 3 || a.recommendedCrop.mode === "contain-blur") {
      groups.push(item);
    } else if (a.faceCount >= 1) {
      portraits.push(item);
    } else {
      other.push(item);
    }
  }

  const prioritized = [...portraits, ...other];
  return prioritized.length > 0 ? prioritized : mediaItems;
}

/**
 * Applies centralized face-safe fitting to every media CompositionLayer in any
 * flagship, programmable, or reference-derived timeline, accounting for each
 * layer's exact dimensions, mask geometry, and peak animation zoom.
 */
export function applyIntelligentFittingToLayers(
  layers: CompositionLayer[],
  mediaAnalyses: Record<string, MediaAnalysisResult> | undefined,
  canvasAspectRatio = 9 / 16
): CompositionLayer[] {
  if (!mediaAnalyses) return layers;

  return layers.map((layer) => {
    if (layer.kind !== "media" || !layer.mediaId) return layer;
    const analysis = mediaAnalyses[layer.mediaId];
    if (!analysis) return layer;

    const maxKfScale = layer.keyframes.reduce(
      (m, kf) => Math.max(m, kf.scale ?? 1),
      1
    );
    const maskH =
      layer.mask === "horizontal-window"
        ? layer.keyframes.reduce(
            (m, kf) => Math.max(m, kf.maskHeightNorm ?? layer.heightNorm),
            0.3
          )
        : layer.heightNorm;

    const isDefaultBuilderCrop =
      layer.crop &&
      layer.crop.mode === "cover" &&
      Math.abs((layer.crop.scale ?? 1) - 1) < 0.01 &&
      Math.abs((layer.crop.focalX ?? 0.5) - 0.5) < 0.01 &&
      [0.38, 0.42, 0.45, 0.5].some(
        (v) => Math.abs((layer.crop?.focalY ?? 0.5) - v) < 0.01
      );

    const fit = computeIntelligentPhotoFit({
      imageWidth: analysis.width,
      imageHeight: analysis.height,
      frameWidthNorm: layer.widthNorm,
      frameHeightNorm: maskH,
      canvasAspectRatio,
      maskType: layer.mask ?? "none",
      maxAnimationScale: maxKfScale,
      faces: analysis.faces,
      manualOverride:
        layer.crop && !isDefaultBuilderCrop
          ? {
              focalX: layer.crop.focalX,
              focalY: layer.crop.focalY,
              scale: layer.crop.scale,
              mode: layer.crop.mode,
            }
          : undefined,
    });

    // Protect faces throughout animations by capping excessive zoom
    const safeKeyframes = layer.keyframes.map((kf) => ({
      ...kf,
      scale:
        kf.scale > fit.safeMaxScale && fit.preservedFaceCount > 0
          ? fit.safeMaxScale
          : kf.scale,
    }));

    return {
      ...layer,
      crop: fit.crop,
      keyframes: safeKeyframes,
    };
  });
}
