import { describe, expect, it } from "vitest";
import templatesData from "@/data/templates.json";
import { parsePhotoFramingVoiceCommand } from "@/features/ai-director/directorClient";
import { estimateSubjectFromImageData } from "@/features/media-analysis/faceDetector";
import {
  applyIntelligentFittingToLayers,
  computeIntelligentPhotoFit,
  selectPhotosForMosaicSlots,
} from "@/features/media-analysis/photoFittingEngine";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import { applyTimelineOperation } from "@/features/timeline/operations";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { LocalMediaItem, Template } from "@/types/template";

const ALL_TEMPLATES = templatesData as Template[];

function makeAnalysis(
  mediaId: string,
  width: number,
  height: number,
  faces: MediaAnalysisResult["faces"]
): MediaAnalysisResult {
  const fit = computeIntelligentPhotoFit({
    imageWidth: width,
    imageHeight: height,
    faces,
  });
  return {
    mediaId,
    mediaType: "image",
    width,
    height,
    aspectRatio: width / height,
    orientation: width > height ? "landscape" : "portrait",
    faces,
    faceCount: faces.length,
    subjectRegion: fit.cropRegion,
    sharpnessScore: 80,
    brightnessScore: 60,
    contrastScore: 60,
    exposureStatus: "normal",
    colorPalette: ["#FAF6EF"],
    similarityFingerprint: mediaId,
    recommendedCrop: fit.cropRegion,
    qualityWarnings: [],
    recommendedColorAdjustment: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 },
    importance: "normal",
    analysisConfidence: 0.9,
  };
}

function makeMedia(id: string): LocalMediaItem {
  return {
    id,
    file: new File([], `${id}.jpg`, { type: "image/jpeg" }),
    name: `${id}.jpg`,
    sizeBytes: 2048,
    mimeType: "image/jpeg",
    previewUrl: "/templates/press-play/assets/life-portrait.jpg",
    mediaType: "image",
  };
}

