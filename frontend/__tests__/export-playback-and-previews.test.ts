import { describe, expect, it, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import os from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { selectSupportedH264Config } from "@/features/export/mp4Exporter";
import {
  renderTimelineFrame,
  seekVideosForTime,
  syncVideosForPlayback,
  type MediaElement,
} from "@/features/video-engine/canvasRenderer";
import { detectSceneBoundaries } from "@/features/reference-recreation/frameAnalyzer";
import { extractLayoutLockedTemplate } from "@/features/reference-recreation/layoutExtractionEngine";
import { analyzePersistentLayersAndCollage } from "@/features/reference-recreation/persistentLayerTracker";
import {
  cropImageDataToRegion,
  detectReferenceContentRegion,
} from "@/features/reference-recreation/referenceContentDetector";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { VideoProjectTimeline } from "@/types/timeline";

describe("1080p MP4 export codec & bitrate selection", () => {
  const originalVideoEncoder = (globalThis as { VideoEncoder?: unknown }).VideoEncoder;

  afterEach(() => {
    (globalThis as { VideoEncoder?: unknown }).VideoEncoder = originalVideoEncoder;
  });

  it("selects a Level 4.x H.264 codec and 14 Mbps bitrate for 1080x1920 when Level 3.1 fails", async () => {
    const tested: Array<{ codec: string; bitrate?: number }> = [];
    (globalThis as { VideoEncoder?: unknown }).VideoEncoder = {
      isConfigSupported: vi.fn(async (cfg: VideoEncoderConfig) => {
        tested.push({ codec: cfg.codec, bitrate: cfg.bitrate });
        const supported = cfg.codec === "avc1.64002a" || cfg.codec === "avc1.4d002a";
        return { supported, config: cfg };
      }),
    };

    const config = await selectSupportedH264Config(1080, 1920, 30);
    expect(config).not.toBeNull();
    expect(config?.codec).toBe("avc1.64002a");
    expect(config?.bitrate).toBe(14_000_000);
    expect(config?.width).toBe(1080);
    expect(config?.height).toBe(1920);
  });

  it("uses 8 Mbps bitrate for 720x1280 for crisp photo quality", async () => {
    (globalThis as { VideoEncoder?: unknown }).VideoEncoder = {
      isConfigSupported: vi.fn(async (cfg: VideoEncoderConfig) => ({
        supported: true,
        config: cfg,
      })),
    };

    const config = await selectSupportedH264Config(720, 1280, 30);
    expect(config).not.toBeNull();
    expect(config?.bitrate).toBe(8_000_000);
  });

  it("renders full 1080x1920 frame without top-left shrink when timeline resolution is updated to 1080x1920", () => {
    const c = createCanvas(1080, 1920);
    const ctx = c.getContext("2d") as unknown as CanvasRenderingContext2D;
    const timeline = {
      projectId: "p-1080",
      templateId: "sunlit-days",
      occasion: "custom",
      videoTitle: "1080p Test",
      aspectRatio: "9:16",
      resolution: { width: 1080, height: 1920 },
      totalDurationSec: 4,
      music: {
        trackId: "none",
        trackTitle: "None",
        sourceUrl: "",
        volume: 0,
        fadeOutSec: 0,
        isCustomUpload: false,
        beatMarkersSec: [],
      },
      scenes: [
        {
          id: "s1",
          role: "photo",
          startTimeSec: 0,
          endTimeSec: 4,
          durationSec: 4,
          mediaIds: ["p1"],
          layout: "fullscreen",
          animation: "ken-burns",
          transition: "hard-cut",
          transitionDurationSec: 0,
          textOverlay: "",
          colorGrade: "none",
          animationSpeed: 1,
          textStyle: {} as unknown as VideoProjectTimeline["scenes"][number]["textStyle"],
          backgroundColor: "#70518F",
          crop: { focalX: 0.5, focalY: 0.5, mode: "cover" } as VideoProjectTimeline["scenes"][number]["crop"],
          locked: false,
        },
      ],
    } as unknown as VideoProjectTimeline;

    renderTimelineFrame(ctx, timeline, 1.0, new Map());
    // Bottom-right corner (x=1000, y=1850) must be painted (non-zero alpha), not left empty at 720x1280
    const px = (c.getContext("2d") as unknown as CanvasRenderingContext2D).getImageData(1000, 1850, 1, 1).data;
    expect(px[3]).toBeGreaterThan(0);
  });
});

describe("Video clip playback & seeking in compositionLayers", () => {
  it("seeks active compositionLayer video clips respecting sourceTrimStartSec and playbackRate", async () => {
    const timeline: VideoProjectTimeline = {
      projectId: "proj-vid-1",
      templateId: "sunlit-days",
      occasion: "custom",
      videoTitle: "Test Video",
      aspectRatio: "9:16",
      resolution: { width: 720, height: 1280 },
      totalDurationSec: 6,
      music: {
        trackId: "none",
        trackTitle: "None",
        sourceUrl: "",
        volume: 0,
        fadeOutSec: 0,
        isCustomUpload: false,
        beatMarkersSec: [],
      },
      scenes: [
        {
          id: "scene-1",
          role: "photo",
          startTimeSec: 0,
          endTimeSec: 6,
          durationSec: 6,
          mediaIds: ["photo-1"],
          layout: "fullscreen",
          animation: "ken-burns",
          transition: "hard-cut",
          transitionDurationSec: 0,
          textOverlay: "",
          colorGrade: "none",
          animationSpeed: 1,
          textStyle: {} as unknown as VideoProjectTimeline["scenes"][number]["textStyle"],
          backgroundColor: "#000000",
          crop: {
            focalX: 0.5,
            focalY: 0.5,
            mode: "cover",
          } as VideoProjectTimeline["scenes"][number]["crop"],
          locked: false,
        },
      ],
      compositionLayers: [
        {
          id: "layer-vid",
          kind: "media",
          zIndex: 1,
          mediaId: "video-1",
          startTimeSec: 1.5,
          endTimeSec: 4.5,
          widthNorm: 1,
          heightNorm: 1,
          sourceTrimStartSec: 2.0,
          sourceTrimEndSec: 8.0,
          playbackRate: 1.5,
          keyframes: [
            {
              timeOffsetSec: 0,
              x: 0.5,
              y: 0.5,
              scale: 1,
              rotationDeg: 0,
              opacity: 1,
              clipProgress: 1,
              easing: "linear",
            },
          ],
        },
      ],
    } as unknown as VideoProjectTimeline;

    const videoState = {
      paused: true,
      currentTime: 0,
      muted: false,
      playsInline: false,
      playbackRate: 1,
    };

    const mockVideo = document.createElement("video");
    Object.defineProperties(mockVideo, {
      duration: { value: 12, configurable: true },
      readyState: { value: 4, configurable: true },
      currentTime: {
        get: () => videoState.currentTime,
        set: (val: number) => {
          videoState.currentTime = val;
        },
        configurable: true,
      },
      paused: {
        get: () => videoState.paused,
        configurable: true,
      },
      muted: {
        get: () => videoState.muted,
        set: (val: boolean) => {
          videoState.muted = val;
        },
        configurable: true,
      },
      playsInline: {
        get: () => videoState.playsInline,
        set: (val: boolean) => {
          videoState.playsInline = val;
        },
        configurable: true,
      },
      playbackRate: {
        get: () => videoState.playbackRate,
        set: (val: number) => {
          videoState.playbackRate = val;
        },
        configurable: true,
      },
    });
    mockVideo.play = vi.fn(async () => {
      videoState.paused = false;
    });
    mockVideo.pause = vi.fn(() => {
      videoState.paused = true;
    });
    mockVideo.addEventListener = vi.fn((ev: string, cb: EventListenerOrEventListenerObject) => {
      if (ev === "seeked" && typeof cb === "function") cb(new Event("seeked"));
    }) as unknown as typeof mockVideo.addEventListener;

    const mediaMap = new Map<string, MediaElement>([["video-1", mockVideo]]);

    await seekVideosForTime(timeline, 2.5, mediaMap);
    // localTime = 2.5 - 1.5 = 1.0s; target = 2.0 + 1.0 * 1.5 = 3.5s
    expect(videoState.currentTime).toBeCloseTo(3.5, 2);

    syncVideosForPlayback(timeline, 2.5, mediaMap, true);
    expect(mockVideo.play).toHaveBeenCalled();
    expect(videoState.muted).toBe(true);
    expect(videoState.playbackRate).toBe(1.5);

    syncVideosForPlayback(timeline, 5.2, mediaMap, true);
    expect(mockVideo.pause).toHaveBeenCalled();
  });
});

describe("Reference recreation verification across all template previews", () => {
  const templatesDir = path.resolve(process.cwd(), "public", "templates");
  const hasFfmpeg = (() => {
    try {
      execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!hasFfmpeg || !fs.existsSync(templatesDir))(
    "extracts non-blank frames, detects scenes/slots, and compiles & renders every template preview.mp4",
    async () => {
      const entries = fs
        .readdirSync(templatesDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .filter((name) => fs.existsSync(path.join(templatesDir, name, "preview.mp4")));

      expect(entries.length).toBeGreaterThan(0);

      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "apnepal-ref-check-"));
      try {
        for (const slug of entries) {
          const mp4Path = path.join(templatesDir, slug, "preview.mp4");
          const outDir = path.join(tmpRoot, slug);
          fs.mkdirSync(outDir, { recursive: true });

          execFileSync(
            "ffmpeg",
            [
              "-y",
              "-i",
              mp4Path,
              "-vf",
              "fps=1,scale=180:320:force_original_aspect_ratio=decrease,pad=180:320:(ow-iw)/2:(oh-ih)/2",
              "-frames:v",
              "8",
              path.join(outDir, "frame_%02d.png"),
            ],
            { stdio: "ignore" }
          );

          const frameFiles = fs
            .readdirSync(outDir)
            .filter((f) => f.endsWith(".png"))
            .sort();
          expect(frameFiles.length).toBeGreaterThanOrEqual(2);

          const frames: ImageData[] = [];
          const timestamps: number[] = [];
          for (let i = 0; i < frameFiles.length; i++) {
            const img = await loadImage(path.join(outDir, frameFiles[i]));
            const c = createCanvas(img.width, img.height);
            const ctx = c.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const raw = ctx.getImageData(0, 0, img.width, img.height);
            frames.push({
              data: raw.data,
              width: raw.width,
              height: raw.height,
              colorSpace: "srgb",
            } as unknown as ImageData);
            timestamps.push(i * 1.0);
          }

          const durationSec = Math.max(4, timestamps[timestamps.length - 1] + 1);
          const deltas = frames.slice(1).map((f, idx) => {
            const prev = frames[idx];
            let sum = 0;
            for (let p = 0; p < f.data.length; p += 16) {
              sum += Math.abs(f.data[p] - prev.data[p]) / 255;
            }
            const meanDelta = sum / (f.data.length / 16);
            return {
              timestampSec: timestamps[idx + 1],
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

          const boundaries = detectSceneBoundaries(deltas, durationSec);
          expect(boundaries.length).toBeGreaterThan(0);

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
            frames,
            timestamps,
            durationSec,
            scenes,
            extractedLayers: [],
            progressivePanels: [],
            isProgressiveCollageCandidate: false,
          });
          expect(extracted.layoutLockedSlots.length).toBeGreaterThan(0);

          const blueprint: CreativeStyleBlueprint = {
            blueprintId: `ref-${slug}`,
            sourceType: "local_video",
            referenceDurationSec: durationSec,
            recommendedOutputDurationSec: Math.min(30, Math.max(5, durationSec)),
            aspectRatio: "9:16",
            visualMood: "emotional",
            stylePalette: {
              dominantColors: ["#FAF6EF", "#70518F", "#392C49"],
              backgroundColor: "#101014",
              textColor: "#FAF6EF",
              temperature: "warm",
              brightness: 45,
              contrast: 70,
              saturation: 50,
              isMonochrome: false,
              isPastel: false,
              isVintage: false,
              isDarkCinematic: true,
            },
            scenes,
            layoutPatterns: [extracted.detectedLayoutPattern],
            motionPrimitives: ["ken-burns"],
            transitionSequence: ["fade"],
            beatMarkersSec: [0, 2, 4, 6],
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
            layoutLockedSlots: extracted.layoutLockedSlots,
            extractedTextOverlays: extracted.extractedTextOverlays,
            unsupportedCharacteristics: [],
            recommendedApproximations: [],
            summaryText: `Extracted from ${slug}`,
          };

          const slotCount = Math.max(1, extracted.layoutLockedSlots.length);
          const mediaIds = Array.from({ length: slotCount }, (_, idx) => `slot-ph-${idx + 1}`);
          const mediaItems = mediaIds.map((id, idx) => ({
            id,
            name: `Slot ${idx + 1}`,
            previewUrl: "",
            mediaType: "image" as const,
            mimeType: "image/jpeg",
            width: 720,
            height: 1280,
            sizeBytes: 1000,
            file: new File([], `slot-${idx + 1}.jpg`),
            importance: "normal" as const,
          }));

          const timeline = compileBlueprintToTimeline({
            blueprint,
            mediaIds,
            mediaItems,
            occasionId: "custom",
          });
          expect(timeline.scenes.length).toBeGreaterThan(0);
          expect(timeline.totalDurationSec).toBeGreaterThan(0);

          const renderCanvas = createCanvas(360, 640);
          const renderCtx = renderCanvas.getContext("2d") as unknown as CanvasRenderingContext2D;
          renderTimelineFrame(
            renderCtx,
            timeline,
            Math.min(1.0, timeline.totalDurationSec * 0.5),
            new Map()
          );
        }
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    },
    120_000
  );
});

describe("Overlapping picture extraction", () => {
  it("extracts staggered overlapping photos on a warm beige background as distinct overlapping slots", () => {
    const w = 180;
    const h = 320;
    const frames: ImageData[] = [];
    const timestamps: number[] = [];

    for (let i = 0; i < 16; i++) {
      const t = Number((i * 0.4).toFixed(2));
      timestamps.push(t);
      const c = createCanvas(w, h);
      const ctx = c.getContext("2d");

      // Warm beige background (not pure white/black)
      ctx.fillStyle = "#E6D8C5";
      ctx.fillRect(0, 0, w, h);

      // Card 1 appears at t >= 0.8
      if (t >= 0.8) {
        ctx.fillStyle = "#2E4A62";
        ctx.fillRect(20, 40, 96, 128);
      }
      // Card 2 overlaps Card 1 at t >= 2.0
      if (t >= 2.0) {
        ctx.fillStyle = "#8C3F32";
        ctx.fillRect(58, 100, 96, 128);
      }
      // Card 3 overlaps Card 2 at t >= 3.2
      if (t >= 3.2) {
        ctx.fillStyle = "#3E6B48";
        ctx.fillRect(30, 165, 96, 128);
      }

      const raw = ctx.getImageData(0, 0, w, h);
      frames.push({
        data: raw.data,
        width: raw.width,
        height: raw.height,
        colorSpace: "srgb",
      } as unknown as ImageData);
    }

    const collage = analyzePersistentLayersAndCollage(frames, timestamps, 6.4);
    expect(collage.isProgressiveCollage).toBe(true);
    expect(collage.panels.length).toBe(3);

    const extracted = extractLayoutLockedTemplate({
      frames,
      timestamps,
      durationSec: 6.4,
      scenes: [
        {
          id: "scene-1",
          startTimeSec: 0,
          endTimeSec: 6.4,
          durationSec: 6.4,
          transitionIn: "fade-in",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "collage",
          dominantColors: ["#E6D8C5", "#2E4A62"],
        },
      ],
      extractedLayers: [],
      progressivePanels: collage.panels,
      isProgressiveCollageCandidate: collage.isProgressiveCollage,
    });

    expect(extracted.layoutLockedSlots.length).toBe(3);
    const zIndices = extracted.layoutLockedSlots.map((s) => s.zIndex);
    expect(new Set(zIndices).size).toBe(3);
    expect(zIndices[0]).toBeLessThan(zIndices[1]);
    expect(zIndices[1]).toBeLessThan(zIndices[2]);
  });
});

describe("Screen recording content region cropping", () => {
  it("crops pure black top/bottom letterbox bars from a portrait screen recording", () => {
    const w = 180;
    const h = 320;
    const frames: ImageData[] = [];
    for (let i = 0; i < 6; i++) {
      const c = createCanvas(w, h);
      const ctx = c.getContext("2d");
      // Pure black letterbox top (0..64) and bottom (244..320)
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      // Active 1:1 square reel in the middle (y: 64..244) changing every frame
      ctx.fillStyle = `hsl(${i * 55}, 70%, 50%)`;
      ctx.fillRect(0, 64, w, 180);
      const raw = ctx.getImageData(0, 0, w, h);
      frames.push({
        data: raw.data,
        width: raw.width,
        height: raw.height,
        colorSpace: "srgb",
      } as unknown as ImageData);
    }

    const detected = detectReferenceContentRegion(frames, 720, 1280);
    expect(detected.isScreenRecording).toBe(true);
    expect(detected.contentBox.yNorm).toBeGreaterThan(0.15);
    expect(detected.contentBox.heightNorm).toBeLessThan(0.7);
    const cropped = cropImageDataToRegion(frames[0], detected.contentBox);
    expect(cropped.height).toBeLessThan(h * 0.7);
  });

  it("detects and crops extra-tall 9:20 phone screen recordings with status and home bars", () => {
    const w = 200;
    const h = 442;
    const frames: ImageData[] = [];
    for (let i = 0; i < 6; i++) {
      const c = createCanvas(w, h);
      const ctx = c.getContext("2d");
      // Top status bar (0..24) and bottom home bar (395..442) with subtle chrome
      ctx.fillStyle = "#18181B";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#A1A1AA";
      ctx.fillRect(16, 8, 40, 8);
      ctx.fillRect(60, 424, 80, 5);
      // Active reel content from y=26 to y=392
      ctx.fillStyle = `hsl(${i * 50}, 65%, 52%)`;
      ctx.fillRect(0, 26, w, 366);
      const raw = ctx.getImageData(0, 0, w, h);
      frames.push({
        data: raw.data,
        width: raw.width,
        height: raw.height,
        colorSpace: "srgb",
      } as unknown as ImageData);
    }

    const detected = detectReferenceContentRegion(frames, w, h);
    expect(detected.isScreenRecording).toBe(true);
    expect(detected.contentBox.yNorm).toBeGreaterThanOrEqual(0.045);
    expect(detected.contentBox.yNorm + detected.contentBox.heightNorm).toBeLessThanOrEqual(0.95);
  });
});
