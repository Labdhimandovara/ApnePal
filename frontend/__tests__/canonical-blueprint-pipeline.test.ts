import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import { renderTimelineFrame } from "@/features/video-engine/canvasRenderer";
type LocalMediaItem = NonNullable<Parameters<typeof compileBlueprintToTimeline>[0]["mediaItems"]>[number];

function makeSplitFrames(count = 16, w = 180, h = 320): { frames: ImageData[]; timestamps: number[] } {
  const frames: ImageData[] = [];
  const timestamps: number[] = [];
  for (let i = 0; i < count; i++) {
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#101014";
    ctx.fillRect(0, 0, w, h);
    // Top panel (with subtle frame-to-frame motion so it's active video content)
    ctx.fillStyle = i < 8 ? `rgb(${180 + i * 5}, 109, 81)` : `rgb(78, ${130 + i * 4}, 162)`;
    ctx.fillRect(4, 4, w - 8, Math.floor(h * 0.48));
    // Bottom panel (separated by a 4px split)
    ctx.fillStyle = i < 8 ? `rgb(90, ${135 + i * 4}, 123)` : `rgb(${160 + i * 4}, 122, 161)`;
    ctx.fillRect(4, Math.floor(h * 0.50), w - 8, Math.floor(h * 0.48));
    const raw = ctx.getImageData(0, 0, w, h);
    frames.push({
      width: raw.width,
      height: raw.height,
      data: new Uint8ClampedArray(raw.data.buffer, raw.data.byteOffset, raw.data.byteLength),
      colorSpace: "srgb",
    } as ImageData);
    timestamps.push(Number((i * 0.25).toFixed(2)));
  }
  return { frames, timestamps };
}

describe("Canonical Editing Blueprint End-to-End Pipeline", () => {
  it("extracts canonical blueprint, renders placeholder preview, and updates on media replacement", () => {
    const { frames, timestamps } = makeSplitFrames();
    const bp = sharedReferenceAnalysisEngine.analyzeDecodedFrames({
      id: "canonical-e2e",
      frames,
      timestamps,
      durationSec: 4.0,
      videoWidth: 180,
      videoHeight: 320,
      sourceFps: 4,
      isVariableFrameRate: false,
      precisionMode: "source-frame",
      adaptiveRefinementCount: 0,
    });

    // 1. Canonical editing blueprint is populated with exact source details & 1:1 mediaSlots
    expect(bp.editingBlueprint).toBeDefined();
    expect(bp.editingBlueprint?.version).toBe("2.0");
    expect(bp.editingBlueprint?.source.width).toBe(180);
    expect(bp.editingBlueprint?.source.height).toBe(320);
    expect(bp.editingBlueprint?.source.durationSec).toBe(4);
    expect(bp.editingBlueprint?.source.fps).toBe(4);
    expect(bp.editingBlueprint?.elements.length).toBeGreaterThanOrEqual(2);
    expect(bp.editingBlueprint?.mediaSlots.length).toBeGreaterThanOrEqual(1);
    for (const slot of bp.editingBlueprint?.mediaSlots ?? []) {
      const el = bp.editingBlueprint?.elements.find((e) => e.elementId === slot.elementId);
      expect(el).toBeDefined();
      expect(el?.role).toBe("media_slot");
    }

    // 2. Placeholder-first timeline compilation & preview rendering (no user media)
    const placeholderTimeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: [],
      preferences: { recreationMode: "match_reference" },
    });
    expect(placeholderTimeline.resolution).toEqual({ width: 180, height: 320 });
    expect(placeholderTimeline.totalDurationSec).toBe(4);
    expect(placeholderTimeline.fps).toBe(4);
    const mediaLayers = (placeholderTimeline.compositionLayers ?? []).filter((l) => l.kind === "media");
    expect(mediaLayers.length).toBeGreaterThanOrEqual(1);
    expect(mediaLayers.every((l) => l.mediaId?.startsWith("placeholder-"))).toBe(true);
    expect(mediaLayers.every((l) => Boolean(l.slotId && l.sourceElementId))).toBe(true);

    const previewCanvas = createCanvas(180, 320);
    const previewCtx = previewCanvas.getContext("2d");
    renderTimelineFrame(
      previewCtx as unknown as CanvasRenderingContext2D,
      placeholderTimeline,
      1.0,
      new Map()
    );
    const px = previewCtx.getImageData(90, 80, 1, 1).data;
    expect(px[3]).toBeGreaterThan(0);

    // 3. Media replacement preserves design/slots & updates timeline for export
    const firstSlotId = mediaLayers[0].slotId!;
    const userImg = createCanvas(200, 200);
    const uCtx = userImg.getContext("2d");
    uCtx.fillStyle = "#FF8800";
    uCtx.fillRect(0, 0, 200, 200);

    const userMedia: LocalMediaItem[] = [
      {
        id: "user-photo-1",
        name: "photo1.jpg",
        type: "image",
        url: "blob:user-photo-1",
        width: 200,
        height: 200,
        fileSizeBytes: 50000,
        createdAt: Date.now(),
      } as unknown as LocalMediaItem,
    ];

    const replacedTimeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["user-photo-1"],
      mediaItems: userMedia,
      slotMediaMap: { [firstSlotId]: "user-photo-1" },
      preferences: { recreationMode: "match_reference" },
    });
    const replacedLayer = (replacedTimeline.compositionLayers ?? []).find(
      (l) => l.slotId === firstSlotId
    );
    expect(replacedLayer?.mediaId).toBe("user-photo-1");
    expect(replacedLayer?.sourceElementId).toBe(mediaLayers[0].sourceElementId);

    const exportCanvas = createCanvas(180, 320);
    const exportCtx = exportCanvas.getContext("2d");
    renderTimelineFrame(
      exportCtx as unknown as CanvasRenderingContext2D,
      replacedTimeline,
      1.0,
      new Map([["user-photo-1", userImg as unknown as HTMLImageElement]])
    );
    const exPx = exportCtx.getImageData(90, Math.round(replacedLayer!.keyframes[0].y * 320), 1, 1).data;
    expect(exPx[0]).toBeGreaterThan(100);
  });
});
