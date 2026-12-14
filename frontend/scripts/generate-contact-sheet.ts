import fs from "node:fs";
import path from "node:path";
import { createCanvas, ImageData as NapiImageData, loadImage } from "@napi-rs/canvas";
import { extractLayoutLockedTemplate } from "../features/reference-recreation/layoutExtractionEngine";
import { refineReconstructionIteratively } from "../features/reference-recreation/fidelityEvaluator";
import { renderTimelineFrame, type MediaElement } from "../features/video-engine/canvasRenderer";
import type { CreativeStyleBlueprint, ReferenceSceneSegment } from "../types/referenceBlueprint";

if (typeof globalThis.ImageData === "undefined") {
  (globalThis as unknown as Record<string, unknown>).ImageData = NapiImageData;
}
if (typeof globalThis.document === "undefined") {
  (globalThis as unknown as Record<string, unknown>).document = {
    createElement: (tag: string) => {
      if (tag === "canvas") return createCanvas(360, 640);
      return {};
    },
  };
}

const FRONTEND_DIR = path.resolve(__dirname, "..");
const SAMPLES_DIR = path.join(FRONTEND_DIR, "public", "samples", "flagship");

function makeSyntheticThreePanelFrame(w: number, h: number, t: number): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let rgb: [number, number, number];
      if (y < Math.floor(h / 3)) {
        rgb = t < 2.5 ? [175, 110, 95] : [80, 140, 185];
      } else if (y < Math.floor((2 * h) / 3)) {
        rgb = t < 4.5 ? [85, 155, 115] : [195, 155, 85];
      } else {
        rgb = t < 6.0 ? [125, 95, 175] : [205, 105, 140];
      }
      const i = (y * w + x) * 4;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
  return new NapiImageData(data, w, h) as unknown as ImageData;
}

async function main() {
  const outPath =
    process.argv[2] ||
    path.join(FRONTEND_DIR, ".tmp-contact-sheet.png");

  const timestamps = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const refFrames = timestamps.map((t) => makeSyntheticThreePanelFrame(90, 160, t));
  const scenes: ReferenceSceneSegment[] = [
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

  const layout = extractLayoutLockedTemplate({
    frames: refFrames,
    timestamps,
    durationSec: 8,
    scenes,
    extractedLayers: [],
  });

  const bp: CreativeStyleBlueprint = {
    blueprintId: "bp-contact-sheet",
    sourceType: "local_video",
    recreationMode: "match_reference",
    referenceDurationSec: 8,
    recommendedOutputDurationSec: 8,
    aspectRatio: "9:16",
    visualMood: "emotional",
    stylePalette: {
      dominantColors: ["#FAF6EF", "#5B3E96"],
      backgroundColor: "#141019",
      textColor: "#FAF6EF",
      temperature: "warm",
      brightness: 60,
      contrast: 50,
      saturation: 50,
      isMonochrome: false,
      isPastel: false,
      isVintage: false,
      isDarkCinematic: false,
    },
    scenes,
    layoutPatterns: [layout.detectedLayoutPattern],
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
    closingStructure: "Original",
    recommendedMediaCount: 6,
    compatibleMediaTypes: ["image"],
    confidenceScores: {
      sceneDetection: 0.9,
      transitionClassification: 0.9,
      motionAnalysis: 0.85,
      layoutAnalysis: 0.95,
      overall: 0.9,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    summaryText: "3-panel layout-locked",
    layoutLockedSlots: layout.layoutLockedSlots,
    layoutTimelineSamples: layout.layoutTimelineSamples,
    extractedTextOverlays: layout.extractedTextOverlays,
    isProgressiveCollage: false,
  };

  const sampleFiles = fs
    .readdirSync(SAMPLES_DIR)
    .filter((f) => /\.jpg$/i.test(f))
    .slice(0, 6);
  const images = new Map<string, MediaElement>();
  const mediaIds: string[] = [];
  for (let i = 0; i < sampleFiles.length; i++) {
    const id = `m${i + 1}`;
    mediaIds.push(id);
    const img = await loadImage(path.join(SAMPLES_DIR, sampleFiles[i]));
    images.set(id, img as unknown as MediaElement);
  }

  const { timeline, report } = refineReconstructionIteratively({
    blueprint: bp,
    mediaIds,
  });

  const cellW = 180;
  const cellH = 320;
  timeline.resolution = { width: cellW, height: cellH };

  const probeTimes = [1.0, 3.0, 5.0, 7.0];
  const pad = 16;
  const sheetW = pad + probeTimes.length * (cellW + pad);
  const sheetH = 60 + 2 * (cellH + pad) + 20;
  const sheet = createCanvas(sheetW, sheetH);
  const sctx = sheet.getContext("2d");

  sctx.fillStyle = "#FAF6EF";
  sctx.fillRect(0, 0, sheetW, sheetH);
  sctx.fillStyle = "#302536";
  sctx.font = "bold 18px sans-serif";
  sctx.fillText(
    `3-Panel Layout-Locked Contact Sheet | Slots: ${layout.layoutLockedSlots.length} | IoU: ${report.meanIoU} | Passed: ${report.passed}`,
    pad,
    30
  );

  const cellCanvas = createCanvas(cellW, cellH);
  const cctx = cellCanvas.getContext("2d") as unknown as CanvasRenderingContext2D;

  probeTimes.forEach((t, idx) => {
    const x = pad + idx * (cellW + pad);
    // Top row: Original 3-panel reference at timestamp t
    const refData = makeSyntheticThreePanelFrame(cellW, cellH, t);
    cctx.putImageData(refData, 0, 0);
    sctx.drawImage(cellCanvas, x, 50);

    // Bottom row: Recreated layout-locked render at timestamp t
    cctx.clearRect(0, 0, cellW, cellH);
    renderTimelineFrame(cctx, timeline, t, images);
    sctx.drawImage(cellCanvas, x, 50 + cellH + pad);

    sctx.fillStyle = "#5B3E96";
    sctx.font = "bold 12px sans-serif";
    sctx.fillText(`t = ${t.toFixed(1)}s`, x + 6, 46);
  });

  fs.writeFileSync(outPath, sheet.toBuffer("image/png"));
  console.log(`Contact sheet saved to ${outPath} (IoU=${report.meanIoU}, passed=${report.passed})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
