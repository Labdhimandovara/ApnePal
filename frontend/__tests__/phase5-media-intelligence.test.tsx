import { describe, expect, it } from "vitest";
import { computeSmartCrop } from "@/features/media-analysis/faceDetector";
import {
  analyzeImageDataMetrics,
  computeDHashFromImageData,
  groupSimilarPhotos,
  hammingDistanceHex,
} from "@/features/media-analysis/imageMetrics";
import {
  applySmartPlanToTimeline,
  buildSmartCompositionPlan,
} from "@/features/media-analysis/smartCompositionPlanner";
import { selectSmartPhotos } from "@/features/media-analysis/smartSelector";
import { sequenceStory } from "@/features/media-analysis/smartSequencer";
import {
  analyzeAudioBufferSignal,
  buildFallbackBeats,
} from "@/features/music/audioAnalysisEngine";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import {
  applyTimelineOperation,
  reduceTimelineHistory,
} from "@/features/timeline/operations";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { LocalMediaItem, Template } from "@/types/template";

function makeSyntheticImageData(
  width: number,
  height: number,
  fillFn: (x: number, y: number) => [number, number, number]
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = fillFn(x, y);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

function makeMediaItem(
  index: number,
  opts?: {
    lastModified?: number;
    importance?: "normal" | "favourite" | "must_include";
    mediaType?: "image" | "video";
  }
): LocalMediaItem {
  return {
    id: `m-${index}`,
    file: new File(["x"], `photo-${index}.jpg`, {
      type: opts?.mediaType === "video" ? "video/mp4" : "image/jpeg",
      lastModified: opts?.lastModified ?? 1700000000000 + index * 1000,
    }),
    name: `photo-${index}.jpg`,
    sizeBytes: 1024,
    mimeType: opts?.mediaType === "video" ? "video/mp4" : "image/jpeg",
    previewUrl: `blob:mock-${index}`,
    mediaType: opts?.mediaType ?? "image",
    importance: opts?.importance ?? "normal",
  };
}

function makeAnalysis(
  id: string,
  overrides?: Partial<MediaAnalysisResult>
): MediaAnalysisResult {
  return {
    mediaId: id,
    mediaType: "image",
    width: 1080,
    height: 1440,
    aspectRatio: 0.75,
    orientation: "portrait",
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
    sharpnessScore: 72,
    brightnessScore: 55,
    contrastScore: 60,
    exposureStatus: "normal",
    colorPalette: ["#FAF6EF", "#692D50"],
    similarityFingerprint: "f0f0f0f00f0f0f0f",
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
      warmth: 0.03,
    },
    importance: "normal",
    analysisConfidence: 0.85,
    ...overrides,
  };
}

const MOCK_TEMPLATE: Template = {
  id: "counting-memories",
  name: "Counting Memories",
  occasion: "anniversary",
  mood: "Emotional",
  description: "Milestone film.",
  preview_asset: "/templates/counting-memories/cover.jpg",
  accent_color: "#EBC6D4",
  min_photos: 3,
  recommended_photos: 8,
  max_photos: 24,
  suggested_duration_sec: 20,
  aspect_ratio: "9:16",
  is_trending: false,
  scenes: [],
  animation_settings: {
    pacing: "gentle",
    motion_style: "slow-pan-and-zoom",
    ken_burns_intensity: "subtle",
  },
  music_metadata: {
    mood: "Emotional Piano",
    tempo_bpm: 84,
    suggested_genre: "Piano",
    beat_sync_enabled: true,
  },
  guided_photo_instructions: [],
  adaptive_behaviour: {
    supports_fewer_photos: true,
    supports_more_photos: true,
    collage_fallback: true,
    face_aware_crop_default: true,
    min_scene_duration_sec: 2,
    max_scene_duration_sec: 5,
  },
};

