"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ImagePlus,
  LayoutTemplate,
  Lock,
  Music,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unlock,
} from "lucide-react";
import { MusicPickerPanel } from "@/features/music/MusicPickerPanel";
import { FILTER_PRESET_OPTIONS } from "@/features/video-engine/filters";
import { OCCASION_PRESETS } from "@/features/templates/occasions";
import type { LocalMediaItem, Template } from "@/types/template";
import type {
  AdaptationMode,
  AspectRatio,
  FilterPreset,
  MoodOption,
  PhotoAnimationType,
  SpeedPreset,
  TransitionType,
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

const MOODS: { id: MoodOption; label: string }[] = [
  { id: "emotional", label: "Emotional" },
  { id: "cinematic", label: "Cinematic" },
  { id: "energetic", label: "Energetic" },
  { id: "elegant", label: "Elegant" },
  { id: "nostalgic", label: "Nostalgic" },
  { id: "fun", label: "Fun" },
];

const SIZES: { id: AspectRatio; label: string }[] = [
  { id: "9:16", label: "9:16 Vertical (Reels)" },
  { id: "1:1", label: "1:1 Square" },
  { id: "16:9", label: "16:9 Landscape (TV)" },
];

const PHOTO_ANIMATIONS: { id: PhotoAnimationType; label: string }[] = [
  { id: "ken-burns", label: "Ken Burns" },
  { id: "slow-zoom-in", label: "Slow Zoom In" },
  { id: "slow-zoom-out", label: "Slow Zoom Out" },
  { id: "pan-left", label: "Pan Left" },
  { id: "pan-right", label: "Pan Right" },
  { id: "pan-up", label: "Pan Up" },
  { id: "pan-down", label: "Pan Down" },
  { id: "gentle-rotate", label: "Gentle Rotate" },
  { id: "pop-in", label: "Pop In" },
  { id: "slide-in", label: "Slide In" },
];

const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: "cross-dissolve", label: "Cross Dissolve" },
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "zoom", label: "Zoom" },
  { id: "wipe", label: "Wipe" },
  { id: "film-cut", label: "Film Cut" },
  { id: "hard-cut", label: "Hard Cut" },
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
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [hasManualTitle, setHasManualTitle] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    timeline.scenes[0]?.id ?? ""
  );

  const selectedScene =
    timeline.scenes.find((s) => s.id === selectedSceneId) ??
    timeline.scenes[0] ??
    null;
  const selectedSceneIndex = timeline.scenes.findIndex(
    (s) => s.id === selectedScene?.id
  );

  return (
    <div className="space-y-6">
      {/* Top Quick Actions Bar: Undo, Redo, Change Photos, Change Style, Change Music */}
      <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD0] pb-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
              Quick Edit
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

        {/* Mood & Video Size */}
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="text-base font-semibold text-[#302536]">Mood</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {MOODS.map((m) => {
                const active = timeline.mood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onDispatch({ type: "CHANGE_MOOD", mood: m.id })}
                    className={`min-h-[44px] rounded-xl border px-2 text-sm font-medium ${
                      active
                        ? "border-[#692D50] bg-[#692D50] text-white"
                        : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-base font-semibold text-[#302536]">
              Change Video Size
            </p>
            <div className="mt-2 flex flex-col gap-2">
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

      {/* Collapsible More Editing Options (Individual Scene Strip) */}
      <div className="rounded-3xl border border-[#E6DDD0] bg-white p-5 shadow-xs sm:p-6">
        <button
          type="button"
          onClick={() => setShowMoreOptions((v) => !v)}
          aria-expanded={showMoreOptions}
          className="flex min-h-[48px] w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-3">
            <SlidersHorizontal
              className="h-5 w-5 text-[#692D50]"
              aria-hidden="true"
            />
            <div>
              <span className="font-editorial text-xl font-semibold text-[#302536]">
                More Editing Options
              </span>
              <p className="text-sm text-[#5B4B63]">
                Adjust individual scenes, timing, transitions, and locks.
              </p>
            </div>
          </div>
          {showMoreOptions ? (
            <ChevronUp className="h-5 w-5 text-[#302536]" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[#302536]" />
          )}
        </button>

        {showMoreOptions && (
          <div className="mt-6 space-y-6 border-t border-[#E6DDD0] pt-6">
            {/* Simple Thumbnail-Based Scene Strip */}
            <div>
              <p className="mb-3 text-sm font-semibold text-[#302536]">
                Tap a scene below to edit it ({timeline.scenes.length} scenes):
              </p>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {timeline.scenes.map((scene, idx) => {
                  const thumb = scene.mediaIds[0]
                    ? mediaLookup[scene.mediaIds[0]]
                    : null;
                  const active = scene.id === selectedScene?.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => setSelectedSceneId(scene.id)}
                      className={`flex w-28 shrink-0 flex-col overflow-hidden rounded-2xl border-2 text-left transition-all ${
                        active
                          ? "border-[#692D50] shadow-sm"
                          : "border-[#E6DDD0] hover:border-[#692D50]/50"
                      }`}
                    >
                      <div className="relative h-20 w-full bg-[#FAF6EF]">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumb}
                            alt={`Scene ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center px-2 text-center text-xs font-medium text-[#692D50]">
                            Title Card
                          </div>
                        )}
                        {scene.locked && (
                          <span className="absolute top-1.5 right-1.5 rounded-full bg-[#302536]/80 p-1 text-white">
                            <Lock className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <div className="bg-white p-2">
                        <p className="truncate text-xs font-semibold text-[#302536]">
                          {idx + 1}. {scene.role}
                        </p>
                        <p className="text-[11px] text-[#5B4B63]">
                          {scene.durationSec.toFixed(1)}s
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Scene Controls */}
            {selectedScene && (
              <div className="rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-editorial text-lg font-semibold text-[#302536]">
                    Editing Scene #{selectedSceneIndex + 1} ({selectedScene.role})
                  </h3>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onDispatch({
                          type: "LOCK_SCENE",
                          sceneId: selectedScene.id,
                          locked: !selectedScene.locked,
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm font-medium text-[#302536]"
                    >
                      {selectedScene.locked ? (
                        <>
                          <Lock className="h-4 w-4 text-[#692D50]" />
                          <span>Locked</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-4 w-4" />
                          <span>Lock Scene</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={selectedSceneIndex <= 0}
                      onClick={() =>
                        onDispatch({
                          type: "REORDER_SCENES",
                          fromIndex: selectedSceneIndex,
                          toIndex: selectedSceneIndex - 1,
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm font-medium text-[#302536] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>Earlier</span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        selectedSceneIndex < 0 ||
                        selectedSceneIndex >= timeline.scenes.length - 1
                      }
                      onClick={() =>
                        onDispatch({
                          type: "REORDER_SCENES",
                          fromIndex: selectedSceneIndex,
                          toIndex: selectedSceneIndex + 1,
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm font-medium text-[#302536] disabled:opacity-40"
                    >
                      <span>Later</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      disabled={timeline.scenes.length <= 1}
                      onClick={() =>
                        onDispatch({
                          type: "REMOVE_SCENE",
                          sceneId: selectedScene.id,
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm font-medium text-[#692D50] disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="scene-duration-input"
                      className="block text-sm font-semibold text-[#302536]"
                    >
                      Scene Duration ({selectedScene.durationSec.toFixed(1)}s)
                    </label>
                    <input
                      id="scene-duration-input"
                      type="range"
                      min={1.0}
                      max={8.0}
                      step={0.2}
                      value={selectedScene.durationSec}
                      onChange={(e) =>
                        onDispatch({
                          type: "SET_SCENE_DURATION",
                          sceneId: selectedScene.id,
                          durationSec: parseFloat(e.target.value),
                        })
                      }
                      className="mt-2 h-2.5 w-full cursor-pointer accent-[#692D50]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="scene-speed-input"
                      className="block text-sm font-semibold text-[#302536]"
                    >
                      Animation Speed ({selectedScene.animationSpeed.toFixed(1)}×)
                    </label>
                    <input
                      id="scene-speed-input"
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={selectedScene.animationSpeed}
                      onChange={(e) =>
                        onDispatch({
                          type: "CHANGE_SCENE_ANIMATION",
                          sceneId: selectedScene.id,
                          animation: selectedScene.animation,
                          animationSpeed: parseFloat(e.target.value),
                        })
                      }
                      className="mt-2 h-2.5 w-full cursor-pointer accent-[#692D50]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="scene-anim-select"
                      className="block text-sm font-semibold text-[#302536]"
                    >
                      Photo Animation
                    </label>
                    <select
                      id="scene-anim-select"
                      value={selectedScene.animation}
                      onChange={(e) =>
                        onDispatch({
                          type: "CHANGE_SCENE_ANIMATION",
                          sceneId: selectedScene.id,
                          animation: e.target.value as PhotoAnimationType,
                        })
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm text-[#302536]"
                    >
                      {PHOTO_ANIMATIONS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="scene-trans-select"
                      className="block text-sm font-semibold text-[#302536]"
                    >
                      Transition
                    </label>
                    <select
                      id="scene-trans-select"
                      value={selectedScene.transition}
                      onChange={(e) =>
                        onDispatch({
                          type: "CHANGE_TRANSITION",
                          sceneId: selectedScene.id,
                          transition: e.target.value as TransitionType,
                        })
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm text-[#302536]"
                    >
                      {TRANSITIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="scene-text-input"
                      className="block text-sm font-semibold text-[#302536]"
                    >
                      Scene Text Overlay
                    </label>
                    <input
                      id="scene-text-input"
                      type="text"
                      value={selectedScene.textOverlay}
                      onChange={(e) =>
                        onDispatch({
                          type: "UPDATE_TEXT",
                          sceneId: selectedScene.id,
                          text: e.target.value,
                        })
                      }
                      placeholder="Optional caption..."
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm text-[#302536]"
                    />
                  </div>

                  {mediaItems.length > 0 && (
                    <div>
                      <label
                        htmlFor="scene-media-select"
                        className="block text-sm font-semibold text-[#302536]"
                      >
                        Photo Used in Scene
                      </label>
                      <select
                        id="scene-media-select"
                        value={selectedScene.mediaIds[0] ?? ""}
                        onChange={(e) =>
                          onDispatch({
                            type: "REPLACE_MEDIA",
                            sceneId: selectedScene.id,
                            mediaId: e.target.value,
                          })
                        }
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm text-[#302536]"
                      >
                        {mediaItems.map((m, idx) => (
                          <option key={m.id} value={m.id}>
                            Photo #{idx + 1}: {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
