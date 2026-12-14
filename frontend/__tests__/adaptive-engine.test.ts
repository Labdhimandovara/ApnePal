import { describe, expect, it } from "vitest";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import {
  reduceTimelineHistory,
  type TimelineHistoryState,
} from "@/features/timeline/operations";
import type { LocalMediaItem, Template } from "@/types/template";

function makeMedia(count: number): LocalMediaItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `media-${idx + 1}`,
    file: new File(["x"], `photo-${idx + 1}.jpg`, { type: "image/jpeg" }),
    name: `photo-${idx + 1}.jpg`,
    sizeBytes: 1024,
    mimeType: "image/jpeg",
    previewUrl: `blob:local/photo-${idx + 1}.jpg`,
    mediaType: "image",
  }));
}

function makeTemplate(recommendedPhotos: number, duration = 30): Template {
  return {
    id: "test-template",
    name: "Test Story",
    occasion: "birthday",
    mood: "Warm",
    description: "Test description",
    preview_asset: "/samples/birthday-celebration.svg",
    accent_color: "#EBC6D4",
    min_photos: 3,
    recommended_photos: recommendedPhotos,
    max_photos: 36,
    suggested_duration_sec: duration,
    aspect_ratio: "9:16",
    is_trending: false,
    scenes: [
      {
        id: "intro",
        title: "Intro",
        role: "intro",
        duration_sec: 3,
        transition: "fade",
        animation: "fade-in",
        text_overlay_hint: "Happy Birthday",
      },
      {
        id: "story",
        title: "Story",
        role: "story",
        duration_sec: duration - 6,
        transition: "cross-dissolve",
        animation: "ken-burns",
        text_overlay_hint: "Memories",
      },
      {
        id: "outro",
        title: "Outro",
        role: "outro",
        duration_sec: 3,
        transition: "fade",
        animation: "fade-in",
        text_overlay_hint: "With Love",
      },
    ],
    animation_settings: {
      pacing: "gentle",
      motion_style: "ken-burns",
      ken_burns_intensity: "subtle",
    },
    music_metadata: {
      mood: "Emotional",
      tempo_bpm: 72,
      suggested_genre: "Emotional Piano",
      beat_sync_enabled: true,
    },
    guided_photo_instructions: [],
    adaptive_behaviour: {
      supports_fewer_photos: true,
      supports_more_photos: true,
      collage_fallback: true,
      face_aware_crop_default: true,
      min_scene_duration_sec: 1.4,
      max_scene_duration_sec: 5.5,
    },
  };
}