describe("Phase 5 Intelligent Media Understanding, Sequencing & Music Sync", () => {
  it("computes face-aware crop and switches wide group photos to contain-blur", () => {
    const portraitCrop = computeSmartCrop(1080, 1440, 9 / 16, [
      { x: 0.25, y: 0.15, width: 0.3, height: 0.25, confidence: 0.9 },
    ]);
    expect(portraitCrop.mode).toBe("fill");
    expect(portraitCrop.focalX).toBeCloseTo(0.4, 1);

    const groupCrop = computeSmartCrop(1920, 1080, 9 / 16, [
      { x: 0.08, y: 0.2, width: 0.15, height: 0.25, confidence: 0.9 },
      { x: 0.42, y: 0.2, width: 0.15, height: 0.25, confidence: 0.9 },
      { x: 0.76, y: 0.2, width: 0.15, height: 0.25, confidence: 0.9 },
    ]);
    expect(groupCrop.mode).toBe("contain-blur");
  });

  it("analyzes blur, exposure, monochrome preservation, and dHash duplicates", () => {
    const darkImg = makeSyntheticImageData(64, 64, () => [20, 20, 20]);
    const darkMetrics = analyzeImageDataMetrics(darkImg, 400, 400);
    expect(darkMetrics.exposureStatus).toBe("underexposed");
    expect(darkMetrics.qualityWarnings).toContain("blurry");
    expect(darkMetrics.qualityWarnings).toContain("low_resolution");
    expect(darkMetrics.recommendedColorAdjustment.isMonochromeSource).toBe(true);
    expect(darkMetrics.recommendedColorAdjustment.saturation).toBe(0);

    const sharpGradientA = makeSyntheticImageData(64, 64, (x, y) => [
      (x * 4) % 255,
      (y * 4) % 255,
      ((x + y) * 2) % 255,
    ]);
    const sharpGradientB = makeSyntheticImageData(64, 64, (x, y) => [
      (x * 4 + 2) % 255,
      (y * 4 + 2) % 255,
      ((x + y) * 2) % 255,
    ]);
    const hashA = computeDHashFromImageData(sharpGradientA);
    const hashB = computeDHashFromImageData(sharpGradientB);
    expect(hammingDistanceHex(hashA, hashB)).toBeLessThanOrEqual(8);

    const groups = groupSimilarPhotos([
      makeAnalysis("a", { similarityFingerprint: hashA, sharpnessScore: 45 }),
      makeAnalysis("b", { similarityFingerprint: hashB, sharpnessScore: 88 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].representativeId).toBe("b");
  });

  it("scales SmartPhotoSelector cleanly across 1, 5, 10, 20, 30, 50, and 100 photos while preserving favourites", () => {
    for (const count of [1, 5, 10, 20, 30, 50, 100]) {
      const items = Array.from({ length: count }, (_, i) =>
        makeMediaItem(i, {
          importance: i === 0 ? "must_include" : "normal",
        })
      );
      const analyses: Record<string, MediaAnalysisResult> = {};
      items.forEach((item, i) => {
        analyses[item.id] = makeAnalysis(item.id, {
          importance: item.importance ?? "normal",
          similarityFingerprint: i.toString(16).padStart(16, "0"),
        });
      });

      const rec = selectSmartPhotos(items, analyses, 20, MOCK_TEMPLATE);
      expect(rec.selectedIds.length).toBeGreaterThanOrEqual(1);
      expect(rec.selectedIds).toContain("m-0"); // must_include preserved
      if (count <= 20) {
        expect(rec.selectedIds.length).toBe(count);
        expect(rec.proposedExcludedIds).toHaveLength(0);
      } else if (count === 100) {
        expect(rec.proposedExcludedIds.length).toBeGreaterThan(0);
        expect(rec.recommendCollage).toBe(true);
      }
    }
  });

  it("sequences stories chronologically when requested and preserves order otherwise", () => {
    const items = [
      makeMediaItem(0, { lastModified: 3000 }),
      makeMediaItem(1, { lastModified: 1000 }),
      makeMediaItem(2, { lastModified: 2000 }),
    ];
    const analyses: Record<string, MediaAnalysisResult> = {
      "m-0": makeAnalysis("m-0", { captureTimestampMs: 3000 }),
      "m-1": makeAnalysis("m-1", { captureTimestampMs: 1000 }),
      "m-2": makeAnalysis("m-2", { captureTimestampMs: 2000 }),
    };

    const chrono = sequenceStory(items, analyses, {
      occasion: "anniversary",
      chronologicalOrder: true,
    });
    expect(chrono.usedChronologicalTimestamps).toBe(true);
    expect(chrono.orderedIds).toEqual(["m-1", "m-2", "m-0"]);

    const manual = sequenceStory(items, analyses, {
      occasion: "anniversary",
      chronologicalOrder: false,
    });
    expect(manual.usedChronologicalTimestamps).toBe(false);
    expect(manual.orderedIds).toEqual(["m-0", "m-1", "m-2"]);
  });

  it("detects beats from synthetic audio pulses and falls back gracefully on unclear audio", () => {
    const sampleRate = 8000;
    const durationSec = 4;
    const samples = new Float32Array(sampleRate * durationSec);
    // 120 BPM = pulse every 0.5s
    for (let beat = 0; beat < 8; beat++) {
      const center = Math.floor((beat * 0.5 + 0.1) * sampleRate);
      for (let k = 0; k < 400 && center + k < samples.length; k++) {
        samples[center + k] = Math.sin(k * 0.2) * 0.9;
      }
    }

    const res = analyzeAudioBufferSignal(samples, sampleRate, "track-1", 100);
    expect(res.beatTimestampsSec.length).toBeGreaterThanOrEqual(4);
    expect(res.tempoBpm).toBeGreaterThanOrEqual(60);
    expect(res.tempoBpm).toBeLessThanOrEqual(160);

    const fallback = buildFallbackBeats("quiet", 90, 15);
    expect(fallback.confidence).toBeLessThan(0.5);
    expect(fallback.beatTimestampsSec.length).toBeGreaterThan(10);
  });

  it("applies SmartCompositionPlan and Phase 5 timeline operations with undo/redo", () => {
    const items = [
      makeMediaItem(0, { mediaType: "image" }),
      makeMediaItem(1, { mediaType: "video" }),
    ];
    const analyses: Record<string, MediaAnalysisResult> = {
      "m-0": makeAnalysis("m-0", {
        recommendedCrop: {
          x: 0.1,
          y: 0.1,
          width: 0.8,
          height: 0.8,
          focalX: 0.35,
          focalY: 0.3,
          mode: "contain-blur",
        },
      }),
      "m-1": makeAnalysis("m-1", { mediaType: "video", orientation: "landscape" }),
    };

    const plan = buildSmartCompositionPlan({
      items,
      analyses,
      audioAnalysis: buildFallbackBeats("t1", 96, 20),
      template: MOCK_TEMPLATE,
      occasion: "anniversary",
      targetDurationSec: 20,
      preferences: {
        smartCropping: true,
        autoEnhance: true,
        keepOriginalColors: false,
        musicSync: true,
        removeDuplicates: false,
        chronologicalOrder: false,
      },
    });

    const baseTimeline = buildAdaptiveTimeline({
      template: MOCK_TEMPLATE,
      mediaItems: items,
    });
    const smartTimeline = applySmartPlanToTimeline(baseTimeline, plan);
    expect(smartTimeline.music.beatMarkersSec.length).toBeGreaterThan(0);

    const muted = applyTimelineOperation(smartTimeline, {
      type: "MUTE_CLIP_AUDIO",
      muted: true,
    });
    expect(muted.scenes.every((s) => s.muteOriginalAudio === true)).toBe(true);

    const state1 = reduceTimelineHistory(
      { past: [], present: smartTimeline, future: [] },
      { type: "SET_COLOR_ENHANCEMENT", mode: "warmer" }
    );
    expect(state1.present.scenes[0].colorAdjustment?.warmth).toBe(0.14);

    const undone = reduceTimelineHistory(state1, { type: "UNDO" });
    expect(undone.present.scenes[0].colorAdjustment).toEqual(
      smartTimeline.scenes[0].colorAdjustment
    );
  });
});
