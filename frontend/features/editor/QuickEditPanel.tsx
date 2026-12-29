"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  LayoutTemplate,
  Music,
  Redo2,
  Undo2,
} from "lucide-react";
import { MusicPickerPanel } from "@/features/music/MusicPickerPanel";
import { FILTER_PRESET_OPTIONS } from "@/features/video-engine/filters";
import { OCCASION_PRESETS } from "@/features/templates/occasions";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  AdaptationMode,
  AspectRatio,
  FilterPreset,
  SpeedPreset,
  VideoProjectTimeline,
} from "@/types/timeline";
import type { TimelineOperation } from "@/features/timeline/operations";

interface QuickEditPanelProps {
  timeline: VideoProjectTimeline;
  mediaItems: LocalMediaItem[];
  mediaLookup: Record<string, string>;
  templates: Template[];
  activeTemplate: Template;
  canUndo: boolean;
  canRedo: boolean;
  onDispatch: (op: TimelineOperation) => void;
  onSwitchTemplate: (tpl: Template) => void;
  onChangePhotos: () => void;
}

const DURATION_PRESETS = [5, 10, 15, 20, 30];

const SPEED_PRESETS: { id: SpeedPreset; label: string }[] = [
  { id: "slow", label: "Slow" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
];

const SIZES: { id: AspectRatio; label: string }[] = [
  { id: "9:16", label: "9:16 Vertical (Reels)" },
  { id: "1:1", label: "1:1 Square" },
  { id: "16:9", label: "16:9 Landscape (TV)" },
];

export function QuickEditPanel({
  timeline,
  mediaItems,
  mediaLookup,
  templates,
  activeTemplate,
  canUndo,
  canRedo,
  onDispatch,
  onSwitchTemplate,
  onChangePhotos,
}: QuickEditPanelProps) {
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [showStylePicker, setShowStylePicker] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [hasManualTitle, setHasManualTitle] = useState(false);

  return (
    <div className="space-y-6">
      {/* Top Quick Actions Bar: Undo, Redo, Change Photos, Change Style, Change Music */}
      <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD0] pb-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
              Customize
            </h2>
            <p className="text-sm text-[#5B4B63]">
              Simple controls—every change updates your preview right away.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDispatch({ type: "UNDO" })}
              disabled={!canUndo}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50] disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => onDispatch({ type: "REDO" })}
              disabled={!canRedo}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50] disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
              <span>Redo</span>
            </button>
          </div>
        </div>

        {/* Row 1: Action Buttons */}
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onChangePhotos}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#692D50]/30 bg-[#FAF6EF] px-4 py-2.5 text-base font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
          >
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
            <span>Change Photos ({mediaItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMusicPicker((v) => !v)}
            aria-expanded={showMusicPicker}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#692D50]/30 bg-[#FAF6EF] px-4 py-2.5 text-base font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
          >
            <Music className="h-5 w-5" aria-hidden="true" />
            <span>Change Music</span>
          </button>

          <button
            type="button"
            onClick={() => setShowStylePicker((v) => !v)}
            aria-expanded={showStylePicker}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#692D50]/30 bg-[#FAF6EF] px-4 py-2.5 text-base font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
          >
            <LayoutTemplate className="h-5 w-5" aria-hidden="true" />
            <span>Change Style</span>
          </button>
        </div>

        {showMusicPicker && (
          <div className="mt-5">
            <MusicPickerPanel
              currentMusic={timeline.music}
              onSelectMusic={(music) =>
                onDispatch({ type: "CHANGE_MUSIC", music })
              }
            />
          </div>
        )}

        {showStylePicker && (
          <div className="mt-5 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4">
            <p className="mb-3 text-base font-semibold text-[#302536]">
              Switch style without losing your photos:
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {templates.map((tpl) => {
                const active = tpl.id === timeline.templateId;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onSwitchTemplate(tpl);
                      setShowStylePicker(false);
                    }}
                    className={`min-h-[48px] rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? "border-[#692D50] bg-[#692D50] text-white"
                        : "border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
                    }`}
                  >
                    <p className="text-sm font-semibold">{tpl.name}</p>
                    <p
                      className={`text-xs ${
                        active ? "text-white/85" : "text-[#5B4B63]"
                      }`}
                    >
                      {tpl.mood} · {tpl.aspect_ratio}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Change Occasion (Preserves photos, animations & manual text) */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quick-edit-occasion"
              className="block text-base font-semibold text-[#302536]"
            >
              Change Occasion
            </label>
            <select
              id="quick-edit-occasion"
              value={timeline.occasion}
              onChange={(e) =>
                onDispatch({
                  type: "SET_OCCASION",
                  occasionId: e.target.value,
                  preserveManualTitle: hasManualTitle,
                })
              }
              className="mt-2 min-h-[48px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-base text-[#302536]"
            >
              {OCCASION_PRESETS.map((occ) => (
                <option key={occ.id} value={occ.id}>
                  {occ.name}
                </option>
              ))}
            </select>
            {hasManualTitle && (
              <button
                type="button"
                onClick={() => {
                  setHasManualTitle(false);
                  onDispatch({
                    type: "SET_OCCASION",
                    occasionId: timeline.occasion,
                    replaceText: true,
                  });
                }}
                className="mt-1.5 text-xs font-semibold text-[#692D50] underline underline-offset-4"
              >
                Use occasion&apos;s suggested title instead
              </button>
            )}
          </div>

          <div>
            <label
              htmlFor="quick-edit-message"
              className="block text-base font-semibold text-[#302536]"
            >
              Edit Message (Opening Title)
            </label>
            <input
              id="quick-edit-message"
              type="text"
              value={timeline.videoTitle}
              onChange={(e) => {
                setHasManualTitle(true);
                onDispatch({
                  type: "UPDATE_TEXT",
                  sceneId: timeline.scenes[0]?.id,
                  text: e.target.value,
                });
              }}
              placeholder="Happy Birthday, Mom!"
              className="mt-2 min-h-[48px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-base text-[#302536]"
            />
          </div>
        </div>

        {/* Change Video Length */}
        <div className="mt-6">
          <p className="text-base font-semibold text-[#302536]">
            Change Video Length{" "}
            <span className="font-normal text-[#5B4B63]">
              (Current: {Math.round(timeline.totalDurationSec)}s)
            </span>
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
            {DURATION_PRESETS.map((sec) => {
              const isNear = Math.abs(timeline.totalDurationSec - sec) < 2;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "SET_VIDEO_DURATION",
                      targetDurationSec: sec,
                    })
                  }
                  className={`min-h-[48px] rounded-xl border px-4 text-base font-semibold transition-colors ${
                    isNear
                      ? "border-[#692D50] bg-[#692D50] text-white"
                      : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]"
                  }`}
                >
                  {sec} seconds
                </button>
              );
            })}
          </div>
        </div>

        {/* Photo Filter & Intensity */}
        <div className="mt-6 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base font-semibold text-[#302536]">
              Photo Filter
            </p>
            <button
              type="button"
              onClick={() =>
                onDispatch({
                  type: "SET_FILTER",
                  filterPreset: "natural",
                  intensity: 1,
                })
              }
              className="text-sm font-semibold text-[#692D50] underline underline-offset-4"
            >
              Remove Filter
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FILTER_PRESET_OPTIONS.map((f) => {
              const active = (timeline.filterPreset ?? "natural") === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "SET_FILTER",
                      filterPreset: f.id as FilterPreset,
                    })
                  }
                  className={`min-h-[44px] rounded-xl border px-3 text-sm font-medium transition-colors ${
                    active
                      ? "border-[#692D50] bg-[#692D50] text-white"
                      : "border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <label
              htmlFor="filter-intensity-slider"
              className="flex justify-between text-sm font-medium text-[#302536]"
            >
              <span>Filter Intensity</span>
              <span>
                {Math.round((timeline.filterIntensity ?? 1) * 100)}%
              </span>
            </label>
            <input
              id="filter-intensity-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={timeline.filterIntensity ?? 1}
              onChange={(e) =>
                onDispatch({
                  type: "SET_FILTER",
                  filterPreset: timeline.filterPreset ?? "retro-flash",
                  intensity: parseFloat(e.target.value),
                })
              }
              className="mt-1 h-2.5 w-full cursor-pointer accent-[#692D50]"
            />
          </div>
        </div>

        {/* Adaptation Mode */}
        <div className="mt-6">
          <p className="text-base font-semibold text-[#302536]">
            How should Apne Pal fit your {mediaItems.length} photos?
          </p>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  id: "smart_adjust" as AdaptationMode,
                  title: "Smart Adjust (Recommended)",
                  desc: "Balances photo time & pacing automatically.",
                },
                {
                  id: "keep_duration" as AdaptationMode,
                  title: "Keep Original Duration",
                  desc: "Fits all photos into the current length.",
                },
                {
                  id: "adjust_duration" as AdaptationMode,
                  title: "Shorten or Extend Video",
                  desc: "Adjusts video length to match photo count.",
                },
              ] as const
            ).map((opt) => {
              const active = timeline.adaptationMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADAPT_PHOTO_COUNT",
                      template: activeTemplate,
                      mediaItems,
                      mode: opt.id,
                    })
                  }
                  className={`min-h-[48px] rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? "border-[#692D50] bg-[#EBC6D4]/30"
                      : "border-[#E6DDD0] bg-[#FAF6EF] hover:border-[#692D50]/50"
                  }`}
                >
                  <p className="text-sm font-semibold text-[#302536]">
                    {opt.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5B4B63]">{opt.desc}</p>
                </button>
              );
            })}
          </div>
          {timeline.adaptationNotice && (
            <p className="mt-3 rounded-xl bg-[#CBD8EE]/40 p-3 text-sm text-[#302536]">
              {timeline.adaptationNotice}
            </p>
          )}
        </div>

        {/* Speed & Independent Opening Speed */}
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="text-base font-semibold text-[#302536]">
              Make It Faster or Slower
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {SPEED_PRESETS.map((sp) => {
                const active = timeline.globalSpeed === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() =>
                      onDispatch({ type: "SET_GLOBAL_SPEED", preset: sp.id })
                    }
                    className={`min-h-[48px] rounded-xl border px-3 text-sm font-semibold ${
                      active
                        ? "border-[#692D50] bg-[#692D50] text-white"
                        : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]"
                    }`}
                  >
                    {sp.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="intro-speed-slider"
              className="flex justify-between text-base font-semibold text-[#302536]"
            >
              <span>Opening Animation Speed</span>
              <span className="text-[#692D50]">
                {timeline.introSpeedMultiplier.toFixed(1)}×
              </span>
            </label>
            <input
              id="intro-speed-slider"
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={timeline.introSpeedMultiplier}
              onChange={(e) =>
                onDispatch({
                  type: "SET_INTRO_SPEED",
                  multiplier: parseFloat(e.target.value),
                })
              }
              className="mt-3 h-2.5 w-full cursor-pointer accent-[#692D50]"
            />
          </div>
        </div>

        {/* Optional Photo Framing (hidden until user selects a photo) */}
        {mediaItems.length > 0 && (
          <div className="mt-6 border-t border-[#E6DDD0] pt-5">
            <p className="text-sm font-semibold text-[#302536]">
              Tap a photo to adjust its framing (optional)
            </p>
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
              {mediaItems.map((item) => {
                const isSel = selectedPhotoId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setSelectedPhotoId(isSel ? null : item.id)
                    }
                    aria-pressed={isSel}
                    aria-label={`Adjust framing for ${item.name}`}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                      isSel
                        ? "border-[#692D50] ring-2 ring-[#692D50]/30"
                        : "border-[#E6DDD0] opacity-85 hover:opacity-100"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaLookup[item.id] ?? item.previewUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>

            {selectedPhotoId && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-3">
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaY: 0.08,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Move Up
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaY: -0.08,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Move Down
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaX: 0.08,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Left
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaX: -0.08,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Right
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaScale: 0.1,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Zoom +
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      deltaScale: -0.1,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Zoom -
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      mode: "contain",
                    })
                  }
                  className="min-h-[40px] rounded-xl bg-[#692D50] px-3 text-xs font-semibold text-white hover:bg-[#53223F]"
                >
                  Show Full Photo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "ADJUST_PHOTO_FIT",
                      mediaId: selectedPhotoId,
                      mode: "auto",
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-[#E6DDD0] bg-white px-3 text-xs font-semibold text-[#692D50] hover:border-[#692D50]"
                >
                  Reset to Auto
                </button>
              </div>
            )}
          </div>
        )}

        {/* Video Size */}
        <div className="mt-6">
          <p className="text-base font-semibold text-[#302536]">
            Change Video Size
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {SIZES.map((sz) => {
              const active = timeline.aspectRatio === sz.id;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() =>
                    onDispatch({
                      type: "SET_ASPECT_RATIO",
                      aspectRatio: sz.id,
                    })
                  }
                  className={`min-h-[44px] rounded-xl border px-4 text-left text-sm font-medium ${
                    active
                      ? "border-[#692D50] bg-[#692D50] text-white"
                      : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]"
                  }`}
                >
                  {sz.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
