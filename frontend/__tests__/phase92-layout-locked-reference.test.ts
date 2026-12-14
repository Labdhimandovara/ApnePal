import { describe, expect, it } from "vitest";
import templatesJson from "../data/templates.json";
import { analyzePersistentLayersAndCollage } from "../features/reference-recreation/persistentLayerTracker";
import {
  detectPersistentSplitBoundaries,
  extractLayoutLockedTemplate,
} from "../features/reference-recreation/layoutExtractionEngine";
import { extractMaskProgression } from "../features/reference-recreation/layerExtractor";
import { detectReferenceContentRegion } from "../features/reference-recreation/referenceContentDetector";
import { compileBlueprintToTimeline } from "../features/reference-recreation/referenceCompiler";
import {
  evaluateReconstructionFidelity,
  refineReconstructionIteratively,
} from "../features/reference-recreation/fidelityEvaluator";
import type { CreativeStyleBlueprint, ReferenceSceneSegment } from "../types/referenceBlueprint";

function makeFrame(
  w: number,
  h: number,
  painter: (x: number, y: number) => [number, number, number]
): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = painter(x, y);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data, colorSpace: "srgb" } as ImageData;
}

const DEFAULT_SCENES: ReferenceSceneSegment[] = [
  {
    id: "ref-s-1",
    startTimeSec: 0,
    endTimeSec: 8,
    durationSec: 8,
    transitionIn: "fade-in",
    transitionConfidence: 0.9,
    motionType: "slow-zoom-in",
    motionIntensity: 1,
    layoutPattern: "multi-panel",
    dominantColors: ["#FAF6EF", "#5B3E96"],
  },
];

