import {
  computeSmartCrop,
  detectFacesLocally,
} from "@/features/media-analysis/faceDetector";
import { analyzeImageDataMetrics } from "@/features/media-analysis/imageMetrics";
import type { LocalMediaItem } from "@/types/template";
import type {
  MediaAnalysisResult,
  MediaImportance,
  MediaOrientation,
} from "@/types/mediaAnalysis";

export interface MediaAnalysisProgress {
  completed: number;
  total: number;
  message: string;
}

const MAX_ANALYSIS_DIM = 256;

function getOrientation(w: number, h: number): MediaOrientation {
  if (w <= 0 || h <= 0) return "portrait";
  const ratio = w / h;
  if (Math.abs(ratio - 1) <= 0.12) return "square";
  return ratio > 1 ? "landscape" : "portrait";
}

function defaultFallbackAnalysis(
  item: LocalMediaItem,
  importance: MediaImportance = "normal"
): MediaAnalysisResult {
  return {
    mediaId: item.id,
    mediaType: item.mediaType,
    width: 1080,
    height: 1440,
    aspectRatio: 0.75,
    orientation: "portrait",
    durationSec: item.durationSec,
    faces: [],
    faceCount: 0,
    subjectRegion: {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      focalX: 0.5,
      focalY: 0.4,
      mode: "fill",
    },
    sharpnessScore: 60,
    brightnessScore: 55,
    contrastScore: 55,
    exposureStatus: "normal",
    colorPalette: ["#FAF6EF", "#692D50"],
    similarityFingerprint: `fallback-${item.id.slice(0, 12)}`,
    captureTimestampMs: item.file?.lastModified,
    recommendedCrop: {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      focalX: 0.5,
      focalY: 0.4,
      mode: "fill",
    },
    qualityWarnings: [],
    recommendedColorAdjustment: {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      warmth: 0,
    },
    importance,
    analysisConfidence: 0.3,
  };
}

/**
 * Local, privacy-first MediaAnalysisEngine.
 * Decodes downscaled images/video frames on-device, caches results per session,
 * limits concurrency to avoid UI freezes, and supports cancellation.
 */
export class MediaAnalysisEngine {
  private cache = new Map<string, MediaAnalysisResult>();

  getCached(mediaId: string): MediaAnalysisResult | undefined {
    return this.cache.get(mediaId);
  }

  clearCache(): void {
    this.cache.clear();
  }

  setImportance(mediaId: string, importance: MediaImportance): void {
    const existing = this.cache.get(mediaId);
    if (existing) {
      this.cache.set(mediaId, { ...existing, importance });
    }
  }

  async analyzeItem(
    item: LocalMediaItem,
    targetAspectRatio = 9 / 16,
    importance: MediaImportance = "normal"
  ): Promise<MediaAnalysisResult> {
    const cached = this.cache.get(item.id);
    if (cached) {
      const updatedCrop = computeSmartCrop(
        cached.width,
        cached.height,
        targetAspectRatio,
        cached.faces
      );
      const next = { ...cached, importance, recommendedCrop: updatedCrop };
      this.cache.set(item.id, next);
      return next;
    }

    if (typeof document === "undefined") {
      const fallback = defaultFallbackAnalysis(item, importance);
      this.cache.set(item.id, fallback);
      return fallback;
    }

    try {
      const result =
        item.mediaType === "video"
          ? await this.analyzeVideo(item, targetAspectRatio, importance)
          : await this.analyzeImage(item, targetAspectRatio, importance);
      this.cache.set(item.id, result);
      return result;
    } catch {
      const fallback = defaultFallbackAnalysis(item, importance);
      this.cache.set(item.id, fallback);
      return fallback;
    }
  }

  async analyzeBatch(
    items: LocalMediaItem[],
    options?: {
      targetAspectRatio?: number;
      importanceById?: Record<string, MediaImportance>;
      concurrency?: number;
      signal?: AbortSignal;
      onProgress?: (progress: MediaAnalysisProgress) => void;
    }
  ): Promise<Record<string, MediaAnalysisResult>> {
    const targetAspect = options?.targetAspectRatio ?? 9 / 16;
    const concurrency = Math.max(1, Math.min(3, options?.concurrency ?? 2));
    const results: Record<string, MediaAnalysisResult> = {};
    let completed = 0;

    const queue = [...items];
    const workers = Array.from(
      { length: Math.min(concurrency, queue.length) },
      async () => {
        while (queue.length > 0) {
          if (options?.signal?.aborted) return;
          const next = queue.shift();
          if (!next) return;
          const imp = options?.importanceById?.[next.id] ?? "normal";
          const res = await this.analyzeItem(next, targetAspect, imp);
          if (options?.signal?.aborted) return;
          results[next.id] = res;
          completed += 1;
          options?.onProgress?.({
            completed,
            total: items.length,
            message:
              completed < Math.ceil(items.length / 2)
                ? "Finding the perfect frame..."
                : "Arranging your memories...",
          });
        }
      }
    );

    await Promise.all(workers);
    return results;
  }

