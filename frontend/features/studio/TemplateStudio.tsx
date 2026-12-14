"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  Image as ImageIcon,
  ImagePlus,
  RotateCcw,
  Sliders,
  Trash2,
} from "lucide-react";
import { fetchTemplates } from "@/lib/api";
import {
  revokeMediaList,
  validateAndCreateLocalMedia,
} from "@/lib/media-validation";
import { OCCASION_PRESETS } from "@/features/templates/occasions";
import { BUNDLED_MUSIC_TRACKS, findMusicTrackByMood } from "@/features/music/tracks";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import {
  applyTimelineOperation,
  type TimelineOperation,
} from "@/features/timeline/operations";
import { FILTER_PRESET_OPTIONS } from "@/features/video-engine/filters";
import {
  preloadTimelineImages,
  renderTimelineFrame,
} from "@/features/video-engine/canvasRenderer";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { ExportPanel } from "@/features/export/ExportPanel";
import { CreativeLabPanel } from "@/features/studio/CreativeLabPanel";
import { ReferenceInspectorPanel } from "@/features/studio/ReferenceInspectorPanel";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  FilterPreset,
  SpeedPreset,
  VideoProjectTimeline,
} from "@/types/timeline";

const DURATION_PRESETS = [5, 10, 15, 20, 30];

