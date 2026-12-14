import { describe, expect, it } from "vitest";
import { refineReconstructionIteratively } from "@/features/reference-recreation/fidelityEvaluator";
import {
  extractMaskProgression,
  extractSceneLayers,
} from "@/features/reference-recreation/layerExtractor";
import {
  summarizeSegmentTrajectory,
  trackBlockMotion,
} from "@/features/reference-recreation/motionTracker";
import { buildLayerKeyframes } from "@/features/reference-recreation/referenceAnalysisEngine";
import type {
  CreativeStyleBlueprint,
  MotionKeyframe,
  ProceduralObjectType,
} from "@/types/referenceBlueprint";
import type { LayerFrameStyle, LayerMaskType, PhotoAnimationType } from "@/types/timeline";

function makeFrame(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number]
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = fill(x, y);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

describe("Phase 7.5 High-Fidelity Reference Recreation & 13-Benchmark Suite", () => {
  it("extracts horizontal-window and vertical-window mask geometry progressions accurately", () => {
    const hFrames = [0.1, 0.35, 1.0].map((frac) =>
      makeFrame(80, 100, (x, y) => {
        const half = (frac * 100) / 2;
        const inStrip = Math.abs(y - 50) <= half && x >= 4 && x <= 76;
        return inStrip ? [210, 130, 120] : [10, 10, 12];
      })
    );
    const hMask = extractMaskProgression(hFrames, [0.0, 0.5, 1.2]);
    expect(hMask.maskType).toBe("horizontal-window");
    expect(hMask.progression[0].heightNorm).toBeLessThan(0.2);
    expect(hMask.progression[2].heightNorm).toBeGreaterThan(0.9);

    const vFrames = [0.12, 0.45, 1.0].map((frac) =>
      makeFrame(100, 80, (x, y) => {
        const half = (frac * 100) / 2;
        const inStrip = Math.abs(x - 50) <= half && y >= 4 && y <= 76;
        return inStrip ? [180, 160, 220] : [10, 10, 12];
      })
    );
    const vMask = extractMaskProgression(vFrames, [0.0, 0.5, 1.2]);
    expect(vMask.maskType).toBe("vertical-window");
    expect(vMask.progression[0].widthNorm).toBeLessThan(0.2);
    expect(vMask.progression[2].widthNorm).toBeGreaterThan(0.9);
  });

  it("tracks block-matching motion vectors across shifted textured frames", () => {
    const f1 = makeFrame(80, 80, (x, y) => [
      Math.floor(128 + 100 * Math.sin(x * 0.25)),
      Math.floor(128 + 80 * Math.cos(y * 0.25)),
      100,
    ]);
    const f2 = makeFrame(80, 80, (x, y) => [
      Math.floor(128 + 100 * Math.sin((x - 4) * 0.25)),
      Math.floor(128 + 80 * Math.cos(y * 0.25)),
      100,
    ]);
    const mv = trackBlockMotion(f1, f2, 0.5);
    expect(mv.tx).toBeGreaterThan(0);
    expect(mv.confidence).toBeGreaterThan(0.4);

    const summary = summarizeSegmentTrajectory([mv]);
    expect(summary.totalTx).toBeGreaterThan(0);
  });

  it("extracts simultaneous 2x2 grid and split-screen layers without flattening", () => {
    const gridFrame = makeFrame(80, 80, (x, y) => {
      const isGutter = Math.abs(x - 40) <= 3 || Math.abs(y - 40) <= 3;
      return isGutter ? [250, 246, 239] : [140, 80, 110];
    });
    const gridEx = extractSceneLayers({
      frame: gridFrame,
      sceneId: "g1",
      startTimeSec: 0,
      endTimeSec: 3,
      maskGeometry: { maskType: "none", progression: [] },
      slotOffset: 0,
      frameStyle: "none",
    });
    expect(gridEx.layers).toHaveLength(4);
    expect(gridEx.slots).toHaveLength(4);

    const splitFrame = makeFrame(80, 80, (x, y) => {
      const isGutter = Math.abs(y - 40) <= 3;
      if (isGutter) return [250, 246, 239];
      return y < 40
        ? [(x * 4) % 255, 130, 180]
        : [90, (x * 5) % 255, 120];
    });
    const splitEx = extractSceneLayers({
      frame: splitFrame,
      sceneId: "sp1",
      startTimeSec: 0,
      endTimeSec: 3,
      maskGeometry: { maskType: "none", progression: [] },
      slotOffset: 0,
      frameStyle: "none",
    });
    expect(splitEx.layers).toHaveLength(2);
  });

  it("compiles and evaluates all 13 benchmark reference compositions with multi-layer fidelity", () => {
    const benchmarks: Array<{
      id: string;
      obj: ProceduralObjectType;
      mask: LayerMaskType;
      frame: LayerFrameStyle;
      motion: PhotoAnimationType;
    }> = [
      { id: "01-horizontal-strip", obj: "none", mask: "horizontal-window", frame: "none", motion: "horizontal-strip-expand" },
      { id: "02-vertical-strip", obj: "none", mask: "vertical-window", frame: "none", motion: "vertical-strip-expand" },
      { id: "03-fast-film-roll", obj: "film_strip", mask: "none", frame: "film-strip", motion: "sliding-panel" },
      { id: "04-cassette-player", obj: "cassette_player", mask: "none", frame: "none", motion: "slow-zoom-in" },
      { id: "05-digital-camera", obj: "digital_camera", mask: "none", frame: "none", motion: "film-shutter" },
      { id: "06-envelope-letter", obj: "envelope_letter", mask: "none", frame: "editorial-border", motion: "paper-unfold" },
      { id: "07-rotating-panels", obj: "none", mask: "rounded", frame: "editorial-border", motion: "gentle-rotate" },
      { id: "08-torn-paper", obj: "none", mask: "torn-paper", frame: "none", motion: "paper-unfold" },
      { id: "09-heart-mosaic", obj: "heart_mosaic", mask: "heart", frame: "editorial-border", motion: "photo-gather" },
      { id: "10-breaking-news", obj: "newspaper", mask: "none", frame: "editorial-border", motion: "pop-in" },
      { id: "11-milestone-number", obj: "milestone_number", mask: "rounded", frame: "none", motion: "photo-stack" },
      { id: "12-polaroid-collage", obj: "polaroid_frame", mask: "none", frame: "polaroid", motion: "photo-stack" },
      { id: "13-mixed-animation", obj: "film_strip", mask: "horizontal-window", frame: "polaroid", motion: "gentle-spring" },
    ];

    const userPhotos = ["u1", "u2", "u3", "u4", "u5", "u6"];

    for (const bm of benchmarks) {
      const layerBase = {
        id: `${bm.id}-layer-1`,
        slotIndex: 0,
        layerType: "media" as const,
        x: 0.5,
        y: 0.5,
        widthNorm: 1,
        heightNorm: 1,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2,
        startTimeSec: 0,
        endTimeSec: 4,
        frameStyle: bm.frame,
        mask: {
          maskType: bm.mask,
          progression: [
            { timeSec: 0, widthNorm: 1, heightNorm: 0.15, clipProgress: 0.2 },
            { timeSec: 4, widthNorm: 1, heightNorm: 1, clipProgress: 1 },
          ],
        },
        keyframes: [] as MotionKeyframe[],
        confidence: 0.85,
      };
      layerBase.keyframes = buildLayerKeyframes(layerBase, 0.05, 0, 1.08, 0, "ease-out-cubic");

      const bp: CreativeStyleBlueprint = {
        blueprintId: bm.id,
        sourceType: "local_video",
        recreationMode: "match_reference",
        referenceDurationSec: 12,
        recommendedOutputDurationSec: 12,
        aspectRatio: "9:16",
        visualMood: "cinematic",
        stylePalette: {
          dominantColors: ["#FAF6EF", "#692D50"],
          backgroundColor: "#FAF6EF",
          textColor: "#302536",
          temperature: "warm",
          brightness: 60,
          contrast: 55,
          saturation: 55,
          isMonochrome: false,
          isPastel: false,
          isVintage: bm.obj === "film_strip",
          isDarkCinematic: false,
        },
        scenes: [
          {
            id: "s1",
            startTimeSec: 0,
            endTimeSec: 4,
            durationSec: 4,
            transitionIn: "fade-in",
            transitionConfidence: 0.85,
            motionType: bm.motion,
            motionIntensity: 1.0,
            layoutPattern: "fullscreen",
            dominantColors: ["#FAF6EF"],
          },
          {
            id: "s2",
            startTimeSec: 4,
            endTimeSec: 8,
            durationSec: 4,
            transitionIn: "cross-dissolve",
            transitionConfidence: 0.85,
            motionType: bm.motion,
            motionIntensity: 1.0,
            layoutPattern: "fullscreen",
            dominantColors: ["#FAF6EF"],
          },
          {
            id: "s3",
            startTimeSec: 8,
            endTimeSec: 12,
            durationSec: 4,
            transitionIn: "fade-out",
            transitionConfidence: 0.85,
            motionType: "slow-zoom-out",
            motionIntensity: 1.0,
            layoutPattern: "fullscreen",
            dominantColors: ["#FAF6EF"],
          },
        ],
        layoutPatterns: ["fullscreen"],
        motionPrimitives: [bm.motion],
        transitionSequence: ["fade", "cross-dissolve", "fade"],
        beatMarkersSec: [1, 2, 3],
        suggestedBpm: 98,
        typography: {
          hasOpeningTitle: true,
          hasClosingMessage: true,
          position: "bottom",
          fontCategory: "serif",
          textColor: "#302536",
          entranceTimingSec: 0.3,
        },
        openingStructure: "Title reveal",
        closingStructure: "Closing wish",
        recommendedMediaCount: 6,
        compatibleMediaTypes: ["image", "video"],
        confidenceScores: {
          sceneDetection: 0.85,
          transitionClassification: 0.85,
          motionAnalysis: 0.82,
          layoutAnalysis: 0.85,
          overall: 0.84,
        },
        unsupportedCharacteristics: [],
        recommendedApproximations: [],
        proceduralObjects: bm.obj === "none" ? [] : [bm.obj],
        extractedLayers: [layerBase],
        summaryText: `Benchmark ${bm.id}`,
      };

      const { timeline, report } = refineReconstructionIteratively({
        blueprint: bp,
        mediaIds: userPhotos,
        occasionId: "anniversary",
      });

      expect(timeline.compositionLayers?.length).toBeGreaterThan(1);
      expect(timeline.scenes.every((s) => s.locked)).toBe(true); // Reference Fidelity Lock
      expect(report.sceneCountMatch).toBe(true);
      expect(report.sceneTimingDeviationSec).toBeLessThanOrEqual(0.35);
      expect(report.layerGeometryScore).toBeGreaterThanOrEqual(0.8);
    }
  });
});
