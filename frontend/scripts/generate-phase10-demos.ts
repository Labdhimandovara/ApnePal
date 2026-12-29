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

if (typeof globalThis.ImageData === "undefined") {
  (globalThis as unknown as Record<string, unknown>).ImageData = NapiImageData;
}
if (typeof globalThis.document === "undefined") {
  (globalThis as unknown as Record<string, unknown>).document = {
    createElement: (tag: string) => {
      if (tag === "canvas") return createCanvas(540, 960);
      return {};
    },
  };
}

const FRONTEND_DIR = fs.existsSync(path.join(__dirname, "public"))
  ? __dirname
  : path.resolve(__dirname, "..");
const SAMPLES_DIR = path.join(FRONTEND_DIR, "public", "samples", "flagship");
const TEMPLATES_PUBLIC_DIR = path.join(FRONTEND_DIR, "public", "templates");
const TMP_DIR = path.join(FRONTEND_DIR, ".tmp-p10");
const ARTIFACT_DIR =
  "C:\\Users\\91958\\.gemini\\antigravity\\brain\\a2152fef-578d-48ab-b1b4-5e0b46d90c02";

const THEMES_DIR = path.join(FRONTEND_DIR, "public", "samples", "themes");

const CURATED_DIR = path.join(FRONTEND_DIR, "public", "samples", "curated");

const TEMPLATE_THEME_MAP: Record<string, string> = {
  "flash-recap": "flash-recap",
  "sunlit-days": "sunlit-days",
  "summer-evening": "sunlit-days",
  "life-in-365": "travel-dump",
  "vows-trio": "vows-trio",
  "date-calendar": "couple-anniversary",
  "noir-editorial": "noir-editorial",
  "polaroid-dump": "travel-dump",
  "beige-grid": "beige-minimal",
  "storybook-scrapbook": "storybook",
  "rolling-stack": "rolling-stack",
  "nocturne-collage": "nocturne",
  "corridor-2027": "nocturne",
};

const CURATED_OFFSET_MAP: Record<string, number> = {
  "now-streaming": 0,
  "camera-rewind": 10,
  "recap-collage-2027": 20,
  "tunnel-2026": 30,
  "life-in-slices": 40,
  "this-is-your-sign": 50,
  "lyric-story": 6,
  "memory-orbit": 16,
  "polaroid-flip": 26,
  "year-in-grid": 36,
  "bw-to-color-grid": 46,
};

