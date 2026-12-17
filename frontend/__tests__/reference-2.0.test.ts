import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import {
  extractLayoutLockedTemplate,
  measureSlotInternalMotion,
} from "@/features/reference-recreation/layoutExtractionEngine";
import { validateAndFuseSemanticHints } from "@/features/reference-recreation/hybridReferenceAnalyzer";
import { evaluateRenderedFramesFidelity } from "@/features/reference-recreation/fidelityEvaluator";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

function toImageData(canvas: HTMLCanvasElement | ReturnType<typeof createCanvas>): ImageData {
  const ctx = (canvas as unknown as HTMLCanvasElement).getContext("2d")!;
  const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    data: raw.data,
    width: raw.width,
    height: raw.height,
    colorSpace: "srgb",
  } as unknown as ImageData;
}

describe("Universal Reference Reconstruction 2.0", () => {
  it("extracts time-varying per-scene layouts (fullscreen -> 2x3 grid -> fullscreen)", () => {
    const w = 180;
    const h = 320;
    const frames: ImageData[] = [];
    const timestamps: number[] = [];
    for (let i = 0; i < 12; i++) {
      const t = i * 0.8;
      timestamps.push(t);
      const c = createCanvas(w, h) as unknown as HTMLCanvasElement;
      const ctx = c.getContext("2d")!;
      if (t < 3.0) {
        // Full-bleed gradient (no inset border)
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, "#3B2820");
        grad.addColorStop(1, "#D9B87A");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (t < 6.0) {
        ctx.fillStyle = "#0E0E12";
        ctx.fillRect(0, 0, w, h);
        const gap = 8;
        const cw = (w - gap * 3) / 2;
        const ch = (h - gap * 4) / 3;
        for (let r = 0; r < 3; r++) {
          for (let col = 0; col < 2; col++) {
            ctx.fillStyle = `rgb(${60 + r * 45}, ${70 + col * 55}, 120)`;
            ctx.fillRect(gap + col * (cw + gap), gap + r * (ch + gap), cw, ch);
          }
        }
      } else {
        // Full-bleed gradient finale
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, "#222226");
        grad.addColorStop(1, "#CFCFD6");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      frames.push(toImageData(c));
    }

    const result = extractLayoutLockedTemplate({
      frames,
      timestamps,
      durationSec: 9.0,
      scenes: [
        {
          id: "s1",
          startTimeSec: 0,
          endTimeSec: 3.0,
          durationSec: 3.0,
          transitionIn: "fade-in",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#1B1917"],
        },
        {
          id: "s2",
          startTimeSec: 3.0,
          endTimeSec: 6.0,
          durationSec: 3.0,
          transitionIn: "hard-cut",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 0.5,
          layoutPattern: "photo-grid",
          dominantColors: ["#0E0E12"],
        },
        {
          id: "s3",
          startTimeSec: 6.0,
          endTimeSec: 9.0,
          durationSec: 3.0,
          transitionIn: "cross-dissolve",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#222226"],
        },
      ],
      extractedLayers: [],
      progressivePanels: [],
      isProgressiveCollageCandidate: false,
    });

    expect(result.layoutLockedSlots.length).toBe(8);
    const s2Slots = result.layoutLockedSlots.filter(
      (s) => s.activeRange.startTimeSec >= 2.9 && s.activeRange.endTimeSec <= 6.1
    );
    expect(s2Slots.length).toBe(6);
  });

  it("distinguishes moving video slots from static slots via measureSlotInternalMotion", () => {
    const w = 160;
    const h = 240;
    const frames: ImageData[] = [];
    const timestamps: number[] = [];
    for (let i = 0; i < 10; i++) {
      timestamps.push(i * 0.5);
      const c = createCanvas(w, h) as unknown as HTMLCanvasElement;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#182028";
      ctx.fillRect(0, 0, w, h);
      // Top half: moving circle simulating video motion
      ctx.fillStyle = "#E6B87A";
      ctx.beginPath();
      ctx.arc(20 + i * 13, 60, 22, 0, Math.PI * 2);
      ctx.fill();
      // Bottom half: completely static rectangle
      ctx.fillStyle = "#6C8EA4";
      ctx.fillRect(20, 150, 120, 60);
      frames.push(toImageData(c));
    }

    const topMotion = measureSlotInternalMotion(
      frames,
      timestamps,
      { x: 0.5, y: 0.25, widthNorm: 1, heightNorm: 0.5 },
      0,
      4.5
    );
    const bottomMotion = measureSlotInternalMotion(
      frames,
      timestamps,
      { x: 0.5, y: 0.75, widthNorm: 1, heightNorm: 0.5 },
      0,
      4.5
    );

    expect(topMotion.isVideoSlot).toBe(true);
    expect(topMotion.mediaType).toBe("video");
    expect(bottomMotion.isVideoSlot).toBe(false);
    expect(bottomMotion.mediaType).toBe("image");
  });

  it("validates AI semantic hints against CV scenes without overriding CV slot counts", () => {
    const baseBp: CreativeStyleBlueprint = {
      blueprintId: "test-hybrid",
      sourceType: "local_video",
      referenceDurationSec: 10,
      recommendedOutputDurationSec: 10,
      aspectRatio: "9:16",
      visualMood: "emotional",
      stylePalette: {
        dominantColors: ["#111111", "#222222", "#E6C78A"],
        backgroundColor: "#000000",
        textColor: "#FFFFFF",
        temperature: "warm",
        brightness: 30,
        contrast: 75,
        saturation: 45,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes: [
        {
          id: "sc-1",
          startTimeSec: 0,
          endTimeSec: 5,
          durationSec: 5,
          transitionIn: "unknown",
          transitionConfidence: 0.4,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "multi-panel",
          dominantColors: ["#111111"],
        },
      ],
      layoutPatterns: ["multi-panel"],
      motionPrimitives: ["ken-burns"],
      transitionSequence: ["fade"],
      beatMarkersSec: [0, 2.5, 5],
      suggestedBpm: 110,
      typography: {
        hasOpeningTitle: false,
        hasClosingMessage: false,
        position: "center",
        fontCategory: "serif",
        textColor: "#FFFFFF",
        entranceTimingSec: 0.3,
      },
      openingStructure: "Multi-panel",
      closingStructure: "Multi-panel",
      recommendedMediaCount: 3,
      compatibleMediaTypes: ["image"],
      confidenceScores: {
        sceneDetection: 0.85,
        transitionClassification: 0.5,
        motionAnalysis: 0.8,
        layoutAnalysis: 0.9,
        overall: 0.76,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: "Test",
    };

    const fused = validateAndFuseSemanticHints(baseBp, {
      used_gemini: true,
      detected_objects: [],
      layout_hint: "multi-panel",
      creative_notes: "Validated scene transition",
      unsupported_effects: ["3D particle burst"],
      scene_hints: [
        {
          start_ratio: 0,
          end_ratio: 0.5,
          layout_type: "collage",
          slot_count: 12, // Should NOT override CV
          motion_type: "gentle-zoom",
          transition_type: "zoom-in",
          has_video_motion: false,
        },
      ],
    });

    expect(fused.enhancedMultimodalUsed).toBe(true);
    expect(fused.scenes[0].transitionIn).toBe("zoom-in");
    expect(fused.unsupportedCharacteristics).toContain("3D particle burst");
    expect(fused.recommendedMediaCount).toBe(3); // CV count preserved
  });

  it("evaluates independent rendered-frame fidelity with per-dimension scores", () => {
    const c1 = createCanvas(90, 160) as unknown as HTMLCanvasElement;
    const ctx1 = c1.getContext("2d")!;
    ctx1.fillStyle = "#101014";
    ctx1.fillRect(0, 0, 90, 160);
    ctx1.fillStyle = "#E6C78A";
    ctx1.fillRect(10, 15, 70, 130);
    const frame = toImageData(c1);

    const bp: CreativeStyleBlueprint = {
      blueprintId: "eval-test",
      sourceType: "local_video",
      referenceDurationSec: 6,
      recommendedOutputDurationSec: 6,
      aspectRatio: "9:16",
      visualMood: "emotional",
      stylePalette: {
        dominantColors: ["#101014", "#222222", "#E6C78A"],
        backgroundColor: "#101014",
        textColor: "#FFF",
        temperature: "warm",
        brightness: 35,
        contrast: 70,
        saturation: 40,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes: [
        {
          id: "s1",
          startTimeSec: 0,
          endTimeSec: 6,
          durationSec: 6,
          transitionIn: "fade-in",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#101014"],
        },
      ],
      layoutPatterns: ["fullscreen"],
      motionPrimitives: ["ken-burns"],
      transitionSequence: ["fade"],
      beatMarkersSec: [0, 3],
      suggestedBpm: 100,
      typography: {
        hasOpeningTitle: false,
        hasClosingMessage: false,
        position: "center",
        fontCategory: "serif",
        textColor: "#FFF",
        entranceTimingSec: 0.3,
      },
      openingStructure: "Fullscreen",
      closingStructure: "Fullscreen",
      recommendedMediaCount: 1,
      compatibleMediaTypes: ["image"],
      confidenceScores: {
        sceneDetection: 0.9,
        transitionClassification: 0.9,
        motionAnalysis: 0.85,
        layoutAnalysis: 0.9,
        overall: 0.89,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: "Eval",
      recreationMode: "match_reference",
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["m1"],
      preferences: { recreationMode: "match_reference", keepLayout: true },
    });

    const report = evaluateRenderedFramesFidelity({
      refFrames: [frame],
      renderedFrames: [frame],
      blueprint: bp,
      timeline,
    });

    expect(report.evaluationMode).toBe("rendered-frames");
    expect(report.framePixelIoU).toBe(1);
    expect(report.frameEdgeOverlap).toBe(1);
    expect(report.layoutFidelity).toBeGreaterThanOrEqual(0.9);
    expect(report.timingFidelity).toBeGreaterThan(0.8);
  });

  it("provides distinct non-repeating themed sample images across all theme folders", () => {
    const themesRoot = path.resolve(process.cwd(), "public", "samples", "themes");
    const themeFolders = fs.readdirSync(themesRoot);
    expect(themeFolders.length).toBeGreaterThanOrEqual(6);

    const seenNames = new Set<string>();
    for (const folder of themeFolders) {
      const files = fs.readdirSync(path.join(themesRoot, folder)).filter((f) => /\.jpe?g$/i.test(f));
      expect(files.length).toBeGreaterThanOrEqual(8);
      for (const f of files) {
        expect(seenNames.has(f)).toBe(false);
        seenNames.add(f);
      }
    }
  });
});
