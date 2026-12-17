import { describe, expect, it } from "vitest";
import templatesJson from "../data/templates.json";
import { buildAdaptiveTimeline } from "../features/timeline/adaptiveEngine";
import {
  analyzeVideoSegmentsFromFrames,
  computeAudioDuckingEnvelope,
  requestOptionalSemanticVideoAnalysis,
} from "../features/media-analysis/videoIntelligenceEngine";
import { BUNDLED_MUSIC_TRACKS, findMusicTrackByMood } from "../features/music/tracks";
import type { LocalMediaItem, Template } from "../types/template";

function makeMediaBatch(count: number, includeVideos = false): LocalMediaItem[] {
  return Array.from({ length: count }, (_, i) => {
    const isVid = includeVideos && (i === 2 || i === 7 || i === 15);
    return {
      id: `p10-item-${i + 1}`,
      name: `Memory-${i + 1}.${isVid ? "mp4" : "jpg"}`,
      mediaType: isVid ? "video" : "image",
      mimeType: isVid ? "video/mp4" : "image/jpeg",
      sizeBytes: 250_000,
      previewUrl: `/samples/flagship/life-family.jpg`,
      file: {} as File,
      durationSec: isVid ? 5.0 : undefined,
      trimStartSec: isVid ? 0.5 : undefined,
      trimEndSec: isVid ? 3.5 : undefined,
      muteOriginalAudio: false,
    };
  });
}

function makeFrame(
  w: number,
  h: number,
  painter: (x: number, y: number) => [number, number, number]
): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = painter(x, y);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data, colorSpace: "srgb" } as ImageData;
}

describe("Phase 10 Professional Creative Editing & Short Film Engine", () => {
  it("supports 5, 10, 25, 50, and 100 photographs for Reelora, Memoir, and Filmorae", () => {
    const templates = templatesJson as unknown as Template[];
    const reelora = templates.find((t) => t.id === "beyond-the-frame")!;
    const memoir = templates.find((t) => t.id === "memoir")!;
    const filmorae = templates.find((t) => t.id === "fast-film-roll")!;

    expect(reelora).toBeDefined();
    expect(memoir).toBeDefined();
    expect(filmorae).toBeDefined();

    for (const count of [5, 10, 25, 50, 100]) {
      const batch = makeMediaBatch(count);
      const tlR = buildAdaptiveTimeline({ template: reelora, mediaItems: batch });
      const tlM = buildAdaptiveTimeline({ template: memoir, mediaItems: batch });
      const tlF = buildAdaptiveTimeline({ template: filmorae, mediaItems: batch });

      expect(tlR.compositionLayers?.length).toBeGreaterThan(5);
      expect(tlM.compositionLayers?.length).toBeGreaterThan(5);
      expect(tlF.compositionLayers?.length).toBeGreaterThan(5);

      // Verify bounded layer counts for mobile memory/performance
      expect(tlR.compositionLayers!.length).toBeLessThan(80);
      expect(tlM.compositionLayers!.length).toBeLessThan(80);
      expect(tlF.compositionLayers!.length).toBeLessThan(80);

      // Verify no unnecessary repeats when unused media exists
      const rMedia = tlR.compositionLayers!.filter((l) => l.kind === "media").map((l) => l.mediaId);
      expect(new Set(rMedia).size).toBeGreaterThanOrEqual(Math.min(count, rMedia.length));
    }
  });

  it("ensures Reelora, Memoir, and Filmorae have genuinely different editing sequences", () => {
    const templates = templatesJson as unknown as Template[];
    const batch = makeMediaBatch(25, true);

    const tlR = buildAdaptiveTimeline({
      template: templates.find((t) => t.id === "beyond-the-frame")!,
      mediaItems: batch,
    });
    const tlM = buildAdaptiveTimeline({
      template: templates.find((t) => t.id === "memoir")!,
      mediaItems: batch,
    });
    const tlF = buildAdaptiveTimeline({
      template: templates.find((t) => t.id === "fast-film-roll")!,
      mediaItems: batch,
    });

    const kindsR = new Set(tlR.compositionLayers!.map((l) => l.kind));
    const kindsM = new Set(tlM.compositionLayers!.map((l) => l.kind));
    const kindsF = new Set(tlF.compositionLayers!.map((l) => l.kind));

    expect(kindsR.has("light-leak")).toBe(true);
    expect(kindsM.has("journal-page")).toBe(true);
    expect(kindsM.has("washi-tape")).toBe(true);
    expect(kindsM.has("envelope")).toBe(true);
    expect(kindsF.has("film-strip-frame")).toBe(true);
    expect(kindsF.has("double-exposure")).toBe(true);
    expect(kindsF.has("instant-camera")).toBe(true);
  });

  it("handles mixed photos + videos, automatic audio ducking, and video trimming", () => {
    const templates = templatesJson as unknown as Template[];
    const reelora = templates.find((t) => t.id === "beyond-the-frame")!;
    const batch = makeMediaBatch(20, true);
    const tl = buildAdaptiveTimeline({ template: reelora, mediaItems: batch });

    expect(tl.music.originalAudioPreserved).toBe(true);
    expect(tl.music.audioDuckingApplied).toBe(true);
    const duckWindows = computeAudioDuckingEnvelope(tl.compositionLayers ?? [], 0.75);
    expect(duckWindows.length).toBeGreaterThanOrEqual(1);
    expect(duckWindows[0].musicVolumeMultiplier).toBeLessThan(0.5);
  });

  it("detects shots, removes blurry/duplicate video segments, and enforces consent gate", async () => {
    const w = 64;
    const h = 64;
    const sharp1 = makeFrame(w, h, (x, y) => [
      ((x + y) % 2 === 0 ? 220 : 30),
      ((x * 3) % 255),
      ((y * 5) % 255),
    ]);
    const blurry = makeFrame(w, h, () => [120, 120, 120]);
    const sharp2 = makeFrame(w, h, (x, y) => [
      ((x * 2) % 255),
      (y % 3 === 0 ? 240 : 20),
      150,
    ]);

    const summary = analyzeVideoSegmentsFromFrames(
      [sharp1, sharp1, blurry, sharp2],
      [0, 1, 2.5, 4],
      6,
      60
    );
    expect(summary.supportsSlowMotion).toBe(true);
    expect(summary.removedBlurryCount).toBeGreaterThanOrEqual(1);
    expect(summary.selectedShots.length).toBeGreaterThanOrEqual(1);

    const denied = await requestOptionalSemanticVideoAnalysis({ consentGranted: false });
    expect(denied.allowed).toBe(false);
    expect(denied.mode).toBe("local_only");

    const granted = await requestOptionalSemanticVideoAnalysis({ consentGranted: true });
    expect(granted.allowed).toBe(true);
  });

  it("includes Gentle Indian Instrumental and melodic phrase markers", () => {
    expect(BUNDLED_MUSIC_TRACKS.some((t) => t.id === "gentle-indian")).toBe(true);
    const track = findMusicTrackByMood("indian flute");
    expect(track.id).toBe("gentle-indian");
    expect(track.beatMarkersSec.length).toBeGreaterThanOrEqual(4);
  });
});
