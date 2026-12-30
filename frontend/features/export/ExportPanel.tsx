"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RotateCcw,
  Share2,
  XCircle,
} from "lucide-react";
import {
  exportTimelineVideo,
  type ExportResult,
} from "@/features/export/mp4Exporter";
import { formatFileSize } from "@/lib/media-validation";
import type { VideoProjectTimeline } from "@/types/timeline";

interface ExportPanelProps {
  timeline: VideoProjectTimeline;
  imageSources: Record<string, string>;
  mediaTypes?: Record<string, "image" | "video">;
}

type QualityPreset = "source" | "720p" | "1080p";

function getResolutionForPreset(
  timeline: VideoProjectTimeline,
  preset: QualityPreset
): { width: number; height: number } {
  const baseW = timeline.resolution.width || 720;
  const baseH = timeline.resolution.height || 1280;
  if (preset === "source") {
    return { width: baseW, height: baseH };
  }
  const isPortrait = baseH >= baseW;
  if (preset === "1080p") {
    return isPortrait ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  }
  return isPortrait ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

export function ExportPanel({
  timeline,
  imageSources,
  mediaTypes,
}: ExportPanelProps) {
  const [status, setStatus] = useState<
    "idle" | "exporting" | "done" | "error" | "canceled"
  >("idle");
  const isReferenceTimeline = timeline.templateId.startsWith("reference:");
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(
    isReferenceTimeline ? "source" : "720p"
  );

  useEffect(() => {
    if (timeline.templateId.startsWith("reference:")) {
      setQualityPreset("source");
    }
  }, [timeline.templateId, timeline.resolution.width, timeline.resolution.height]);
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const prevUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current);
      }
    };
  }, []);

  const targetRes = getResolutionForPreset(timeline, qualityPreset);

  const handleStartExport = async (overridePreset?: QualityPreset) => {
    if (status === "exporting") return;
    const presetToUse = overridePreset ?? qualityPreset;
    if (overridePreset) {
      setQualityPreset(overridePreset);
    }

    if (prevUrlRef.current) {
      URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = null;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("exporting");
    setProgress(0);
    setStageText("Starting local export...");
    setErrorMsg(null);
    setResult(null);
    setCanNativeShare(false);

    try {
      const res = getResolutionForPreset(timeline, presetToUse);
      const exported = await exportTimelineVideo({
        timeline,
        imageSources,
        mediaTypes,
        resolutionOverride: res,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageText(stage);
        },
        signal: controller.signal,
      });

      prevUrlRef.current = exported.url;
      setResult(exported);
      setStatus("done");

      if (typeof navigator !== "undefined" && typeof navigator.canShare === "function") {
        try {
          const shareFile = new File([exported.blob], exported.fileName, {
            type: exported.mimeType,
          });
          setCanNativeShare(navigator.canShare({ files: [shareFile] }));
        } catch {
          setCanNativeShare(false);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatus("canceled");
        setStageText("Export canceled.");
      } else {
        setStatus("error");
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Something went wrong while exporting your video."
        );
      }
    }
  };

  const handleNativeShare = async () => {
    if (!result || typeof navigator === "undefined" || !navigator.share) return;
    try {
      const file = new File([result.blob], result.fileName, {
        type: result.mimeType,
      });
      await navigator.share({
        files: [file],
        title: timeline.videoTitle || "अपने Pal Video",
      });
    } catch {
      // User canceled share sheet; ignore
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="rounded-3xl border border-[#B9A5D2]/50 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-[#392C49] sm:text-xl">
              Save &amp; Download Video
            </h2>
            <p className="text-xs text-[#5B4B63]">
              Private on-device render · {targetRes.width}×{targetRes.height} ·{" "}
              {timeline.totalDurationSec.toFixed(1)}s
            </p>
          </div>

          <div
            role="group"
            aria-label="Export quality"
            className="inline-flex rounded-xl border border-[#B9A5D2]/50 bg-[#FAF6EF] p-0.5"
          >
            {(["source", "720p", "1080p"] as QualityPreset[]).map((q) => (
              <button
                key={q}
                type="button"
                disabled={status === "exporting"}
                onClick={() => setQualityPreset(q)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  qualityPreset === q
                    ? "bg-[#70518F] text-white"
                    : "text-[#392C49] hover:bg-[#E8DFF3]/60"
                }`}
              >
                {q === "source" ? "Source" : q === "720p" ? "720p Fast" : "1080p HD"}
              </button>
            ))}
          </div>
        </div>

        {status !== "exporting" && (
          <button
            type="button"
            onClick={() => handleStartExport()}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#70518F] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#392C49]"
          >
            <Film className="h-5 w-5" aria-hidden="true" />
            <span>{status === "done" ? "Export Again" : "Download Video"}</span>
          </button>
        )}
      </div>

      {status === "exporting" && (
        <div className="mt-4 rounded-2xl border border-[#B9A5D2]/50 bg-[#FAF6EF] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#392C49]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#70518F]"
                aria-hidden="true"
              />
              <span>{stageText}</span>
            </div>
            <span className="text-sm font-semibold text-[#70518F]">
              {progress}%
            </span>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#E8DFF3]">
            <div
              className="h-full rounded-full bg-[#70518F] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 bg-white px-3.5 text-xs font-semibold text-[#392C49] hover:bg-[#E8DFF3]/50"
            >
              <XCircle className="h-4 w-4 text-[#70518F]" aria-hidden="true" />
              <span>Cancel Export</span>
            </button>
          </div>
        </div>
      )}

      {status === "done" && result && (
        <div className="mt-4 rounded-2xl border border-[#B9A5D2]/60 bg-[#E8DFF3]/30 p-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-[#70518F]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-editorial text-base font-semibold text-[#392C49]">
                Your video file is ready!
              </p>
              <p className="mt-0.5 text-xs text-[#5B4B63]">
                {result.fileName} · {formatFileSize(result.sizeBytes)} ·{" "}
                {result.width}×{result.height} ·{" "}
                {result.durationSec.toFixed(1)}s ·{" "}
                {result.mimeType === "video/mp4" ? "MP4" : "WebM"}{" "}
                {result.hasAudio ? "with music" : "(no music)"}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={result.url}
              download={result.fileName}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#70518F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#392C49]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Save {result.mimeType === "video/mp4" ? "MP4" : "Video"}</span>
            </a>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#70518F] bg-white px-4 py-2 text-sm font-semibold text-[#392C49] hover:bg-[#E8DFF3]/50"
              >
                <Share2 className="h-4 w-4 text-[#70518F]" aria-hidden="true" />
                <span>Share</span>
              </button>
            )}
          </div>
        </div>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-[#B9A5D2] bg-[#E8DFF3]/40 p-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#70518F]" />
            <div>
              <p className="text-sm font-semibold text-[#392C49]">
                Export did not finish
              </p>
              <p className="mt-0.5 text-xs text-[#5B4B63]">{errorMsg}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleStartExport()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#70518F] px-4 text-xs font-semibold text-white hover:bg-[#392C49]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
            {qualityPreset === "1080p" && (
              <button
                type="button"
                onClick={() => handleStartExport("720p")}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#70518F] bg-white px-4 text-xs font-semibold text-[#392C49] hover:bg-[#E8DFF3]/50"
              >
                <span>Retry at 720p</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
