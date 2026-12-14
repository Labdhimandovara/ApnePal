import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { CreationWizard } from "@/features/create/CreationWizard";

const mockCategories = [
  {
    id: "birthday",
    name: "Birthday",
    tagline: "Warm wishes",
    description: "Celebrate another year.",
    accent_color: "#EBC6D4",
    featured: true,
    icon: "cake",
    sample_occasions: ["1st Birthday"],
  },
];

const mockTemplates = [
  {
    id: "golden-birthday-keepsake",
    name: "Golden Birthday Keepsake",
    occasion: "birthday",
    mood: "Warm & Joyful",
    description: "An unhurried birthday film.",
    preview_asset: "/templates/birthday-keepsake.svg",
    accent_color: "#EBC6D4",
    min_photos: 3,
    recommended_photos: 10,
    max_photos: 24,
    suggested_duration_sec: 38,
    aspect_ratio: "16:9",
    is_trending: false,
    scenes: [],
    animation_settings: {
      pacing: "gentle",
      motion_style: "slow-pan-and-zoom",
      ken_burns_intensity: "subtle",
    },
    music_metadata: {
      mood: "Acoustic",
      tempo_bpm: 88,
      suggested_genre: "Warm Piano",
      beat_sync_enabled: true,
    },
    guided_photo_instructions: [],
    adaptive_behaviour: {
      supports_fewer_photos: true,
      supports_more_photos: true,
      collage_fallback: true,
      face_aware_crop_default: true,
      min_scene_duration_sec: 2.5,
      max_scene_duration_sec: 5.5,
    },
  },
];

describe("CreationWizard", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/categories")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockCategories),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockTemplates),
        });
      })
    );
  });

  it("walks from method selection to occasion and style selection", async () => {
    render(<CreationWizard />);

    expect(
      screen.getByRole("heading", { name: /how would you like to begin/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /what are you celebrating/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /birthday/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: choose style/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/golden birthday keepsake/i)
      ).toBeInTheDocument();
    });
  });
});