  private async analyzeImage(
    item: LocalMediaItem,
    targetAspectRatio: number,
    importance: MediaImportance
  ): Promise<MediaAnalysisResult> {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = item.previewUrl;
    });

    const origW = img.naturalWidth || 1080;
    const origH = img.naturalHeight || 1440;
    const scale = Math.min(1, MAX_ANALYSIS_DIM / Math.max(origW, origH));
    const dw = Math.max(16, Math.round(origW * scale));
    const dh = Math.max(16, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return defaultFallbackAnalysis(item, importance);

    ctx.drawImage(img, 0, 0, dw, dh);
    const imageData = ctx.getImageData(0, 0, dw, dh);

    const metrics = analyzeImageDataMetrics(imageData, origW, origH);
    const { faces, confidence } = await detectFacesLocally(
      canvas,
      dw,
      dh,
      imageData
    );
    const recommendedCrop = computeSmartCrop(
      origW,
      origH,
      targetAspectRatio,
      faces
    );

    return {
      mediaId: item.id,
      mediaType: "image",
      width: origW,
      height: origH,
      aspectRatio: Number((origW / origH).toFixed(3)),
      orientation: getOrientation(origW, origH),
      faces,
      faceCount: faces.length,
      subjectRegion: recommendedCrop,
      sharpnessScore: metrics.sharpnessScore,
      brightnessScore: metrics.brightnessScore,
      contrastScore: metrics.contrastScore,
      exposureStatus: metrics.exposureStatus,
      colorPalette: metrics.colorPalette,
      similarityFingerprint: metrics.similarityFingerprint,
      captureTimestampMs: item.file?.lastModified,
      recommendedCrop,
      qualityWarnings: metrics.qualityWarnings,
      recommendedColorAdjustment: metrics.recommendedColorAdjustment,
      importance,
      analysisConfidence: confidence,
    };
  }

  private async analyzeVideo(
    item: LocalMediaItem,
    targetAspectRatio: number,
    importance: MediaImportance
  ): Promise<MediaAnalysisResult> {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Video timeout")), 3000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Video decode error"));
      };
      video.src = item.previewUrl;
      video.load();
    });

    const origW = video.videoWidth || 720;
    const origH = video.videoHeight || 1280;
    const durationSec =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : item.durationSec ?? 5;

    const scale = Math.min(1, MAX_ANALYSIS_DIM / Math.max(origW, origH));
    const dw = Math.max(16, Math.round(origW * scale));
    const dh = Math.max(16, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return defaultFallbackAnalysis(item, importance);

    ctx.drawImage(video, 0, 0, dw, dh);
    const imageData = ctx.getImageData(0, 0, dw, dh);
    const metrics = analyzeImageDataMetrics(imageData, origW, origH);
    const { faces, confidence } = await detectFacesLocally(
      canvas,
      dw,
      dh,
      imageData
    );
    const recommendedCrop = computeSmartCrop(
      origW,
      origH,
      targetAspectRatio,
      faces
    );

    return {
      mediaId: item.id,
      mediaType: "video",
      width: origW,
      height: origH,
      aspectRatio: Number((origW / origH).toFixed(3)),
      orientation: getOrientation(origW, origH),
      durationSec,
      faces,
      faceCount: faces.length,
      subjectRegion: recommendedCrop,
      sharpnessScore: metrics.sharpnessScore,
      brightnessScore: metrics.brightnessScore,
      contrastScore: metrics.contrastScore,
      exposureStatus: metrics.exposureStatus,
      colorPalette: metrics.colorPalette,
      similarityFingerprint: metrics.similarityFingerprint,
      captureTimestampMs: item.file?.lastModified,
      recommendedCrop,
      qualityWarnings: metrics.qualityWarnings,
      recommendedColorAdjustment: metrics.recommendedColorAdjustment,
      importance,
      analysisConfidence: confidence,
    };
  }
}

export const sharedMediaAnalysisEngine = new MediaAnalysisEngine();
