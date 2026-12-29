import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  computeFrameDelta,
  detectSceneBoundaries,
  extractStylePaletteAndLayout,
  type FrameDeltaMetrics,
} from "@/features/reference-recreation/frameAnalyzer";
import { extractSceneLayers } from "@/features/reference-recreation/layerExtractor";
import { extractLayoutLockedTemplate } from "@/features/reference-recreation/layoutExtractionEngine";
import { analyzePersistentLayersAndCollage } from "@/features/reference-recreation/persistentLayerTracker";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import {
  cropImageDataToRegion,
  detectReferenceContentRegion,
} from "@/features/reference-recreation/referenceContentDetector";
import { renderTimelineFrame } from "@/features/video-engine/canvasRenderer";
import type { CreativeStyleBlueprint, ReferenceSceneSegment } from "@/types/referenceBlueprint";

const FRAMES_DIR =
  "C:/Users/91958/.gemini/antigravity/brain/a2152fef-578d-48ab-b1b4-5e0b46d90c02/scratch/extracted_frames";
const OUT_COMPARISON =
  "C:/Users/91958/.gemini/antigravity/brain/a2152fef-578d-48ab-b1b4-5e0b46d90c02/original-vs-generated-baseline.png";

describe("Fidelity Audit: now-streaming/preview.mp4", () => {
  it("audits extracted frames -> boundaries -> layoutLockedSlots -> compiled timeline -> rendered comparison", async () => {
    const files = fs
      .readdirSync(FRAMES_DIR)
      .filter((f) => f.endsWith(".png"))
      .sort();
    expect(files.length).toBe(25);

    const refDuration = 6.2;
    const step = refDuration / files.length;
    const rawFrames: ImageData[] = [];
    const timestamps: number[] = [];

    for (let i = 0; i < files.length; i++) {
      const img = await loadImage(path.join(FRAMES_DIR, files[i]));
      const c = createCanvas(img.width, img.height);
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      rawFrames.push(ctx.getImageData(0, 0, img.width, img.height) as unknown as ImageData);
      timestamps.push(Number(Math.min(refDuration - 0.04, i * step).toFixed(2)));
    }

    const contentRegion = detectReferenceContentRegion(
      rawFrames.slice(Math.floor(rawFrames.length * 0.15)),
      540,
      960
    );
    const croppedFrames = rawFrames.map((rf) =>
      cropImageDataToRegion(rf, contentRegion.contentBox)
    );

    const deltas: FrameDeltaMetrics[] = croppedFrames.map((f, i) =>
      i === 0
        ? {
            timestampSec: 0,
            mae: 0,
            histDiff: 0,
            lumDelta: 0,
            flashScore: 0,
            centerDiff: 0,
            borderDiff: 0,
            dx: 0,
            dy: 0,
            currLumMean: 128,
          }
        : computeFrameDelta(croppedFrames[i - 1], f, timestamps[i])
    );

    const boundaries = detectSceneBoundaries(deltas, refDuration);
    const collageAnalysis = analyzePersistentLayersAndCollage(
      croppedFrames,
      timestamps,
      refDuration
    );
    const { stylePalette, layoutPattern, textPosition } = extractStylePaletteAndLayout(
      croppedFrames.slice(0, 6)
    );

    const scenes: ReferenceSceneSegment[] = boundaries.map((b, sIdx) => ({
      id: `ref-s-${sIdx + 1}`,
      startTimeSec: b.startTimeSec,
      endTimeSec: b.endTimeSec,
      durationSec: Number((b.endTimeSec - b.startTimeSec).toFixed(2)),
      transitionIn: b.transitionIn,
      transitionConfidence: b.confidence,
      motionType: "slow-zoom-in",
      motionIntensity: 1,
      layoutPattern,
      dominantColors: stylePalette.dominantColors,
      isOpening: sIdx === 0,
      isClosing: sIdx === boundaries.length - 1,
    }));

    const extractedLayers = boundaries.flatMap((b, sIdx) => {
      const midIdx = Math.min(
        croppedFrames.length - 1,
        Math.max(0, Math.round(((b.startTimeSec + b.endTimeSec) * 0.5) / step))
      );
      const ex = extractSceneLayers({
        frame: croppedFrames[midIdx],
        sceneId: `ref-s-${sIdx + 1}`,
        startTimeSec: b.startTimeSec,
        endTimeSec: b.endTimeSec,
        maskGeometry: { maskType: "none", progression: [] },
        slotOffset: sIdx,
        frameStyle: "none",
        isOpening: sIdx === 0,
        isClosing: sIdx === boundaries.length - 1,
      });
      return ex.layers;
    });

    const layoutResult = extractLayoutLockedTemplate({
      frames: croppedFrames,
      timestamps,
      durationSec: refDuration,
      scenes,
      extractedLayers,
      progressivePanels: collageAnalysis.panels,
      isProgressiveCollageCandidate: collageAnalysis.isProgressiveCollage,
    });

    console.log("=== DELTAS ===", JSON.stringify(deltas.map((d) => ({ t: d.timestampSec, mae: Number(d.mae.toFixed(3)), hist: Number(d.histDiff.toFixed(3)), lum: Number(d.currLumMean.toFixed(1)) }))));
    console.log("=== BOUNDARIES ===", JSON.stringify(boundaries));
    console.log("=== COLLAGE ANALYSIS ===", JSON.stringify({ isProgressiveCollage: collageAnalysis.isProgressiveCollage, panelsCount: collageAnalysis.panels.length, isDarkOpening: collageAnalysis.isDarkOpening, panels: collageAnalysis.panels.map((p) => ({ id: p.id, app: p.appearanceTimeSec, dis: p.disappearanceTimeSec, x: p.x, y: p.y, w: p.widthNorm, h: p.heightNorm })) }));
    console.log("=== LAYOUT RESULT ===", JSON.stringify({
      detectedLayoutPattern: layoutResult.detectedLayoutPattern,
      isTrueProgressiveCollage: layoutResult.isTrueProgressiveCollage,
      slots: layoutResult.layoutLockedSlots.map((s) => ({
        id: s.slotId,
        x: s.x,
        y: s.y,
        w: s.widthNorm,
        h: s.heightNorm,
        range: s.activeRange,
        z: s.zIndex,
      })),
      textOverlays: layoutResult.extractedTextOverlays,
      uncertain: layoutResult.uncertainExtraction,
    }));

    const bp: CreativeStyleBlueprint = {
      blueprintId: "bp-audit",
      sourceType: "local_video",
      recreationMode: "match_reference",
      referenceDurationSec: refDuration,
      recommendedOutputDurationSec: refDuration,
      aspectRatio: contentRegion.contentAspectRatio,
      visualMood: "cinematic",
      stylePalette,
      scenes,
      layoutPatterns: [layoutResult.detectedLayoutPattern],
      motionPrimitives: ["slow-zoom-in"],
      transitionSequence: ["fade"],
      beatMarkersSec: [],
      suggestedBpm: 98,
      typography: {
        hasOpeningTitle: layoutResult.extractedTextOverlays.length > 0,
        hasClosingMessage: false,
        position: textPosition,
        fontCategory: "serif",
        textColor: stylePalette.textColor,
        entranceTimingSec: 0.3,
      },
      openingStructure: "",
      closingStructure: "",
      recommendedMediaCount: layoutResult.layoutLockedSlots.length,
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: { sceneDetection: 0.8, transitionClassification: 0.8, motionAnalysis: 0.8, layoutAnalysis: 0.8, overall: 0.8 },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      extractedLayers,
      isProgressiveCollage: layoutResult.isTrueProgressiveCollage,
      persistentTitle: collageAnalysis.persistentTitle,
      progressivePanels: layoutResult.isTrueProgressiveCollage ? collageAnalysis.panels : [],
      layoutLockedSlots: layoutResult.layoutLockedSlots,
      extractedTextOverlays: layoutResult.extractedTextOverlays,
      proceduralOverlays: layoutResult.proceduralOverlays,
      summaryText: "",
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: [],
    });

    // Render side-by-side comparison at 5 key timestamps: [0.74, 1.98, 3.22, 3.97, 5.21]
    const sampleIdx = [3, 8, 13, 16, 21];
    const tileW = 140;
    const tileH = 248;
    const pad = 12;
    const sheet = createCanvas(sampleIdx.length * tileW + (sampleIdx.length + 1) * pad, 2 * tileH + 3 * pad + 40);
    const sctx = sheet.getContext("2d");
    sctx.fillStyle = "#FAF6EF";
    sctx.fillRect(0, 0, sheet.width, sheet.height);

    const frameCanvas = createCanvas(720, 1280);
    const fctx = frameCanvas.getContext("2d") as unknown as CanvasRenderingContext2D;

    for (let i = 0; i < sampleIdx.length; i++) {
      const idx = sampleIdx[i];
      const t = timestamps[idx];
      const x = pad + i * (tileW + pad);

      // Top row: Original
      const origImg = await loadImage(path.join(FRAMES_DIR, files[idx]));
      sctx.drawImage(origImg, x, pad + 20, tileW, tileH);
      sctx.fillStyle = "#392C49";
      sctx.font = "bold 12px sans-serif";
      sctx.fillText(`Orig @ ${t.toFixed(2)}s`, x + 4, pad + 14);

      // Bottom row: Generated
      renderTimelineFrame(fctx, timeline, t, new Map());
      sctx.drawImage(frameCanvas as unknown as Parameters<typeof sctx.drawImage>[0], x, 2 * pad + tileH + 34, tileW, tileH);
      sctx.fillText(`Gen @ ${t.toFixed(2)}s`, x + 4, 2 * pad + tileH + 28);
    }

    fs.writeFileSync(OUT_COMPARISON, sheet.toBuffer("image/png"));
  });
});
