import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { CreationWizard } from "@/features/create/CreationWizard";
import templatesData from "@/data/templates.json";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import { buildSmartCompositionPlan } from "@/features/media-analysis/smartCompositionPlanner";
import type { Template } from "@/types/template";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    fetchCategories: vi.fn().mockResolvedValue([]),
    fetchTemplates: vi.fn().mockResolvedValue([]),
  };
});

describe("New reels runtime safety", () => {
  it("renders CreationWizard without throwing for all new templates", () => {
    for (const id of ["flash-recap", "sunlit-days", "vows-trio", "rolling-stack", "nocturne-collage", "storybook-scrapbook", "beige-grid", "noir-editorial", "polaroid-dump"]) {
      const { unmount } = render(
        <CreationWizard initialMethod="template" initialOccasion="custom" initialTemplateId={id} />
      );
      unmount();
    }
  });

  it("builds adaptive timeline without throwing for all 22 templates", () => {
    const tpls = templatesData as unknown as Template[];
    const dummyMedia = Array.from({ length: 5 }, (_, i) => ({
      id: `m-${i}`,
      name: `p-${i}.jpg`,
      mediaType: "image" as const,
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      previewUrl: `/samples/flagship/bday-cake.jpg`,
      file: new File([], `p-${i}.jpg`),
    }));
    for (const tpl of tpls) {
      const plan = buildSmartCompositionPlan({
        items: dummyMedia,
        analyses: {},
        template: tpl,
        occasion: tpl.occasion || "custom",
        targetDurationSec: tpl.suggested_duration_sec,
        preferences: {
          smartCropping: true,
          autoEnhance: true,
          keepOriginalColors: false,
          musicSync: true,
          removeDuplicates: false,
          chronologicalOrder: false,
        },
      });
      expect(plan.orderedMediaIds.length).toBe(5);
      const tl = buildAdaptiveTimeline({
        template: tpl,
        mediaItems: dummyMedia,
        occasionId: "custom",
      });
      expect(tl.compositionLayers?.length).toBeGreaterThan(0);
    }
  });
});
