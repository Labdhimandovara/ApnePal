"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Heart,
  Music,
  Pause,
  Play,
  Search,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BUNDLED_MUSIC_TRACKS } from "@/features/music/tracks";
import { selectIntelligentMusic } from "@/features/music/musicDirector";
import type { MusicTrackOption, TimelineMusic } from "@/types/timeline";

export const MUSIC_CATEGORIES = [
  "For You",
  "Romantic",
  "Emotional",
  "Happy",
  "Cinematic",
  "Travel",
  "Nostalgic",
  "Indian Instrumental",
  "Piano",
  "Acoustic",
  "Energetic",
  "Dreamy",
] as const;

const FAVORITES_KEY = "apne_pal_favorite_music_ids";
const RECENT_KEY = "apne_pal_recent_music_ids";

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function fallbackWaveform(seedText: string, bars = 44): number[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i++) {
    seed = (seed * 31 + seedText.charCodeAt(i)) % 100000;
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    seed = (seed * 16807) % 2147483647;
    const norm = (seed % 100) / 100;
    const envelope = Math.sin(((i + 1) / (bars + 1)) * Math.PI) * 0.45 + 0.55;
    out.push(Math.max(0.18, Math.min(1, (0.3 + norm * 0.7) * envelope)));
  }
  return out;
}

interface MusicPickerPanelProps {
  currentMusic: TimelineMusic;
  onSelectMusic: (music: Partial<TimelineMusic>) => void;
  videoDurationSec?: number;
  templateId?: string;
  onClose?: () => void;
  asSheet?: boolean;
}

