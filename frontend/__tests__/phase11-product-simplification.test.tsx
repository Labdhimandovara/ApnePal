import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HomeGalleryExperience } from "@/components/HomeGalleryExperience";
import { CreationWizard } from "@/features/create/CreationWizard";
import { MusicPickerPanel } from "@/features/music/MusicPickerPanel";
import { splitVideoIntoNonOverlappingSegments } from "@/features/media-analysis/videoIntelligenceEngine";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import templatesData from "@/data/templates.json";
import type { Template } from "@/types/template";

const TPLS = templatesData as unknown as Template[];

describe("Phase 11 Product Simplification, Mixed-Media & Gallery", () => {
  it("renders clean template-first homepage without voice/mic or reference upload controls", () => {
    render(<HomeGalleryExperience templates={TPLS} />);

    expect(
      screen.getByRole("heading", { name: /make memories move\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /create a video/i })
    ).toBeInTheDocument();

    // Creative categories
    expect(screen.getByRole("button", { name: "All" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cinematic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aesthetic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retro" })).toBeInTheDocument();

    // No public microphone, voice mode, or reference upload
    expect(screen.queryByRole("button", { name: /tap to speak/i })).toBeNull();
    expect(screen.queryByText(/match reference/i)).toBeNull();
    expect(screen.queryByText(/inspired by reference/i)).toBeNull();

    // Removed templates (Vows & Trio, Heartscape, Orbit) are hidden from public gallery
    expect(screen.queryByRole("heading", { name: "Vows & Trio" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Heartscape" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Orbit" })).toBeNull();

    // Category filtering works
    fireEvent.click(screen.getByRole("button", { name: "Retro" }));
    expect(screen.getAllByRole("link", { name: /use style/i }).length).toBeGreaterThan(0);
  });

  it("splits a single longer video into multiple non-overlapping 1–5s segments", () => {
    const segs = splitVideoIntoNonOverlappingSegments({
      sourceMediaId: "vid-1",
      sourceDurationSec: 18,
      desiredSegmentCount: 3,
      segmentDurationSec: 3.0,
    });
    expect(segs.length).toBe(3);
    expect(segs[0].sourceStartTimeSec).toBeLessThan(segs[1].sourceStartTimeSec);
    expect(segs[1].sourceEndTimeSec).toBeLessThanOrEqual(segs[2].sourceStartTimeSec + 0.01);
  });

  it("builds adaptive timelines for 5, 15, 25, 50 photos, mixed media, and video-only", () => {
    const reelora = TPLS.find((t) => t.id === "beyond-the-frame") ?? TPLS[0];
    const heartscape = TPLS.find((t) => t.id === "heart-full-of-memories") ?? TPLS[0];

    for (const count of [5, 15, 25, 50]) {
      const items = Array.from({ length: count }, (_, i) => ({
        id: `p-${i}`,
        name: `photo-${i}.jpg`,
        mediaType: "image" as const,
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        previewUrl: `/samples/flagship/bday-cake.jpg`,
        file: new File([], `photo-${i}.jpg`),
      }));
      const tl = buildAdaptiveTimeline({ template: reelora, mediaItems: items });
      expect(tl.compositionLayers?.length).toBeGreaterThan(2);
    }

    // Mixed photo + video
    const mixed = [
      {
        id: "v-1",
        name: "clip.mp4",
        mediaType: "video" as const,
        mimeType: "video/mp4",
        sizeBytes: 5000,
        previewUrl: "/templates/flash-recap/preview.mp4",
        durationSec: 14,
        file: new File([], "clip.mp4"),
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `img-${i}`,
        name: `img-${i}.jpg`,
        mediaType: "image" as const,
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        previewUrl: `/samples/flagship/bday-cake.jpg`,
        file: new File([], `img-${i}.jpg`),
      })),
    ];
    const mixedTl = buildAdaptiveTimeline({ template: heartscape, mediaItems: mixed });
    expect(mixedTl.compositionLayers?.some((l) => l.id === "heart-opening-highlight")).toBe(true);
    expect(mixedTl.compositionLayers?.some((l) => l.id === "heart-closing-highlight")).toBe(true);

    // Video-only
    const vidOnlyTl = buildAdaptiveTimeline({
      template: reelora,
      mediaItems: [mixed[0]],
    });
    expect(vidOnlyTl.compositionLayers?.some((l) => l.mediaId === "v-1")).toBe(true);
  });

  it("renders Instagram-style MusicPickerPanel with search, categories, waveform trimmer, and No Music", () => {
    const onSelect = vi.fn();
    render(
      <MusicPickerPanel
        videoDurationSec={15}
        templateId="sunlit-days"
        currentMusic={{
          trackId: "summer-breeze-guitar",
          trackTitle: "Summer Breeze Acoustic",
          sourceUrl: "/audio/summer-breeze-guitar.mp3",
          isCustomUpload: false,
          volume: 0.72,
          startOffsetSec: 8,
          fadeOutSec: 1.8,
          beatMarkersSec: [],
        }}
        onSelectMusic={onSelect}
      />
    );

    expect(screen.getByLabelText("Search music tracks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Romantic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Indian Instrumental" })).toBeInTheDocument();
    expect(screen.getByLabelText("Audio waveform")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /no music/i }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ trackId: null, sourceUrl: null })
    );
  });

  it("renders From Reference Video upload flow in CreationWizard when method=reference", () => {
    render(<CreationWizard initialMethod="reference" />);
    expect(screen.getByRole("button", { name: /from reference video/i })).toBeInTheDocument();
    expect(screen.getByText(/upload any reference video/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/upload reference video/i)).toBeInTheDocument();
  });
});
