"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Play,
  Search,
  X,
} from "lucide-react";
import type { Template } from "@/types/template";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import { findMusicTrackByMood } from "@/features/music/tracks";
import { getSampleMediaForTemplate } from "@/features/templates/flagshipSamples";
import { OCCASION_PRESETS } from "@/features/templates/occasions";
import { DynamicStyleRegistry } from "@/features/trend-discovery/dynamicStyleRegistry";
import type { DiscoveryCollectionId } from "@/types/trendDiscovery";

const SAVED_STORAGE_KEY = "apne_pal_saved_template_ids";

const BASE_COLLECTION_TABS: Array<{ id: DiscoveryCollectionId; label: string }> = [
  { id: "all", label: "All Styles" },
  { id: "fresh-finds", label: "Fresh Finds" },
  { id: "cinematic-memories", label: "Cinematic Memories" },
  { id: "retro-nostalgic", label: "Retro & Nostalgic" },
  { id: "scrapbook-stories", label: "Scrapbook Stories" },
  { id: "celebrations", label: "Made for Celebrations" },
  { id: "soft-emotional", label: "Soft & Emotional" },
  { id: "playful-moments", label: "Playful Moments" },
];

const DURATION_FILTERS = [
  { id: "all", label: "All Lengths" },
  { id: "short", label: "5–10s" },
  { id: "medium", label: "15s" },
  { id: "long", label: "20–30s" },
  { id: "saved", label: "Saved" },
];

interface DiscoveryBoardProps {
  templates: Template[];
}

