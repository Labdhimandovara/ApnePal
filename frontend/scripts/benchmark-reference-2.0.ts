import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  extractLayoutLockedTemplate,
  measureSlotInternalMotion,
} from "../features/reference-recreation/layoutExtractionEngine";
import { detectSceneBoundaries } from "../features/reference-recreation/frameAnalyzer";
import { compileBlueprintToTimeline } from "../features/reference-recreation/referenceCompiler";
import { evaluateRenderedFramesFidelity } from "../features/reference-recreation/fidelityEvaluator";
import { renderTimelineFrame, type MediaElement } from "../features/video-engine/canvasRenderer";
import type { CreativeStyleBlueprint } from "../types/referenceBlueprint";
import type { MediaAnalysisResult } from "../types/mediaAnalysis";
import type { LocalMediaItem } from "../types/template";

const ARTIFACT_DIR =
  "C:\\Users\\91958\\.gemini\\antigravity\\brain\\a2152fef-578d-48ab-b1b4-5e0b46d90c02";
const SCRATCH_DIR = path.join(ARTIFACT_DIR, "scratch");
const THEMES_DIR = path.resolve(
  fs.existsSync(path.join(process.cwd(), "public")) ? process.cwd() : path.resolve(process.cwd(), "frontend"),
  "public",
  "samples",
  "themes"
);

function makeImageDataFromCanvas(canvas: {
  width: number;
  height: number;
  getContext: (type: "2d") => unknown;
}): ImageData {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    data: raw.data,
    width: raw.width,
    height: raw.height,
    colorSpace: "srgb",
  } as unknown as ImageData;
}

function buildSyntheticTimeVaryingFixture(): {
  name: string;
  frames: ImageData[];
  timestamps: number[];
  durationSec: number;
} {
  const w = 180;
  const h = 320;
  const frames: ImageData[] = [];
  const timestamps: number[] = [];
  const durationSec = 9.0;
  const count = 18;
  for (let i = 0; i < count; i++) {
    const t = Number(((i / (count - 1)) * durationSec).toFixed(2));
    timestamps.push(t);
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    if (t < 3.0) {
      // Scene 1: Fullscreen dark gold title frame
      ctx.fillStyle = "#161412";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#E6C78A";
      ctx.fillRect(28, 120, 124, 80);
    } else if (t < 6.5) {
      // Scene 2: 2x3 editorial grid with dark separator gaps
      ctx.fillStyle = "#101014";
      ctx.fillRect(0, 0, w, h);
      const cols = 2;
      const rows = 3;
      const gap = 8;
      const cw = (w - gap * 3) / cols;
      const ch = (h - gap * 4) / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const x = gap + col * (cw + gap);
          const y = gap + r * (ch + gap);
          const hue = (r * 2 + col) * 42 + Math.floor(t * 20);
          ctx.fillStyle = `hsl(${hue % 360}, 45%, ${42 + ((r + col) % 2) * 16}%)`;
          ctx.fillRect(x, y, cw, ch);
        }
      }
    } else {
      // Scene 3: Fullscreen monochrome finale
      ctx.fillStyle = "#2A2A2E";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#CFCFD6";
      ctx.fillRect(14, 24, w - 28, h - 48);
    }
    frames.push(makeImageDataFromCanvas(c));
  }
  return { name: "Time-Varying (Fullscreen -> 2x3 Grid -> Fullscreen)", frames, timestamps, durationSec };
}