export function MusicPickerPanel({
  currentMusic,
  onSelectMusic,
  videoDurationSec = 15,
  templateId,
  onClose,
  asSheet = false,
}: MusicPickerPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("For You");
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewingSelection, setPreviewingSelection] = useState(false);
  const [customAudioError, setCustomAudioError] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [trackDurationSec, setTrackDurationSec] = useState<number>(60);
  const [waveformBars, setWaveformBars] = useState<number[]>(() =>
    fallbackWaveform("default")
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const customUrlRef = useRef<string | null>(null);
  const selectionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const favRaw = localStorage.getItem(FAVORITES_KEY);
      if (favRaw) setFavoriteIds(JSON.parse(favRaw));
      const recRaw = localStorage.getItem(RECENT_KEY);
      if (recRaw) setRecentIds(JSON.parse(recRaw));
    } catch {
      // ignore storage errors
    }
    return () => {
      audioRef.current?.pause();
      if (selectionTimerRef.current) window.clearTimeout(selectionTimerRef.current);
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
    };
  }, []);

  // Compute real waveform for currently selected track lazily
  useEffect(() => {
    const url = currentMusic.sourceUrl;
    if (!url) return;

    const bundledMatch = BUNDLED_MUSIC_TRACKS.find((t) => t.fileUrl === url || t.id === currentMusic.trackId);
    if (bundledMatch) {
      setTrackDurationSec(bundledMatch.durationSec);
    }

    let cancelled = false;
    setWaveformBars(fallbackWaveform(currentMusic.trackTitle || url));

    if (typeof window === "undefined" || typeof AudioContext === "undefined") {
      return;
    }

    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok || cancelled) return;
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const ctx = new AudioContext();
        try {
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          if (cancelled) return;
          setTrackDurationSec(Math.max(5, Math.round(decoded.duration)));
          const data = decoded.getChannelData(0);
          const bars = 44;
          const step = Math.max(1, Math.floor(data.length / bars));
          const amps: number[] = [];
          let peak = 0.001;
          for (let i = 0; i < bars; i++) {
            let sum = 0;
            const start = i * step;
            const end = Math.min(data.length, start + step);
            for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 120))) {
              sum += Math.abs(data[j]);
            }
            const avg = sum / Math.max(1, Math.min(120, end - start));
            if (avg > peak) peak = avg;
            amps.push(avg);
          }
          if (!cancelled) {
            setWaveformBars(amps.map((a) => Math.max(0.14, Math.min(1, a / peak))));
          }
        } finally {
          ctx.close().catch(() => {});
        }
      } catch {
        // Keep deterministic fallback waveform
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentMusic.sourceUrl, currentMusic.trackId, currentMusic.trackTitle]);

  const recommendedTrack = useMemo(() => {
    return selectIntelligentMusic({ styleId: templateId });
  }, [templateId]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BUNDLED_MUSIC_TRACKS.filter((t) => {
      const matchesQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.artist ?? "").toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q) ||
        (t.category ?? "").toLowerCase().includes(q) ||
        (t.categories ?? []).some((c) => c.toLowerCase().includes(q));
      if (!matchesQuery) return false;
      if (activeCategory === "For You") return true;
      const cats = [t.category, ...(t.categories ?? []), t.mood].map((c) =>
        (c ?? "").toLowerCase()
      );
      return cats.includes(activeCategory.toLowerCase());
    });
  }, [searchQuery, activeCategory]);

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next.slice(0, 30)));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const recordRecent = (id: string) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const togglePreview = (id: string, url: string, startSec = 0) => {
    const el = audioRef.current;
    if (!el) return;
    if (selectionTimerRef.current) {
      window.clearTimeout(selectionTimerRef.current);
      selectionTimerRef.current = null;
    }
    setPreviewingSelection(false);

    if (previewingId === id) {
      el.pause();
      setPreviewingId(null);
      return;
    }

    el.src = url;
    el.volume = Math.max(0.1, currentMusic.volume);
    el.currentTime = startSec;
    el.play().catch(() => {});
    setPreviewingId(id);
  };

  const handlePreviewSelection = () => {
    const el = audioRef.current;
    if (!el || !currentMusic.sourceUrl) return;
    if (selectionTimerRef.current) {
      window.clearTimeout(selectionTimerRef.current);
      selectionTimerRef.current = null;
    }

    if (previewingSelection) {
      el.pause();
      setPreviewingSelection(false);
      setPreviewingId(null);
      return;
    }

    const startOffset = Math.max(0, currentMusic.startOffsetSec ?? 0);
    el.src = currentMusic.sourceUrl;
    el.volume = Math.max(0.1, currentMusic.volume);
    el.currentTime = startOffset;
    el.play().catch(() => {});
    setPreviewingId(currentMusic.trackId ?? "custom");
    setPreviewingSelection(true);

    selectionTimerRef.current = window.setTimeout(() => {
      el.pause();
      setPreviewingSelection(false);
      setPreviewingId(null);
    }, Math.min(videoDurationSec, 30) * 1000);
  };

  const handleChooseTrack = (track: MusicTrackOption) => {
    audioRef.current?.pause();
    setPreviewingId(null);
    setPreviewingSelection(false);
    recordRecent(track.id);
    const maxStart = Math.max(0, track.durationSec - Math.min(videoDurationSec, track.durationSec));
    const bestStart = Math.min(track.defaultStartSec ?? 0, maxStart);
    onSelectMusic({
      trackId: track.id,
      trackTitle: track.title,
      sourceUrl: track.fileUrl,
      isCustomUpload: false,
      startOffsetSec: bestStart,
      fadeInSec: currentMusic.fadeInSec ?? 0.6,
      beatMarkersSec: track.beatMarkersSec,
    });
  };

  const handleCustomAudio = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const validExt = /\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name);
    if (!file.type.startsWith("audio/") && !validExt) {
      setCustomAudioError("Please choose an MP3, WAV, M4A, AAC, or OGG audio file.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setCustomAudioError("Audio file must be under 25 MB.");
      return;
    }

    setCustomAudioError(null);
    if (customUrlRef.current) {
      URL.revokeObjectURL(customUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    customUrlRef.current = url;

    onSelectMusic({
      trackId: `custom-${Date.now()}`,
      trackTitle: file.name.replace(/\.[^.]+$/, ""),
      sourceUrl: url,
      isCustomUpload: true,
      startOffsetSec: 0,
      fadeInSec: 0.6,
      beatMarkersSec: [],
    });
  };

  const maxStartSec = Math.max(0, Math.floor(trackDurationSec - Math.min(videoDurationSec, trackDurationSec)));
  const currentStartSec = Math.min(Math.max(0, currentMusic.startOffsetSec ?? 0), maxStartSec);
  const currentEndSec = Math.min(trackDurationSec, currentStartSec + videoDurationSec);
  const windowStartRatio = trackDurationSec > 0 ? currentStartSec / trackDurationSec : 0;
  const windowEndRatio = trackDurationSec > 0 ? currentEndSec / trackDurationSec : 1;

  const panelBody = (
    <div className="space-y-4 rounded-3xl border border-[#B9A5D2]/50 bg-[#FAF6EF] p-4 sm:p-5">
      <audio
        ref={audioRef}
        onEnded={() => {
          setPreviewingId(null);
          setPreviewingSelection(false);
        }}
        className="hidden"
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#392C49] sm:text-base">
            {currentMusic.sourceUrl
              ? `Selected: ${currentMusic.trackTitle}`
              : "No Music (Original Audio / Silent)"}
          </p>
          <p className="text-xs text-[#5B4B63]">
            Free CC0 &amp; Creative Commons music · Ready for MP4 export &amp; sharing
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {currentMusic.sourceUrl && (
            <button
              type="button"
              onClick={() => {
                audioRef.current?.pause();
                setPreviewingId(null);
                setPreviewingSelection(false);
                onSelectMusic({
                  trackId: null,
                  trackTitle: "No Music",
                  sourceUrl: null,
                  isCustomUpload: false,
                  startOffsetSec: 0,
                  beatMarkersSec: [],
                });
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#B9A5D2]/60 bg-white px-3 text-xs font-semibold text-[#392C49] hover:border-[#70518F]"
            >
              <VolumeX className="h-3.5 w-3.5 text-[#70518F]" aria-hidden="true" />
              <span>No Music</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close music library"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#B9A5D2]/60 bg-white text-[#392C49] hover:border-[#70518F]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Selected Track Waveform Trimmer (Instagram-style portion selector) */}
      {currentMusic.sourceUrl && (
        <div className="rounded-2xl border border-[#B9A5D2]/60 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#70518F]">
                Select Song Portion ({Math.round(videoDurationSec)}s clip)
              </p>
              <p className="text-xs text-[#5B4B63]">
                {formatClock(currentStartSec)} – {formatClock(currentEndSec)} of{" "}
                {formatClock(trackDurationSec)}
              </p>
            </div>
            <button
              type="button"
              onClick={handlePreviewSelection}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#E8DFF3] px-3 text-xs font-semibold text-[#392C49] hover:bg-[#70518F] hover:text-white"
            >
              {previewingSelection ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Preview Clip</span>
                </>
              )}
            </button>
          </div>

          {/* Interactive Waveform Bars */}
          <div
            className="mt-3 flex h-12 items-center gap-0.5 rounded-xl bg-[#FAF6EF] px-2 py-1.5"
            aria-label="Audio waveform"
          >
            {waveformBars.map((amp, idx) => {
              const barRatio = idx / waveformBars.length;
              const inWindow = barRatio >= windowStartRatio && barRatio <= windowEndRatio;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Jump to ${formatClock(barRatio * trackDurationSec)}`}
                  onClick={() => {
                    const target = Math.min(maxStartSec, Math.floor(barRatio * trackDurationSec));
                    onSelectMusic({ startOffsetSec: target });
                  }}
                  style={{ height: `${Math.round(amp * 100)}%` }}
                  className={`flex-1 rounded-full transition-colors ${
                    inWindow ? "bg-[#70518F]" : "bg-[#B9A5D2]/45 hover:bg-[#B9A5D2]"
                  }`}
                />
              );
            })}
          </div>

          {maxStartSec > 0 && (
            <div className="mt-2.5">
              <label htmlFor="music-trim-slider" className="sr-only">
                Song start timestamp
              </label>
              <input
                id="music-trim-slider"
                type="range"
                min={0}
                max={maxStartSec}
                step={1}
                value={currentStartSec}
                onChange={(e) =>
                  onSelectMusic({ startOffsetSec: Number(e.target.value) })
                }
                className="h-2 w-full cursor-pointer accent-[#70518F]"
              />
            </div>
          )}
        </div>
      )}

      {/* Volume & Original Video Audio Mixing */}
      <div className="grid gap-3 rounded-2xl border border-[#B9A5D2]/40 bg-white p-3.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="music-volume-slider"
            className="flex justify-between text-xs font-semibold text-[#392C49]"
          >
            <span>Music Volume</span>
            <span>{Math.round(currentMusic.volume * 100)}%</span>
          </label>
          <input
            id="music-volume-slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={currentMusic.volume}
            onChange={(e) =>
              onSelectMusic({ volume: parseFloat(e.target.value) })
            }
            className="mt-1.5 h-2 w-full cursor-pointer accent-[#70518F]"
          />
        </div>

        <div className="flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#392C49]">
            <span>Original Clip Sound</span>
            <button
              type="button"
              onClick={() =>
                onSelectMusic({
                  muteOriginalAudio: !currentMusic.muteOriginalAudio,
                  originalAudioPreserved: Boolean(currentMusic.muteOriginalAudio),
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-[#E8DFF3]/70 px-2 py-0.5 text-[11px] font-semibold text-[#392C49]"
            >
              {currentMusic.muteOriginalAudio ? (
                <>
                  <VolumeX className="h-3 w-3 text-[#70518F]" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3 w-3 text-[#70518F]" />
                  <span>{Math.round((currentMusic.originalAudioVolume ?? 0.7) * 100)}%</span>
                </>
              )}
            </button>
          </div>
          <input
            aria-label="Original video audio volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            disabled={Boolean(currentMusic.muteOriginalAudio)}
            value={currentMusic.muteOriginalAudio ? 0 : currentMusic.originalAudioVolume ?? 0.7}
            onChange={(e) =>
              onSelectMusic({
                originalAudioVolume: parseFloat(e.target.value),
                muteOriginalAudio: parseFloat(e.target.value) === 0,
                originalAudioPreserved: parseFloat(e.target.value) > 0,
              })
            }
            className="h-2 w-full cursor-pointer accent-[#70518F] disabled:opacity-40"
          />
        </div>
      </div>

      {/* Search & Categories */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#70518F]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search songs, piano, acoustic, Indian flute..."
            aria-label="Search music tracks"
            className="min-h-[42px] w-full rounded-xl border border-[#B9A5D2]/60 bg-white pr-3 pl-9 text-sm text-[#392C49] placeholder:text-[#5B4B63]/70"
          />
        </div>

        <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-1">
          {MUSIC_CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[32px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#392C49] text-white"
                    : "bg-[#E8DFF3]/70 text-[#392C49] hover:bg-[#E8DFF3]"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Recommended Track Highlight */}
      {activeCategory === "For You" && !searchQuery && recommendedTrack && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#70518F]/40 bg-[#E8DFF3]/35 p-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#70518F]">
              <Sparkles className="h-3 w-3" />
              <span>Recommended for this style</span>
            </p>
            <p className="truncate text-sm font-semibold text-[#392C49]">
              {recommendedTrack.title}
            </p>
            <p className="truncate text-xs text-[#5B4B63]">
              {recommendedTrack.artist ?? "Curated Instrumental"} ·{" "}
              {formatClock(recommendedTrack.durationSec)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                togglePreview(
                  recommendedTrack.id,
                  recommendedTrack.fileUrl,
                  recommendedTrack.defaultStartSec ?? 0
                )
              }
              aria-label={`Preview ${recommendedTrack.title}`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#B9A5D2]/60 bg-white text-[#392C49]"
            >
              {previewingId === recommendedTrack.id ? (
                <Pause className="h-4 w-4 text-[#70518F]" />
              ) : (
                <Play className="h-4 w-4 text-[#70518F]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleChooseTrack(recommendedTrack)}
              className="min-h-[40px] rounded-xl bg-[#70518F] px-3.5 text-xs font-semibold text-white hover:bg-[#392C49]"
            >
              {currentMusic.trackId === recommendedTrack.id ? "Selected" : "Select"}
            </button>
          </div>
        </div>
      )}

      {/* Track List */}
      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {filteredTracks.map((track) => {
          const isSelected = currentMusic.trackId === track.id;
          const isPreviewing = previewingId === track.id;
          const isFav = favoriteIds.includes(track.id);
          const isRecent = recentIds.includes(track.id);
          return (
            <div
              key={track.id}
              className={`flex items-center justify-between gap-2 rounded-2xl border bg-white p-2.5 sm:p-3 ${
                isSelected ? "border-[#70518F] ring-1 ring-[#70518F]/30" : "border-[#E8DFF3]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    togglePreview(track.id, track.fileUrl, track.defaultStartSec ?? 0)
                  }
                  aria-label={`${isPreviewing ? "Stop" : "Preview"} ${track.title}`}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8DFF3]/70 text-[#392C49] hover:bg-[#70518F] hover:text-white"
                >
                  {isPreviewing ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#392C49]">
                    {track.title}
                  </p>
                  <p className="truncate text-xs text-[#5B4B63]">
                    {track.artist ?? track.mood} · {formatClock(track.durationSec)}
                    {isRecent ? " · Recent" : ""}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleFavorite(track.id)}
                  aria-label={isFav ? `Unfavorite ${track.title}` : `Favorite ${track.title}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#70518F] hover:bg-[#E8DFF3]/50"
                >
                  <Heart
                    className={`h-4 w-4 ${isFav ? "fill-[#70518F]" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleChooseTrack(track)}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "bg-[#70518F] text-white"
                      : "border border-[#B9A5D2]/70 bg-white text-[#392C49] hover:bg-[#70518F] hover:text-white"
                  }`}
                >
                  {isSelected ? "Selected" : "Use"}
                </button>
              </div>
            </div>
          );
        })}
        {filteredTracks.length === 0 && (
          <p className="py-4 text-center text-xs text-[#5B4B63]">
            No tracks match your search. Try clearing the filter or uploading your own audio.
          </p>
        )}
      </div>

      {/* Local Custom Audio Upload */}
      <div className="border-t border-[#E8DFF3] pt-3">
        <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#70518F]/40 bg-white px-4 py-2 text-xs font-semibold text-[#392C49] hover:bg-[#E8DFF3]/40 sm:w-auto">
          <Upload className="h-4 w-4 text-[#70518F]" aria-hidden="true" />
          <span>Upload Your Own Audio (MP3, WAV, M4A, AAC)</span>
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
            className="sr-only"
            onChange={(e) => handleCustomAudio(e.target.files)}
          />
        </label>
        <p className="mt-1.5 text-[11px] text-[#5B4B63]">
          Processed locally on your device. Please use music you have permission to include in your video.
        </p>
        {customAudioError && (
          <p className="mt-1 text-xs font-medium text-[#70518F]">{customAudioError}</p>
        )}
      </div>
    </div>
  );

  if (!asSheet) return panelBody;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#392C49]/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose music"
      onClick={onClose}
    >
      <div
        className="pb-safe max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-[#FAF6EF] sm:max-w-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {panelBody}
      </div>
    </div>
  );
}
