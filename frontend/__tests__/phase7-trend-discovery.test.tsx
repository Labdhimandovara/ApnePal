import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CreativeLabPanel } from "@/features/studio/CreativeLabPanel";
import {
  composeAutomaticStyle,
  DynamicStyleRegistry,
} from "@/features/trend-discovery/dynamicStyleRegistry";
import { evaluateStyleQuality } from "@/features/trend-discovery/qualityEvaluator";
import {
  computeStyleSimilarity,
  findDuplicateOrFamilyMatches,
} from "@/features/trend-discovery/similarityEngine";
import { recommendDynamicStyles } from "@/features/trend-discovery/styleRecommender";
import { sharedTrendDiscoveryEngine } from "@/features/trend-discovery/trendDiscoveryEngine";
import { CuratedTrendSourceProvider } from "@/features/trend-discovery/trendSources";
import type { CuratedTrendCandidate } from "@/types/trendDiscovery";

const CANDIDATE_A: CuratedTrendCandidate = {
  id: "cand-a",
  title: "Horizon Strip Birthday",
  description: "Horizontal strip reveal",
  sourceType: "curated_reference",
  observedDate: "2026-12-10",
  occasions: ["birthday"],
  mood: "cinematic",
  openingMotion: "horizontal-strip-expand",
  middleMotion: "smooth-parallax",
  highlightMotion: "soft-focus-reveal",
  endingMotion: "slow-zoom-out",
  layoutPattern: "framed",
  durationSec: 15,
  isDarkCinematic: true,
};

const CANDIDATE_A_OCCASION_CLONE: CuratedTrendCandidate = {
  ...CANDIDATE_A,
  id: "cand-a-anniv",
  title: "Horizon Strip Anniversary",
  occasions: ["anniversary"],
};

const CANDIDATE_B: CuratedTrendCandidate = {
  id: "cand-b",
  title: "Vintage Paper Tribute",
  description: "Paper unfold & polaroid stack",
  sourceType: "curated_reference",
  observedDate: "2026-12-11",
  occasions: ["anniversary", "tributes"],
  mood: "emotional",
  openingMotion: "paper-unfold",
  middleMotion: "photo-stack",
  highlightMotion: "floating",
  endingMotion: "gentle-spring",
  layoutPattern: "polaroid",
  durationSec: 20,
  isVintage: true,
};

describe("Phase 7 Trend Discovery, Dynamic Registry & Creative Lab", () => {
  afterEach(() => {
    cleanup();
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }
  });

  it("prevents duplicate styles that differ only by occasion or title", () => {
    const styleA = composeAutomaticStyle(CANDIDATE_A, "published");
    const styleClone = composeAutomaticStyle(CANDIDATE_A_OCCASION_CLONE, "draft");
    const styleB = composeAutomaticStyle(CANDIDATE_B, "draft");

    const simClone = computeStyleSimilarity(styleA, styleClone);
    expect(simClone).toBeGreaterThanOrEqual(0.86);

    const dupCheck = findDuplicateOrFamilyMatches(styleClone, [styleA]);
    expect(dupCheck.isDuplicate).toBe(true);

    const distinctCheck = findDuplicateOrFamilyMatches(styleB, [styleA]);
    expect(distinctCheck.isDuplicate).toBe(false);
  });

  it("evaluates style quality and blocks invalid durations or empty scenes", () => {
    const valid = composeAutomaticStyle(CANDIDATE_B, "draft");
    expect(evaluateStyleQuality(valid).passed).toBe(true);

    const invalidDuration = composeAutomaticStyle(
      { ...CANDIDATE_B, id: "bad-dur", durationSec: 2 },
      "draft"
    );
    // composeAutomaticStyle clamps 5..30, so test direct invalid blueprint mutation
    invalidDuration.blueprint.recommendedOutputDurationSec = 45;
    invalidDuration.blueprint.scenes = [];
    const report = evaluateStyleQuality(invalidDuration);
    expect(report.passed).toBe(false);
    expect(report.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("runs discovery into needs_review, deduplicates on re-run, and supports versioning & rollback", async () => {
    const registry = new DynamicStyleRegistry([]);
    const run1 = await sharedTrendDiscoveryEngine.runDiscoveryJob(
      [CuratedTrendSourceProvider],
      registry
    );
    expect(run1.createdDraftIds.length).toBe(2);
    // Must not auto-publish unreviewed styles
    expect(registry.getPublished()).toHaveLength(0);

    // Re-run skips duplicates
    const run2 = await sharedTrendDiscoveryEngine.runDiscoveryJob(
      [CuratedTrendSourceProvider],
      registry
    );
    expect(run2.skippedDuplicateIds.length).toBe(2);

    const targetId = run1.createdDraftIds[0];
    const pub = registry.approveAndPublish(targetId);
    expect(pub.ok).toBe(true);
    expect(registry.getPublished()).toHaveLength(1);

    const orig = registry.getById(targetId)!;
    const modifiedBp = {
      ...orig.blueprint,
      recommendedOutputDurationSec: 25,
    };
    const v2 = registry.updateStyleBlueprint(targetId, modifiedBp, "Extended to 25s");
    expect(v2?.version).toBe(2);
    expect(v2?.blueprint.recommendedOutputDurationSec).toBe(25);

    const v3 = registry.rollbackStyleVersion(targetId, 1);
    expect(v3?.version).toBe(3);
    expect(v3?.blueprint.recommendedOutputDurationSec).toBe(
      orig.versions[0].blueprint.recommendedOutputDurationSec
    );

    registry.archiveStyle(targetId);
    expect(registry.getPublished()).toHaveLength(0);
  });

  it("recommends up to 3 suitable styles and prioritizes mood suitability over raw trends", () => {
    const registry = new DynamicStyleRegistry([]);
    const emotionalStyle = composeAutomaticStyle(CANDIDATE_B, "published");
    const energeticTrend = composeAutomaticStyle(
      {
        ...CANDIDATE_A,
        id: "fast-trend",
        mood: "energetic",
        hasVerifiedPopularitySignal: true,
      },
      "published"
    );
    registry.registerDraft(emotionalStyle);
    registry.registerDraft(energeticTrend);

    const recs = recommendDynamicStyles(registry, {
      prompt: "emotional anniversary tribute",
      occasion: "anniversary",
      mood: "emotional",
      limit: 3,
    });
    expect(recs.length).toBeLessThanOrEqual(3);
    expect(recs[0].id).toBe(emotionalStyle.id);
  });

  it("renders Developer Creative Lab, runs discovery, and approves a draft style", async () => {
    render(<CreativeLabPanel templates={[]} />);

    fireEvent.click(screen.getByRole("button", { name: /run discovery/i }));

    await waitFor(() => {
      expect(screen.getByText("Horizon Strip Diary")).toBeDefined();
    });

    const approveBtns = screen.getAllByRole("button", {
      name: /approve & publish/i,
    });
    fireEvent.click(approveBtns[0]);

    expect(screen.getByRole("status").textContent).toMatch(/published/i);
  });
});
