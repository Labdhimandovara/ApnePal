"use client";

import { useEffect, useRef, useState } from "react";
import { Music, Pause, Play, Trash2, Upload } from "lucide-react";
import { BUNDLED_MUSIC_TRACKS } from "@/features/music/tracks";
import type { TimelineMusic } from "@/types/timeline";

interface MusicPickerPanelProps {
  currentMusic: TimelineMusic;
  onSelectMusic: (music: Partial<TimelineMusic>) => void;
}

export function MusicPickerPanel({
  currentMusic,
  onSelectMusic,
}: MusicPickerPanelProps) {
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [customAudioError, setCustomAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const customUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (customUrlRef.current) {
        URL.revokeObjectURL(customUrlRef.current);
      }
    };
  }, []);

  const togglePreview = (id: string, url: string) => {
    const el = audioRef.current;
    if (!el) return;

    if (previewingId === id) {
      el.pause();
      setPreviewingId(null);
      return;
    }

    el.src = url;
    el.volume = currentMusic.volume;
    el.play().catch(() => {});
    setPreviewingId(id);
  };

  const handleCustomAudio = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith("audio/")) {
      setCustomAudioError("Please choose an MP3, WAV, M4A, or OGG audio file.");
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
      beatMarkersSec: [],
    });
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4 sm:p-5">
      <audio
        ref={audioRef}
        onEnded={() => setPreviewingId(null)}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-[#302536]">
            Current music: {currentMusic.trackTitle || "None"}
          </p>
          <p className="text-xs text-[#5B4B63]">
            Bundled instrumental tracks are 100% original and included in MP4
            export.
          </p>
        </div>

        {currentMusic.sourceUrl && (
          <button
            type="button"
            onClick={() => {
              audioRef.current?.pause();
              setPreviewingId(null);
              onSelectMusic({
                trackId: null,
                trackTitle: "No music selected",
                sourceUrl: null,
                isCustomUpload: false,
                beatMarkersSec: [],
              });
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3.5 text-sm font-medium text-[#692D50] hover:bg-[#EBC6D4]/25"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Remove Music</span>
          </button>
        )}
      </div>

      {/* Volume Slider */}
      <div>
        <label
          htmlFor="music-volume-slider"
          className="flex justify-between text-sm font-medium text-[#302536]"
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
          className="mt-1 h-2.5 w-full cursor-pointer accent-[#692D50]"
        />
      </div>

      {/* Bundled Tracks */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {BUNDLED_MUSIC_TRACKS.map((track) => {
          const isSelected = currentMusic.trackId === track.id;
          const isPreviewing = previewingId === track.id;
          return (
            <div
              key={track.id}
              className={`flex items-center justify-between gap-2 rounded-2xl border bg-white p-3 ${
                isSelected ? "border-[#692D50]" : "border-[#E6DDD0]"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#302536]">
                  {track.title}
                </p>
                <p className="text-xs text-[#5B4B63]">
                  {track.mood} · {track.tempoBpm} BPM
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => togglePreview(track.id, track.fileUrl)}
                  aria-label={`${isPreviewing ? "Stop" : "Preview"} ${track.title}`}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]"
                >
                  {isPreviewing ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectMusic({
                      trackId: track.id,
                      trackTitle: track.title,
                      sourceUrl: track.fileUrl,
                      isCustomUpload: false,
                      beatMarkersSec: track.beatMarkersSec,
                    })
                  }
                  className={`min-h-[44px] rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                    isSelected
                      ? "bg-[#692D50] text-white"
                      : "border border-[#692D50]/30 bg-white text-[#692D50] hover:bg-[#692D50] hover:text-white"
                  }`}
                >
                  {isSelected ? "Selected" : "Use"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Local Custom Audio Upload */}
      <div>
        <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-xl border border-[#692D50]/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#692D50] hover:bg-[#EBC6D4]/20">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Use Your Own Audio (Local Only)</span>
          <input
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={(e) => handleCustomAudio(e.target.files)}
          />
        </label>
        {customAudioError && (
          <p className="mt-1.5 text-sm text-[#692D50]">{customAudioError}</p>
        )}
      </div>
    </div>
  );
}
