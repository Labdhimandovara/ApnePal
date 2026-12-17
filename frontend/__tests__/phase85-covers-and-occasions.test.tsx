import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import templatesData from "@/data/templates.json";
import { DiscoveryBoard } from "@/features/discover/DiscoveryBoard";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import { personalizeOccasionContext } from "@/features/templates/occasions";
import { DynamicStyleRegistry } from "@/features/trend-discovery/dynamicStyleRegistry";
import {
  buildCoverTimelineForStyle,
  evaluateTimelineFrameCandidate,
  generateReferenceCoverDataUrl,
  selectRepresentativeTimestamp,
} from "@/features/video-engine/coverGenerationEngine";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";
import type { LocalMediaItem, Template } from "@/types/template";

const ALL_TEMPLATES = templatesData as Template[];

const SAMPLE_MEDIA: LocalMediaItem[] = [
  {
    id: "m1",
    file: new File([], "m1.jpg", { type: "image/jpeg" }),
    name: "m1.jpg",
    sizeBytes: 1024,
    mimeType: "image/jpeg",
    previewUrl: "/templates/press-play/assets/life-portrait.jpg",
    mediaType: "image",
  },
  {
    id: "m2",
    file: new File([], "m2.jpg", { type: "image/jpeg" }),
    name: "m2.jpg",
    sizeBytes: 1024,
    mimeType: "image/jpeg",
    previewUrl: "/templates/press-play/assets/life-everyday.jpg",
    mediaType: "image",
  },
  {
    id: "m3",
    file: new File([], "m3.jpg", { type: "image/jpeg" }),
    name: "m3.jpg",
    sizeBytes: 1024,
    mimeType: "image/jpeg",
    previewUrl: "/templates/press-play/assets/life-vintage.jpg",
    mediaType: "image",
  },
];

