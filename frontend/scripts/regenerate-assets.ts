import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createCanvas, ImageData as NapiImageData, loadImage } from "@napi-rs/canvas";
import templatesData from "../data/templates.json";
import { buildAdaptiveTimeline } from "../features/timeline/adaptiveEngine";
import { analyzeImageDataMetrics } from "../features/media-analysis/imageMetrics";
import { computeIntelligentPhotoFit } from "../features/media-analysis/photoFittingEngine";
import { renderTimelineFrame, type MediaElement } from "../features/video-engine/canvasRenderer";
import { DEVELOPER_COVER_TIMESTAMP_OVERRIDES } from "../features/video-engine/coverGenerationEngine";
import type { MediaAnalysisResult } from "../types/mediaAnalysis";
import type { LocalMediaItem, Template } from "../types/template";

// Polyfill browser Canvas/ImageData globals for native Node rendering
if (typeof globalThis.ImageData === "undefined") {
  (globalThis as unknown as Record<string, unknown>).ImageData = NapiImageData;
}
if (typeof globalThis.document === "undefined") {
  (globalThis as unknown as Record<string, unknown>).document = {
    createElement: (tag: string) => {
      if (tag === "canvas") return createCanvas(720, 1280);
      return {};
    },
  };
}

const FRONTEND_DIR = path.resolve(__dirname, "..");
const SAMPLES_DIR = path.join(FRONTEND_DIR, "public", "samples", "flagship");
const TEMPLATES_PUBLIC_DIR = path.join(FRONTEND_DIR, "public", "templates");
const TMP_DIR = path.join(FRONTEND_DIR, ".tmp-render");

async function loadFlagshipMedia(): Promise<{
  mediaItems: LocalMediaItem[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  images: Map<string, MediaElement>;
}> {
  const files = fs
    .readdirSync(SAMPLES_DIR)
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort();

  const mediaItems: LocalMediaItem[] = [];
  const mediaAnalyses: Record<string, MediaAnalysisResult> = {};
  const images = new Map<string, MediaElement>();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const fullPath = path.join(SAMPLES_DIR, file);
    const img = await loadImage(fullPath);
    const id = `sample-${i + 1}-${path.parse(file).name}`;
    const w = img.width || 800;
    const h = img.height || 1000;

    // Sample down to compute Phase 9.1 image metrics & face-safe crop
    const sCanvas = createCanvas(160, 160);
    const sCtx = sCanvas.getContext("2d");
    sCtx.drawImage(img, 0, 0, 160, 160);
    const imgData = sCtx.getImageData(0, 0, 160, 160);
    const metrics = analyzeImageDataMetrics(imgData as unknown as ImageData, w, h);
    const aspectRatio = w / Math.max(1, h);
    const orientation =
      aspectRatio > 1.15 ? "landscape" : aspectRatio < 0.85 ? "portrait" : "square";

    const fit = computeIntelligentPhotoFit({
      imageWidth: w,
      imageHeight: h,
      canvasAspectRatio: 9 / 16,
      faces: [],
    });
    const recommendedCrop = fit.cropRegion;

    mediaItems.push({
      id,
      name: file,
      mediaType: "image",
      mimeType: "image/jpeg",
      sizeBytes: fs.statSync(fullPath).size,
      previewUrl: `/samples/flagship/${file}`,
      file: {} as File,
    });

    mediaAnalyses[id] = {
      mediaId: id,
      mediaType: "image",
      width: w,
      height: h,
      aspectRatio,
      orientation,
      faces: [],
      faceCount: 0,
      ...metrics,
      subjectRegion: recommendedCrop,
      importance: "favourite",
      analysisConfidence: 0.9,
      recommendedCrop,
      recommendedColorAdjustment: {
        brightness: 0,
        contrast: 4,
        saturation: 4,
        warmth: 2,
      },
    };

    images.set(id, img as unknown as MediaElement);
  }

  return { mediaItems, mediaAnalyses, images };
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const { mediaItems, mediaAnalyses, images } = await loadFlagshipMedia();
  const templates = templatesData as unknown as Template[];

  const width = 540;
  const height = 960;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;

  for (let tIdx = 0; tIdx < templates.length; tIdx++) {
    const tpl = templates[tIdx];
    // Rotate starting photo per template so covers look distinct and varied
    const rotated = [
      ...mediaItems.slice(tIdx % mediaItems.length),
      ...mediaItems.slice(0, tIdx % mediaItems.length),
    ];

    const timeline = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: rotated,
      videoTitle: tpl.name,
      closingText: "Made with Apne Pal",
      milestoneNumber: 25,
      mediaAnalyses,
      occasionId: tpl.occasion,
    });

    timeline.resolution = { width, height };

    const outDir = path.join(TEMPLATES_PUBLIC_DIR, tpl.id);
    fs.mkdirSync(outDir, { recursive: true });

    // 1. Render Cover at peak curated timestamp
    const coverTime = Math.min(
      timeline.totalDurationSec - 0.15,
      DEVELOPER_COVER_TIMESTAMP_OVERRIDES[tpl.id] ?? timeline.totalDurationSec * 0.45
    );
    ctx.clearRect(0, 0, width, height);
    renderTimelineFrame(ctx, timeline, coverTime, images);
    const coverPngPath = path.join(TMP_DIR, `${tpl.id}-cover.png`);
    fs.writeFileSync(coverPngPath, canvas.toBuffer("image/png"));

    const coverWebpPath = path.join(outDir, "cover.webp");
    execFileSync(
      "ffmpeg",
      ["-y", "-i", coverPngPath, "-c:v", "libwebp", "-quality", "88", coverWebpPath],
      { stdio: "ignore" }
    );

    // 2. Render 4.5s animated preview @ 12fps (54 frames)
    const framesDir = path.join(TMP_DIR, tpl.id);
    fs.mkdirSync(framesDir, { recursive: true });
    const fps = 12;
    const previewDur = Math.min(5.0, timeline.totalDurationSec);
    const totalFrames = Math.round(previewDur * fps);
    const startOffset =
      tpl.id === "heart-full-of-memories" || tpl.id === "counting-memories"
        ? Math.max(0, coverTime - previewDur * 0.65)
        : 0;

    for (let f = 0; f < totalFrames; f++) {
      const t = Math.min(timeline.totalDurationSec - 0.05, startOffset + f / fps);
      ctx.clearRect(0, 0, width, height);
      renderTimelineFrame(ctx, timeline, t, images);
      const framePath = path.join(
        framesDir,
        `frame-${String(f).padStart(4, "0")}.png`
      );
      fs.writeFileSync(framePath, canvas.toBuffer("image/png"));
    }

    const previewMp4Path = path.join(outDir, "preview.mp4");
    const audioPath = path.join(FRONTEND_DIR, "public", (timeline.music.sourceUrl ?? "").replace(/^\//, ""));
    const ffmpegArgs = [
      "-y",
      "-framerate",
      String(fps),
      "-i",
      path.join(framesDir, "frame-%04d.png"),
    ];
    if (fs.existsSync(audioPath)) {
      ffmpegArgs.push("-i", audioPath, "-shortest", "-c:a", "aac", "-b:a", "128k");
    }
    ffmpegArgs.push(
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-preset",
      "fast",
      "-crf",
      "23",
      previewMp4Path
    );
    execFileSync("ffmpeg", ffmpegArgs, { stdio: "ignore" });
    console.log(`Regenerated ${tpl.id} (${tpl.name}) -> cover.webp & preview.mp4`);
  }

  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log("All 12 covers & previews regenerated successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
