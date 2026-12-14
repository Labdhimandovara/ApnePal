"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RotateCcw,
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

export function ExportPanel({
  timeline,
  imageSources,
  mediaTypes,
}: ExportPanelProps) {
  const [status, setStatus] = useState<
    "idle" | "exporting" | "done" | "error" | "canceled"
  >("idle");
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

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

  const handleStartExport = async () => {
    if (status === "exporting") return;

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

    try {
      const exported = await exportTimelineVideo({
        timeline,
        imageSources,
        mediaTypes,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageText(stage);
        },
        signal: controller.signal,
      });

      prevUrlRef.current = exported.url;
      setResult(exported);
      setStatus("done");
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

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
            Save &amp; Download Video
          </h2>
          <p className="mt-1 text-base text-[#5B4B63]">
            Rendered privately on your device ({timeline.resolution.width}×
            {timeline.resolution.height} · 30 FPS ·{" "}
            {timeline.totalDurationSec.toFixed(1)}s).
          </p>
        </div>

        {status !== "exporting" && (
          <button
            type="button"
            onClick={handleStartExport}
            className="inline-flex min-h-[54px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#692D50] px-7 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F]"
          >
            <Film className="h-5 w-5" aria-hidden="true" />
            <span>{status === "done" ? "Export Again" : "Download Video"}</span>
          </button>
        )}
      </div>

      {status === "exporting" && (
        <div className="mt-5 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-base font-semibold text-[#302536]">
              <Loader2
                className="h-5 w-5 animate-spin text-[#692D50]"
                aria-hidden="true"
              />
              <span>{stageText}</span>
            </div>
            <span className="text-base font-semibold text-[#692D50]">
              {progress}%
            </span>
          </div>

          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#E6DDD0]">
            <div
              className="h-full rounded-full bg-[#692D50] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#692D50]/30 bg-white px-4 text-sm font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>Cancel Export</span>
            </button>
          </div>
        </div>
      )}

      {status === "done" && result && (
        <div className="mt-5 rounded-2xl border border-[#692D50]/30 bg-[#CBD8EE]/25 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-[#692D50]"
                aria-hidden="true"
              />
              <div>
                <p className="font-editorial text-xl font-semibold text-[#302536]">
                  Your video file is ready to save!
                </p>
                <p className="mt-1 text-sm text-[#5B4B63]">
                  {result.fileName} · {formatFileSize(result.sizeBytes)} ·{" "}
                  {result.width}×{result.height} ·{" "}
                  {result.durationSec.toFixed(1)}s ·{" "}
                  {result.mimeType === "video/mp4" ? "MP4 (H.264)" : "WebM"}{" "}
                  {result.hasAudio ? "with music" : "(no audio)"} · rendered in{" "}
                  {(result.elapsedMs / 1000).toFixed(1)}s
                </p>
              </div>
            </div>

            <a
              href={result.url}
              download={result.fileName}
              className="inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#692D50] px-6 py-3 text-base font-semibold text-white hover:bg-[#53223F]"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span>Save {result.mimeType === "video/mp4" ? "MP4" : "Video"}</span>
            </a>
          </div>
        </div>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-[#692D50]/40 bg-[#EBC6D4]/30 p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#692D50]" />
            <div>
              <p className="font-semibold text-[#302536]">Export did not finish</p>
              <p className="mt-1 text-sm text-[#5B4B63]">{errorMsg}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartExport}
            className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl bg-[#692D50] px-5 text-sm font-semibold text-white hover:bg-[#53223F]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Retry Export</span>
          </button>
        </div>
      )}
    </div>
  );
}
