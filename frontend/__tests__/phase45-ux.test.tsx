import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeVoiceExperience } from "@/components/HomeVoiceExperience";
import { Navbar } from "@/components/Navbar";
import { LanguageProvider } from "@/context/LanguageContext";
import {
  ProjectSessionProvider,
  useProjectSession,
} from "@/context/ProjectSessionContext";
import { getAnimationTransform } from "@/features/video-engine/canvasRenderer";
import { matchNavigationCommand } from "@/features/voice/navigationCommands";
import type { PhotoAnimationType } from "@/types/timeline";
import type { Template } from "@/types/template";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

const MOCK_TEMPLATES: Template[] = [
  {
    id: "counting-memories",
    name: "Counting Memories",
    occasion: "anniversary",
    mood: "Emotional",
    description: "Milestone film.",
    preview_asset: "/templates/counting-memories/cover.jpg",
    accent_color: "#EBC6D4",
    min_photos: 3,
    recommended_photos: 8,
    max_photos: 20,
    suggested_duration_sec: 20,
    aspect_ratio: "9:16",
    is_trending: false,
    scenes: [],
    animation_settings: {
      pacing: "gentle",
      motion_style: "slow-pan-and-zoom",
      ken_burns_intensity: "subtle",
    },
    music_metadata: {
      mood: "Emotional Piano",
      tempo_bpm: 80,
      suggested_genre: "Piano",
      beat_sync_enabled: false,
    },
    guided_photo_instructions: [],
    adaptive_behaviour: {
      supports_fewer_photos: true,
      supports_more_photos: true,
      collage_fallback: true,
      face_aware_crop_default: true,
      min_scene_duration_sec: 2,
      max_scene_duration_sec: 5,
    },
  },
  {
    id: "press-play",
    name: "Press Play",
    occasion: "anniversary",
    mood: "Nostalgic",
    description: "Cassette film.",
    preview_asset: "/templates/press-play/cover.jpg",
    accent_color: "#D8C9ED",
    min_photos: 3,
    recommended_photos: 8,
    max_photos: 20,
    suggested_duration_sec: 15,
    aspect_ratio: "9:16",
    is_trending: false,
    scenes: [],
    animation_settings: {
      pacing: "medium",
      motion_style: "retro",
      ken_burns_intensity: "medium",
    },
    music_metadata: {
      mood: "Nostalgic",
      tempo_bpm: 95,
      suggested_genre: "Acoustic",
      beat_sync_enabled: true,
    },
    guided_photo_instructions: [],
    adaptive_behaviour: {
      supports_fewer_photos: true,
      supports_more_photos: true,
      collage_fallback: true,
      face_aware_crop_default: true,
      min_scene_duration_sec: 1.5,
      max_scene_duration_sec: 4,
    },
  },
  {
    id: "a-letter-for-you",
    name: "A Letter for You",
    occasion: "anniversary",
    mood: "Romantic",
    description: "Stationery film.",
    preview_asset: "/templates/a-letter-for-you/cover.jpg",
    accent_color: "#CBD8EE",
    min_photos: 3,
    recommended_photos: 6,
    max_photos: 15,
    suggested_duration_sec: 12,
    aspect_ratio: "9:16",
    is_trending: false,
    scenes: [],
    animation_settings: {
      pacing: "gentle",
      motion_style: "letter",
      ken_burns_intensity: "subtle",
    },
    music_metadata: {
      mood: "Romantic",
      tempo_bpm: 78,
      suggested_genre: "Strings",
      beat_sync_enabled: false,
    },
    guided_photo_instructions: [],
    adaptive_behaviour: {
      supports_fewer_photos: true,
      supports_more_photos: true,
      collage_fallback: true,
      face_aware_crop_default: true,
      min_scene_duration_sec: 2,
      max_scene_duration_sec: 5,
    },
  },
];

function ActivateProjectHelper() {
  const session = useProjectSession();
  return (
    <button
      type="button"
      onClick={() => session?.setSelectedTemplateId("counting-memories")}
    >
      Activate Project
    </button>
  );
}