describe("Phase 8.5 Occasion-Independent Styles, Covers & Visual Discovery", () => {
  it("allows every flagship style to adapt to any occasion without duplicating templates", () => {
    const registry = new DynamicStyleRegistry(ALL_TEMPLATES);
    const published = registry.getPublished();
    expect(published.length).toBeGreaterThanOrEqual(12);

    const occasions = ["birthday", "anniversary", "travel", "graduation-farewell", "family-memories"];
    for (const style of published) {
      for (const occ of occasions) {
        expect(style.compatibleOccasions).toContain(occ);
      }
    }

    // Breaking News for Anniversary works cleanly and keeps newspaper mechanism
    const breakingNews = ALL_TEMPLATES.find((t) => t.id === "breaking-news")!;
    const annivTimeline = buildAdaptiveTimeline({
      template: breakingNews,
      mediaItems: SAMPLE_MEDIA,
      occasionId: "anniversary",
      milestoneNumber: 25,
    });
    expect(annivTimeline.occasion).toBe("anniversary");
    expect(annivTimeline.compositionLayers?.some((l) => l.kind === "newspaper")).toBe(true);
    expect(registry.getPublished().length).toBeGreaterThanOrEqual(12);
  });

  it("preserves animation structure when occasion or personalized text changes", () => {
    const pressPlay = ALL_TEMPLATES.find((t) => t.id === "press-play")!;
    const bday = buildAdaptiveTimeline({
      template: pressPlay,
      mediaItems: SAMPLE_MEDIA,
      occasionId: "birthday",
      videoTitle: "Happy Birthday",
    });
    const anniv = buildAdaptiveTimeline({
      template: pressPlay,
      mediaItems: SAMPLE_MEDIA,
      occasionId: "anniversary",
      videoTitle: "25 Years Together",
    });

    expect(bday.compositionLayers?.length).toBe(anniv.compositionLayers?.length);
    expect(bday.compositionLayers?.map((l) => l.kind)).toEqual(
      anniv.compositionLayers?.map((l) => l.kind)
    );
    expect(bday.compositionLayers?.some((l) => l.kind === "cassette")).toBe(true);
    expect(anniv.videoTitle).toBe("25 Years Together");
  });

  it("personalizes milestone occasion text dynamically", () => {
    const ctx = personalizeOccasionContext({
      occasionId: "anniversary",
      milestoneNumber: 25,
      recipientName: "Mummy & Papa",
    });
    expect(ctx.titleText).toBe("25 Years Together");
    expect(ctx.closingText).toContain("Mummy & Papa");
  });

  it("selects representative cover frames and honors developer overrides", () => {
    for (const tpl of ALL_TEMPLATES) {
      const timeline = buildCoverTimelineForStyle({
        template: tpl,
        mediaItems: SAMPLE_MEDIA,
      });
      const selected = selectRepresentativeTimestamp(timeline, tpl.id);
      expect(selected.timeSec).toBeGreaterThan(0);
      expect(selected.timeSec).toBeLessThan(timeline.totalDurationSec);
      expect(selected.isOverride).toBe(true);

      const autoScore = evaluateTimelineFrameCandidate(timeline, 3.0, false);
      expect(autoScore.totalScore).toBeGreaterThan(0.2);
    }
  });

  it("generates session-local covers for reference-derived compositions without publishing", async () => {
    const bp: CreativeStyleBlueprint = {
      blueprintId: "bp-ref-cover-test",
      sourceType: "local_video",
      recreationMode: "match_reference",
      referenceDurationSec: 8,
      recommendedOutputDurationSec: 8,
      aspectRatio: "9:16",
      visualMood: "cinematic",
      stylePalette: {
        dominantColors: ["#16111B", "#EBC6D4"],
        backgroundColor: "#16111B",
        textColor: "#FAF6EF",
        temperature: "warm",
        brightness: 45,
        contrast: 65,
        saturation: 50,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: true,
      },
      scenes: [
        {
          id: "s1",
          startTimeSec: 0,
          endTimeSec: 4,
          durationSec: 4,
          transitionIn: "fade-in",
          transitionConfidence: 0.9,
          motionType: "slow-zoom-in",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#16111B"],
        },
        {
          id: "s2",
          startTimeSec: 4,
          endTimeSec: 8,
          durationSec: 4,
          transitionIn: "cross-dissolve",
          transitionConfidence: 0.9,
          motionType: "ken-burns",
          motionIntensity: 1,
          layoutPattern: "fullscreen",
          dominantColors: ["#EBC6D4"],
        },
      ],
      layoutPatterns: ["fullscreen"],
      motionPrimitives: ["slow-zoom-in", "ken-burns"],
      transitionSequence: ["fade", "cross-dissolve"],
      beatMarkersSec: [],
      suggestedBpm: 96,
      typography: {
        hasOpeningTitle: true,
        hasClosingMessage: false,
        position: "bottom",
        fontCategory: "serif",
        textColor: "#FAF6EF",
        entranceTimingSec: 0.4,
      },
      openingStructure: "Title reveal",
      closingStructure: "Closing frame",
      recommendedMediaCount: 2,
      compatibleMediaTypes: ["image"],
      confidenceScores: {
        sceneDetection: 0.9,
        transitionClassification: 0.9,
        motionAnalysis: 0.85,
        layoutAnalysis: 0.9,
        overall: 0.89,
      },
      unsupportedCharacteristics: [],
      recommendedApproximations: [],
      summaryText: "Reference style",
    };

    const timeline = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: ["m1", "m2"],
    });
    const coverRes = await generateReferenceCoverDataUrl({
      blueprint: bp,
      timeline,
      imageSources: { m1: SAMPLE_MEDIA[0].previewUrl, m2: SAMPLE_MEDIA[1].previewUrl },
    });

    expect(coverRes.isReferenceDerived).toBe(true);
    expect(coverRes.isLocalOnly).toBe(true);
    expect(coverRes.selectedTimeSec).toBeGreaterThan(0);

    const registry = new DynamicStyleRegistry(ALL_TEMPLATES);
    expect(registry.getPublished().some((s) => s.id === bp.blueprintId)).toBe(false);
  });

  it("renders visual-led Discovery Gallery organized by creative mechanism", () => {
    render(<DiscoveryBoard templates={ALL_TEMPLATES} />);
    expect(screen.getByRole("tab", { name: "Cinematic" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Retro" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Scrapbook" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Creative Collages" })).toBeInTheDocument();
    expect(screen.getByText("Rewind")).toBeInTheDocument();
    expect(screen.getByText("Reelora")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Retro" }));
    expect(screen.getByText("Rewind")).toBeInTheDocument();
  });
});
