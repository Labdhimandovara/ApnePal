"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { fetchDirectorStatus } from "@/features/ai-director/directorClient";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import {
  loadAndAnalyzeReferenceUrl,
  URL_FALLBACK_MESSAGE,
} from "@/features/reference-recreation/referenceUrlClient";
import {
  revokeReferenceAttachment,
  validateReferenceFiles,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import type { CreativeStyleBlueprint } from "@/types/referenceBlueprint";

export type ReferenceInputMode = "upload" | "url";

export interface ReferenceRecreatePanelProps {
  blueprint: CreativeStyleBlueprint | null;
  onBlueprintExtracted: (blueprint: CreativeStyleBlueprint | null) => void;
  onContinueToMedia: () => void;
  geminiAvailableOverride?: boolean;
}

export function ReferenceRecreatePanel({
  blueprint,
  onBlueprintExtracted,
  onContinueToMedia,
  geminiAvailableOverride,
}: ReferenceRecreatePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const attachmentRef = useRef<ReferenceAttachment | null>(null);

  const [inputMode, setInputMode] = useState<ReferenceInputMode>("upload");
  const [urlInput, setUrlInput] = useState("");
  const [attachment, setAttachment] = useState<ReferenceAttachment | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageMessage, setStageMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showUploadFallback, setShowUploadFallback] = useState(false);

  const [geminiAvailable, setGeminiAvailable] = useState(
    Boolean(geminiAvailableOverride)
  );
  const [consentForAI, setConsentForAI] = useState(false);

  useEffect(() => {
    attachmentRef.current = attachment;
  }, [attachment]);

  // Release temporary object URLs and abort in-flight analysis on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (attachmentRef.current) {
        revokeReferenceAttachment(attachmentRef.current);
      }
    };
  }, []);

  // Check optional AI availability once unless overridden
  useEffect(() => {
    if (typeof geminiAvailableOverride === "boolean") {
      setGeminiAvailable(geminiAvailableOverride);
      return;
    }
    let active = true;
    fetchDirectorStatus()
      .then((status) => {
        if (active) {
          setGeminiAvailable(
            Boolean(status.gemini_enabled && status.gemini_configured)
          );
        }
      })
      .catch(() => {
        if (active) setGeminiAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [geminiAvailableOverride]);

  const clearCurrentReference = () => {
    abortRef.current?.abort();
    if (attachmentRef.current) {
      revokeReferenceAttachment(attachmentRef.current);
      attachmentRef.current = null;
    }
    setAttachment(null);
    setErrorMsg(null);
    setShowUploadFallback(false);
    setProgress(0);
    setStageMessage("");
    onBlueprintExtracted(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const res = validateReferenceFiles(files);
    if (!res.valid) {
      setErrorMsg(
        res.error ||
          "Unsupported format. Please upload an MP4, MOV, or WebM reference video."
      );
      setShowUploadFallback(false);
      return;
    }

    if (attachmentRef.current) {
      revokeReferenceAttachment(attachmentRef.current);
    }

    const nextAttachment: ReferenceAttachment = {
      id: `ref-${Date.now()}`,
      sourceType: res.sourceType,
      files: res.acceptedFiles,
      previewUrls: res.acceptedFiles.map((f) => URL.createObjectURL(f)),
      label: res.acceptedFiles[0]?.name || "Reference video",
    };

    attachmentRef.current = nextAttachment;
    setAttachment(nextAttachment);
    setErrorMsg(null);
    setShowUploadFallback(false);
    onBlueprintExtracted(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleAnalyzeReference = async () => {
    if (analyzing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMsg(null);
    setShowUploadFallback(false);
    setAnalyzing(true);
    setProgress(6);
    setStageMessage(
      inputMode === "url"
        ? "Checking reference video URL..."
        : "Reading reference video..."
    );

    try {
      if (inputMode === "url") {
        if (attachmentRef.current) {
          revokeReferenceAttachment(attachmentRef.current);
          attachmentRef.current = null;
          setAttachment(null);
        }

        const result = await loadAndAnalyzeReferenceUrl(urlInput.trim(), {
          signal: controller.signal,
          consentForMultimodalAnalysis: geminiAvailable && consentForAI,
          onProgress: (p) => {
            setProgress(Math.round(p.progress * 100));
            setStageMessage(p.message);
          },
        });

        attachmentRef.current = result.attachment;
        setAttachment(result.attachment);

        const finalBp: CreativeStyleBlueprint = {
          ...result.blueprint,
          recreationMode: result.blueprint.recreationMode || "match_reference",
        };
        onBlueprintExtracted(finalBp);
        setProgress(100);
        setStageMessage("Reference ready!");
      } else {
        if (!attachmentRef.current) {
          setErrorMsg("Please select a reference video first.");
          return;
        }
        const extracted = await sharedReferenceAnalysisEngine.analyzeAttachment(
          attachmentRef.current,
          {
            signal: controller.signal,
            consentForMultimodalAnalysis: geminiAvailable && consentForAI,
            onProgress: (p) => {
              setProgress(Math.round(p.progress * 100));
              setStageMessage(p.message);
            },
          }
        );

        const finalBp: CreativeStyleBlueprint = {
          ...extracted,
          recreationMode: extracted.recreationMode || "match_reference",
        };
        onBlueprintExtracted(finalBp);
        setProgress(100);
        setStageMessage("Reference ready!");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : inputMode === "url"
            ? URL_FALLBACK_MESSAGE
            : "Could not analyse this reference video. Please try another MP4, MOV, or WebM file.";
      setErrorMsg(message);
      if (inputMode === "url") {
        setShowUploadFallback(true);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const canAnalyze =
    !analyzing &&
    (inputMode === "url" ? urlInput.trim().length > 0 : Boolean(attachment));

  return (
    <div className="mt-6 space-y-5 rounded-3xl border border-[#B9A5D2]/60 bg-white p-5 shadow-xs sm:p-7">
      <div>
        <h2 className="font-editorial text-2xl font-semibold text-[#392C49]">
          Upload any reference video or paste a link
        </h2>
        <p className="mt-1 text-sm text-[#5B4B63] sm:text-base">
          Upload a video or paste a public video link. We&apos;ll match its scenes,
          timing, and layout with your own photos and clips.
        </p>
      </div>

      {/* Step 1: Two simple choices — Upload Reference Video or Paste Video URL */}
      <div
        role="tablist"
        aria-label="Reference source"
        className="inline-flex w-full rounded-2xl bg-[#FAF6EF] p-1 sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={inputMode === "upload"}
          disabled={analyzing}
          onClick={() => {
            setInputMode("upload");
            setErrorMsg(null);
            setShowUploadFallback(false);
          }}
          className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-initial ${
            inputMode === "upload"
              ? "bg-[#392C49] text-white"
              : "text-[#392C49] hover:bg-[#E8DFF3]/60"
          }`}
        >
          Upload Reference Video
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={inputMode === "url"}
          disabled={analyzing}
          onClick={() => {
            setInputMode("url");
            setErrorMsg(null);
            setShowUploadFallback(false);
          }}
          className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-initial ${
            inputMode === "url"
              ? "bg-[#392C49] text-white"
              : "text-[#392C49] hover:bg-[#E8DFF3]/60"
          }`}
        >
          Paste Video URL
        </button>
      </div>

      {inputMode === "upload" ? (
        <div className="rounded-2xl border-2 border-dashed border-[#70518F]/40 bg-[#FAF6EF] p-6 text-center">
          <input
            ref={fileInputRef}
            id="reference-video-upload"
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            onChange={(e) => handleFileChange(e.target.files)}
            className="sr-only"
            disabled={analyzing}
          />
          <label
            htmlFor="reference-video-upload"
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-6 py-2.5 text-sm font-semibold text-white transition-colors sm:text-base ${
              analyzing
                ? "cursor-not-allowed bg-[#B9A5D2]"
                : "cursor-pointer bg-[#70518F] hover:bg-[#392C49]"
            }`}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>
              {attachment ? "Change Reference Video" : "Upload Reference Video"}
            </span>
          </label>
          <p className="mt-2.5 text-xs text-[#5B4B63]">
            MP4, MOV, or WebM (up to 60s) · Processed privately in your browser
          </p>
          {attachment && (
            <p className="mt-2 text-sm font-medium text-[#392C49]">
              Selected: {attachment.label}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#B9A5D2]/60 bg-[#FAF6EF] p-4 sm:p-5">
          <label
            htmlFor="reference-video-url-input"
            className="block text-sm font-semibold text-[#392C49]"
          >
            Public video URL
          </label>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#B9A5D2] bg-white px-3.5 py-2.5 focus-within:border-[#70518F]">
            <Link2 className="h-4 w-4 shrink-0 text-[#70518F]" aria-hidden="true" />
            <input
              id="reference-video-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setErrorMsg(null);
                setShowUploadFallback(false);
              }}
              placeholder="https://example.com/reference-video.mp4"
              disabled={analyzing}
              className="w-full bg-transparent text-sm text-[#392C49] placeholder:text-[#5B4B63]/60 focus:outline-none"
            />
          </div>
          <p className="mt-2 text-xs text-[#5B4B63]">
            Supports direct public MP4, MOV, and WebM links.
          </p>
        </div>
      )}

      {/* Optional AI Consent (shown only when Gemini multimodal analysis is available) */}
      {geminiAvailable && (
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#E8DFF3] bg-[#FAF6EF]/80 p-3.5 text-left">
          <input
            type="checkbox"
            checked={consentForAI}
            onChange={(e) => setConsentForAI(e.target.checked)}
            disabled={analyzing}
            className="mt-0.5 h-4 w-4 rounded border-[#70518F] text-[#70518F] focus:ring-[#70518F]"
          />
          <span className="text-xs leading-relaxed text-[#5B4B63]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#392C49]">
              <Sparkles className="h-3.5 w-3.5 text-[#70518F]" aria-hidden="true" />
              Use optional AI scene understanding
            </span>
            <br />
            Only reference-video frames are sent for AI analysis. Your personal
            photos and videos stay on your device. Leave unchecked to use
            on-device analysis only.
          </span>
        </label>
      )}

      {/* Step 2: Analyse Reference action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 text-xs text-[#5B4B63]">
          <ShieldCheck className="h-4 w-4 text-[#70518F]" aria-hidden="true" />
          <span>Personal photos &amp; clips never leave your device</span>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          {(attachment || blueprint) && !analyzing && (
            <button
              type="button"
              onClick={clearCurrentReference}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-[#B9A5D2]/70 bg-white px-4 text-sm font-semibold text-[#392C49] hover:border-[#70518F]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleAnalyzeReference}
            disabled={!canAnalyze}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#70518F] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#392C49] disabled:cursor-not-allowed disabled:bg-[#B9A5D2] sm:flex-initial sm:text-base"
          >
            <span>{analyzing ? "Analysing Reference..." : "Analyse Reference"}</span>
          </button>
        </div>
      </div>

      {/* Analysis progress */}
      {analyzing && (
        <div
          aria-live="polite"
          className="rounded-2xl bg-[#E8DFF3]/35 p-4"
        >
          <div className="flex items-center justify-between text-sm font-semibold text-[#392C49]">
            <span>{stageMessage || "Analysing reference..."}</span>
            <span>{progress}%</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E8DFF3]">
            <div
              className="h-full rounded-full bg-[#70518F] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Error + fallback to upload when URL is inaccessible */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#70518F]/40 bg-[#E8DFF3]/40 p-4 text-sm text-[#392C49]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#70518F]" aria-hidden="true" />
            <div className="space-y-2">
              <p>{errorMsg}</p>
              {showUploadFallback && (
                <button
                  type="button"
                  onClick={() => {
                    setInputMode("upload");
                    setErrorMsg(null);
                    setShowUploadFallback(false);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#392C49] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#70518F]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload Reference Video Instead</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Extracted Reference Summary + Continue to Step 3 (Add My Photos & Videos) */}
      {blueprint && !analyzing && (
        <div className="rounded-2xl border border-[#70518F]/40 bg-[#E8DFF3]/25 p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#70518F]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Reference Ready</span>
              </p>
              <p className="font-editorial mt-0.5 text-xl font-semibold text-[#392C49]">
                {blueprint.scenes.length} clips ·{" "}
                {blueprint.referenceDurationSec.toFixed(1)}s ·{" "}
                {blueprint.aspectRatio}
              </p>
              <p className="mt-0.5 text-xs text-[#5B4B63]">
                {blueprint.layoutLockedSlots?.length ?? blueprint.scenes.length}{" "}
                media slots ·{" "}
                {blueprint.enhancedMultimodalUsed
                  ? "Enhanced AI + CV layout"
                  : "On-device CV layout"}
              </p>
            </div>
            <button
              type="button"
              onClick={onContinueToMedia}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#70518F] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#392C49] sm:w-auto"
            >
              <span>Add My Photos &amp; Videos</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