describe("Phase 9.1 Intelligent Face-Safe Composition", () => {
  it("preserves a face near the top or edge of a photograph", () => {
    // Face near very top of a tall portrait inside a square/landscape layer
    const topFace = computeIntelligentPhotoFit({
      imageWidth: 900,
      imageHeight: 1600,
      frameWidthNorm: 0.8,
      frameHeightNorm: 0.45,
      canvasAspectRatio: 9 / 16,
      faces: [{ x: 0.38, y: 0.05, width: 0.22, height: 0.14, confidence: 0.9 }],
    });
    expect(topFace.crop.focalY).toBeLessThanOrEqual(0.3);

    // Face near left edge of a wide landscape photo inside a 9:16 portrait slot
    const edgeFace = computeIntelligentPhotoFit({
      imageWidth: 1600,
      imageHeight: 900,
      frameWidthNorm: 1,
      frameHeightNorm: 1,
      canvasAspectRatio: 9 / 16,
      faces: [{ x: 0.04, y: 0.22, width: 0.14, height: 0.22, confidence: 0.9 }],
    });
    expect(edgeFace.crop.focalX).toBeLessThan(0.25);
  });

  it("switches to contain-blur for large family groups and two people far apart", () => {
    // Large family group across full width
    const groupFit = computeIntelligentPhotoFit({
      imageWidth: 1920,
      imageHeight: 1080,
      frameWidthNorm: 1,
      frameHeightNorm: 1,
      canvasAspectRatio: 9 / 16,
      faces: [
        { x: 0.08, y: 0.25, width: 0.1, height: 0.16, confidence: 0.9 },
        { x: 0.28, y: 0.22, width: 0.1, height: 0.16, confidence: 0.9 },
        { x: 0.48, y: 0.24, width: 0.1, height: 0.16, confidence: 0.9 },
        { x: 0.68, y: 0.23, width: 0.1, height: 0.16, confidence: 0.9 },
        { x: 0.84, y: 0.25, width: 0.1, height: 0.16, confidence: 0.9 },
      ],
    });
    expect(groupFit.containBlur).toBe(true);
    expect(groupFit.crop.mode).toBe("contain");

    // Two people standing far apart
    const farApartFit = computeIntelligentPhotoFit({
      imageWidth: 1600,
      imageHeight: 1000,
      frameWidthNorm: 1,
      frameHeightNorm: 1,
      canvasAspectRatio: 9 / 16,
      faces: [
        { x: 0.08, y: 0.2, width: 0.12, height: 0.18, confidence: 0.9 },
        { x: 0.78, y: 0.22, width: 0.12, height: 0.18, confidence: 0.9 },
      ],
    });
    expect(farApartFit.containBlur).toBe(true);
  });

  it("protects full-body portraits in horizontal strips and handles no-face landscapes", () => {
    const fullBodyInStrip = computeIntelligentPhotoFit({
      imageWidth: 900,
      imageHeight: 1600,
      frameWidthNorm: 1,
      frameHeightNorm: 0.35,
      canvasAspectRatio: 9 / 16,
      maskType: "horizontal-window",
      faces: [
        { x: 0.4, y: 0.12, width: 0.2, height: 0.16, confidence: 0.9 },
        { x: 0.38, y: 0.55, width: 0.24, height: 0.22, confidence: 0.85 },
      ],
    });
    expect(fullBodyInStrip.containBlur).toBe(true);

    const scenicNoFace = computeIntelligentPhotoFit({
      imageWidth: 1600,
      imageHeight: 900,
      frameWidthNorm: 1,
      frameHeightNorm: 1,
      canvasAspectRatio: 9 / 16,
      faces: [],
    });
    expect(scenicNoFace.containBlur).toBe(false);
    expect(scenicNoFace.crop.mode).toBe("cover");
    expect(scenicNoFace.crop.focalX).toBe(0.5);
  });

  it("rejects flat warm walls as uncertain detection and detects separated faces", () => {
    const W = 96;
    const H = 96;
    // Flat warm wall (no facial contrast)
    const wallData = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H * 4; i += 4) {
      wallData[i] = 210;
      wallData[i + 1] = 165;
      wallData[i + 2] = 135;
      wallData[i + 3] = 255;
    }
    const wallRes = estimateSubjectFromImageData({ width: W, height: H, data: wallData } as unknown as ImageData);
    expect(wallRes.faces.length).toBe(0);

    // Two separated textured warm face regions
    const twoFaces = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) * 4;
        const inLeft = x >= 10 && x <= 24 && y >= 14 && y <= 32;
        const inRight = x >= 70 && x <= 84 && y >= 14 && y <= 32;
        if (inLeft || inRight) {
          const tex = (x + y) % 2 === 0 ? 225 : 175;
          twoFaces[idx] = tex;
          twoFaces[idx + 1] = tex - 45;
          twoFaces[idx + 2] = tex - 75;
        } else {
          twoFaces[idx] = 24;
          twoFaces[idx + 1] = 30;
          twoFaces[idx + 2] = 45;
        }
        twoFaces[idx + 3] = 255;
      }
    }
    const twoRes = estimateSubjectFromImageData({ width: W, height: H, data: twoFaces } as unknown as ImageData);
    expect(twoRes.faces.length).toBeGreaterThanOrEqual(2);
    expect(twoRes.faces.some((f) => f.x < 0.35)).toBe(true);
    expect(twoRes.faces.some((f) => f.x > 0.6)).toBe(true);
  });

  it("prioritizes portraits for small mosaic tiles and applies face-safe fitting across all 12 templates", () => {
    const portraitItem = makeMedia("portrait-1");
    const groupItem = makeMedia("group-1");
    const analyses: Record<string, MediaAnalysisResult> = {
      "portrait-1": makeAnalysis("portrait-1", 900, 1200, [
        { x: 0.35, y: 0.1, width: 0.25, height: 0.2, confidence: 0.92 },
      ]),
      "group-1": makeAnalysis("group-1", 1920, 1080, [
        { x: 0.1, y: 0.25, width: 0.12, height: 0.18, confidence: 0.9 },
        { x: 0.45, y: 0.25, width: 0.12, height: 0.18, confidence: 0.9 },
        { x: 0.8, y: 0.25, width: 0.12, height: 0.18, confidence: 0.9 },
      ]),
    };

    const mosaicPool = selectPhotosForMosaicSlots([groupItem, portraitItem], analyses, true);
    expect(mosaicPool[0].id).toBe("portrait-1");

    // Verify all 12 templates wire crop onto media layers
    for (const tpl of ALL_TEMPLATES) {
      const tl = buildAdaptiveTimeline({
        template: tpl,
        mediaItems: [portraitItem, groupItem],
        mediaAnalyses: analyses,
        occasionId: "family-memories",
      });
      const mediaLayers = (tl.compositionLayers ?? []).filter((l) => l.kind === "media");
      expect(mediaLayers.length).toBeGreaterThan(0);
      expect(mediaLayers.every((l) => l.crop !== undefined)).toBe(true);
    }

    // Verify applyIntelligentFittingToLayers caps excessive zoom on face layers
    const zoomed = applyIntelligentFittingToLayers(
      [
        {
          id: "zoom-test",
          kind: "media",
          zIndex: 10,
          startTimeSec: 0,
          endTimeSec: 3,
          widthNorm: 1,
          heightNorm: 1,
          mediaId: "portrait-1",
          keyframes: [
            { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
            { timeOffsetSec: 3, x: 0.5, y: 0.5, scale: 1.35, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          ],
        },
      ],
      analyses,
      9 / 16
    );
    expect(zoomed[0].keyframes[1].scale).toBeLessThanOrEqual(1.12);
  });

  it("supports voice framing commands, manual ADJUST_PHOTO_FIT, and reference recreation fitting", () => {
    const dontCrop = parsePhotoFramingVoiceCommand("Don't crop my face");
    expect(dontCrop?.op).toEqual({ type: "ADJUST_PHOTO_FIT", mode: "contain" });

    const hindiCmd = parsePhotoFramingVoiceCommand("Sabke faces dikhne chahiye");
    expect(hindiCmd?.op).toEqual({ type: "ADJUST_PHOTO_FIT", mode: "contain" });

    const moveDown = parsePhotoFramingVoiceCommand("Move this photo slightly down");
    expect(moveDown?.op.type).toBe("ADJUST_PHOTO_FIT");

    const tpl = ALL_TEMPLATES[0];
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: [makeMedia("p1"), makeMedia("p2")],
    });
    const updated = applyTimelineOperation(tl, {
      type: "ADJUST_PHOTO_FIT",
      mediaId: "p1",
      mode: "contain",
    });
    const p1Layers = (updated.compositionLayers ?? []).filter((l) => l.mediaId === "p1");
    expect(p1Layers.every((l) => l.crop?.mode === "contain")).toBe(true);

    // Reference recreation preserves geometry while fitting user photos
    const bp: CreativeStyleBlueprint = {
      blueprintId: "bp-ref-fit",
      sourceType: "local_video",
      recreationMode: "match_reference",
      referenceDurationSec: 8,
      recommendedOutputDurationSec: 8,
      aspectRatio: "9:16",
      visualMood: "emotional",
      stylePalette: {
        dominantColors: ["#16111B"],
        backgroundColor: "#16111B",
        textColor: "#FAF6EF",
        temperature: "warm",
        brightness: 50,
        contrast: 55,
        saturation: 50,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes: [
        {
          id: "s1",
          startTimeSec: 0,
          endTimeSec: 8,
          durationSec: 8,
          transitionIn: "fade-in",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#16111B"],
        },
      ],
      extractedLayers: [
        {
          id: "l1",
          slotIndex: 0,
          layerType: "media",
          x: 0.5,
          y: 0.5,
          widthNorm: 0.9,
          heightNorm: 0.7,
          rotationDeg: 0,
          opacity: 1,
          zIndex: 2,
          startTimeSec: 0,
          endTimeSec: 8,
          frameStyle: "none",
          mask: { maskType: "none", progression: [] },
          keyframes: [],
          confidence: 0.9,
        },
      ],
      layoutPatterns: ["fullscreen"],
      motionPrimitives: ["ken-burns"],
      transitionSequence: ["fade"],
      beatMarkersSec: [],
      suggestedBpm: 80,
      typography: {
        hasOpeningTitle: false,
        hasClosingMessage: false,
        position: "bottom",
        fontCategory: "serif",
        textColor: "#FAF6EF",
        entranceTimingSec: 0.3,
      },
      openingStructure: "Open",
      closingStructure: "Close",
      recommendedMediaCount: 1,
      compatibleMediaTypes: ["image"],
      confidenceScores: {
        sceneDetection: 0.9,
        transitionClassification: 0.9,
        motionAnalysis: 0.9,
        layoutAnalysis: 0.9,
        overall: 0.9,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: "Ref",
    };

    const refTl = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["group-1"],
      mediaAnalyses: {
        "group-1": makeAnalysis("group-1", 1920, 1080, [
          { x: 0.1, y: 0.2, width: 0.12, height: 0.18, confidence: 0.9 },
          { x: 0.5, y: 0.2, width: 0.12, height: 0.18, confidence: 0.9 },
          { x: 0.82, y: 0.2, width: 0.12, height: 0.18, confidence: 0.9 },
        ]),
      },
    });
    const refLayer = refTl.compositionLayers?.find((l) => l.kind === "media");
    expect(refLayer?.widthNorm).toBe(0.9);
    expect(refLayer?.heightNorm).toBe(0.7);
    expect(refLayer?.crop?.mode).toBe("contain");
  });
});
