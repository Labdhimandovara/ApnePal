"use client";

import { useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { VideoProjectTimeline } from "@/types/timeline";
import {
  preloadTimelineImages,
  renderTimelineFrame,
  seekVideosForTime,
  syncVideosForPlayback,
  type MediaElement,
} from "@/features/video-engine/canvasRenderer";

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

interface VideoPreviewPlayerProps {
  timeline: VideoProjectTimeline;
  imageSources: Record<string, string>;
  mediaTypes?: Record<string, "image" | "video">;
  compact?: boolean;
  externalPlaying?: boolean;
  onPlayingChange?: (playing: boolean) => void;
  onTimeUpdate?: (timeSec: number) => void;
}

export function VideoPreviewPlayer({
  timeline,
  imageSources,
  mediaTypes,
  compact = false,
  externalPlaying,
  onPlayingChange,
  onTimeUpdate,
}: VideoPreviewPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const imagesRef = useRef<Map<string, MediaElement>>(new Map());

  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;

  // Preload images & video clips whenever imageSources change
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    preloadTimelineImages(imageSources, mediaTypes)
      .then(async (map) => {
        if (cancelled) return;
        imagesRef.current = map;
        await seekVideosForTime(timeline, currentTimeRef.current, map).catch(
          () => {}
        );
        if (cancelled) return;
        setReady(true);
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (canvas && ctx) {
          renderTimelineFrame(ctx, timeline, currentTimeRef.current, map);
        }
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [imageSources, mediaTypes]);

  // Re-render current frame whenever timeline edits occur
  useEffect(() => {
    if (currentTimeRef.current > timeline.totalDurationSec) {
      setCurrentTime(0);
      currentTimeRef.current = 0;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx && ready) {
      renderTimelineFrame(
        ctx,
        timeline,
        currentTimeRef.current,
        imagesRef.current
      );
    }
  }, [timeline, ready]);

  // Sync audio element volume & mute
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = isMuted;
    audio.volume = Math.max(0, Math.min(1, timeline.music.volume));
  }, [isMuted, timeline.music.volume]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying || !ready) return;

    let rafId = 0;
    let lastTs = performance.now();

    const audio = audioRef.current;
    const musicStartOffset = Math.max(0, timeline.music.startOffsetSec ?? 0);
    if (audio && timeline.music.sourceUrl) {
      const safeOffset =
        audio.duration && isFinite(audio.duration)
          ? Math.min(musicStartOffset, Math.max(0, audio.duration - 1))
          : musicStartOffset;
      audio.currentTime =
        audio.duration && isFinite(audio.duration)
          ? (safeOffset + currentTimeRef.current) % audio.duration
          : safeOffset;
      audio.play().catch(() => {
        // Autoplay may be blocked until direct interaction; ignore silently
      });
    }

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      let next = currentTimeRef.current + dt;
      if (next >= timeline.totalDurationSec) {
        next = timeline.totalDurationSec;
        setCurrentTime(next);
        setIsPlaying(false);
        audio?.pause();
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (canvas && ctx) {
          renderTimelineFrame(ctx, timeline, next, imagesRef.current);
        }
        return;
      }

      setCurrentTime(next);
      syncVideosForPlayback(timeline, next, imagesRef.current, true);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        renderTimelineFrame(ctx, timeline, next, imagesRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      syncVideosForPlayback(timeline, currentTimeRef.current, imagesRef.current, false);
      audio?.pause();
    };
  }, [isPlaying, ready, timeline]);

  useEffect(() => {
    if (externalPlaying === undefined) return;
    if (externalPlaying && currentTimeRef.current >= timeline.totalDurationSec - 0.05) {
      setCurrentTime(0);
      currentTimeRef.current = 0;
    }
    setIsPlaying(externalPlaying);
  }, [externalPlaying, timeline.totalDurationSec]);

  useEffect(() => {
    onTimeUpdate?.(currentTime);
  }, [currentTime, onTimeUpdate]);

  const handleTogglePlay = () => {
    if (!ready) return;
    if (currentTime >= timeline.totalDurationSec - 0.05) {
      setCurrentTime(0);
      currentTimeRef.current = 0;
    }
    setIsPlaying((prev) => {
      const next = !prev;
      onPlayingChange?.(next);
      return next;
    });
  };

  const handleRestart = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    syncVideosForPlayback(timeline, 0, imagesRef.current, false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = Math.max(0, timeline.music.startOffsetSec ?? 0);
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx && ready) {
      renderTimelineFrame(ctx, timeline, 0, imagesRef.current);
      void seekVideosForTime(timeline, 0, imagesRef.current).then(() => {
        if (canvasRef.current && ctx) {
          renderTimelineFrame(ctx, timeline, 0, imagesRef.current);
        }
      });
    }
  };

  const handleSeek = (value: number) => {
    setCurrentTime(value);
    currentTimeRef.current = value;
    if (audioRef.current && audioRef.current.duration) {
      const startOffset = Math.min(
        Math.max(0, timeline.music.startOffsetSec ?? 0),
        Math.max(0, audioRef.current.duration - 1)
      );
      audioRef.current.currentTime = (startOffset + value) % audioRef.current.duration;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx && ready) {
      renderTimelineFrame(ctx, timeline, value, imagesRef.current);
      void seekVideosForTime(timeline, value, imagesRef.current).then(() => {
        if (canvasRef.current && ctx) {
          renderTimelineFrame(ctx, timeline, value, imagesRef.current);
        }
      });
    }
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const { width, height } = timeline.resolution;
  const isPortrait = height > width;

  return (
    <div
      ref={containerRef}
      className="rounded-3xl border border-[#E6DDD0] bg-white p-4 shadow-sm sm:p-6"
    >
      {timeline.music.sourceUrl && (
        <audio
          ref={audioRef}
          src={timeline.music.sourceUrl}
          loop
          preload="auto"
        />
      )}

      {/* Canvas Viewport */}
      <div className="flex justify-center rounded-2xl bg-[#302536]/5 p-3 sm:p-4">
        <div
          className={`relative overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] shadow-md ${
            compact
              ? isPortrait
                ? "max-h-[300px] w-auto"
                : "w-full max-w-[420px]"
              : isPortrait
                ? "max-h-[42vh] w-auto sm:max-h-[480px]"
                : "w-full max-w-[640px]"
          }`}
          style={{
            aspectRatio: `${width} / ${height}`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            className="h-full w-full object-contain"
          />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#FAF6EF]/90 text-base font-medium text-[#302536]">
              Preparing preview...
            </div>
          )}
        </div>
      </div>

      {/* Seek & Time */}
      <div className="mt-4">
        <label htmlFor="preview-seek" className="sr-only">
          Video playback position
        </label>
        <input
          id="preview-seek"
          type="range"
          min={0}
          max={Math.max(0.1, timeline.totalDurationSec)}
          step={0.05}
          value={currentTime}
          onChange={(e) => handleSeek(parseFloat(e.target.value))}
          className="h-3 w-full cursor-pointer accent-[#70518F]"
        />
        <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-[#5B4B63]">
          <span>{formatTime(currentTime)}</span>
          <span>
            {timeline.aspectRatio} · {timeline.resolution.width}×
            {timeline.resolution.height}
          </span>
          <span>{formatTime(timeline.totalDurationSec)}</span>
        </div>
      </div>

      {/* Accessible Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!ready}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#70518F] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#392C49] disabled:opacity-50 sm:min-h-[48px] sm:px-5 sm:text-base"
          >
            {isPlaying ? (
              <>
                <Pause className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3.5 py-2 text-sm font-medium text-[#392C49] hover:border-[#70518F] sm:min-h-[48px] sm:px-4 sm:text-base"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Restart</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3.5 py-2 text-sm font-medium text-[#392C49] hover:border-[#70518F] sm:min-h-[48px] sm:px-4 sm:text-base"
          >
            {isMuted ? (
              <>
                <VolumeX className="h-4 w-4 text-[#70518F] sm:h-5 sm:w-5" aria-hidden="true" />
                <span>Unmute</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4 text-[#70518F] sm:h-5 sm:w-5" aria-hidden="true" />
                <span>Sound On</span>
              </>
            )}
          </button>

          {!compact && (
            <button
              type="button"
              onClick={handleFullscreen}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm font-medium text-[#392C49] hover:border-[#70518F] sm:min-h-[48px] sm:px-4 sm:text-base"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
