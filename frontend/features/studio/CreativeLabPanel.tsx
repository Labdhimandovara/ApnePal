"use client";

import React, { useMemo, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Compass,
  Play,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import { getSampleMediaForTemplate } from "@/features/templates/flagshipSamples";
import {
  composeAutomaticStyle,
  DynamicStyleRegistry,
} from "@/features/trend-discovery/dynamicStyleRegistry";
import { sharedTrendDiscoveryEngine } from "@/features/trend-discovery/trendDiscoveryEngine";
import { CuratedTrendSourceProvider } from "@/features/trend-discovery/trendSources";
import type { ReferenceLayoutPattern } from "@/types/referenceBlueprint";
import type { Template } from "@/types/template";
import type { MoodOption, PhotoAnimationType } from "@/types/timeline";
import type { CreativeStyle, DiscoveryJobResult } from "@/types/trendDiscovery";

interface CreativeLabPanelProps {
  templates: Template[];
}

const MOTION_CHOICES: PhotoAnimationType[] = [
  "horizontal-strip-expand",
  "vertical-strip-expand",
  "paper-unfold",
  "photo-stack",
  "sliding-panel",
  "smooth-parallax",
  "soft-focus-reveal",
  "floating",
  "gentle-spring",
  "slow-zoom-in",
  "slow-zoom-out",
  "ken-burns",
];

export function CreativeLabPanel({ templates }: CreativeLabPanelProps) {
  const [registry] = useState(() => new DynamicStyleRegistry(templates));
  const [styles, setStyles] = useState<CreativeStyle[]>(() =>
    registry.getAll()
  );
  const [jobResult, setJobResult] = useState<DiscoveryJobResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewStyleId, setPreviewStyleId] = useState<string | null>(null);

  // Compose New Style form state
  const [newName, setNewName] = useState("Editorial Strip Story");
  const [openingMotion, setOpeningMotion] = useState<PhotoAnimationType>(
    "horizontal-strip-expand"
  );
  const [middleMotion, setMiddleMotion] =
    useState<PhotoAnimationType>("smooth-parallax");
  const [highlightMotion, setHighlightMotion] =
    useState<PhotoAnimationType>("soft-focus-reveal");
  const [endingMotion, setEndingMotion] =
    useState<PhotoAnimationType>("slow-zoom-out");
  const [layoutPattern, setLayoutPattern] =
    useState<ReferenceLayoutPattern>("framed");
  const [mood, setMood] = useState<MoodOption>("cinematic");
  const [durationSec, setDurationSec] = useState(15);

  const refreshStyles = () => setStyles([...registry.getAll()]);

  const handleRunDiscovery = async () => {
    const res = await sharedTrendDiscoveryEngine.runDiscoveryJob(
      [CuratedTrendSourceProvider],
      registry
    );
    setJobResult(res);
    refreshStyles();
    setStatusMessage(
      `Discovery ran: ${res.createdDraftIds.length} new draft(s), ${res.skippedDuplicateIds.length} duplicate(s) skipped.`
    );
  };

  const handleComposeStyle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const id = `dev-style-${Date.now()}`;
    const candidate = composeAutomaticStyle(
      {
        id,
        title: newName.trim(),
        description: `Compiled ${mood} style combining ${openingMotion} and ${middleMotion}.`,
        sourceType: "developer_collection",
        observedDate: new Date().toISOString().slice(0, 10),
        occasions: ["birthday", "anniversary", "family-memories", "custom"],
        mood,
        openingMotion,
        middleMotion,
        highlightMotion,
        endingMotion,
        layoutPattern,
        durationSec,
      },
      "needs_review"
    );
    const { similarity } = registry.registerDraft(candidate);
    refreshStyles();
    setPreviewStyleId(candidate.id);
    setStatusMessage(
      similarity.isDuplicate
        ? `Warning: ${similarity.reason}`
        : `Draft "${candidate.name}" created (Quality score: ${candidate.qualityReport?.score ?? 0}/100).`
    );
  };

  const sampleBundle = useMemo(
    () =>
      getSampleMediaForTemplate(
        "counting-memories",
        "/templates/counting-memories/cover.jpg"
      ),
    []
  );

  const previewTimeline = useMemo(() => {
    if (!previewStyleId) return null;
    const st = styles.find((s) => s.id === previewStyleId);
    if (!st) return null;
    return compileBlueprintToTimeline({
      blueprint: st.blueprint,
      mediaIds: sampleBundle.items.map((i) => i.id),
      occasionId: st.compatibleOccasions[0] || "custom",
      videoTitle: st.name,
    });
  }, [previewStyleId, styles, sampleBundle.items]);

  const customStyles = styles.filter((s) => s.sourceKind !== "flagship");

  return (
    <div className="space-y-8">
      {/* Discovery Job Runner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[#E6DDD0] bg-white p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
            Developer Creative Lab
          </h2>
          <p className="mt-1 text-sm text-[#5B4B63]">
            Discover curated creative patterns, compose reusable styles, inspect
            similarity &amp; quality reports, and approve before publishing.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunDiscovery}
          className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-[#692D50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#53223F]"
        >
          <Compass className="h-4 w-4" aria-hidden="true" />
          <span>Run Discovery</span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-2xl border border-[#D8C9ED] bg-[#D8C9ED]/25 px-4 py-3 text-sm font-medium text-[#302536]"
        >
          {statusMessage}
        </div>
      )}

      {jobResult && (
        <div className="rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-3 text-xs text-[#5B4B63]">
          Inspected: {jobResult.candidatesInspected} · Drafts added:{" "}
          {jobResult.createdDraftIds.length} · Duplicates skipped:{" "}
          {jobResult.skippedDuplicateIds.length} · Quality rejected:{" "}
          {jobResult.rejectedQualityIds.length}
        </div>
      )}

      {/* Automatic Motion Composition Builder */}
      <form
        onSubmit={handleComposeStyle}
        className="rounded-3xl border border-[#E6DDD0] bg-white p-6 space-y-4"
      >
        <h3 className="font-editorial text-xl font-semibold text-[#302536]">
          Compose Reusable Style Blueprint
        </h3>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="lab-style-name"
              className="block text-xs font-semibold text-[#302536]"
            >
              Style Name
            </label>
            <input
              id="lab-style-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="lab-opening"
              className="block text-xs font-semibold text-[#302536]"
            >
              Opening Motion
            </label>
            <select
              id="lab-opening"
              value={openingMotion}
              onChange={(e) =>
                setOpeningMotion(e.target.value as PhotoAnimationType)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              {MOTION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-middle"
              className="block text-xs font-semibold text-[#302536]"
            >
              Middle Motion
            </label>
            <select
              id="lab-middle"
              value={middleMotion}
              onChange={(e) =>
                setMiddleMotion(e.target.value as PhotoAnimationType)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              {MOTION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-ending"
              className="block text-xs font-semibold text-[#302536]"
            >
              Ending Motion
            </label>
            <select
              id="lab-ending"
              value={endingMotion}
              onChange={(e) =>
                setEndingMotion(e.target.value as PhotoAnimationType)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              {MOTION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-highlight"
              className="block text-xs font-semibold text-[#302536]"
            >
              Highlight Motion
            </label>
            <select
              id="lab-highlight"
              value={highlightMotion}
              onChange={(e) =>
                setHighlightMotion(e.target.value as PhotoAnimationType)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              {MOTION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-layout"
              className="block text-xs font-semibold text-[#302536]"
            >
              Layout Pattern
            </label>
            <select
              id="lab-layout"
              value={layoutPattern}
              onChange={(e) =>
                setLayoutPattern(e.target.value as ReferenceLayoutPattern)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              <option value="fullscreen">fullscreen</option>
              <option value="framed">framed</option>
              <option value="polaroid">polaroid</option>
              <option value="split-screen">split-screen</option>
              <option value="collage">collage</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-mood"
              className="block text-xs font-semibold text-[#302536]"
            >
              Mood
            </label>
            <select
              id="lab-mood"
              value={mood}
              onChange={(e) => setMood(e.target.value as MoodOption)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            >
              <option value="cinematic">cinematic</option>
              <option value="emotional">emotional</option>
              <option value="nostalgic">nostalgic</option>
              <option value="energetic">energetic</option>
              <option value="elegant">elegant</option>
              <option value="fun">fun</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-duration"
              className="block text-xs font-semibold text-[#302536]"
            >
              Duration (5–30s)
            </label>
            <input
              id="lab-duration"
              type="number"
              min={5}
              max={30}
              value={durationSec}
              onChange={(e) =>
                setDurationSec(
                  Math.max(5, Math.min(30, parseInt(e.target.value || "15", 10)))
                )
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#692D50] px-5 text-sm font-semibold text-white hover:bg-[#53223F]"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>Compile &amp; Save Draft</span>
        </button>
      </form>

      {/* Live Sample Preview */}
      {previewTimeline && (
        <div className="rounded-3xl border border-[#E6DDD0] bg-white p-6">
          <h3 className="font-editorial mb-4 text-xl font-semibold text-[#302536]">
            Compiled Style Preview: {previewTimeline.videoTitle}
          </h3>
          <VideoPreviewPlayer
            timeline={previewTimeline}
            imageSources={sampleBundle.imageSources}
          />
        </div>
      )}

      {/* Review & Publishing Queue */}
      <div className="rounded-3xl border border-[#E6DDD0] bg-white p-6 space-y-4">
        <h3 className="font-editorial text-xl font-semibold text-[#302536]">
          Dynamic Style Review Queue ({customStyles.length})
        </h3>
        {customStyles.length === 0 ? (
          <p className="text-sm text-[#5B4B63]">
            Click &ldquo;Run Discovery&rdquo; or &ldquo;Compile &amp; Save Draft&rdquo;
            above to generate reviewable styles.
          </p>
        ) : (
          <div className="space-y-3">
            {customStyles.map((st) => (
              <div
                key={st.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-editorial text-lg font-semibold text-[#302536]">
                      {st.name}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#692D50]">
                      {st.status} · v{st.version}
                    </span>
                    {st.qualityReport && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5B4B63]">
                        {st.qualityReport.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#692D50]" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        Quality: {st.qualityReport.score}/100
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#5B4B63]">
                    {st.blueprint.summaryText}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewStyleId(st.id)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>
                  {st.status !== "published" && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = registry.approveAndPublish(st.id);
                        refreshStyles();
                        setStatusMessage(
                          res.ok
                            ? `Published "${st.name}" to the Discovery Gallery.`
                            : res.error ?? "Failed to publish."
                        );
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#692D50] px-3.5 text-xs font-semibold text-white"
                    >
                      <span>Approve &amp; Publish</span>
                    </button>
                  )}
                  {st.versions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        registry.rollbackStyleVersion(st.id, 1);
                        refreshStyles();
                        setStatusMessage(`Rolled "${st.name}" back to v1.`);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-medium text-[#302536]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rollback v1</span>
                    </button>
                  )}
                  {st.status !== "archived" && (
                    <button
                      type="button"
                      onClick={() => {
                        registry.archiveStyle(st.id);
                        refreshStyles();
                        setStatusMessage(`Archived "${st.name}".`);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-medium text-[#5B4B63]"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archive</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