describe("Phase 4.5 Voice-First Homepage, Minimal Nav & Motion Primitives", () => {
  beforeEach(() => {
    pushMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              intent: {
                occasion: "anniversary",
                recipient: "Parents",
                milestone_years: 25,
                mood: "emotional",
                duration_sec: 20,
                language_detected: "hinglish",
              },
              recommended_template_id: "counting-memories",
              recommended_template_name: "Counting Memories",
              alternative_template_ids: ["press-play", "a-letter-for-you"],
              summary_text:
                "A warm 20-second anniversary film celebrating 25 years.",
              storytelling_structure: ["Intro", "Memories", "Outro"],
              suggested_music_mood: "Emotional Piano",
              suggested_filter: "golden-glow",
              suggested_opening_message: "25 Years of Love",
              suggested_closing_message: "Happy Anniversary",
              recommended_photo_count: 8,
              photography_checklist: [],
              source: "local",
            }),
        })
      )
    );
  });

  afterEach(() => {
    cleanup();
  });

  it("renders minimal navigation, live Hindi switching, and Current Creation link when active", () => {
    render(
      <LanguageProvider>
        <ProjectSessionProvider>
          <Navbar />
          <ActivateProjectHelper />
        </ProjectSessionProvider>
      </LanguageProvider>
    );

    expect(screen.getByRole("link", { name: "Home" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Explore" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Current Creation" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Activate Project" }));
    expect(screen.getByRole("link", { name: "Current Creation" })).toBeDefined();

    fireEvent.change(screen.getByLabelText("Language selector"), {
      target: { value: "hi" },
    });
    expect(screen.getByRole("link", { name: "होम" })).toBeDefined();
    expect(screen.getByRole("link", { name: "स्टाइल्स देखें" })).toBeDefined();
  });

  it("renders voice-first homepage, recommends 3 visual styles, and handles 'Second wala'", async () => {
    render(
      <LanguageProvider>
        <ProjectSessionProvider>
          <Navbar />
          <HomeVoiceExperience templates={MOCK_TEMPLATES} />
        </ProjectSessionProvider>
      </LanguageProvider>
    );

    expect(screen.getByText("Every memory has a story.")).toBeDefined();
    expect(
      screen.getByRole("heading", { name: /what shall we create today/i })
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /tap to speak/i })
    ).toBeDefined();

    const input = screen.getByPlaceholderText(/or tell us what you have in mind/i);
    fireEvent.change(input, {
      target: {
        value: "Mummy papa ki 25th anniversary ke liye emotional video",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /suggested styles for your story/i })
      ).toBeDefined();
    });

    expect(
      screen.getByRole("button", { name: /choose the best style for me/i })
    ).toBeDefined();

    // Contextual "Second wala" selects the 2nd recommended template (press-play)
    fireEvent.change(
      screen.getByPlaceholderText(/or tell us what you have in mind/i),
      { target: { value: "Second wala" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    expect(pushMock).toHaveBeenCalledWith(
      "/create?template=press-play&stage=memories"
    );
  });

  it("matches contextual selection navigation commands", () => {
    expect(matchNavigationCommand("First one")?.type).toBe(
      "SELECT_FIRST_STYLE"
    );
    expect(matchNavigationCommand("Second wala")?.type).toBe(
      "SELECT_SECOND_STYLE"
    );
    expect(matchNavigationCommand("Third wala")?.type).toBe(
      "SELECT_THIRD_STYLE"
    );
    expect(matchNavigationCommand("Dusra dikhao")?.type).toBe(
      "SHOW_ANOTHER_STYLE"
    );
  });

  it("computes finite transforms for all 14 new video motion primitives", () => {
    const primitives: PhotoAnimationType[] = [
      "soft-focus-reveal",
      "floating",
      "film-shutter",
      "paper-unfold",
      "photo-stack",
      "sliding-panel",
      "curtain-reveal",
      "circular-reveal",
      "photo-scatter",
      "photo-gather",
      "page-turn",
      "smooth-parallax",
      "mask-expand",
      "gentle-spring",
    ];

    for (const anim of primitives) {
      const res = getAnimationTransform(anim, 0.5, 1.0, 720, 1280);
      expect(Number.isFinite(res.scale)).toBe(true);
      expect(Number.isFinite(res.ox)).toBe(true);
      expect(Number.isFinite(res.oy)).toBe(true);
      expect(Number.isFinite(res.rot)).toBe(true);
      expect(res.alpha).toBeGreaterThanOrEqual(0);
      expect(res.alpha).toBeLessThanOrEqual(1);
    }
  });
});