export function TemplateStudio() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedStyleId, setSelectedStyleId] = useState(
    "birthday-collage-reveal"
  );
  const [selectedOccasionId, setSelectedOccasionId] = useState("birthday");
  const [photos, setPhotos] = useState<LocalMediaItem[]>([]);
  const [customTitle, setCustomTitle] = useState("Happy Birthday!");
  const [closingText, setClosingText] = useState(
    "Cheers to another wonderful year"
  );
  const [hasCustomTitle, setHasCustomTitle] = useState(false);
  const [reducedFlash, setReducedFlash] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState("");
  const [timeline, setTimeline] = useState<VideoProjectTimeline | null>(null);

  const photosRef = useRef<LocalMediaItem[]>([]);
  photosRef.current = photos;

  useEffect(() => {
    return () => revokeMediaList(photosRef.current);
  }, []);

  useEffect(() => {
    fetchTemplates()
      .then((list) => {
        setTemplates(list);
      })
      .catch(() => {});
  }, []);

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedStyleId) ?? templates[0] ?? null,
    [templates, selectedStyleId]
  );

  // Rebuild timeline whenever style, photos, or reducedFlash change
  useEffect(() => {
    if (!activeTemplate) return;
    const track = findMusicTrackByMood(activeTemplate.music_metadata.mood);
    const tl = buildAdaptiveTimeline({
      template: activeTemplate,
      mediaItems: photos,
      occasionId: selectedOccasionId,
      videoTitle: customTitle,
      closingText,
      reducedFlash,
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
    setTimeline(tl);
    setSelectedLayerId(
      tl.compositionLayers?.find((l) => l.kind === "media")?.id ?? ""
    );
  }, [activeTemplate, photos, reducedFlash]);

  const mediaLookup = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of photos) map[p.id] = p.previewUrl;
    return map;
  }, [photos]);

  const mediaTypesLookup = useMemo(() => {
    const map: Record<string, "image" | "video"> = {};
    for (const p of photos) map[p.id] = p.mediaType;
    return map;
  }, [photos]);

  const dispatch = (op: TimelineOperation) => {
    setTimeline((prev) => (prev ? applyTimelineOperation(prev, op) : prev));
  };

  const handleOccasionChange = (occId: string) => {
    setSelectedOccasionId(occId);
    const preset = OCCASION_PRESETS.find((o) => o.id === occId);
    if (preset && !hasCustomTitle) {
      setCustomTitle(preset.suggestedTitle);
      setClosingText(preset.closingMessage);
    }
    dispatch({
      type: "SET_OCCASION",
      occasionId: occId,
      preserveManualTitle: hasCustomTitle,
    });
  };

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const { validItems } = validateAndCreateLocalMedia(fileList, photos.length);
    if (validItems.length > 0) {
      setPhotos((prev) => [...prev, ...validItems]);
    }
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= photos.length) return;
    setPhotos((prev) => {
      const copy = [...prev];
      const [m] = copy.splice(idx, 1);
      copy.splice(next, 0, m);
      return copy;
    });
  };

  const handleRemove = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) revokeMediaList([target]);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleExportTemplateJson = () => {
    if (!activeTemplate || !timeline) return;
    const sanitized = {
      ...activeTemplate,
      suggested_duration_sec: timeline.totalDurationSec,
      aspect_ratio: timeline.aspectRatio,
      default_filter: timeline.filterPreset ?? "natural",
      music_metadata: {
        ...activeTemplate.music_metadata,
        suggested_genre: timeline.music.trackTitle,
      },
      // Zero personal media included
      exported_from_studio: true,
    };
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeTemplate.id}.template.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCoverImage = async () => {
    if (!timeline) return;
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const imgs = await preloadTimelineImages(mediaLookup, mediaTypesLookup);
    const coverTimeline: VideoProjectTimeline = {
      ...timeline,
      resolution: { width: 720, height: 960 },
    };
    renderTimelineFrame(
      ctx,
      coverTimeline,
      Math.min(timeline.totalDurationSec * 0.35, 3.2),
      imgs
    );
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${timeline.templateId}-cover.webp`;
        a.click();
        URL.revokeObjectURL(url);
      },
      "image/webp",
      0.88
    );
  };

  const editableLayers = (timeline?.compositionLayers ?? []).filter(
    (l) => l.kind === "media" || l.kind === "text"
  );
  const activeLayer =
    editableLayers.find((l) => l.id === selectedLayerId) ?? editableLayers[0];

  const [studioTab, setStudioTab] = useState<
    "editor" | "creative-lab" | "reference-inspector"
  >("editor");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStudioTab("editor")}
          className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-colors ${
            studioTab === "editor"
              ? "bg-[#692D50] text-white"
              : "border border-[#E6DDD0] bg-white text-[#302536]"
          }`}
        >
          Style Editor
        </button>
        <button
          type="button"
          onClick={() => setStudioTab("creative-lab")}
          className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-colors ${
            studioTab === "creative-lab"
              ? "bg-[#692D50] text-white"
              : "border border-[#E6DDD0] bg-white text-[#302536]"
          }`}
        >
          Creative Lab (Trend Discovery &amp; Publishing)
        </button>
        <button
          type="button"
          onClick={() => setStudioTab("reference-inspector")}
          className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-colors ${
            studioTab === "reference-inspector"
              ? "bg-[#692D50] text-white"
              : "border border-[#E6DDD0] bg-white text-[#302536]"
          }`}
        >
          Reference Inspector
        </button>
      </div>

      {studioTab === "creative-lab" ? (
        <CreativeLabPanel templates={templates} />
      ) : studioTab === "reference-inspector" ? (
        <ReferenceInspectorPanel templates={templates} />
      ) : (
        <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#692D50]/30 bg-white px-5 py-4">
        <div>
          <span className="rounded-full bg-[#EBC6D4]/50 px-3 py-0.5 text-xs font-semibold text-[#692D50]">
            Development-Only Workspace
          </span>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#302536]">
            Apne Pal Template Studio
          </h1>
          <p className="text-sm text-[#5B4B63]">
            Test styles, switch occasions without losing photos, and export
            clean demonstration MP4s, covers, and template JSON.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCoverImage}
            disabled={!timeline}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
          >
            <ImageIcon className="h-4 w-4 text-[#692D50]" />
            <span>Export Cover WebP</span>
          </button>
          <button
            type="button"
            onClick={handleExportTemplateJson}
            disabled={!timeline}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
          >
            <Code2 className="h-4 w-4 text-[#692D50]" />
            <span>Export Template JSON</span>
          </button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Column: Controls */}
        <div className="space-y-6 lg:col-span-7">
          {/* Style & Occasion */}
          <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="studio-style"
                  className="block text-sm font-semibold text-[#302536]"
                >
                  Editing Style ({templates.length})
                </label>
                <select
                  id="studio-style"
                  value={selectedStyleId}
                  onChange={(e) => setSelectedStyleId(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-base text-[#302536]"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.suggested_duration_sec}s)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="studio-occasion"
                  className="block text-sm font-semibold text-[#302536]"
                >
                  Occasion (Preserves Photos)
                </label>
                <select
                  id="studio-occasion"
                  value={selectedOccasionId}
                  onChange={(e) => handleOccasionChange(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-base text-[#302536]"
                >
                  {OCCASION_PRESETS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="studio-title"
                  className="block text-sm font-semibold text-[#302536]"
                >
                  Opening Title
                </label>
                <input
                  id="studio-title"
                  type="text"
                  value={customTitle}
                  onChange={(e) => {
                    setHasCustomTitle(true);
                    setCustomTitle(e.target.value);
                    dispatch({ type: "UPDATE_TEXT", text: e.target.value });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-closing"
                  className="block text-sm font-semibold text-[#302536]"
                >
                  Closing Message
                </label>
                <input
                  id="studio-closing"
                  type="text"
                  value={closingText}
                  onChange={(e) => {
                    setClosingText(e.target.value);
                    dispatch({
                      type: "UPDATE_TEXT",
                      sceneId: "closing-text",
                      text: e.target.value,
                    });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                />
              </div>
            </div>
          </div>

          {/* Local Media Upload & Reorder */}
          <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-editorial text-xl font-semibold text-[#302536]">
                Desktop Media ({photos.length})
              </h2>
              <div className="flex gap-2">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#692D50] px-4 text-sm font-semibold text-white hover:bg-[#53223F]">
                  <ImagePlus className="h-4 w-4" />
                  <span>Add Photos / Clips</span>
                  <input
                    id="studio-photo-input"
                    type="file"
                    multiple
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    className="sr-only"
                    onChange={(e) => handleFiles(e.target.files)}
                  />
                </label>
                {photos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      revokeMediaList(photos);
                      setPhotos([]);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] px-3 text-sm font-medium text-[#692D50]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {photos.length > 0 && (
              <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
                {photos.map((p, idx) => (
                  <div
                    key={p.id}
                    className="w-28 shrink-0 overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.previewUrl}
                      alt={p.name}
                      className="h-20 w-full object-cover"
                    />
                    <div className="flex items-center justify-between p-1.5">
                      <button
                        type="button"
                        onClick={() => handleMove(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Earlier"
                        className="p-1 disabled:opacity-30"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(p.id)}
                        aria-label="Remove"
                        className="p-1 text-[#692D50]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 1)}
                        disabled={idx === photos.length - 1}
                        aria-label="Later"
                        className="p-1 disabled:opacity-30"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Duration, Speed, Music & Filters */}
          {timeline && (
            <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5 space-y-5">
              <div>
                <p className="text-sm font-semibold text-[#302536]">
                  Duration (Max 30s)
                </p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {DURATION_PRESETS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: "SET_VIDEO_DURATION",
                          targetDurationSec: s,
                        })
                      }
                      className={`min-h-[44px] rounded-xl border text-sm font-semibold ${
                        Math.round(timeline.totalDurationSec) === s
                          ? "border-[#692D50] bg-[#692D50] text-white"
                          : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536]"
                      }`}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="studio-music"
                    className="block text-sm font-semibold text-[#302536]"
                  >
                    Music Track
                  </label>
                  <select
                    id="studio-music"
                    value={timeline.music.trackId ?? ""}
                    onChange={(e) => {
                      const track = BUNDLED_MUSIC_TRACKS.find(
                        (t) => t.id === e.target.value
                      );
                      if (track) {
                        dispatch({
                          type: "CHANGE_MUSIC",
                          music: {
                            trackId: track.id,
                            trackTitle: track.title,
                            sourceUrl: track.fileUrl,
                            beatMarkersSec: track.beatMarkersSec,
                          },
                        });
                      }
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
                  >
                    {BUNDLED_MUSIC_TRACKS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.tempoBpm} BPM)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="studio-filter"
                    className="block text-sm font-semibold text-[#302536]"
                  >
                    Global Filter
                  </label>
                  <select
                    id="studio-filter"
                    value={timeline.filterPreset ?? "natural"}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FILTER",
                        filterPreset: e.target.value as FilterPreset,
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm"
                  >
                    {FILTER_PRESET_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-[#302536]">
                  <input
                    type="checkbox"
                    checked={reducedFlash}
                    onChange={(e) => setReducedFlash(e.target.checked)}
                    className="h-4 w-4 accent-[#692D50]"
                  />
                  <span>Reduced-Flash Mode (gentle cuts)</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] px-3 text-sm font-semibold text-[#692D50]"
                >
                  <Sliders className="h-4 w-4" />
                  <span>{showAdvanced ? "Hide" : "Show"} Layer Inspector</span>
                </button>
              </div>

              {showAdvanced && activeLayer && (
                <div className="rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4 space-y-3">
                  <label
                    htmlFor="studio-layer-select"
                    className="block text-xs font-semibold text-[#302536] uppercase"
                  >
                    Inspect Layer ({editableLayers.length})
                  </label>
                  <select
                    id="studio-layer-select"
                    value={activeLayer.id}
                    onChange={(e) => setSelectedLayerId(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm"
                  >
                    {editableLayers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.id} ({l.kind} · {l.startTimeSec}s–{l.endTimeSec}s)
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span>Start (s): {activeLayer.startTimeSec}</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, timeline.totalDurationSec - 0.5)}
                        step={0.1}
                        value={activeLayer.startTimeSec}
                        onChange={(e) =>
                          dispatch({
                            type: "SET_LAYER_TIMING",
                            layerId: activeLayer.id,
                            startTimeSec: parseFloat(e.target.value),
                            endTimeSec: activeLayer.endTimeSec,
                          })
                        }
                        className="w-full accent-[#692D50]"
                      />
                    </div>
                    <div>
                      <span>End (s): {activeLayer.endTimeSec}</span>
                      <input
                        type="range"
                        min={0.5}
                        max={timeline.totalDurationSec}
                        step={0.1}
                        value={activeLayer.endTimeSec}
                        onChange={(e) =>
                          dispatch({
                            type: "SET_LAYER_TIMING",
                            layerId: activeLayer.id,
                            startTimeSec: activeLayer.startTimeSec,
                            endTimeSec: parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-[#692D50]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Live Preview & Export */}
        <div className="space-y-6 lg:col-span-5">
          {timeline && (
            <>
              <VideoPreviewPlayer
                timeline={timeline}
                imageSources={mediaLookup}
                mediaTypes={mediaTypesLookup}
              />
              <ExportPanel
                timeline={timeline}
                imageSources={mediaLookup}
                mediaTypes={mediaTypesLookup}
              />
            </>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