export function DiscoveryBoard({ templates }: DiscoveryBoardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [durationFilter, setDurationFilter] = useState("all");
  const [collectionFilter, setCollectionFilter] =
    useState<DiscoveryCollectionId>("all");
  const [selectedOccasionId, setSelectedOccasionId] = useState("birthday");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [viewerTemplateId, setViewerTemplateId] = useState<string | null>(null);

  const registry = useMemo(
    () => new DynamicStyleRegistry(templates),
    [templates]
  );
  const publishedStyles = useMemo(() => registry.getPublished(), [registry]);
  const hasVerifiedTrending = useMemo(
    () =>
      publishedStyles.some(
        (s) => s.trendEvidence?.hasVerifiedPopularitySignal === true
      ),
    [publishedStyles]
  );
  const collectionTabs = useMemo(
    () =>
      hasVerifiedTrending
        ? [
            { id: "all" as const, label: "All Styles" },
            { id: "trending" as const, label: "Trending" },
            ...BASE_COLLECTION_TABS.slice(1),
          ]
        : BASE_COLLECTION_TABS,
    [hasVerifiedTrending]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedIds(parsed.filter((x) => typeof x === "string"));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleSave = (id: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (collectionFilter !== "all") {
        const st = publishedStyles.find((s) => s.id === tpl.id);
        if (collectionFilter === "trending") {
          if (!st?.trendEvidence?.hasVerifiedPopularitySignal) return false;
        } else if (st && st.collectionId !== collectionFilter) {
          return false;
        }
      }
      if (durationFilter === "saved" && !savedIds.includes(tpl.id)) {
        return false;
      }
      if (durationFilter === "short" && tpl.suggested_duration_sec > 10) {
        return false;
      }
      if (durationFilter === "medium" && tpl.suggested_duration_sec !== 15) {
        return false;
      }
      if (durationFilter === "long" && tpl.suggested_duration_sec < 20) {
        return false;
      }

      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.mood.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q)
      );
    });
  }, [templates, publishedStyles, collectionFilter, durationFilter, savedIds, searchQuery]);

  const viewerIndex = filtered.findIndex((t) => t.id === viewerTemplateId);
  const viewerTemplate = viewerIndex >= 0 ? filtered[viewerIndex] : null;

  // Live programmable engine preview for ANY of the 10 styles with the chosen occasion
  const liveEnginePreview = useMemo(() => {
    if (!viewerTemplate) return null;
    const { items, imageSources } = getSampleMediaForTemplate(
      viewerTemplate.id,
      viewerTemplate.preview_asset
    );
    const track = findMusicTrackByMood(viewerTemplate.music_metadata.mood);
    const timeline = buildAdaptiveTimeline({
      template: viewerTemplate,
      mediaItems: items,
      occasionId: selectedOccasionId,
      adaptationMode: "smart_adjust",
      music: {
        trackId: track.id,
        trackTitle: track.title,
        sourceUrl: track.fileUrl,
        isCustomUpload: false,
        volume: 0.75,
        fadeOutSec: 1.5,
        beatMarkersSec: track.beatMarkersSec,
      },
    });
    return { timeline, imageSources };
  }, [viewerTemplate, selectedOccasionId]);

  const activeOccasionName =
    OCCASION_PRESETS.find((o) => o.id === selectedOccasionId)?.name ??
    "Birthday";

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-wider text-[#692D50] uppercase">
            Creative Style Library
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#302536] sm:text-5xl">
            Pick an editing style for any occasion
          </h1>
          <p className="mt-3 text-lg text-[#5B4B63]">
            Every style works for birthdays, weddings, anniversaries,
            friendship, or family memories. Watch any preview below, then
            personalize it with your own photos.
          </p>
        </div>

        {/* Independent Occasion Selector */}
        <div className="rounded-2xl border border-[#E6DDD0] bg-white p-4 shadow-xs">
          <label
            htmlFor="discover-occasion-select"
            className="block text-xs font-semibold tracking-wide text-[#692D50] uppercase"
          >
            Your Occasion
          </label>
          <select
            id="discover-occasion-select"
            value={selectedOccasionId}
            onChange={(e) => setSelectedOccasionId(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-base font-medium text-[#302536] sm:w-56"
          >
            {OCCASION_PRESETS.map((occ) => (
              <option key={occ.id} value={occ.id}>
                {occ.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Search & Duration Filter Pills */}
      <div className="mt-8 space-y-4">
        <div className="relative max-w-lg">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#5B4B63]"
            aria-hidden="true"
          />
          <label htmlFor="discover-search" className="sr-only">
            Search editing styles by name or mood
          </label>
          <input
            id="discover-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search film roll, collage, magazine, scrapbook..."
            className="min-h-[50px] w-full rounded-2xl border border-[#E6DDD0] bg-white pr-4 pl-12 text-base text-[#302536] placeholder:text-[#5B4B63]/70"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter styles by collection"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {collectionTabs.map((col) => {
            const active = collectionFilter === col.id;
            return (
              <button
                key={col.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCollectionFilter(col.id)}
                className={`min-h-[42px] shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${
                  active
                    ? "border-[#692D50] bg-[#EBC6D4]/40 text-[#692D50]"
                    : "border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
                }`}
              >
                {col.label}
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label="Filter templates by duration"
          className="flex gap-2 overflow-x-auto pb-2"
        >
          {DURATION_FILTERS.map((tab) => {
            const active = durationFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDurationFilter(tab.id)}
                className={`min-h-[44px] shrink-0 rounded-full border px-5 text-sm font-semibold transition-colors ${
                  active
                    ? "border-[#692D50] bg-[#692D50] text-white"
                    : "border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
                }`}
              >
                {tab.label}
                {tab.id === "saved" && savedIds.length > 0
                  ? ` (${savedIds.length})`
                  : ""}
              </button>
            );
          })}
        </div>
      </div>

      {/* Masonry-Style Gallery */}
      {filtered.length === 0 ? (
        <div className="mt-12 rounded-3xl border border-[#E6DDD0] bg-white p-10 text-center">
          <p className="font-editorial text-2xl font-semibold text-[#302536]">
            No matching styles found
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setDurationFilter("all");
            }}
            className="mt-5 inline-flex min-h-[48px] items-center rounded-2xl bg-[#692D50] px-6 text-base font-semibold text-white"
          >
            Show All Styles
          </button>
        </div>
      ) : (
        <div className="mt-8 columns-1 gap-6 space-y-6 sm:columns-2 lg:columns-3">
          {filtered.map((tpl) => {
            const isSaved = savedIds.includes(tpl.id);
            return (
              <article
                key={tpl.id}
                className="break-inside-avoid overflow-hidden rounded-3xl border border-[#E6DDD0] bg-white shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#FAF6EF]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={tpl.preview_asset}
                    alt={`${tpl.name} cover`}
                    className="h-full w-full object-cover"
                  />

                  <div className="absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#302536]/80 px-3 py-1 text-xs font-semibold text-white">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {tpl.suggested_duration_sec}s
                    </span>

                    <button
                      type="button"
                      onClick={() => toggleSave(tpl.id)}
                      aria-label={
                        isSaved
                          ? `Remove ${tpl.name} from saved`
                          : `Save ${tpl.name} to inspiration`
                      }
                      aria-pressed={isSaved}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition-colors ${
                        isSaved
                          ? "border-[#692D50] bg-[#692D50] text-white"
                          : "border-white/50 bg-white/90 text-[#302536] hover:bg-white"
                      }`}
                    >
                      <Bookmark
                        className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewerTemplateId(tpl.id)}
                    aria-label={`Play preview of ${tpl.name}`}
                    className="absolute inset-0 flex items-center justify-center bg-black/10 opacity-100 transition-opacity sm:opacity-0 sm:hover:opacity-100 focus-visible:opacity-100"
                  >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#692D50] shadow-lg">
                      <Play className="ml-0.5 h-6 w-6 fill-current" />
                    </span>
                  </button>
                </div>

                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-full px-3 py-0.5 text-xs font-semibold text-[#302536]"
                      style={{ backgroundColor: tpl.accent_color }}
                    >
                      {tpl.mood}
                    </span>
                    <span className="text-xs font-medium text-[#5B4B63]">
                      {tpl.recommended_photos} photos ideal
                    </span>
                  </div>

                  <h2 className="font-editorial mt-3 text-2xl font-semibold text-[#302536]">
                    {tpl.name}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5B4B63]">
                    {tpl.description}
                  </p>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setViewerTemplateId(tpl.id)}
                      className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                    >
                      <Play className="h-4 w-4 text-[#692D50]" />
                      <span>Watch</span>
                    </button>

                    <Link
                      href={`/create?method=template&occasion=${encodeURIComponent(selectedOccasionId)}&template=${encodeURIComponent(tpl.id)}`}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#692D50] px-4 text-sm font-semibold text-white hover:bg-[#53223F]"
                    >
                      <span>Use for {activeOccasionName}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Fullscreen Live Engine Preview Modal */}
      {viewerTemplate && liveEnginePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Watching ${viewerTemplate.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B1420]/90 p-4 backdrop-blur-xs"
        >
          <div className="relative flex max-h-[94vh] w-full max-w-lg flex-col items-center overflow-y-auto rounded-3xl bg-[#FAF6EF] p-5 shadow-2xl">
            <div className="mb-3 flex w-full items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#692D50] uppercase">
                  {viewerTemplate.mood} · {viewerTemplate.suggested_duration_sec}s ·{" "}
                  {activeOccasionName}
                </p>
                <h2 className="font-editorial text-xl font-semibold text-[#302536]">
                  {viewerTemplate.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setViewerTemplateId(null)}
                aria-label="Close reel viewer"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="w-full">
              <VideoPreviewPlayer
                timeline={liveEnginePreview.timeline}
                imageSources={liveEnginePreview.imageSources}
                compact
              />
            </div>

            <div className="mt-4 flex w-full items-center justify-between gap-2">
              <button
                type="button"
                disabled={viewerIndex <= 0}
                onClick={() =>
                  setViewerTemplateId(filtered[viewerIndex - 1].id)
                }
                className="inline-flex min-h-[48px] items-center gap-1 rounded-2xl border border-[#E6DDD0] bg-white px-4 text-sm font-semibold text-[#302536] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Prev</span>
              </button>

              <Link
                href={`/create?method=template&occasion=${encodeURIComponent(selectedOccasionId)}&template=${encodeURIComponent(viewerTemplate.id)}`}
                className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#692D50] px-4 text-sm font-semibold text-white hover:bg-[#53223F]"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Use This Template</span>
              </Link>

              <button
                type="button"
                disabled={viewerIndex >= filtered.length - 1}
                onClick={() =>
                  setViewerTemplateId(filtered[viewerIndex + 1].id)
                }
                className="inline-flex min-h-[48px] items-center gap-1 rounded-2xl border border-[#E6DDD0] bg-white px-4 text-sm font-semibold text-[#302536] disabled:opacity-35"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