async function loadThemeMedia(themeFolder: string, idPrefix: string): Promise<{
  mediaItems: LocalMediaItem[];
  mediaAnalyses: Record<string, MediaAnalysisResult>;
  images: Map<string, MediaElement>;
}> {
  const dir =
    themeFolder && fs.existsSync(path.join(THEMES_DIR, themeFolder))
      ? path.join(THEMES_DIR, themeFolder)
      : CURATED_DIR;
  const relBase =
    dir === CURATED_DIR ? "/samples/curated" : `/samples/themes/${themeFolder}`;
  let files = fs
    .readdirSync(dir)
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort();
  if (dir === CURATED_DIR) {
    const startIdx = (CURATED_OFFSET_MAP[idPrefix] ?? 0) % Math.max(1, files.length);
    const rotated = [...files.slice(startIdx), ...files.slice(0, startIdx)];
    files = rotated.slice(0, 12);
  }

  const mediaItems: LocalMediaItem[] = [];
  const mediaAnalyses: Record<string, MediaAnalysisResult> = {};
  const images = new Map<string, MediaElement>();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const fullPath = path.join(dir, file);
    const baseImg = await loadImage(fullPath);
    const w = baseImg.width || 800;
    const h = baseImg.height || 1000;
    const id = `${idPrefix}-media-${i + 1}`;
    const isVideoSlot = i === 2 || i === 6;

    const sCanvas = createCanvas(160, 160);
    const sCtx = sCanvas.getContext("2d");
    sCtx.drawImage(baseImg, 0, 0, 160, 160);
    const imgData = sCtx.getImageData(0, 0, 160, 160);
    const metrics = analyzeImageDataMetrics(imgData as unknown as ImageData, w, h);
    const fit = computeIntelligentPhotoFit({
      imageWidth: w,
      imageHeight: h,
      canvasAspectRatio: 9 / 16,
      faces: [],
    });

    mediaItems.push({
      id,
      name: `${path.parse(file).name}-${i + 1}`,
      mediaType: isVideoSlot ? "video" : "image",
      mimeType: isVideoSlot ? "video/mp4" : "image/jpeg",
      sizeBytes: fs.statSync(fullPath).size,
      previewUrl: `${relBase}/${file}`,
      file: {} as File,
      durationSec: isVideoSlot ? 4.5 : undefined,
      trimStartSec: isVideoSlot ? 0.5 : undefined,
      trimEndSec: isVideoSlot ? 3.5 : undefined,
    });

    mediaAnalyses[id] = {
      mediaId: id,
      mediaType: isVideoSlot ? "video" : "image",
      width: w,
      height: h,
      aspectRatio: w / Math.max(1, h),
      orientation: w > h * 1.15 ? "landscape" : h > w * 1.15 ? "portrait" : "square",
      faces: [],
      faceCount: 0,
      ...metrics,
      subjectRegion: fit.cropRegion,
      importance: i < 4 ? "favourite" : "normal",
      analysisConfidence: 0.92,
      recommendedCrop: fit.cropRegion,
      recommendedColorAdjustment: { brightness: 0, contrast: 4, saturation: 4, warmth: 2 },
    };

    images.set(id, baseImg as unknown as MediaElement);
  }

  return { mediaItems, mediaAnalyses, images };
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const templates = templatesData as unknown as Template[];
  const onlyIds = process.argv[2] ? process.argv[2].split(",") : null;
  const allTargetIds = [
    "recap-collage-2027",
    "corridor-2027",
    "beige-grid",
    "now-streaming",
    "year-in-grid",
    "camera-rewind",
    "this-is-your-sign",
    "life-in-slices",
    "lyric-story",
    "bw-to-color-grid",
    "life-in-365",
    "memory-orbit",
    "summer-evening",
    "tunnel-2026",
    "date-calendar",
    "polaroid-flip",
    "counting-memories",
    "a-letter-for-you",
    "fast-film-roll",
    "beyond-the-frame",
    "memoir",
    "press-play",
    "rolling-stack",
    "nocturne-collage",
    "storybook-scrapbook",
    "noir-editorial",
  ];
  const targetIds = onlyIds ? allTargetIds.filter((x) => onlyIds.includes(x)) : allTargetIds;

  const width = 540;
  const height = 960;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;

  for (let idx = 0; idx < targetIds.length; idx++) {
    const tid = targetIds[idx];
    const tpl = templates.find((t) => t.id === tid);
    if (!tpl) continue;

    const themeFolder = TEMPLATE_THEME_MAP[tid] || "";
    const { mediaItems, mediaAnalyses, images } = await loadThemeMedia(themeFolder, tid);

    const timeline = buildAdaptiveTimeline({
      template: tpl,
      mediaItems,
      videoTitle: tid === "vows-trio" ? "Before we knew what forever meant" : "",
      closingText: tid === "vows-trio" ? "They decided to get married forever" : "",
      recipientName: tid === "vows-trio" ? "Our Groom" : undefined,
      dateLabel: tid === "vows-trio" ? "Our Bride" : undefined,
      mediaAnalyses,
      occasionId: tpl.occasion,
    });
    timeline.resolution = { width, height };

    const outDir = path.join(TEMPLATES_PUBLIC_DIR, tid);
    fs.mkdirSync(outDir, { recursive: true });

    // 1. Cover image
    const coverTime = Math.min(
      timeline.totalDurationSec - 0.15,
      DEVELOPER_COVER_TIMESTAMP_OVERRIDES[tid] ?? timeline.totalDurationSec * 0.3
    );
    ctx.clearRect(0, 0, width, height);
    renderTimelineFrame(ctx, timeline, coverTime, images);
    const coverPng = path.join(TMP_DIR, `${tid}-cover.png`);
    fs.writeFileSync(coverPng, canvas.toBuffer("image/png"));
    execFileSync(
      "ffmpeg",
      ["-y", "-i", coverPng, "-c:v", "libwebp", "-quality", "88", path.join(outDir, "cover.webp")],
      { stdio: "ignore" }
    );

    // 2. Full demonstration MP4 (saved in artifacts) + 6s hover preview MP4 (in public/templates)
    const framesDir = path.join(TMP_DIR, tid);
    fs.mkdirSync(framesDir, { recursive: true });
    const fps = 10;
    const totalFrames = Math.round(timeline.totalDurationSec * fps);
    for (let f = 0; f < totalFrames; f++) {
      const t = Math.min(timeline.totalDurationSec - 0.04, f / fps);
      ctx.clearRect(0, 0, width, height);
      renderTimelineFrame(ctx, timeline, t, images);
      fs.writeFileSync(
        path.join(framesDir, `frame-${String(f).padStart(4, "0")}.png`),
        canvas.toBuffer("image/png")
      );
    }

    const audioPath = path.join(
      FRONTEND_DIR,
      "public",
      (timeline.music.sourceUrl ?? "").replace(/^\//, "")
    );
    const demoMp4 = path.join(ARTIFACT_DIR, `${tid}-demo.mp4`);
    const demoArgs = ["-y", "-framerate", String(fps), "-i", path.join(framesDir, "frame-%04d.png")];
    if (fs.existsSync(audioPath)) {
      const audioStart = Math.max(0, timeline.music.startOffsetSec ?? 0);
      demoArgs.push("-ss", String(audioStart), "-i", audioPath, "-shortest", "-c:a", "aac", "-b:a", "128k");
    }
    demoArgs.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-crf", "23", demoMp4);
    execFileSync("ffmpeg", demoArgs, { stdio: "ignore" });

    // Preview MP4 (first 6s for fast hover playback)
    const previewMp4 = path.join(outDir, "preview.mp4");
    const prevArgs = ["-y", "-t", "6", "-i", demoMp4, "-c", "copy", previewMp4];
    execFileSync("ffmpeg", prevArgs, { stdio: "ignore" });

    // 3. Representative 6-frame Contact Sheet
    const sheetW = 6 * 180 + 7 * 14;
    const sheetH = 380;
    const sheet = createCanvas(sheetW, sheetH);
    const sctx = sheet.getContext("2d");
    sctx.fillStyle = "#FAF6EF";
    sctx.fillRect(0, 0, sheetW, sheetH);
    sctx.fillStyle = "#302536";
    sctx.font = "bold 18px sans-serif";
    sctx.fillText(
      `${tpl.name} (${tid}) — ${timeline.totalDurationSec}s · ${timeline.compositionLayers?.length ?? 0} layers · ${timeline.music.trackTitle}`,
      14,
      28
    );

    const probeTimes = [0.1, 0.22, 0.38, 0.54, 0.74, 0.92].map((frac) =>
      Number((frac * timeline.totalDurationSec).toFixed(1))
    );
    const cellCanvas = createCanvas(180, 320);
    const cctx = cellCanvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    timeline.resolution = { width: 180, height: 320 };
    probeTimes.forEach((pt, cIdx) => {
      cctx.clearRect(0, 0, 180, 320);
      renderTimelineFrame(cctx, timeline, pt, images);
      const x = 14 + cIdx * (180 + 14);
      sctx.drawImage(cellCanvas, x, 48);
      sctx.fillStyle = "#5B3E96";
      sctx.font = "bold 12px sans-serif";
      sctx.fillText(`t = ${pt}s`, x + 4, 44);
    });
    const sheetPath = path.join(ARTIFACT_DIR, `${tid}-contact-sheet.png`);
    fs.writeFileSync(sheetPath, sheet.toBuffer("image/png"));
    console.log(`Generated ${tpl.name}: demo=${demoMp4}, sheet=${sheetPath}`);
  }

  fs.rmSync(TMP_DIR, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
