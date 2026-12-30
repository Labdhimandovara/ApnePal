import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  requestOptionalReferenceUnderstanding,
  validateAndFuseSemanticHints,
} from "@/features/reference-recreation/hybridReferenceAnalyzer";
import {
  selectChronologicalKeyframeIndices,
  sharedReferenceAnalysisEngine,
} from "@/features/reference-recreation/referenceAnalysisEngine";
import {
  compileBlueprintToTimeline,
  computeSmartVideoTrim,
  selectMediaForReferenceSlot,
} from "@/features/reference-recreation/referenceCompiler";
import { buildFlagshipTemplate } from "@/features/templates/flagshipBuilders";
import {
  loadAndAnalyzeReferenceUrl,
  loadReferenceAttachmentFromUrl,
  ReferenceUrlLoadError,
  URL_FALLBACK_MESSAGE,
} from "@/features/reference-recreation/referenceUrlClient";
import {
  MAX_REFERENCE_VIDEO_BYTES,
  revokeReferenceAttachment,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import { applyTimelineOperation } from "@/features/timeline/operations";
import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { LocalMediaItem } from "@/types/template";

function makeMinimalBlueprint(): CreativeStyleBlueprint {
  return {
    blueprintId: "bp-phase-b-test",
    sourceType: "local_video",
    recreationMode: "match_reference",
    referenceDurationSec: 12,
    recommendedOutputDurationSec: 12,
    aspectRatio: "9:16",
    visualMood: "cinematic",
    stylePalette: {
      dominantColors: ["#121212", "#FAF6EF"],
      backgroundColor: "#121212",
      textColor: "#FAF6EF",
      temperature: "neutral",
      brightness: 50,
      contrast: 60,
      saturation: 48,
      isMonochrome: false,
      isPastel: false,
      isVintage: false,
      isDarkCinematic: true,
    },
    scenes: [
      {
        id: "s-1",
        startTimeSec: 0,
        endTimeSec: 4,
        durationSec: 4,
        transitionIn: "fade-in",
        transitionConfidence: 0.85,
        motionType: "slow-zoom-in",
        motionIntensity: 1,
        layoutPattern: "multi-panel",
        dominantColors: ["#121212"],
        isOpening: true,
      },
      {
        id: "s-2",
        startTimeSec: 4,
        endTimeSec: 12,
        durationSec: 8,
        transitionIn: "cross-dissolve",
        transitionConfidence: 0.85,
        motionType: "ken-burns",
        motionIntensity: 1,
        layoutPattern: "multi-panel",
        dominantColors: ["#121212"],
        isClosing: true,
      },
    ],
    layoutPatterns: ["multi-panel"],
    motionPrimitives: ["slow-zoom-in", "ken-burns"],
    transitionSequence: ["fade", "cross-dissolve"],
    beatMarkersSec: [0, 4, 8],
    suggestedBpm: 100,
    typography: {
      hasOpeningTitle: true,
      hasClosingMessage: false,
      position: "center",
      fontCategory: "serif",
      textColor: "#FAF6EF",
      entranceTimingSec: 0.3,
    },
    openingStructure: "Layout-locked 2-region structure",
    closingStructure: "Original reference ending",
    recommendedMediaCount: 2,
    compatibleMediaTypes: ["image", "video"],
    confidenceScores: {
      sceneDetection: 0.9,
      transitionClassification: 0.85,
      motionAnalysis: 0.85,
      layoutAnalysis: 0.9,
      overall: 0.88,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    layoutLockedSlots: [
      {
        slotId: "slot-photo-1",
        slotIndex: 0,
        x: 0.5,
        y: 0.28,
        widthNorm: 0.9,
        heightNorm: 0.38,
        aspectRatio: 1.33,
        rotationDeg: 0,
        activeRange: { startTimeSec: 0, endTimeSec: 12 },
        geometryKeyframes: [],
        mediaAssignments: [
          {
            timeSec: 0,
            endTimeSec: 12,
            mediaIndex: 0,
            transitionIn: "fade-in",
            confidence: 0.9,
          },
        ],
        clippingMask: { maskType: "rounded", progression: [] },
        zIndex: 2,
        parentCompositionId: "root",
        motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
        transitionIn: "fade-in",
        transitionOut: "fade-out",
        preferredOrientation: "landscape",
        confidence: 0.9,
        mediaType: "image",
        isVideoSlot: false,
      },
      {
        slotId: "slot-video-2",
        slotIndex: 1,
        x: 0.5,
        y: 0.72,
        widthNorm: 0.9,
        heightNorm: 0.38,
        aspectRatio: 1.33,
        rotationDeg: 0,
        activeRange: { startTimeSec: 0, endTimeSec: 12 },
        geometryKeyframes: [],
        mediaAssignments: [
          {
            timeSec: 0,
            endTimeSec: 12,
            mediaIndex: 1,
            transitionIn: "cross-dissolve",
            confidence: 0.9,
          },
        ],
        clippingMask: { maskType: "rounded", progression: [] },
        zIndex: 2,
        parentCompositionId: "root",
        motionTrajectory: { tx: 0, ty: 0, scale: 1, rotationDeg: 0, easing: "linear" },
        transitionIn: "cross-dissolve",
        transitionOut: "fade-out",
        preferredOrientation: "landscape",
        confidence: 0.9,
        mediaType: "video",
        isVideoSlot: true,
      },
    ],
    extractedTextOverlays: [
      {
        id: "txt-1",
        text: "Our Memories",
        xNorm: 0.5,
        yNorm: 0.5,
        widthNorm: 0.8,
        heightNorm: 0.1,
        fontCategory: "serif",
        fontSizeNorm: 0.05,
        color: "#FAF6EF",
        alignment: "center",
        opacity: 1,
        startTimeSec: 0.2,
        endTimeSec: 5.0,
        animation: "fade-in",
        confidence: 0.92,
      },
    ],
    summaryText: "Extracted 2 layout-locked regions.",
  };
}

describe("Phase B: Frontend Reference Intelligence & URL Integration", () => {
  const originalFetch = globalThis.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalCanPlayType = HTMLVideoElement.prototype.canPlayType;

  beforeEach(() => {
    sharedReferenceAnalysisEngine.clearCache();
    URL.createObjectURL = vi.fn(() => "blob:http://localhost/ref-mock-1");
    URL.revokeObjectURL = vi.fn();
    HTMLVideoElement.prototype.canPlayType = vi.fn(
      (): CanPlayTypeResult => "probably"
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    HTMLVideoElement.prototype.canPlayType = originalCanPlayType;
    vi.restoreAllMocks();
  });

  it("loads a valid public video URL into a ReferenceAttachment compatible with local uploads", async () => {
    const mp4Bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessible: true,
            normalized_url: "https://cdn.example.com/clip.mp4",
            content_type: "video/mp4",
            content_length: mp4Bytes.byteLength,
            video_format: "mp4",
            reason: "ok",
            message: "Public video URL verified.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(mp4Bytes, {
          status: 200,
          headers: {
            "Content-Type": "video/mp4",
            "Content-Length": String(mp4Bytes.byteLength),
          },
        })
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const attachment = await loadReferenceAttachmentFromUrl("https://cdn.example.com/clip.mp4", {
      apiBaseUrl: "http://127.0.0.1:8000",
    });

    expect(attachment.sourceType).toBe("local_video");
    expect(attachment.files).toHaveLength(1);
    expect(attachment.files[0].name).toBe("clip.mp4");
    expect(attachment.files[0].type).toBe("video/mp4");
    expect(attachment.previewUrls).toEqual(["blob:http://localhost/ref-mock-1"]);

    revokeReferenceAttachment(attachment);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/ref-mock-1");
  });

  it("rejects invalid, inaccessible, and protected social URLs with the clear fallback message", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          accessible: false,
          reason: "access_restricted",
          message: "This video URL is login-gated or access-restricted (HTTP 403).",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // Protected social URLs fail immediately without calling backend
    await expect(
      loadReferenceAttachmentFromUrl("https://www.instagram.com/reel/C12345/")
    ).rejects.toThrow(URL_FALLBACK_MESSAGE);
    await expect(
      loadReferenceAttachmentFromUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    ).rejects.toThrow(URL_FALLBACK_MESSAGE);
    expect(fetchMock).not.toHaveBeenCalled();

    // Non-HTTP scheme rejected
    await expect(loadReferenceAttachmentFromUrl("file:///tmp/video.mp4")).rejects.toThrow(
      URL_FALLBACK_MESSAGE
    );

    // 403 / inaccessible backend response rejected with fallback message
    await expect(
      loadReferenceAttachmentFromUrl("https://cdn.example.com/private.mp4")
    ).rejects.toThrow(URL_FALLBACK_MESSAGE);
  });

  it("rejects oversized reference videos (> 120 MB) before buffering", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessible: true,
          normalized_url: "https://cdn.example.com/huge.mp4",
          content_type: "video/mp4",
          content_length: MAX_REFERENCE_VIDEO_BYTES + 1024,
          video_format: "mp4",
          reason: "ok",
          message: "ok",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      loadReferenceAttachmentFromUrl("https://cdn.example.com/huge.mp4")
    ).rejects.toMatchObject({
      reason: "file_too_large",
      statusCode: 413,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("routes both URL references and uploaded-file references through the exact same analysis pipeline", async () => {
    const mp4Bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessible: true,
            normalized_url: "https://cdn.example.com/sample.mp4",
            content_type: "video/mp4",
            content_length: mp4Bytes.byteLength,
            video_format: "mp4",
            reason: "ok",
            message: "ok",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(mp4Bytes, { status: 200, headers: { "Content-Type": "video/mp4" } })
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const analyzeSpy = vi
      .spyOn(sharedReferenceAnalysisEngine, "analyzeAttachment")
      .mockImplementation(async (attachment) => ({
        ...makeMinimalBlueprint(),
        blueprintId: `bp-${attachment.id}`,
        sourceType: attachment.sourceType,
      }));

    const { attachment: urlAttachment, blueprint: urlBp, cleanup } =
      await loadAndAnalyzeReferenceUrl("https://cdn.example.com/sample.mp4");

    const localFile = new File([mp4Bytes], "sample.mp4", { type: "video/mp4" });
    const localAttachment: ReferenceAttachment = {
      id: "ref-local-1",
      sourceType: "local_video",
      files: [localFile],
      previewUrls: ["blob:http://localhost/local-1"],
      label: "sample.mp4",
    };
    const localBp = await sharedReferenceAnalysisEngine.analyzeAttachment(localAttachment);

    expect(analyzeSpy).toHaveBeenCalledTimes(2);
    expect(urlAttachment.sourceType).toBe(localAttachment.sourceType);
    expect(urlBp.aspectRatio).toBe(localBp.aspectRatio);
    expect(urlBp.scenes.length).toBe(localBp.scenes.length);

    cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/ref-mock-1");
  });

  it("selects up to 10 chronological representative keyframes including scene boundaries", () => {
    const indices = selectChronologicalKeyframeIndices(48, 10, [5, 19, 34]);
    expect(indices.length).toBe(10);
    expect(indices[0]).toBe(0);
    expect(indices[indices.length - 1]).toBe(47);
    expect(indices).toContain(5);
    expect(indices).toContain(19);
    expect(indices).toContain(34);
    for (let i = 1; i < indices.length; i++) {
      expect(indices[i]).toBeGreaterThan(indices[i - 1]);
    }
  });

  it("enforces consent gating and Gemini-disabled fallback with up to 10 chronological keyframes", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // 1. Consent not granted -> never calls backend
    const noConsent = await requestOptionalReferenceUnderstanding(
      ["data:image/jpeg;base64,abc"],
      "",
      false,
      "http://127.0.0.1:8000",
      [0.5]
    );
    expect(noConsent).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Consent granted, backend returns used_gemini=true, 12 unsorted frames -> sends 10 sorted
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          used_gemini: true,
          detected_objects: ["film_strip"],
          layout_hint: "multi-panel",
          creative_notes: "Crisp cuts",
          unsupported_effects: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const frames = Array.from({ length: 12 }, (_, i) => `frame-${i}`);
    const timestamps = [11, 2, 7, 0, 5, 9, 1, 8, 4, 10, 3, 6];
    const semantic = await requestOptionalReferenceUnderstanding(
      frames,
      "",
      true,
      "http://127.0.0.1:8000",
      timestamps
    );
    expect(semantic?.used_gemini).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sentBody.consent_granted).toBe(true);
    expect(sentBody.keyframes_base64).toHaveLength(10);
    expect(sentBody.keyframe_timestamps_sec).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    // 3. Fallback fusion when Gemini disabled
    const fusedFallback = validateAndFuseSemanticHints(makeMinimalBlueprint(), null);
    expect(fusedFallback.enhancedMultimodalUsed).toBe(false);
  });

  it("matches personal photos to image slots, personal videos to video slots with smart trimming, and preserves faces", () => {
    const bp = makeMinimalBlueprint();
    const mediaItems: LocalMediaItem[] = [
      {
        id: "photo-1",
        file: new File(["x"], "p1.jpg", { type: "image/jpeg" }),
        name: "p1.jpg",
        sizeBytes: 100,
        mimeType: "image/jpeg",
        previewUrl: "blob:p1",
        mediaType: "image",
      },
      {
        id: "video-1",
        file: new File(["x"], "v1.mp4", { type: "video/mp4" }),
        name: "v1.mp4",
        sizeBytes: 100,
        mimeType: "video/mp4",
        previewUrl: "blob:v1",
        mediaType: "video",
        durationSec: 24,
      },
    ];

    const mediaAnalyses: Record<string, MediaAnalysisResult> = {
      "photo-1": {
        mediaId: "photo-1",
        mediaType: "image",
        width: 1000,
        height: 2000,
        aspectRatio: 0.5,
        orientation: "portrait",
        faces: [{ x: 0.25, y: 0.15, width: 0.5, height: 0.5, confidence: 0.95 }],
        faceCount: 1,
        subjectRegion: {
          x: 0.2,
          y: 0.1,
          width: 0.6,
          height: 0.6,
          focalX: 0.5,
          focalY: 0.4,
          mode: "contain-blur",
        },
        sharpnessScore: 80,
        brightnessScore: 60,
        contrastScore: 60,
        exposureStatus: "normal",
        colorPalette: ["#FAF6EF"],
        similarityFingerprint: "0000",
        recommendedCrop: {
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          focalX: 0.5,
          focalY: 0.4,
          mode: "contain-blur",
        },
        qualityWarnings: [],
        recommendedColorAdjustment: { brightness: 0, contrast: 0, saturation: 0, warmth: 0 },
        importance: "normal",
        analysisConfidence: 0.95,
      },
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["photo-1", "video-1"],
      mediaItems,
      mediaAnalyses,
    });

    const photoLayer = timeline.compositionLayers?.find((l) => l.id.includes("slot-photo-1"));
    const videoLayer = timeline.compositionLayers?.find((l) => l.id.includes("slot-video-2"));

    expect(photoLayer?.mediaId).toBe("photo-1");
    // Portrait photo with tall face in landscape slot triggers contain-blur safe fitting
    expect(photoLayer?.crop?.mode).toBe("contain");

    expect(videoLayer?.mediaId).toBe("video-1");
    expect(videoLayer?.sourceTrimStartSec).toBeGreaterThan(0);
    expect(videoLayer?.sourceTrimEndSec).toBeDefined();
    expect(
      (videoLayer?.sourceTrimEndSec ?? 0) - (videoLayer?.sourceTrimStartSec ?? 0)
    ).toBeCloseTo(12, 1);

    // Direct smart trim helper check
    const trim = computeSmartVideoTrim(mediaItems[1], 5, 0);
    expect((trim.sourceTrimEndSec ?? 0) - (trim.sourceTrimStartSec ?? 0)).toBeCloseTo(5, 1);

    // Compatible with existing CLEAR_ALL_TEXT and UPDATE_TEXT operations
    const updatedText = applyTimelineOperation(timeline, {
      type: "UPDATE_TEXT",
      sceneId: timeline.scenes[0].id,
      text: "Summer 2026",
    });
    expect(updatedText.scenes[0].textOverlay).toBe("Summer 2026");

    const cleared = applyTimelineOperation(updatedText, { type: "CLEAR_ALL_TEXT" });
    expect(cleared.scenes.every((s) => s.textOverlay === "")).toBe(true);
    expect(
      (cleared.compositionLayers ?? []).filter((l) => l.kind === "text")
    ).toHaveLength(0);
  });

  it("never repeats photos when 50 distinct photos are provided to reference slots or recap templates", () => {
    const fiftyPhotos: LocalMediaItem[] = Array.from({ length: 50 }, (_, i) => ({
      id: `p-${i + 1}`,
      file: new File(["x"], `p-${i + 1}.jpg`, { type: "image/jpeg" }),
      name: `p-${i + 1}.jpg`,
      sizeBytes: 100,
      mimeType: "image/jpeg",
      previewUrl: `blob:p-${i + 1}`,
      mediaType: "image",
    }));
    const ids = fiftyPhotos.map((p) => p.id);
    const usage = new Map<string, number>();
    const picked = new Set<string>();
    for (let i = 0; i < 50; i++) {
      // Even with repeated mediaIndexHint=0, least-used selection picks all 50 uniquely
      const res = selectMediaForReferenceSlot(
        { isVideoSlot: false, mediaType: "image" },
        0,
        ids,
        fiftyPhotos,
        usage
      );
      picked.add(res.mediaId);
    }
    expect(picked.size).toBe(50);

    const recap = buildFlagshipTemplate({
      styleId: "year-in-grid",
      mediaItems: fiftyPhotos,
      occasionLabel: "Memories",
      titleText: "2026 Recap",
      closingText: "",
      totalDurationSec: 20,
    });
    expect(recap).not.toBeNull();
    const usedIds = new Set(
      (recap?.compositionLayers ?? [])
        .filter((l) => l.kind === "media" && l.mediaId)
        .map((l) => l.mediaId!)
    );
    expect(usedIds.size).toBeGreaterThanOrEqual(45);

    const camRewind = buildFlagshipTemplate({
      styleId: "camera-rewind",
      mediaItems: fiftyPhotos,
      occasionLabel: "Memories",
      titleText: "2026 Recap",
      closingText: "",
      totalDurationSec: 11,
    });
    expect(camRewind).not.toBeNull();
    const camUsedIds = new Set(
      (camRewind?.compositionLayers ?? [])
        .filter((l) => l.kind === "media" && l.mediaId)
        .map((l) => l.mediaId!)
    );
    expect(camUsedIds.size).toBe(50);
  });
});
