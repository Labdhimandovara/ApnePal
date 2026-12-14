import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeVoiceExperience } from "@/components/HomeVoiceExperience";
import { LanguageProvider } from "@/context/LanguageContext";
import { ProjectSessionProvider } from "@/context/ProjectSessionContext";
import {
  classifyTransition,
  computeFrameDelta,
  detectSceneBoundaries,
  extractStylePaletteAndLayout,
} from "@/features/reference-recreation/frameAnalyzer";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import {
  detectUnsupportedSocialUrl,
  validateReferenceFiles,
} from "@/features/reference-recreation/referenceValidation";
import { getAnimationTransform } from "@/features/video-engine/canvasRenderer";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function makeFrame(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number]
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = fill(x, y);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

describe("Phase 6 Reference Reel Understanding & Compilation", () => {
  afterEach(() => {
    cleanup();
  });

  it("validates local reference files and rejects unsupported social URLs", () => {
    expect(
      detectUnsupportedSocialUrl(
        "Recreate https://www.instagram.com/reel/ABC123/ for me"
      )
    ).toContain("instagram.com");
    expect(
      detectUnsupportedSocialUrl("Make a birthday video for my daughter")
    ).toBeNull();

    const imgFile = new File(["img"], "ref.jpg", { type: "image/jpeg" });
    const imgCheck = validateReferenceFiles([imgFile]);
    expect(imgCheck.valid).toBe(true);
    expect(imgCheck.sourceType).toBe("screenshots");

    const badFile = new File(["txt"], "notes.txt", { type: "text/plain" });
    const badCheck = validateReferenceFiles([badFile]);
    expect(badCheck.valid).toBe(false);
  });

  it("detects synthetic scene boundaries and classifies flash, hard-cut, and expanding-frame transitions", () => {
    const fDark = makeFrame(40, 40, () => [25, 25, 30]);
    const fWarm = makeFrame(40, 40, (x) => [210, 140, (x * 5) % 255]);
    const fFlash = makeFrame(40, 40, () => [245, 245, 245]);
    const fExpand = makeFrame(40, 40, (x, y) => {
      const inCenter = x >= 10 && x <= 30 && y >= 10 && y <= 30;
      return inCenter ? [220, 80, 90] : [25, 25, 30];
    });

    const d0 = computeFrameDelta(fDark, fDark, 0);
    const d1 = computeFrameDelta(fDark, fWarm, 2.0); // hard cut at 2.0s
    const d2 = computeFrameDelta(fWarm, fFlash, 4.0); // flash at 4.0s
    const d3 = computeFrameDelta(fDark, fExpand, 6.0); // expanding center

    expect(classifyTransition(d1).transition).toBe("hard-cut");
    expect(classifyTransition(d2).transition).toBe("flash");
    expect(classifyTransition(d3).transition).toBe("expanding-frame");

    const boundaries = detectSceneBoundaries([d0, d1, d2, d3], 8.0);
    expect(boundaries.length).toBeGreaterThanOrEqual(3);
    expect(boundaries[1].startTimeSec).toBe(2.0);
    expect(boundaries[2].transitionIn).toBe("flash");
  });

  it("extracts polaroid and split-screen layouts and warm/dark palettes", () => {
    const polaroidFrame = makeFrame(50, 50, (x, y) => {
      const isBorder = x < 5 || x > 44 || y < 5 || y > 44;
      return isBorder ? [245, 242, 238] : [180, 110, 90];
    });
    const res = extractStylePaletteAndLayout([polaroidFrame]);
    expect(res.layoutPattern).toBe("polaroid");
    expect(res.stylePalette.temperature).toBe("warm");

    const splitFrame = makeFrame(50, 50, (x) =>
      x < 25 ? [20, 30, 80] : [230, 210, 190]
    );
    const splitRes = extractStylePaletteAndLayout([splitFrame]);
    expect(splitRes.layoutPattern).toBe("split-screen");
  });

  it("compiles a CreativeStyleBlueprint into a timeline adapted for fewer user photos and simplerMode", () => {
    const blueprint: CreativeStyleBlueprint = {
      blueprintId: "bp-test",
      sourceType: "local_video",
      referenceDurationSec: 20,
      recommendedOutputDurationSec: 15,
      aspectRatio: "9:16",
      visualMood: "nostalgic",
      stylePalette: {
        dominantColors: ["#FAF6EF", "#692D50"],
        backgroundColor: "#FAF6EF",
        textColor: "#302536",
        temperature: "warm",
        brightness: 62,
        contrast: 58,
        saturation: 52,
        isMonochrome: false,
        isPastel: false,
        isVintage: true,
        isDarkCinematic: false,
      },
      scenes: Array.from({ length: 10 }, (_, i) => ({
        id: `rs-${i}`,
        startTimeSec: i * 2,
        endTimeSec: (i + 1) * 2,
        durationSec: 2,
        transitionIn: i === 2 ? "flash" : "cross-dissolve",
        transitionConfidence: 0.75,
        motionType: "horizontal-strip-expand",
        motionIntensity: 1.3,
        layoutPattern: "polaroid",
        dominantColors: ["#FAF6EF"],
      })),
      layoutPatterns: ["polaroid"],
      motionPrimitives: ["horizontal-strip-expand"],
      transitionSequence: ["cross-dissolve"],
      beatMarkersSec: [0.5, 1.5, 2.5],
      suggestedBpm: 110,
      typography: {
        hasOpeningTitle: true,
        hasClosingMessage: true,
        position: "bottom",
        fontCategory: "serif",
        textColor: "#302536",
        entranceTimingSec: 0.35,
      },
      openingStructure: "Title reveal",
      closingStructure: "Closing wish",
      recommendedMediaCount: 10,
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.8,
        transitionClassification: 0.75,
        motionAnalysis: 0.7,
        layoutAnalysis: 0.75,
        overall: 0.75,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: "Warm vintage look with rhythmic transitions.",
    };

    // Preserves 10-scene reference structure and cycles the 4 user photos across slots
    const timeline = compileBlueprintToTimeline({
      blueprint,
      mediaIds: ["p1", "p2", "p3", "p4"],
      occasionId: "anniversary",
    });
    expect(timeline.scenes).toHaveLength(10);
    expect(timeline.templateId).toBe("reference:bp-test");
    expect(timeline.scenes[0].layout).toBe("scrapbook");
    expect(timeline.scenes[0].animation).toBe("horizontal-strip-expand");

    const simpler = compileBlueprintToTimeline({
      blueprint,
      mediaIds: ["p1", "p2", "p3"],
      preferences: { simplerMode: true, keepColors: false },
    });
    expect(simpler.globalSpeed).toBe("slow");
    expect(simpler.scenes[0].animation).toBe("slow-zoom-in");
    expect(simpler.scenes[0].colorGrade).toBe("none");
  });

  it("supports horizontal-strip-expand and vertical-strip-expand in canvasRenderer", () => {
    const h = getAnimationTransform("horizontal-strip-expand", 0.5, 1, 720, 1280);
    const v = getAnimationTransform("vertical-strip-expand", 0.5, 1, 720, 1280);
    expect(Number.isFinite(h.scale)).toBe(true);
    expect(Number.isFinite(v.scale)).toBe(true);
  });

  it("renders Reference attachment button on Homepage and rejects social URLs cleanly", () => {
    render(
      <LanguageProvider>
        <ProjectSessionProvider>
          <HomeVoiceExperience templates={[]} />
        </ProjectSessionProvider>
      </LanguageProvider>
    );

    expect(
      screen.getByRole("button", { name: /add reference video or screenshots/i })
    ).toBeDefined();

    const input = screen.getByPlaceholderText(/or tell us what you have in mind/i);
    fireEvent.change(input, {
      target: { value: "https://www.instagram.com/reel/XYZ/" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    expect(screen.getByRole("alert").textContent).toMatch(
      /cannot download videos directly from instagram/i
    );
  });

  it("auto-analyzes an attached reference MP4 without text input and shows dual previews", async () => {
    const { waitFor } = await import("@testing-library/react");
    const { sharedReferenceAnalysisEngine } = await import(
      "@/features/reference-recreation/referenceAnalysisEngine"
    );

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-ref-video");
    URL.revokeObjectURL = vi.fn();
    const canPlaySpy = vi
      .spyOn(HTMLMediaElement.prototype, "canPlayType")
      .mockReturnValue("probably");

    const spy = vi
      .spyOn(sharedReferenceAnalysisEngine, "analyzeAttachment")
      .mockResolvedValue({
        blueprintId: "bp-auto-test",
        sourceType: "local_video",
        recreationMode: "match_reference",
        referenceDurationSec: 10,
        recommendedOutputDurationSec: 10,
        aspectRatio: "9:16",
        visualMood: "cinematic",
        stylePalette: {
          dominantColors: ["#FAF6EF", "#692D50", "#302536"],
          backgroundColor: "#FAF6EF",
          textColor: "#302536",
          temperature: "warm",
          brightness: 60,
          contrast: 55,
          saturation: 52,
          isMonochrome: false,
          isPastel: false,
          isVintage: false,
          isDarkCinematic: false,
        },
        scenes: [
          {
            id: "ref-s-1",
            startTimeSec: 0,
            endTimeSec: 5,
            durationSec: 5,
            transitionIn: "fade-in",
            transitionConfidence: 0.9,
            motionType: "ken-burns",
            motionIntensity: 1.0,
            layoutPattern: "fullscreen",
            dominantColors: ["#FAF6EF", "#692D50"],
            isOpening: true,
          },
          {
            id: "ref-s-2",
            startTimeSec: 5,
            endTimeSec: 10,
            durationSec: 5,
            transitionIn: "cross-dissolve",
            transitionConfidence: 0.9,
            motionType: "slow-zoom-out",
            motionIntensity: 1.0,
            layoutPattern: "fullscreen",
            dominantColors: ["#FAF6EF", "#692D50"],
            isClosing: true,
          },
        ],
        layoutPatterns: ["fullscreen"],
        motionPrimitives: ["ken-burns", "slow-zoom-out"],
        transitionSequence: ["fade", "cross-dissolve"],
        beatMarkersSec: [1, 3, 5, 7, 9],
        suggestedBpm: 100,
        typography: {
          hasOpeningTitle: true,
          hasClosingMessage: true,
          position: "bottom",
          fontCategory: "serif",
          textColor: "#302536",
          entranceTimingSec: 0.4,
        },
        openingStructure: "Title reveal",
        closingStructure: "Closing wish",
        recommendedMediaCount: 4,
        compatibleMediaTypes: ["image", "video"],
        confidenceScores: {
          sceneDetection: 0.9,
          transitionClassification: 0.9,
          motionAnalysis: 0.85,
          layoutAnalysis: 0.9,
          overall: 0.89,
        },
        unsupportedCharacteristics: [],
        recommendedApproximations: [],
        summaryText: "Matched 2 scenes with smooth transitions.",
      });

    try {
      render(
        <LanguageProvider>
          <ProjectSessionProvider>
            <HomeVoiceExperience templates={[]} />
          </ProjectSessionProvider>
        </LanguageProvider>
      );

      const fileInput = screen.getByLabelText(
        /upload reference video or screenshots/i
      );
      const mp4File = new File(["mock-mp4"], "whatsapp-reel.mp4", {
        type: "",
      });
      fireEvent.change(fileInput, { target: { files: [mp4File] } });

      await waitFor(() => {
        expect(spy).toHaveBeenCalledTimes(1);
        expect(screen.getByText("Original Reference")).toBeDefined();
        expect(screen.getByText("Recreated Version")).toBeDefined();
        expect(
          screen.getByRole("button", { name: /use this style/i })
        ).toBeDefined();
      });
    } finally {
      spy.mockRestore();
      canPlaySpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
