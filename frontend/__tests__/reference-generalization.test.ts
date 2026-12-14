import { describe, expect, it } from "vitest";
import { detectReferenceContentRegion } from "@/features/reference-recreation/referenceContentDetector";
import { analyzePersistentLayersAndCollage } from "@/features/reference-recreation/persistentLayerTracker";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

function makeSolidFrame(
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
  return { width, height, data } as unknown as ImageData;
}

describe("Reference Recreation Generalization", () => {
  it("isolates horizontal creative content inside a portrait screen recording", () => {
    const W = 72;
    const H = 160;
    // Simulate 8 frames where only y in [50..92] (~0.31..0.58) changes; status bar & bottom bar stay static
    const frames: ImageData[] = [];
    for (let f = 0; f < 8; f++) {
      frames.push(
        makeSolidFrame(W, H, (x, y) => {
          if (y < 10) return [220, 220, 220]; // static phone status bar
          if (y > 130) return [30, 30, 30]; // static bottom caption bar
          if (y >= 52 && y <= 92 && x < 62) {
            // active 16:9 creative band
            const v = (f * 35 + x * 2) % 240;
            return [v, (v + 40) % 255, 120];
          }
          return [5, 5, 5]; // black letterboxing
        })
      );
    }

    const region = detectReferenceContentRegion(frames, 384, 848);
    expect(region.isScreenRecording).toBe(true);
    expect(region.contentAspectRatio).toBe("16:9");
    expect(region.contentBox.yNorm).toBeGreaterThan(0.25);
    expect(region.contentBox.heightNorm).toBeLessThan(0.45);
    expect(region.excludedRegions.length).toBeGreaterThan(0);
  });

  it("does not crop a genuine full-frame vertical video", () => {
    const W = 72;
    const H = 128;
    const frames: ImageData[] = [];
    for (let f = 0; f < 6; f++) {
      frames.push(
        makeSolidFrame(W, H, (x, y) => {
          const v = (f * 45 + x + y) % 250;
          return [v, 140, 180];
        })
      );
    }

    const region = detectReferenceContentRegion(frames, 720, 1280);
    expect(region.isScreenRecording).toBe(false);
    expect(region.contentAspectRatio).toBe("9:16");
    expect(region.contentBox.heightNorm).toBe(1);
  });

  it("tracks persistent photo panels and closing full-width cut in a progressive collage", () => {
    const W = 96;
    const H = 54;
    const timestamps = [0, 0.5, 1.0, 1.8, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5];
    const frames = timestamps.map((t) =>
      makeSolidFrame(W, H, (x, y) => {
        if (t >= 9.0) {
          // Final full-width cut
          return [210, 195, 180];
        }
        // Panel 1: top-left from t >= 4.5
        if (t >= 4.5 && x < 34 && y < 24) return [190, 140, 110];
        // Panel 2: bottom-right from t >= 5.5
        if (t >= 5.5 && x >= 60 && y >= 28) return [150, 180, 140];
        // Panel 3: top-right from t >= 6.5
        if (t >= 6.5 && x >= 60 && y < 24) return [140, 150, 200];
        // Panel 4: bottom-left from t >= 7.5
        if (t >= 7.5 && x < 34 && y >= 28) return [200, 170, 120];
        // Persistent central bright title from t >= 1.5
        if (t >= 1.5 && x >= 36 && x <= 58 && y >= 20 && y <= 34) {
          return [235, 210, 160];
        }
        return [10, 8, 9];
      })
    );

    const collage = analyzePersistentLayersAndCollage(frames, timestamps, 10);
    expect(collage.isDarkOpening).toBe(true);
    expect(collage.isProgressiveCollage).toBe(true);
    expect(collage.panels.length).toBeGreaterThanOrEqual(3);
    expect(collage.closingClipStartSec).toBe(9.5);
    expect(collage.persistentTitle).toBeDefined();

    // Every panel stays visible until the closing cut
    for (const p of collage.panels) {
      expect(p.disappearanceTimeSec).toBe(9.5);
    }
  });

  it("compiles Progressive Collage Assembly with persistent title and aspect ratio override", () => {
    const bp: CreativeStyleBlueprint = {
      blueprintId: "bp-gen-1",
      sourceType: "screen_recording",
      recreationMode: "match_reference",
      referenceDurationSec: 15,
      recommendedOutputDurationSec: 15,
      aspectRatio: "16:9",
      visualMood: "cinematic",
      stylePalette: {
        dominantColors: ["#0B090A", "#E8CFA0"],
        backgroundColor: "#0B090A",
        textColor: "#E8CFA0",
        temperature: "warm",
        brightness: 35,
        contrast: 70,
        saturation: 45,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes: [],
      layoutPatterns: ["collage", "layered"],
      motionPrimitives: ["pop-in"],
      transitionSequence: ["fade"],
      beatMarkersSec: [],
      suggestedBpm: 96,
      typography: {
        hasOpeningTitle: true,
        hasClosingMessage: false,
        position: "center",
        fontCategory: "serif",
        textColor: "#E8CFA0",
        entranceTimingSec: 0.4,
      },
      openingStructure: "Dark editorial title reveal",
      closingStructure: "Full-width highlight clip",
      recommendedMediaCount: 5,
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.9,
        transitionClassification: 0.9,
        motionAnalysis: 0.85,
        layoutAnalysis: 0.9,
        overall: 0.89,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      isProgressiveCollage: true,
      persistentTitle: {
        primaryText: "HAPPY",
        secondaryLine: "BIRTHDAY",
        subtitleText: "Celebrating you",
        color: "#E8CFA0",
        fontCategory: "serif",
        startTimeSec: 0,
        endTimeSec: 13.5,
        revealDurationSec: 1.6,
        xNorm: 0.5,
        yNorm: 0.5,
      },
      progressivePanels: [
        {
          id: "p1",
          slotIndex: 0,
          x: 0.25,
          y: 0.28,
          widthNorm: 0.32,
          heightNorm: 0.36,
          appearanceTimeSec: 4.5,
          disappearanceTimeSec: 13.5,
          zIndex: 2,
          revealAnimation: "pop-in",
          opacity: 1,
        },
        {
          id: "p2",
          slotIndex: 1,
          x: 0.75,
          y: 0.7,
          widthNorm: 0.32,
          heightNorm: 0.36,
          appearanceTimeSec: 5.5,
          disappearanceTimeSec: 13.5,
          zIndex: 3,
          revealAnimation: "fade-in",
          opacity: 1,
        },
      ],
      closingClipStartSec: 13.5,
      summaryText: "Progressive collage",
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["u1", "u2", "u3"],
      occasionId: "anniversary",
      preferences: {
        keepTransitions: true,
        keepSpeed: true,
        keepColors: true,
        keepLayout: true,
        keepOpening: true,
        keepEnding: true,
        simplerMode: false,
        aspectRatioOverride: "9:16",
      },
    });

    expect(timeline.aspectRatio).toBe("9:16");
    expect(timeline.compositionLayers?.some((l) => l.id === "ref-persistent-title")).toBe(true);
    expect(timeline.compositionLayers?.some((l) => l.id === "ref-collage-closing-clip")).toBe(true);
    const panel1 = timeline.compositionLayers?.find((l) => l.id === "ref-collage-p1");
    expect(panel1?.startTimeSec).toBe(4.5);
    expect(panel1?.endTimeSec).toBe(13.5);
  });
});