function buildSyntheticThreeVideoPanelFixture(): {
  name: string;
  frames: ImageData[];
  timestamps: number[];
  durationSec: number;
} {
  const w = 180;
  const h = 320;
  const frames: ImageData[] = [];
  const timestamps: number[] = [];
  const durationSec = 6.0;
  const count = 18;
  for (let i = 0; i < count; i++) {
    const t = Number(((i / (count - 1)) * durationSec).toFixed(2));
    timestamps.push(t);
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0D0D0F";
    ctx.fillRect(0, 0, w, h);
    const gap = 8;
    const ph = (h - gap * 4) / 3;
    for (let row = 0; row < 3; row++) {
      const y = gap + row * (ph + gap);
      ctx.fillStyle = row === 0 ? "#4D6D8A" : row === 1 ? "#8A5A6D" : "#5A8A6A";
      ctx.fillRect(0, y, w, ph);
      // Moving subject inside each video panel (continuous motion without cut)
      const sx = 20 + ((i * (12 + row * 5)) % (w - 50));
      ctx.fillStyle = "#F5D0A9";
      ctx.beginPath();
      ctx.arc(sx, y + ph / 2, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    frames.push(makeImageDataFromCanvas(c));
  }
  return { name: "Three Stacked Video Panels (Moving Subjects)", frames, timestamps, durationSec };
}

async function loadFolderFrames(folderPath: string, durationSec: number): Promise<{
  frames: ImageData[];
  timestamps: number[];
} | null> {
  if (!fs.existsSync(folderPath)) return null;
  const files = fs
    .readdirSync(folderPath)
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort()
    .slice(0, 24);
  if (files.length < 3) return null;

  const frames: ImageData[] = [];
  const timestamps: number[] = [];
  const w = 180;
  const h = 320;
  for (let i = 0; i < files.length; i++) {
    const img = await loadImage(path.join(folderPath, files[i]));
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    frames.push(makeImageDataFromCanvas(c));
    timestamps.push(Number(((i / Math.max(1, files.length - 1)) * durationSec).toFixed(2)));
  }
  return { frames, timestamps };
}

async function loadReplacementThemePool(): Promise<{
  mediaItems: LocalMediaItem[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  images: Map<string, MediaElement>;
}> {
  const dir = path.join(THEMES_DIR, "noir-editorial");
  const files = fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort();
  const mediaItems: LocalMediaItem[] = [];
  const mediaAnalyses: Record<string, MediaAnalysisResult> = {};
  const images = new Map<string, MediaElement>();

  for (let i = 0; i < files.length; i++) {
    const img = await loadImage(path.join(dir, files[i]));
    const id = `bench-m-${i + 1}`;
    mediaItems.push({
      id,
      name: files[i],
      mediaType: "image",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      previewUrl: `/samples/themes/noir-editorial/${files[i]}`,
      file: {} as File,
    });
    mediaAnalyses[id] = {
      mediaId: id,
      mediaType: "image",
      width: img.width,
      height: img.height,
      aspectRatio: img.width / Math.max(1, img.height),
      orientation: "portrait",
      faces: [],
      faceCount: 0,
      brightness: 0.5,
      contrast: 0.6,
      saturation: 0.5,
      sharpness: 0.7,
      subjectRegion: { x: 0.5, y: 0.45, width: 0.7, height: 0.7, focalX: 0.5, focalY: 0.45, mode: "fill" },
      importance: "normal",
      analysisConfidence: 0.9,
      recommendedCrop: { x: 0.5, y: 0.45, width: 0.7, height: 0.7, focalX: 0.5, focalY: 0.45, mode: "fill" },
      recommendedColorAdjustment: { brightness: 0, contrast: 0, saturation: 0, warmth: 0 },
    } as unknown as MediaAnalysisResult;
    images.set(id, img as unknown as MediaElement);
  }
  return { mediaItems, mediaAnalyses, images };
}

async function main() {
  const { mediaItems, mediaAnalyses, images } = await loadReplacementThemePool();
  const cases: Array<{ name: string; frames: ImageData[]; timestamps: number[]; durationSec: number }> = [
    buildSyntheticTimeVaryingFixture(),
    buildSyntheticThreeVideoPanelFixture(),
  ];

  const realFolders: Array<[string, string, number]> = [
    ["vid2", "Real MP4: Rolling Stack (vid2)", 10.5],
    ["sr1", "Real ScreenRec: Beige Grid (sr1)", 10.0],
    ["sr2", "Real ScreenRec: Noir Editorial (sr2)", 12.8],
    ["sr3", "Real ScreenRec: Polaroid Dump (sr3)", 6.6],
  ];
  for (const [folder, label, dur] of realFolders) {
    const loaded = await loadFolderFrames(path.join(SCRATCH_DIR, folder), dur);
    if (loaded) {
      cases.push({ name: label, frames: loaded.frames, timestamps: loaded.timestamps, durationSec: dur });
    }
  }

  const results: Array<Record<string, unknown>> = [];
  const sheetRows = cases.length;
  const cols = 4;
  const sheet = createCanvas(cols * 190 + 240, sheetRows * 220 + 60);
  const sctx = sheet.getContext("2d");
  sctx.fillStyle = "#FAF6EF";
  sctx.fillRect(0, 0, sheet.width, sheet.height);
  sctx.fillStyle = "#302536";
  sctx.font = "bold 18px sans-serif";
  sctx.fillText("Universal Reference Reconstruction 2.0 — Real & Multi-Mechanism Benchmark", 16, 32);

  for (let r = 0; r < cases.length; r++) {
    const c = cases[r];
    const deltas = c.frames.slice(1).map((f, idx) => {
      const prev = c.frames[idx];
      let sum = 0;
      for (let p = 0; p < f.data.length; p += 16) {
        sum += Math.abs(f.data[p] - prev.data[p]) / 255;
      }
      const meanDelta = sum / (f.data.length / 16);
      return {
        timestampSec: c.timestamps[idx + 1],
        mae: meanDelta,
        histDiff: meanDelta * 1.1,
        lumDelta: 0.01,
        edgeShift: meanDelta * 0.8,
        centerDelta: meanDelta,
        borderDelta: meanDelta * 0.5,
        motionEnergy: meanDelta,
        flashScore: 0,
        centerDiff: meanDelta,
        borderDiff: meanDelta * 0.5,
        currLumMean: 0.5,
        dx: 0,
        dy: 0,
        isHardCut: meanDelta > 0.25,
        isFlash: false,
        isFadeToBlack: false,
        dominantColors: ["#1A1815", "#E6C78A"],
      };
    });

    const boundaries = detectSceneBoundaries(deltas, c.durationSec);
    const scenes = boundaries.map((b, idx) => ({
      id: `scene-${idx + 1}`,
      startTimeSec: b.startTimeSec,
      endTimeSec: b.endTimeSec,
      durationSec: Number((b.endTimeSec - b.startTimeSec).toFixed(2)),
      transitionIn: b.transitionIn,
      transitionConfidence: 0.82,
      motionType: "ken-burns" as const,
      motionIntensity: 1.0,
      layoutPattern: "fullscreen" as const,
      dominantColors: ["#1A1815", "#E6C78A"],
    }));

    const extracted = extractLayoutLockedTemplate({
      frames: c.frames,
      timestamps: c.timestamps,
      durationSec: c.durationSec,
      scenes,
      extractedLayers: [],
      progressivePanels: [],
      isProgressiveCollageCandidate: false,
    });

    const bp: CreativeStyleBlueprint = {
      blueprintId: `bench-${r + 1}`,
      sourceType: "local_video",
      referenceDurationSec: c.durationSec,
      recommendedOutputDurationSec: Math.min(30, Math.max(5, c.durationSec)),
      aspectRatio: "9:16",
      visualMood: "emotional",
      stylePalette: {
        dominantColors: ["#1A1815", "#2B2B30", "#E6C78A"],
        backgroundColor: "#101014",
        textColor: "#FAF6EF",
        temperature: "warm",
        brightness: 35,
        contrast: 75,
        saturation: 45,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes,
      layoutPatterns: [extracted.detectedLayoutPattern],
      motionPrimitives: ["ken-burns"],
      transitionSequence: ["fade"],
      beatMarkersSec: [0, 2, 4, 6, 8],
      suggestedBpm: 112,
      typography: {
        hasOpeningTitle: extracted.extractedTextOverlays.length > 0,
        hasClosingMessage: false,
        position: "center",
        fontCategory: "serif",
        textColor: "#FAF6EF",
        entranceTimingSec: 0.3,
      },
      openingStructure: "Extracted",
      closingStructure: "Extracted",
      recommendedMediaCount: extracted.layoutLockedSlots.length,
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.85,
        transitionClassification: 0.82,
        motionAnalysis: 0.8,
        layoutAnalysis: 0.88,
        overall: 0.84,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: c.name,
      recreationMode: "match_reference",
      layoutLockedSlots: extracted.layoutLockedSlots,
      layoutTimelineSamples: extracted.layoutTimelineSamples,
      extractedTextOverlays: extracted.extractedTextOverlays,
      uncertainExtraction: extracted.uncertainExtraction,
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: mediaItems.map((m) => m.id),
      mediaAnalyses,
      preferences: { recreationMode: "match_reference", keepLayout: true },
    });
    timeline.resolution = { width: 180, height: 320 };

    // Render reconstruction frames at synchronized timestamps
    const probeIndices = [0, Math.floor(c.frames.length * 0.35), Math.floor(c.frames.length * 0.68), c.frames.length - 1];
    const refProbes: ImageData[] = [];
    const renProbes: ImageData[] = [];

    for (let k = 0; k < probeIndices.length; k++) {
      const fIdx = probeIndices[k];
      refProbes.push(c.frames[fIdx]);
      const rc = createCanvas(180, 320);
      const rctx = rc.getContext("2d") as unknown as CanvasRenderingContext2D;
      renderTimelineFrame(rctx, timeline, c.timestamps[fIdx], images);
      renProbes.push(makeImageDataFromCanvas(rc));

      // Draw into contact sheet: top half original, bottom half recreated
      const oy = 52 + r * 220;
      const ox = 230 + k * 190;
      const tmpRef = createCanvas(180, 320);
      const trctx = tmpRef.getContext("2d");
      const imgData = trctx.createImageData(180, 320);
      imgData.data.set(c.frames[fIdx].data);
      trctx.putImageData(imgData, 0, 0);
      sctx.drawImage(tmpRef, ox, oy, 88, 156);
      sctx.drawImage(rc, ox + 92, oy, 88, 156);
      sctx.fillStyle = "#5B3E96";
      sctx.font = "11px sans-serif";
      sctx.fillText(`t=${c.timestamps[fIdx]}s`, ox, oy + 170);
    }

    const report = evaluateRenderedFramesFidelity({
      refFrames: refProbes,
      renderedFrames: renProbes,
      blueprint: bp,
      timeline,
    });

    const videoSlots = extracted.layoutLockedSlots.filter((s) => s.isVideoSlot).length;
    sctx.fillStyle = "#2A1F33";
    sctx.font = "bold 13px sans-serif";
    sctx.fillText(c.name.slice(0, 28), 16, 80 + r * 220);
    sctx.font = "12px sans-serif";
    sctx.fillText(`Slots: ${extracted.layoutLockedSlots.length} (video: ${videoSlots})`, 16, 102 + r * 220);
    sctx.fillText(`Layout: ${report.layoutFidelity} | IoU: ${report.framePixelIoU}`, 16, 122 + r * 220);
    sctx.fillText(`Overall: ${report.overallStructuralFidelity}`, 16, 142 + r * 220);

    results.push({
      name: c.name,
      slots: extracted.layoutLockedSlots.length,
      videoSlots,
      pattern: extracted.detectedLayoutPattern,
      overallStructuralFidelity: report.overallStructuralFidelity,
      layoutFidelity: report.layoutFidelity,
      framePixelIoU: report.framePixelIoU,
      frameEdgeOverlap: report.frameEdgeOverlap,
      passed: report.passed,
    });
  }

  const sheetPath = path.join(ARTIFACT_DIR, "reference-2.0-benchmark-sheet.png");
  fs.writeFileSync(sheetPath, sheet.toBuffer("image/png"));
  console.log(JSON.stringify({ sheetPath, results }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
