import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreationWizard } from "@/features/create/CreationWizard";
import { ReferenceRecreatePanel } from "@/features/reference-recreation/ReferenceRecreatePanel";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import * as referenceUrlClient from "@/features/reference-recreation/referenceUrlClient";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

function makeBlueprint(enhanced = false): CreativeStyleBlueprint {
  return {
    blueprintId: "bp-phase-c-ui",
    sourceType: "local_video",
    recreationMode: "match_reference",
    referenceDurationSec: 10,
    recommendedOutputDurationSec: 10,
    aspectRatio: "9:16",
    visualMood: "cinematic",
    stylePalette: {
      dominantColors: ["#121212", "#FAF6EF"],
      backgroundColor: "#121212",
      textColor: "#FAF6EF",
      temperature: "neutral",
      brightness: 55,
      contrast: 55,
      saturation: 50,
      isMonochrome: false,
      isPastel: false,
      isVintage: false,
      isDarkCinematic: true,
    },
    scenes: [
      {
        id: "s-1",
        startTimeSec: 0,
        endTimeSec: 5,
        durationSec: 5,
        transitionIn: "fade-in",
        transitionConfidence: 0.9,
        motionType: "slow-zoom-in",
        motionIntensity: 1,
        layoutPattern: "multi-panel",
        dominantColors: ["#121212"],
        isOpening: true,
      },
      {
        id: "s-2",
        startTimeSec: 5,
        endTimeSec: 10,
        durationSec: 5,
        transitionIn: "cross-dissolve",
        transitionConfidence: 0.9,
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
    beatMarkersSec: [0, 5],
    suggestedBpm: 100,
    typography: {
      hasOpeningTitle: false,
      hasClosingMessage: false,
      position: "bottom",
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
      transitionClassification: 0.9,
      motionAnalysis: 0.85,
      layoutAnalysis: 0.9,
      overall: 0.89,
    },
    unsupportedCharacteristics: [],
    recommendedApproximations: [],
    enhancedMultimodalUsed: enhanced,
    summaryText: "Extracted 2 layout-locked regions.",
  };
}

describe("Phase C: Minimal Reference Recreation UI", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalCanPlayType = HTMLVideoElement.prototype.canPlayType;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:http://localhost/phase-c-mock");
    URL.revokeObjectURL = vi.fn();
    HTMLVideoElement.prototype.canPlayType = vi.fn(
      (): CanPlayTypeResult => "probably"
    );
  });

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    HTMLVideoElement.prototype.canPlayType = originalCanPlayType;
    vi.restoreAllMocks();
  });

  it("uploads a reference video, shows progress, extracts blueprint, and has no text prompt or audio upload", async () => {
    const analyzeSpy = vi
      .spyOn(sharedReferenceAnalysisEngine, "analyzeAttachment")
      .mockImplementation(async (_att, opts) => {
        opts?.onProgress?.({ message: "Detecting scenes...", progress: 0.5 });
        return makeBlueprint(false);
      });

    const onExtracted = vi.fn();
    const onContinue = vi.fn();

    const { container } = render(
      <ReferenceRecreatePanel
        blueprint={null}
        onBlueprintExtracted={onExtracted}
        onContinueToMedia={onContinue}
        geminiAvailableOverride={false}
      />
    );

    // No text prompts or audio upload inputs
    expect(screen.queryByPlaceholderText(/prompt/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/upload.*audio|upload.*music/i)).not.toBeInTheDocument();

    const analyzeBtn = screen.getByRole("button", { name: /analyse reference/i });
    expect(analyzeBtn).toBeDisabled();

    const fileInput = container.querySelector("#reference-video-upload") as HTMLInputElement;
    const mp4 = new File(["video"], "sample.mp4", { type: "video/mp4" });
    fireEvent.change(fileInput, { target: { files: [mp4] } });

    expect(screen.getByText(/selected: sample\.mp4/i)).toBeInTheDocument();
    expect(analyzeBtn).not.toBeDisabled();

    fireEvent.click(analyzeBtn);

    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenCalledTimes(1);
      expect(onExtracted).toHaveBeenCalledWith(
        expect.objectContaining({ blueprintId: "bp-phase-c-ui" })
      );
    });
  });

  it("pastes a valid public URL, analyses it through loadAndAnalyzeReferenceUrl, and handles inaccessible URL fallback", async () => {
    const urlSpy = vi
      .spyOn(referenceUrlClient, "loadAndAnalyzeReferenceUrl")
      .mockRejectedValueOnce(
        new referenceUrlClient.ReferenceUrlLoadError(
          "platform_restricted",
          422,
          referenceUrlClient.URL_FALLBACK_MESSAGE
        )
      )
      .mockResolvedValueOnce({
        attachment: {
          id: "ref-url-1",
          sourceType: "local_video",
          files: [new File(["v"], "clip.mp4", { type: "video/mp4" })],
          previewUrls: ["blob:http://localhost/url-1"],
          label: "clip.mp4",
        },
        blueprint: makeBlueprint(false),
        cleanup: vi.fn(),
      });

    const onExtracted = vi.fn();

    render(
      <ReferenceRecreatePanel
        blueprint={null}
        onBlueprintExtracted={onExtracted}
        onContinueToMedia={vi.fn()}
        geminiAvailableOverride={false}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: /paste video url/i }));

    const urlInput = screen.getByLabelText(/public video url/i);
    fireEvent.change(urlInput, {
      target: { value: "https://www.instagram.com/reel/C123/" },
    });
    fireEvent.click(screen.getByRole("button", { name: /analyse reference/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        referenceUrlClient.URL_FALLBACK_MESSAGE
      );
    });

    // Fallback button switches back to upload mode
    fireEvent.click(
      screen.getByRole("button", { name: /upload reference video instead/i })
    );
    expect(screen.getByRole("tab", { name: /upload reference video/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    // Switch back to URL mode and succeed with a valid public URL
    fireEvent.click(screen.getByRole("tab", { name: /paste video url/i }));
    fireEvent.change(screen.getByLabelText(/public video url/i), {
      target: { value: "https://cdn.example.com/clip.mp4" },
    });
    fireEvent.click(screen.getByRole("button", { name: /analyse reference/i }));

    await waitFor(() => {
      expect(urlSpy).toHaveBeenCalledTimes(2);
      expect(onExtracted).toHaveBeenCalledWith(
        expect.objectContaining({ blueprintId: "bp-phase-c-ui" })
      );
    });
  });

  it("shows optional AI consent when Gemini is available and respects on-device fallback when unchecked", async () => {
    const analyzeSpy = vi
      .spyOn(sharedReferenceAnalysisEngine, "analyzeAttachment")
      .mockResolvedValue(makeBlueprint(false));

    const { container } = render(
      <ReferenceRecreatePanel
        blueprint={null}
        onBlueprintExtracted={vi.fn()}
        onContinueToMedia={vi.fn()}
        geminiAvailableOverride={true}
      />
    );

    const consentCheckbox = screen.getByRole("checkbox");
    expect(consentCheckbox).not.toBeChecked();
    expect(screen.getByText(/only reference-video frames are sent/i)).toBeInTheDocument();

    const fileInput = container.querySelector("#reference-video-upload") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["v"], "ref.mp4", { type: "video/mp4" })] },
    });

    // Unchecked -> on-device only
    fireEvent.click(screen.getByRole("button", { name: /analyse reference/i }));
    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ consentForMultimodalAnalysis: false })
      );
    });

    // Checked -> consent granted
    fireEvent.click(consentCheckbox);
    fireEvent.click(screen.getByRole("button", { name: /analyse reference/i }));
    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ consentForMultimodalAnalysis: true })
      );
    });
  });

  it("shows the animated placeholder preview immediately after analysis, then updates live when personal photos are added to slots", async () => {
    vi.spyOn(sharedReferenceAnalysisEngine, "analyzeAttachment").mockResolvedValue(
      makeBlueprint(false)
    );

    const { container } = render(<CreationWizard initialMethod="reference" />);

    // Step 1: Upload and analyse reference
    const refInput = container.querySelector("#reference-video-upload") as HTMLInputElement;
    fireEvent.change(refInput, {
      target: { files: [new File(["v"], "ref.mp4", { type: "video/mp4" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /analyse reference/i }));

    // Immediately transitions to Preview & Download BEFORE asking for personal photos!
    await waitFor(() => {
      expect(screen.getByText(/your video is ready/i)).toBeInTheDocument();
      expect(screen.getByTestId("reference-slot-filler")).toBeInTheDocument();
      expect(screen.getByText(/0 of 2 slots filled/i)).toBeInTheDocument();
    });

    // Now add personal photos via the Detected Reference Slots panel
    const bulkInput = container.querySelector(
      "#reference-bulk-media-upload"
    ) as HTMLInputElement;
    const p1 = new File(["img1"], "p1.jpg", { type: "image/jpeg" });
    const p2 = new File(["img2"], "p2.jpg", { type: "image/jpeg" });
    fireEvent.change(bulkInput, { target: { files: [p1, p2] } });

    await waitFor(() => {
      expect(screen.getByText(/2 of 2 slots filled/i)).toBeInTheDocument();
      expect(
        screen.getAllByRole("button", { name: /download/i }).length
      ).toBeGreaterThanOrEqual(2);
    });
  });
});