function makeBaseBlueprint(overrides: Partial<CreativeStyleBlueprint>): CreativeStyleBlueprint {
  return {
    blueprintId: "bp-test-92",
    sourceType: "local_video",
    recreationMode: "match_reference",
    referenceDurationSec: 8,
    recommendedOutputDurationSec: 8,
    aspectRatio: "9:16",
    visualMood: "emotional",
    stylePalette: {
      dominantColors: ["#FAF6EF", "#5B3E96"],
      backgroundColor: "#FAF6EF",
      textColor: "#302536",
      temperature: "warm",
      brightness: 65,
      contrast: 50,
      saturation: 50,
      isMonochrome: false,
      isPastel: false,
      isVintage: false,
      isDarkCinematic: false,
    },
    scenes: DEFAULT_SCENES,
    layoutPatterns: ["multi-panel"],
    motionPrimitives: ["slow-zoom-in"],
    transitionSequence: ["fade"],
    beatMarkersSec: [1, 2, 3, 4],
    suggestedBpm: 96,
    typography: {
      hasOpeningTitle: false,
      hasClosingMessage: false,
      position: "bottom",
      fontCategory: "sans",
      textColor: "#FAF6EF",
      entranceTimingSec: 0.35,
    },
    openingStructure: "Layout-locked",
    closingStructure: "Original ending",
    recommendedMediaCount: 3,
    compatibleMediaTypes: ["image", "video"],
    confidenceScores: {
      sceneDetection: 0.9,
      transitionClassification: 0.9,
      motionAnalysis: 0.85,
      layoutAnalysis: 0.92,
      overall: 0.89,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    summaryText: "Test blueprint",
    ...overrides,
  };
}

describe("Phase 9.2 Layout-Locked Reference Recreation & Template Renames", () => {
  it("renames all 12 flagship templates while keeping internal IDs stable", () => {
    const expected: Record<string, string> = {
      "beyond-the-frame": "Reelora",
      "press-play": "Rewind",
      "counting-memories": "Milestory",
      "a-letter-for-you": "Dearly",
      "heart-full-of-memories": "Heartscape",
      "fast-film-roll": "Filmorae",
      "digital-camera": "Snapstory",
      "torn-memories": "Paperverse",
      "breaking-news": "Chronicle",
      "memory-carousel": "Orbit",
      "polaroid-memories": "Nostalgia",
      "birthday-collage-reveal": "Mosaic Muse",
    };

    expect(templatesJson).toHaveLength(12);
    for (const tpl of templatesJson) {
      expect(expected[tpl.id]).toBe(tpl.name);
    }
  });

  it("extracts 3 stacked horizontal media regions and NEVER converts them into a progressive collage", () => {
    const w = 90;
    const h = 160;
    const timestamps = [0, 1, 2, 3, 4, 5, 6, 7];
    // 3 stacked horizontal regions where each region changes photo independently over time
    const frames = timestamps.map((t) =>
      makeFrame(w, h, (x, y) => {
        if (y < 53) {
          // Top panel swaps photo at t >= 2
          return t < 2 ? [180, 90, 70] : [60, 130, 190];
        }
        if (y < 107) {
          // Middle panel swaps photo at t >= 4
          return t < 4 ? [70, 160, 110] : [200, 150, 60];
        }
        // Bottom panel swaps photo at t >= 6
        return t < 6 ? [120, 80, 170] : [210, 90, 130];
      })
    );

    const collage = analyzePersistentLayersAndCollage(frames, timestamps, 8);
    expect(collage.isProgressiveCollage).toBe(false);
    expect(collage.persistentTitle).toBeUndefined();

    const layout = extractLayoutLockedTemplate({
      frames,
      timestamps,
      durationSec: 8,
      scenes: DEFAULT_SCENES,
      extractedLayers: [],
      progressivePanels: collage.panels,
      isProgressiveCollageCandidate: collage.isProgressiveCollage,
    });

    expect(layout.isTrueProgressiveCollage).toBe(false);
    expect(layout.layoutLockedSlots).toHaveLength(3);
    // Each of the 3 fixed slots should track its own media assignment changes
    expect(layout.layoutLockedSlots[0].mediaAssignments.length).toBeGreaterThanOrEqual(2);
    expect(layout.layoutLockedSlots[1].mediaAssignments.length).toBeGreaterThanOrEqual(2);
    expect(layout.layoutLockedSlots[2].mediaAssignments.length).toBeGreaterThanOrEqual(2);

    const bp = makeBaseBlueprint({
      layoutLockedSlots: layout.layoutLockedSlots,
      layoutTimelineSamples: layout.layoutTimelineSamples,
      extractedTextOverlays: layout.extractedTextOverlays,
      isProgressiveCollage: false,
    });

    const { timeline, report } = refineReconstructionIteratively({
      blueprint: bp,
      mediaIds: ["m1", "m2", "m3", "m4", "m5", "m6"],
    });

    expect(timeline.totalDurationSec).toBe(8);
    expect(report.passed).toBe(true);
    expect(report.slotCountMatchRate).toBe(1);
    expect(report.meanIoU).toBeGreaterThanOrEqual(0.85);
  });

  it("extracts 2 stacked regions and vertical split-screen accurately", () => {
    const w = 90;
    const h = 160;
    const timestamps = [0, 1, 2, 3];

    const twoStacked = timestamps.map(() =>
      makeFrame(w, h, (_x, y) => (y < 80 ? [200, 110, 90] : [70, 120, 190]))
    );
    const res2 = extractLayoutLockedTemplate({
      frames: twoStacked,
      timestamps,
      durationSec: 4,
      scenes: DEFAULT_SCENES,
      extractedLayers: [],
    });
    expect(res2.layoutLockedSlots).toHaveLength(2);
    expect(res2.layoutLockedSlots[0].widthNorm).toBeGreaterThan(0.9);

    const verticalSplit = timestamps.map(() =>
      makeFrame(w, h, (x) => (x < 45 ? [210, 140, 80] : [60, 100, 180]))
    );
    const resV = extractLayoutLockedTemplate({
      frames: verticalSplit,
      timestamps,
      durationSec: 4,
      scenes: DEFAULT_SCENES,
      extractedLayers: [],
    });
    expect(resV.layoutLockedSlots).toHaveLength(2);
    expect(resV.detectedLayoutPattern).toBe("split-screen");
  });

  it("fails structural fidelity check if a 3-panel reference is recreated as a 12-panel collage", () => {
    const bp = makeBaseBlueprint({
      layoutLockedSlots: [
        {
          slotId: "slot-1",
          slotIndex: 0,
          x: 0.5,
          y: 0.165,
          widthNorm: 1,
          heightNorm: 0.33,
          aspectRatio: 3,
          rotationDeg: 0,
          activeRange: { startTimeSec: 0, endTimeSec: 8 },
          geometryKeyframes: [],
          mediaAssignments: [],
          clippingMask: { maskType: "none", progression: [] },
          zIndex: 2,
          parentCompositionId: "root",
          motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
          transitionIn: "fade-in",
          transitionOut: "fade-out",
          preferredOrientation: "landscape",
          confidence: 0.95,
        },
        {
          slotId: "slot-2",
          slotIndex: 1,
          x: 0.5,
          y: 0.5,
          widthNorm: 1,
          heightNorm: 0.33,
          aspectRatio: 3,
          rotationDeg: 0,
          activeRange: { startTimeSec: 0, endTimeSec: 8 },
          geometryKeyframes: [],
          mediaAssignments: [],
          clippingMask: { maskType: "none", progression: [] },
          zIndex: 3,
          parentCompositionId: "root",
          motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
          transitionIn: "fade-in",
          transitionOut: "fade-out",
          preferredOrientation: "landscape",
          confidence: 0.95,
        },
        {
          slotId: "slot-3",
          slotIndex: 2,
          x: 0.5,
          y: 0.835,
          widthNorm: 1,
          heightNorm: 0.33,
          aspectRatio: 3,
          rotationDeg: 0,
          activeRange: { startTimeSec: 0, endTimeSec: 8 },
          geometryKeyframes: [],
          mediaAssignments: [],
          clippingMask: { maskType: "none", progression: [] },
          zIndex: 4,
          parentCompositionId: "root",
          motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
          transitionIn: "fade-in",
          transitionOut: "fade-out",
          preferredOrientation: "landscape",
          confidence: 0.95,
        },
      ],
      layoutTimelineSamples: [
        {
          timeSec: 2,
          visibleSlotIds: ["slot-1", "slot-2", "slot-3"],
          regions: [
            { slotId: "slot-1", x: 0.5, y: 0.165, widthNorm: 1, heightNorm: 0.33, zIndex: 2 },
            { slotId: "slot-2", x: 0.5, y: 0.5, widthNorm: 1, heightNorm: 0.33, zIndex: 3 },
            { slotId: "slot-3", x: 0.5, y: 0.835, widthNorm: 1, heightNorm: 0.33, zIndex: 4 },
          ],
        },
      ],
    });

    // Simulate a broken 12-panel collage timeline
    const brokenTimeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["m1", "m2", "m3"],
    });
    brokenTimeline.compositionLayers = Array.from({ length: 12 }, (_, i) => ({
      id: `bad-collage-${i}`,
      kind: "media" as const,
      zIndex: 2 + i,
      startTimeSec: 0,
      endTimeSec: 8,
      widthNorm: 0.25,
      heightNorm: 0.22,
      mediaId: "m1",
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.2 + (i % 3) * 0.3,
          y: 0.2 + Math.floor(i / 3) * 0.2,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "linear" as const,
        },
      ],
    }));

    const report = evaluateReconstructionFidelity(bp, brokenTimeline);
    expect(report.passed).toBe(false);
    expect(report.slotCountMatchRate).toBe(0);
  });

  it("preserves progressive collage detection only for genuine sequential non-split collages", () => {
    const w = 96;
    const h = 128;
    const timestamps = [0, 1, 2, 3, 4, 5, 6];
    const frames = timestamps.map((t) =>
      makeFrame(w, h, (x, y) => {
        if (t >= 2 && x >= 8 && x < 42 && y >= 16 && y < 56) return [180, 120, 90];
        if (t >= 3 && x >= 52 && x < 88 && y >= 16 && y < 56) return [90, 150, 180];
        if (t >= 4 && x >= 8 && x < 42 && y >= 68 && y < 110) return [140, 170, 90];
        if (t >= 5 && x >= 52 && x < 88 && y >= 68 && y < 110) return [190, 110, 160];
        return [12, 10, 14]; // Dark background
      })
    );

    const splits = detectPersistentSplitBoundaries(frames);
    expect(splits.horizontalSplits).toHaveLength(0);
    expect(splits.verticalSplits).toHaveLength(0);

    const collage = analyzePersistentLayersAndCollage(frames, timestamps, 6);
    expect(collage.isProgressiveCollage).toBe(true);
    expect(collage.panels.length).toBeGreaterThanOrEqual(3);
  });

  it("extracts moving media masks, fullscreen, and strips screen-recording social UI", () => {
    const w = 90;
    const h = 160;
    // Moving horizontal-window mask expanding over 3 frames
    const maskFrames = [0.25, 0.55, 0.95].map((frac) =>
      makeFrame(w, h, (_x, y) =>
        Math.abs(y - h / 2) <= (h * frac) / 2 ? [170, 120, 95] : [15, 12, 18]
      )
    );
    const maskGeo = extractMaskProgression(maskFrames, [0, 1, 2]);
    expect(maskGeo.maskType).toBe("horizontal-window");

    // Screen recording with static top/bottom phone bars and changing creative video inside
    const srFrames = [0, 1, 2].map((f) =>
      makeFrame(w, h, (_x, y) => {
        if (y < 22 || y > 136) return [12, 12, 14]; // Static phone status & nav bars
        return [80 + f * 55, 110 + f * 30, 160 - f * 35];
      })
    );
    const content = detectReferenceContentRegion(srFrames, w, h);
    expect(content.contentBox.heightNorm).toBeLessThanOrEqual(0.95);
  });
});