describe("Adaptive Timeline Engine", () => {
  it("adapts 3 photos for a template recommending 20 without repeating photos", () => {
    const media = makeMedia(3);
    const tpl = makeTemplate(20, 40);
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      adaptationMode: "smart_adjust",
    });

    const photoScenes = tl.scenes.filter((s) => s.role === "photo");
    expect(photoScenes).toHaveLength(3);
    expect(tl.totalDurationSec).toBeGreaterThan(10);
  });

  it("adapts 5 photos for a template recommending 15", () => {
    const media = makeMedia(5);
    const tpl = makeTemplate(15, 35);
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      adaptationMode: "smart_adjust",
    });

    const photoScenes = tl.scenes.filter((s) => s.role === "photo");
    expect(photoScenes).toHaveLength(5);
  });

  it("handles 20 photos on a 5-photo template and uses collages + notice when keeping short duration", () => {
    const media = makeMedia(20);
    const tpl = makeTemplate(5, 18);
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      adaptationMode: "keep_duration",
      targetDurationSec: 18,
    });

    const allIncludedIds = tl.scenes
      .filter((s) => s.role === "photo" || s.role === "collage")
      .flatMap((s) => s.mediaIds);
    expect(allIncludedIds).toHaveLength(20);
    expect(tl.adaptationNotice).toBeTruthy();
  });

  it("handles maximum 36 photos cleanly", () => {
    const media = makeMedia(36);
    const tpl = makeTemplate(12, 45);
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      adaptationMode: "smart_adjust",
    });

    const bodyScenes = tl.scenes.filter(
      (s) => s.role === "photo" || s.role === "collage"
    );
    expect(bodyScenes.flatMap((s) => s.mediaIds)).toHaveLength(36);
  });

  it("supports SET_INTRO_SPEED independently, SET_VIDEO_DURATION respecting LOCK_SCENE, REMOVE_SCENE, REORDER_SCENES, and UNDO/REDO", () => {
    const media = makeMedia(4);
    const tpl = makeTemplate(4, 20);
    const initial = buildAdaptiveTimeline({ template: tpl, mediaItems: media });

    let state: TimelineHistoryState = {
      past: [],
      present: initial,
      future: [],
    };

    // Independent intro speed
    state = reduceTimelineHistory(state, {
      type: "SET_INTRO_SPEED",
      multiplier: 1.8,
    });
    expect(state.present.introSpeedMultiplier).toBe(1.8);
    expect(state.present.scenes[0].animationSpeed).toBe(1.8);
    expect(state.present.scenes[1].animationSpeed).toBe(1.0);

    // Lock scene 1 and change total duration
    const lockedId = state.present.scenes[1].id;
    const lockedDuration = state.present.scenes[1].durationSec;
    state = reduceTimelineHistory(state, {
      type: "LOCK_SCENE",
      sceneId: lockedId,
      locked: true,
    });
    state = reduceTimelineHistory(state, {
      type: "SET_VIDEO_DURATION",
      targetDurationSec: 30,
    });
    const lockedAfter = state.present.scenes.find((s) => s.id === lockedId);
    expect(lockedAfter?.durationSec).toBeCloseTo(lockedDuration, 1);
    expect(state.present.totalDurationSec).toBeCloseTo(30, 0);

    // Reorder scenes
    const secondId = state.present.scenes[1].id;
    state = reduceTimelineHistory(state, {
      type: "REORDER_SCENES",
      fromIndex: 1,
      toIndex: 2,
    });
    expect(state.present.scenes[2].id).toBe(secondId);

    // Remove scene
    const countBefore = state.present.scenes.length;
    state = reduceTimelineHistory(state, {
      type: "REMOVE_SCENE",
      sceneId: secondId,
    });
    expect(state.present.scenes).toHaveLength(countBefore - 1);

    // Undo & Redo
    state = reduceTimelineHistory(state, { type: "UNDO" });
    expect(state.present.scenes).toHaveLength(countBefore);
    state = reduceTimelineHistory(state, { type: "REDO" });
    expect(state.present.scenes).toHaveLength(countBefore - 1);
  });

  it("builds Birthday Collage Reveal with simultaneous photo layers, top text layer, and SET_FILTER", () => {
    const media = makeMedia(6);
    const tpl = {
      ...makeTemplate(8, 10),
      id: "birthday-collage-reveal",
    };
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      videoTitle: "Happy Birthday Ananya",
    });

    expect(tl.totalDurationSec).toBe(10);
    expect(tl.compositionLayers).toBeDefined();
    const layers = tl.compositionLayers ?? [];

    // At t = 3.5s, multiple photo layers are visible simultaneously and text stays above them
    const activeMediaAt35 = layers.filter(
      (l) => l.kind === "media" && 3.5 >= l.startTimeSec && 3.5 < l.endTimeSec
    );
    const activeTextAt35 = layers.find(
      (l) => l.kind === "text" && 3.5 >= l.startTimeSec && 3.5 < l.endTimeSec
    );
    expect(activeMediaAt35.length).toBeGreaterThanOrEqual(3);
    expect(activeTextAt35).toBeDefined();
    expect(activeTextAt35!.zIndex).toBeGreaterThan(
      Math.max(...activeMediaAt35.map((m) => m.zIndex))
    );

    // Filter transition from monochrome to retro-flash exists
    expect(activeMediaAt35[0].filterPreset).toBe("monochrome");
    expect(activeMediaAt35[0].filterTransitionTo?.preset).toBe("retro-flash");

    // SET_FILTER updates media layers
    const state = reduceTimelineHistory(
      { past: [], present: tl, future: [] },
      { type: "SET_FILTER", filterPreset: "golden-glow", intensity: 0.8 }
    );
    expect(state.present.filterPreset).toBe("golden-glow");
    expect(
      state.present.compositionLayers?.find((l) => l.kind === "media")
        ?.filterPreset
    ).toBe("golden-glow");
  });

  it("builds all 12 flagship templates across 1, 5, 10, 20, and 30 photos within 30s and supports SET_OCCASION", () => {
    const styleIds = [
      "beyond-the-frame",
      "press-play",
      "counting-memories",
      "a-letter-for-you",
      "heart-full-of-memories",
      "fast-film-roll",
      "digital-camera",
      "torn-memories",
      "breaking-news",
      "memory-carousel",
      "polaroid-memories",
      "birthday-collage-reveal",
    ];
    const counts = [1, 5, 10, 20, 30];

    for (const styleId of styleIds) {
      for (const c of counts) {
        const media = makeMedia(c);
        const tpl = { ...makeTemplate(8, styleId === "a-thousand-memories" ? 30 : 15), id: styleId };
        const tl = buildAdaptiveTimeline({
          template: tpl,
          mediaItems: media,
          occasionId: "birthday",
        });
        expect(tl.totalDurationSec).toBeLessThanOrEqual(30);
        expect(tl.compositionLayers?.length).toBeGreaterThan(2);
      }
    }

    // Occasion switching preserves photos/layers and respects preserveManualTitle
    const media = makeMedia(4);
    const tpl = { ...makeTemplate(6, 15), id: "the-film-roll" };
    const tl = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: media,
      occasionId: "birthday",
    });

    let state: TimelineHistoryState = { past: [], present: tl, future: [] };
    state = reduceTimelineHistory(state, {
      type: "SET_OCCASION",
      occasionId: "anniversary",
      preserveManualTitle: false,
    });
    expect(state.present.occasion).toBe("anniversary");
    expect(state.present.videoTitle).toBe("Happy Anniversary");

    // Manual edit preserved on switch to friendship & custom
    state = reduceTimelineHistory(state, {
      type: "UPDATE_TEXT",
      text: "My Custom Title",
    });
    state = reduceTimelineHistory(state, {
      type: "SET_OCCASION",
      occasionId: "friendship",
      preserveManualTitle: true,
    });
    expect(state.present.occasion).toBe("friendship");
    expect(state.present.videoTitle).toBe("My Custom Title");
  });
});
