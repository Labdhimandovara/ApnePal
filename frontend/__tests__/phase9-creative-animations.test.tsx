import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import templatesData from "@/data/templates.json";
import { DiscoveryBoard } from "@/features/discover/DiscoveryBoard";
import { BUNDLED_MUSIC_TRACKS } from "@/features/music/tracks";
import { selectIntelligentMusic } from "@/features/music/musicDirector";
import { buildFlagshipTemplate } from "@/features/templates/flagshipBuilders";
import {
  computeHeartMosaicLayout,
  computeNumberMosaicLayout,
} from "@/features/templates/mosaicEngine";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import type { LocalMediaItem, Template } from "@/types/template";

const ALL_TEMPLATES = templatesData as Template[];

function makePhotos(n: number): LocalMediaItem[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `photo-${i + 1}`,
    file: new File([], `photo-${i + 1}.jpg`, { type: "image/jpeg" }),
    name: `Photo ${i + 1}`,
    sizeBytes: 2048,
    mimeType: "image/jpeg",
    previewUrl: "/templates/press-play/assets/life-portrait.jpg",
    mediaType: "image",
  }));
}

describe("Phase 9 Creative Animations, Mosaic Engines & Melodic Music", () => {
  it("supports 5, 10, 15, 25, and 50 photos dynamically across milestone and heart mosaics", () => {
    for (const count of [5, 10, 15, 25, 50]) {
      const numMosaic = computeNumberMosaicLayout(25, count);
      expect(numMosaic.mode).toBe("mosaic");
      expect(numMosaic.slots.length).toBeGreaterThanOrEqual(14);

      const heartMosaic = computeHeartMosaicLayout(count, "heart");
      expect(heartMosaic.length).toBeGreaterThanOrEqual(24);
      // Verify left-right symmetry around x = 0.5
      const leftCount = heartMosaic.filter((s) => s.x < 0.49).length;
      const rightCount = heartMosaic.filter((s) => s.x > 0.51).length;
      expect(Math.abs(leftCount - rightCount)).toBeLessThanOrEqual(2);
    }

    // Fewer than 5 photos uses elegant-framed fallback rather than sparse mosaic
    const smallMosaic = computeNumberMosaicLayout(25, 3);
    expect(smallMosaic.mode).toBe("elegant-framed");
    expect(smallMosaic.slots.length).toBe(3);
  });

  it("gives each of the 12 flagship templates its own distinct creative mechanism", () => {
    const photos15 = makePhotos(15);

    const pressPlay = buildFlagshipTemplate({
      styleId: "press-play",
      mediaItems: photos15,
      occasionLabel: "Memories",
      titleText: "The Good Times",
      closingText: "Always",
      totalDurationSec: 15,
    });
    expect(pressPlay.compositionLayers.some((l) => l.kind === "cassette")).toBe(true);
    expect(pressPlay.compositionLayers.some((l) => l.id.startsWith("pp-tape-frame-"))).toBe(true);

    const letter = buildFlagshipTemplate({
      styleId: "a-letter-for-you",
      mediaItems: photos15,
      occasionLabel: "Memories",
      titleText: "A Little Letter",
      closingText: "Always",
      totalDurationSec: 12,
    });
    expect(letter.compositionLayers.some((l) => l.kind === "envelope")).toBe(true);

    const filmRoll = buildFlagshipTemplate({
      styleId: "fast-film-roll",
      mediaItems: photos15,
      occasionLabel: "Travel",
      titleText: "Places We Loved",
      closingText: "Always",
      totalDurationSec: 10,
    });
    expect(filmRoll.compositionLayers.some((l) => l.kind === "film-strip-frame")).toBe(true);
    expect(filmRoll.compositionLayers.some((l) => l.id === "film-celluloid-band")).toBe(true);

    const digicam = buildFlagshipTemplate({
      styleId: "digital-camera",
      mediaItems: photos15,
      occasionLabel: "Lifestyle",
      titleText: "Life Lately",
      closingText: "Always",
      totalDurationSec: 10,
    });
    expect(digicam.compositionLayers.some((l) => l.kind === "viewfinder")).toBe(true);
    expect(digicam.compositionLayers.some((l) => l.id.startsWith("dc-roll-"))).toBe(true);

    const torn = buildFlagshipTemplate({
      styleId: "torn-memories",
      mediaItems: photos15,
      occasionLabel: "Family",
      titleText: "Home",
      closingText: "Always",
      totalDurationSec: 12,
    });
    expect(torn.compositionLayers.some((l) => l.mask === "torn-paper")).toBe(true);

    const news = buildFlagshipTemplate({
      styleId: "breaking-news",
      mediaItems: photos15,
      occasionLabel: "Graduation",
      titleText: "Proud of You",
      closingText: "Always",
      totalDurationSec: 15,
    });
    expect(news.compositionLayers.some((l) => l.kind === "newspaper")).toBe(true);
    expect(news.compositionLayers.some((l) => l.id === "news-col-left")).toBe(true);

    const carousel = buildFlagshipTemplate({
      styleId: "memory-carousel",
      mediaItems: photos15,
      occasionLabel: "Wedding",
      titleText: "Together",
      closingText: "Always",
      totalDurationSec: 12,
    });
    expect(
      carousel.compositionLayers.some((l) =>
        l.keyframes.some((kf) => typeof kf.skewYDeg === "number" && kf.skewYDeg !== 0)
      )
    ).toBe(true);

    const polaroid = buildFlagshipTemplate({
      styleId: "polaroid-memories",
      mediaItems: photos15,
      occasionLabel: "Birthday",
      titleText: "Celebration",
      closingText: "Always",
      totalDurationSec: 10,
    });
    expect(polaroid.compositionLayers.some((l) => l.kind === "instant-camera")).toBe(true);
    expect(polaroid.compositionLayers.some((l) => l.frameStyle === "polaroid")).toBe(true);

    // Ensure non-Polaroid templates do not reuse Polaroid frames
    expect(pressPlay.compositionLayers.some((l) => l.frameStyle === "polaroid")).toBe(false);
    expect(news.compositionLayers.some((l) => l.frameStyle === "polaroid")).toBe(false);
    expect(filmRoll.compositionLayers.some((l) => l.frameStyle === "polaroid")).toBe(false);
  });

  it("selects melodic music intelligently based on both style and occasion", () => {
    expect(BUNDLED_MUSIC_TRACKS.length).toBeGreaterThanOrEqual(12);
    for (const track of BUNDLED_MUSIC_TRACKS) {
      expect(track.licenseNote.length).toBeGreaterThan(5);
      expect(track.fileUrl).toMatch(/^\/audio\/.+\.mp3$/);
      expect(track.durationSec).toBeGreaterThanOrEqual(50);
    }

    const cmAnniv = selectIntelligentMusic({ styleId: "counting-memories", occasionId: "anniversary" });
    const ffrTravel = selectIntelligentMusic({ styleId: "fast-film-roll", occasionId: "travel" });
    const letterFriends = selectIntelligentMusic({ styleId: "a-letter-for-you", occasionId: "friendship" });
    const newsGrad = selectIntelligentMusic({ styleId: "breaking-news", occasionId: "graduation-farewell" });
    const heartFamily = selectIntelligentMusic({ styleId: "heart-full-of-memories", occasionId: "family-memories" });

    expect(cmAnniv.id).toBe("emotional-piano");
    expect(ffrTravel.id).toBe("nostalgic-indie");
    expect(letterFriends.id).toBe("romantic-instrumental");
    expect(newsGrad.id).toBe("cinematic-instrumental");
    expect(heartFamily.id).toBe("cheapskate-romantic");

    // Verify adaptiveEngine attaches the intelligent music track automatically
    const cmTpl = ALL_TEMPLATES.find((t) => t.id === "counting-memories")!;
    const tl = buildAdaptiveTimeline({
      template: cmTpl,
      mediaItems: makePhotos(10),
      occasionId: "anniversary",
    });
    expect(tl.music.trackId).toBe("emotional-piano");
    expect(tl.music.sourceUrl).toBe("/audio/emotional-piano.mp3");
  });

  it("supports automatic hover preview and mute/unmute toggle on DiscoveryBoard", { timeout: 15000 }, () => {
    render(<DiscoveryBoard templates={ALL_TEMPLATES} />);
    const playButtons = screen.getAllByRole("button", { name: /Play preview of/i });
    expect(playButtons.length).toBeGreaterThanOrEqual(12);

    // Hovering a card starts its preview and shows an optional Unmute button
    const firstCardMedia = playButtons[0].parentElement!;
    fireEvent.mouseEnter(firstCardMedia);
    const unmuteBtn = screen.getByRole("button", { name: /Unmute preview/i });
    expect(unmuteBtn).toBeInTheDocument();
    fireEvent.click(unmuteBtn);
    expect(screen.getByRole("button", { name: /Mute preview/i })).toBeInTheDocument();

    // Pointer leave pauses and resets
    fireEvent.mouseLeave(firstCardMedia);
    expect(screen.queryByRole("button", { name: /Mute preview/i })).not.toBeInTheDocument();
  });
});
