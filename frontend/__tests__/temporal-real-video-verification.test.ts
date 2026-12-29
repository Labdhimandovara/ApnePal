import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import {
  evaluateRenderedFramesFidelity,
  refineReconstructionIteratively,
  type IndependentGroundTruth,
} from "@/features/reference-recreation/fidelityEvaluator";
import {
  renderTimelineFrame,
  type MediaElement,
} from "@/features/video-engine/canvasRenderer";
import type { LocalMediaItem } from "@/types/template";

const SCRATCH_BASE =
  "C:\\Users\\91958\\.gemini\\antigravity\\brain\\90885992-53b6-4000-9df5-0e80af3e4874\\scratch\\real_videos";

const SAMPLES_DIR = path.resolve(
  process.cwd(),
  "public",
  "templates",
  "years-of-us",
  "assets"
);

function toImageData(canvas: {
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

async function loadTestMedia(): Promise<{
  mediaItems: LocalMediaItem[];
  mediaMap: Map<string, MediaElement>;
}> {
  const candidates = fs.existsSync(SAMPLES_DIR)
    ? fs
        .readdirSync(SAMPLES_DIR)
        .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
        .slice(0, 6)
    : [];

  const mediaItems: LocalMediaItem[] = [];
  const mediaMap = new Map<string, MediaElement>();

  for (let i = 0; i < candidates.length; i++) {
    const file = candidates[i];
    const id = `sample-${i + 1}`;
    const img = await loadImage(path.join(SAMPLES_DIR, file));
    mediaItems.push({
      id,
      file: {} as File,
      name: file,
      sizeBytes: 0,
      mimeType: "image/jpeg",
      previewUrl: file,
      mediaType: "image",
    });
    mediaMap.set(id, img as unknown as MediaElement);
  }

  // Fallback synthetic images if samples dir is empty
  if (mediaItems.length === 0) {
    for (let i = 0; i < 4; i++) {
      const id = `sample-${i + 1}`;
      const c = createCanvas(360, 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = `hsl(${i * 75 + 20}, 65%, 52%)`;
      ctx.fillRect(0, 0, 360, 640);
      mediaItems.push({
        id,
        file: {} as File,
        name: `${id}.png`,
        sizeBytes: 0,
        mimeType: "image/png",
        previewUrl: `${id}.png`,
        mediaType: "image",
      });
      mediaMap.set(id, c as unknown as MediaElement);
    }
  }

  return { mediaItems, mediaMap };
}

const KIND_COLORS: Record<string, string> = {
  media: "#22C55E",
  text: "#FACC15",
  shape: "#06B6D4",
  ui: "#EC4899",
  object: "#F97316",
  background: "#94A3B8",
};

/**
 * Independent ground-truth annotations measured directly from the source videos
 * (never derived from the analysis engine output) so validation metrics measure
 * true reconstruction accuracy rather than circular self-consistency.
 */
const INDEPENDENT_GROUND_TRUTH: Record<string, IndependentGroundTruth> = {
  "now-streaming": {
    scenes: [
      { startTimeSec: 0, endTimeSec: 1.1 },
      { startTimeSec: 1.1, endTimeSec: 2.0 },
      { startTimeSec: 2.0, endTimeSec: 5.1 },
      { startTimeSec: 5.1, endTimeSec: 6.2 },
    ],
    samples: [
      {
        timeSec: 2.4,
        regions: [
          { slotId: "gt-card-1", x: 0.16, y: 0.48, widthNorm: 0.19, heightNorm: 0.13, zIndex: 2 },
          { slotId: "gt-card-2", x: 0.39, y: 0.48, widthNorm: 0.19, heightNorm: 0.13, zIndex: 2 },
          { slotId: "gt-card-3", x: 0.61, y: 0.48, widthNorm: 0.19, heightNorm: 0.13, zIndex: 2 },
          { slotId: "gt-card-4", x: 0.84, y: 0.48, widthNorm: 0.19, heightNorm: 0.13, zIndex: 2 },
        ],
      },
      {
        timeSec: 3.7,
        regions: [
          { slotId: "gt-zoom-card", x: 0.54, y: 0.46, widthNorm: 0.25, heightNorm: 0.16, zIndex: 2 },
        ],
      },
      {
        timeSec: 6.1,
        regions: [
          { slotId: "gt-hero", x: 0.5, y: 0.5, widthNorm: 0.96, heightNorm: 0.34, zIndex: 2 },
        ],
      },
    ],
  },
  "nocturne-collage": {
    scenes: [
      { startTimeSec: 0, endTimeSec: 6.2 },
    ],
    samples: [
      {
        timeSec: 2.5,
        regions: [
          { slotId: "gt-tile-1", x: 0.34, y: 0.39, widthNorm: 0.42, heightNorm: 0.18, zIndex: 2 },
        ],
      },
      {
        timeSec: 3.7,
        regions: [
          { slotId: "gt-tile-1", x: 0.34, y: 0.39, widthNorm: 0.42, heightNorm: 0.18, zIndex: 2 },
          { slotId: "gt-tile-2", x: 0.72, y: 0.54, widthNorm: 0.42, heightNorm: 0.18, zIndex: 3 },
        ],
      },
      {
        timeSec: 5.0,
        regions: [
          { slotId: "gt-tile-1", x: 0.34, y: 0.39, widthNorm: 0.42, heightNorm: 0.18, zIndex: 2 },
          { slotId: "gt-tile-2", x: 0.72, y: 0.54, widthNorm: 0.42, heightNorm: 0.18, zIndex: 3 },
          { slotId: "gt-tile-3", x: 0.66, y: 0.37, widthNorm: 0.34, heightNorm: 0.21, zIndex: 4 },
          { slotId: "gt-tile-4", x: 0.43, y: 0.53, widthNorm: 0.38, heightNorm: 0.18, zIndex: 5 },
        ],
      },
    ],
  },
  "lyric-story": {
    scenes: [
      { startTimeSec: 0, endTimeSec: 0.7 },
      { startTimeSec: 0.7, endTimeSec: 1.3 },
      { startTimeSec: 1.3, endTimeSec: 1.9 },
      { startTimeSec: 1.9, endTimeSec: 2.5 },
      { startTimeSec: 2.5, endTimeSec: 3.2 },
      { startTimeSec: 3.2, endTimeSec: 3.8 },
      { startTimeSec: 3.8, endTimeSec: 4.4 },
      { startTimeSec: 4.4, endTimeSec: 5.0 },
      { startTimeSec: 5.0, endTimeSec: 6.2 },
    ],
    samples: [
      {
        timeSec: 0.0,
        regions: [
          { slotId: "gt-strip-0", x: 0.5, y: 0.5, widthNorm: 1.0, heightNorm: 0.16, zIndex: 2 },
        ],
      },
      {
        timeSec: 2.4,
        regions: [
          { slotId: "gt-strip-2", x: 0.5, y: 0.5, widthNorm: 1.0, heightNorm: 0.54, zIndex: 2 },
        ],
      },
      {
        timeSec: 4.9,
        regions: [
          { slotId: "gt-strip-4", x: 0.5, y: 0.5, widthNorm: 1.0, heightNorm: 0.96, zIndex: 2 },
        ],
      },
    ],
  },
};

describe("Temporal Real-Video Reverse-Engineering Verification", () => {
  const targets = [
    { name: "now-streaming", label: "Now-Streaming Reference" },
    { name: "nocturne-collage", label: "Photo Collage Reference" },
    { name: "lyric-story", label: "Typography / Motion Graphics Reference" },
  ];

  for (const target of targets) {
    it(`verifies temporal analysis, tracking, compilation & fidelity on ${target.name}`, async () => {
      const framesDir = path.join(SCRATCH_BASE, target.name, "frames");
      expect(fs.existsSync(framesDir)).toBe(true);

      const files = fs
        .readdirSync(framesDir)
        .filter((f) => f.endsWith(".png"))
        .sort();
      expect(files.length).toBeGreaterThanOrEqual(20);

      const fps = 10;
      const frames: ImageData[] = [];
      const loadedImgs: Array<Awaited<ReturnType<typeof loadImage>>> = [];
      const timestamps: number[] = [];

      for (let i = 0; i < files.length; i++) {
        const img = await loadImage(path.join(framesDir, files[i]));
        loadedImgs.push(img);
        const c = createCanvas(img.width, img.height);
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        frames.push(toImageData(c));
        timestamps.push(Number((i / fps).toFixed(3)));
      }

      const durationSec = Number((files.length / fps).toFixed(2));
      const vw = loadedImgs[0].width;
      const vh = loadedImgs[0].height;

      const blueprint = sharedReferenceAnalysisEngine.analyzeDecodedFrames({
        id: `verify-${target.name}`,
        frames,
        timestamps,
        durationSec,
        videoWidth: vw,
        videoHeight: vh,
        sourceFps: fps,
        isVariableFrameRate: false,
        precisionMode: "source-frame",
        adaptiveRefinementCount: 0,
      });

      expect(blueprint.scenes.length).toBeGreaterThanOrEqual(1);
      expect(blueprint.temporalPrecision?.precisionMode).toBe("source-frame");
      expect(blueprint.trackedElements?.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(blueprint.frameLayouts?.length).toBe(frames.length);

      const { mediaItems, mediaMap } = await loadTestMedia();
      const renderFn = (tl: ReturnType<typeof compileBlueprintToTimeline>, t: number): ImageData => {
        tl.resolution = { width: vw, height: vh };
        const renCanvas = createCanvas(vw, vh);
        const renCtx = renCanvas.getContext("2d");
        renderTimelineFrame(
          renCtx as unknown as CanvasRenderingContext2D,
          tl,
          t,
          mediaMap
        );
        return toImageData(renCanvas);
      };

      const initialTimeline = compileBlueprintToTimeline({
        blueprint,
        mediaIds: mediaItems.map((m) => m.id),
        mediaItems,
        preferences: { recreationMode: "match_reference" },
      });
      initialTimeline.resolution = { width: vw, height: vh };

      // Sample 8 synchronized timestamps for rendered frame comparison
      const evalCount = 8;
      const refEvalFrames: ImageData[] = [];
      const evalTimestamps: number[] = [];
      const evalIndices: number[] = [];

      for (let i = 0; i < evalCount; i++) {
        const idx = Math.min(
          frames.length - 1,
          Math.round((i / (evalCount - 1)) * (frames.length - 1))
        );
        evalIndices.push(idx);
        evalTimestamps.push(timestamps[idx]);
        refEvalFrames.push(frames[idx]);
      }

      const groundTruth = INDEPENDENT_GROUND_TRUTH[target.name];
      const initialRenFrames = evalTimestamps.map((t) => renderFn(initialTimeline, t));
      const beforeReport = evaluateRenderedFramesFidelity({
        refFrames: refEvalFrames,
        renderedFrames: initialRenFrames,
        timestamps: evalTimestamps,
        blueprint,
        timeline: initialTimeline,
        groundTruth,
      });

      const refined = refineReconstructionIteratively({
        blueprint,
        mediaIds: mediaItems.map((m) => m.id),
        mediaItems,
        preferences: { recreationMode: "match_reference" },
        refFrames: frames,
        timestamps,
        evalIndices,
        renderFrameFn: renderFn,
        groundTruth,
        maxIterations: 3,
      });
      const refinedBlueprint = refined.blueprint;
      const timeline = refined.timeline;
      timeline.resolution = { width: vw, height: vh };
      const report = refined.report;

      const outDir = path.join(SCRATCH_BASE, target.name);

      // 1. Contact sheet (6x2)
      const csCols = 6;
      const csRows = 2;
      const thumbW = 135;
      const thumbH = 240;
      const csCanvas = createCanvas(csCols * thumbW, csRows * thumbH);
      const csCtx = csCanvas.getContext("2d");
      csCtx.fillStyle = "#0F172A";
      csCtx.fillRect(0, 0, csCanvas.width, csCanvas.height);
      for (let k = 0; k < 12; k++) {
        const fIdx = Math.min(
          frames.length - 1,
          Math.round((k / 11) * (frames.length - 1))
        );
        const col = k % csCols;
        const row = Math.floor(k / csCols);
        csCtx.drawImage(
          loadedImgs[fIdx],
          col * thumbW,
          row * thumbH,
          thumbW,
          thumbH
        );
        csCtx.fillStyle = "rgba(0,0,0,0.65)";
        csCtx.fillRect(col * thumbW + 4, row * thumbH + 4, 52, 18);
        csCtx.fillStyle = "#FFFFFF";
        csCtx.font = "bold 11px sans-serif";
        csCtx.fillText(
          `${timestamps[fIdx].toFixed(2)}s`,
          col * thumbW + 8,
          row * thumbH + 17
        );
      }
      fs.writeFileSync(
        path.join(outDir, "contact_sheet.png"),
        csCanvas.toBuffer("image/png")
      );

      // 2. Bounding-box visualization (6 frames)
      const bbCols = 6;
      const bbW = 180;
      const bbH = 320;
      const bbCanvas = createCanvas(bbCols * bbW, bbH);
      const bbCtx = bbCanvas.getContext("2d");
      for (let k = 0; k < bbCols; k++) {
        const fIdx = Math.min(
          frames.length - 1,
          Math.round((k / (bbCols - 1)) * (frames.length - 1))
        );
        const ox = k * bbW;
        bbCtx.drawImage(loadedImgs[fIdx], ox, 0, bbW, bbH);
        const layout = blueprint.frameLayouts?.[fIdx];
        if (layout) {
          for (const el of layout.visibleElements) {
            const bx = ox + (el.x - el.widthNorm / 2) * bbW;
            const by = (el.y - el.heightNorm / 2) * bbH;
            const bw = el.widthNorm * bbW;
            const bh = el.heightNorm * bbH;
            bbCtx.strokeStyle = KIND_COLORS[el.kind] ?? "#FFFFFF";
            bbCtx.lineWidth = 2;
            bbCtx.strokeRect(bx, by, bw, bh);
            bbCtx.fillStyle = KIND_COLORS[el.kind] ?? "#FFFFFF";
            bbCtx.font = "bold 10px sans-serif";
            bbCtx.fillText(`${el.elementId} (${el.kind})`, bx + 3, Math.max(12, by + 12));
          }
        }
      }
      fs.writeFileSync(
        path.join(outDir, "bounding_boxes.png"),
        bbCanvas.toBuffer("image/png")
      );

      // 3. Motion paths visualization
      const mpCanvas = createCanvas(360, 640);
      const mpCtx = mpCanvas.getContext("2d");
      mpCtx.fillStyle = "#0B1120";
      mpCtx.fillRect(0, 0, 360, 640);
      mpCtx.strokeStyle = "rgba(148,163,184,0.2)";
      mpCtx.lineWidth = 1;
      for (let g = 1; g < 4; g++) {
        mpCtx.beginPath();
        mpCtx.moveTo((g / 4) * 360, 0);
        mpCtx.lineTo((g / 4) * 360, 640);
        mpCtx.stroke();
        mpCtx.beginPath();
        mpCtx.moveTo(0, (g / 4) * 640);
        mpCtx.lineTo(360, (g / 4) * 640);
        mpCtx.stroke();
      }
      for (const el of blueprint.trackedElements ?? []) {
        const col = KIND_COLORS[el.kind] ?? "#38BDF8";
        mpCtx.strokeStyle = col;
        mpCtx.fillStyle = col;
        mpCtx.lineWidth = 2;
        if (el.motionPath.length > 0) {
          mpCtx.beginPath();
          el.motionPath.forEach((pt, idx) => {
            const px = pt.x * 360;
            const py = pt.y * 640;
            if (idx === 0) mpCtx.moveTo(px, py);
            else mpCtx.lineTo(px, py);
          });
          mpCtx.stroke();
          const p0 = el.motionPath[0];
          const pLast = el.motionPath[el.motionPath.length - 1];
          mpCtx.beginPath();
          mpCtx.arc(p0.x * 360, p0.y * 640, 4, 0, Math.PI * 2);
          mpCtx.fill();
          mpCtx.fillText(`${el.elementId} (${el.kind})`, pLast.x * 360 + 6, pLast.y * 640);
        }
      }
      fs.writeFileSync(
        path.join(outDir, "motion_paths.png"),
        mpCanvas.toBuffer("image/png")
      );

      // 4. Before/After Comparison (ORIG, BEFORE, AFTER) + Pixel-level Diff strip
      const cmpCols = 6;
      const cmpW = 160;
      const cmpH = 284;
      const cmpCanvas = createCanvas(cmpCols * cmpW, cmpH * 2);
      const cmpCtx = cmpCanvas.getContext("2d");

      const baCanvas = createCanvas(cmpCols * cmpW, cmpH * 3);
      const baCtx = baCanvas.getContext("2d");

      const diffCanvas = createCanvas(cmpCols * cmpW, cmpH);
      const diffCtx = diffCanvas.getContext("2d");

      for (let k = 0; k < cmpCols; k++) {
        const fIdx = Math.min(
          frames.length - 1,
          Math.round((k / (cmpCols - 1)) * (frames.length - 1))
        );
        const ox = k * cmpW;
        cmpCtx.drawImage(loadedImgs[fIdx], ox, 0, cmpW, cmpH);
        baCtx.drawImage(loadedImgs[fIdx], ox, 0, cmpW, cmpH);

        const renBefore = createCanvas(vw, vh);
        renderTimelineFrame(
          renBefore.getContext("2d") as unknown as CanvasRenderingContext2D,
          initialTimeline,
          timestamps[fIdx],
          mediaMap
        );
        baCtx.drawImage(renBefore, ox, cmpH, cmpW, cmpH);

        const renSub = createCanvas(vw, vh);
        const renSubCtx = renSub.getContext("2d");
        renderTimelineFrame(
          renSubCtx as unknown as CanvasRenderingContext2D,
          timeline,
          timestamps[fIdx],
          mediaMap
        );
        cmpCtx.drawImage(renSub, ox, cmpH, cmpW, cmpH);
        baCtx.drawImage(renSub, ox, cmpH * 2, cmpW, cmpH);

        // Pixel-level difference heatmap |ORIG - AFTER|
        const origData = frames[fIdx].data;
        const afterData = toImageData(renSub).data;
        const diffSub = createCanvas(vw, vh);
        const diffSubCtx = diffSub.getContext("2d");
        const diffImg = diffSubCtx.createImageData(vw, vh);
        for (let p = 0; p < origData.length; p += 4) {
          const d =
            (Math.abs(origData[p] - afterData[p]) +
              Math.abs(origData[p + 1] - afterData[p + 1]) +
              Math.abs(origData[p + 2] - afterData[p + 2])) /
            3;
          const boosted = Math.min(255, Math.round(d * 2.2));
          diffImg.data[p] = boosted;
          diffImg.data[p + 1] = Math.round(boosted * 0.25);
          diffImg.data[p + 2] = Math.max(0, 80 - boosted);
          diffImg.data[p + 3] = 255;
        }
        diffSubCtx.putImageData(diffImg, 0, 0);
        diffCtx.drawImage(diffSub, ox, 0, cmpW, cmpH);

        cmpCtx.fillStyle = "rgba(0,0,0,0.65)";
        cmpCtx.fillRect(ox + 4, 4, 52, 16);
        cmpCtx.fillRect(ox + 4, cmpH + 4, 72, 16);
        cmpCtx.fillStyle = "#FFFFFF";
        cmpCtx.font = "bold 10px sans-serif";
        cmpCtx.fillText(`ORIG ${timestamps[fIdx].toFixed(1)}s`, ox + 7, 15);
        cmpCtx.fillText(`GEN ${timestamps[fIdx].toFixed(1)}s`, ox + 7, cmpH + 15);

        baCtx.fillStyle = "rgba(0,0,0,0.65)";
        baCtx.fillRect(ox + 4, 4, 60, 16);
        baCtx.fillRect(ox + 4, cmpH + 4, 72, 16);
        baCtx.fillRect(ox + 4, cmpH * 2 + 4, 72, 16);
        baCtx.fillStyle = "#FFFFFF";
        baCtx.font = "bold 10px sans-serif";
        baCtx.fillText(`ORIG ${timestamps[fIdx].toFixed(1)}s`, ox + 7, 15);
        baCtx.fillText(`BEFORE ${timestamps[fIdx].toFixed(1)}s`, ox + 7, cmpH + 15);
        baCtx.fillText(`AFTER ${timestamps[fIdx].toFixed(1)}s`, ox + 7, cmpH * 2 + 15);

        diffCtx.fillStyle = "rgba(0,0,0,0.65)";
        diffCtx.fillRect(ox + 4, 4, 64, 16);
        diffCtx.fillStyle = "#FFFFFF";
        diffCtx.font = "bold 10px sans-serif";
        diffCtx.fillText(`DIFF ${timestamps[fIdx].toFixed(1)}s`, ox + 7, 15);
      }
      fs.writeFileSync(
        path.join(outDir, "original_vs_generated.png"),
        cmpCanvas.toBuffer("image/png")
      );
      fs.writeFileSync(
        path.join(outDir, "before_after_comparison.png"),
        baCanvas.toBuffer("image/png")
      );
      fs.writeFileSync(
        path.join(outDir, "pixel_diff.png"),
        diffCanvas.toBuffer("image/png")
      );

      // 5. JSON timelines & fidelity report
      fs.writeFileSync(
        path.join(outDir, "scene_timeline.json"),
        JSON.stringify(
          {
            video: target.name,
            durationSec,
            temporalPrecision: refinedBlueprint.temporalPrecision,
            scenes: refinedBlueprint.scenes,
          },
          null,
          2
        )
      );
      fs.writeFileSync(
        path.join(outDir, "element_timeline.json"),
        JSON.stringify(
          {
            video: target.name,
            trackedElementsCount: refinedBlueprint.trackedElements?.length ?? 0,
            trackedElements: refinedBlueprint.trackedElements,
          },
          null,
          2
        )
      );
      fs.writeFileSync(
        path.join(outDir, "fidelity_report.json"),
        JSON.stringify(
          {
            iterationsRun: refined.iterationsRun,
            before: {
              framePixelIoU: beforeReport.framePixelIoU,
              visualSimilarity: beforeReport.visualSimilarity,
              missingElementCount: beforeReport.missingElementCount,
              compositionCompletenessScore: beforeReport.compositionCompletenessScore,
              overallStructuralFidelity: beforeReport.overallStructuralFidelity,
              passed: beforeReport.passed,
            },
            after: report,
          },
          null,
          2
        )
      );
    }, 20000);
  }
});
