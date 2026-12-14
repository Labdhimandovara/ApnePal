"use client";

import { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ImagePlus,
  RefreshCw,
  SkipForward,
  Volume2,
} from "lucide-react";
import { validateAndCreateLocalMedia } from "@/lib/media-validation";
import { matchNavigationCommand } from "@/features/voice/navigationCommands";
import { VoiceInputBar } from "@/features/voice/VoiceInputBar";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import type { GuidedPhotoInstruction, LocalMediaItem } from "@/types/template";

interface GuidedCaptureChecklistProps {
  instructions: GuidedPhotoInstruction[];
  previewSampleUrl: string;
  assignedByShotId: Record<string, LocalMediaItem | undefined>;
  skippedShotIds: Record<string, boolean>;
  onAssignShot: (shotId: string, item: LocalMediaItem) => void;
  onSkipShot: (shotId: string) => void;
  onDone: () => void;
}

export function GuidedCaptureChecklist({
  instructions,
  previewSampleUrl,
  assignedByShotId,
  skippedShotIds,
  onAssignShot,
  onSkipShot,
  onDone,
}: GuidedCaptureChecklistProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeShotIdx, setActiveShotIdx] = useState(0);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [pendingPickerShotId, setPendingPickerShotId] = useState<string | null>(
    null
  );
  const cameraInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const galleryInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const voice = useVoiceSession({ defaultLanguage: "hinglish" });

  const safeShotIdx = Math.min(activeShotIdx, Math.max(0, instructions.length - 1));
  const activeShot = instructions[safeShotIdx];

  const speakShotGuidance = (shot: GuidedPhotoInstruction, idx: number) => {
    const msg = `Shot ${idx + 1}: ${shot.prompt}. ${shot.pose_tip}. If you do not have this photo, you can skip it.`;
    setVoiceFeedback(msg);
    voice.speak(msg);
  };

  const handleVoiceCommand = (rawText: string) => {
    const nav = matchNavigationCommand(rawText);
    voice.resetTranscript();

    if (!nav) {
      const fallback =
        'Try saying "Next photo", "Skip this", "Add more photos", or "Create my video".';
      setVoiceFeedback(fallback);
      voice.speak(fallback);
      return;
    }

    if (nav.type === "NEXT_PHOTO" || nav.type === "NEXT_STEP") {
      const nextIdx = Math.min(instructions.length - 1, safeShotIdx + 1);
      setActiveShotIdx(nextIdx);
      setPendingPickerShotId(null);
      if (instructions[nextIdx]) {
        speakShotGuidance(instructions[nextIdx], nextIdx);
      }
      return;
    }

    if (nav.type === "GO_BACK") {
      const prevIdx = Math.max(0, safeShotIdx - 1);
      setActiveShotIdx(prevIdx);
      setPendingPickerShotId(null);
      if (instructions[prevIdx]) {
        speakShotGuidance(instructions[prevIdx], prevIdx);
      }
      return;
    }

    if (nav.type === "SKIP_SHOT" && activeShot) {
      onSkipShot(activeShot.id);
      const nextIdx = Math.min(instructions.length - 1, safeShotIdx + 1);
      setActiveShotIdx(nextIdx);
      const msg = `Skipped ${activeShot.prompt}.`;
      setVoiceFeedback(msg);
      voice.speak(msg);
      return;
    }

    if (nav.type === "ADD_MORE_PHOTOS" && activeShot) {
      // Browser security requires a direct user click to open file pickers reliably
      setPendingPickerShotId(activeShot.id);
      const msg = `Tap "Open Photo Picker" below to choose a photo for Shot ${safeShotIdx + 1}.`;
      setVoiceFeedback(msg);
      voice.speak(msg);
      return;
    }

    if (nav.type === "CREATE_VIDEO") {
      if (completedCount === 0) {
        const msg = "Please select at least one photo before creating your video.";
        setVoiceFeedback(msg);
        voice.speak(msg);
        return;
      }
      voice.markCompleted();
      onDone();
      return;
    }

    setVoiceFeedback(`Command "${nav.label}" noted.`);
  };

  const completedCount = instructions.filter(
    (s) => Boolean(assignedByShotId[s.id])
  ).length;
  const skippedCount = instructions.filter(
    (s) => !assignedByShotId[s.id] && skippedShotIds[s.id]
  ).length;

  const handleFileForShot = (shotId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const { validItems, errors } = validateAndCreateLocalMedia([files[0]], 0);
    if (errors.length > 0) {
      setErrorMsg(errors[0]);
      return;
    }
    if (validItems[0]) {
      onAssignShot(shotId, validItems[0]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DDD0] bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
            Guided Photography Checklist
          </h2>
          <p className="mt-1 text-base text-[#5B4B63]">
            Follow these simple shot ideas, or skip any shot anytime.
          </p>
        </div>
        <div className="rounded-xl bg-[#FAF6EF] px-4 py-2 text-sm font-semibold text-[#302536]">
          {completedCount} captured · {skippedCount} skipped ·{" "}
          {instructions.length} total
        </div>
      </div>

      {/* Voice-guided photography assistant */}
      <div className="space-y-2.5">
        <VoiceInputBar
          voice={voice}
          compact
          title="Voice Photo Guide (Optional)"
          placeholder='Say "Next photo", "Skip this", "Add more photos", or "Create my video"...'
          submitLabel="Run Voice Command"
          onSubmitInstruction={handleVoiceCommand}
        />

        {voiceFeedback && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D8C9ED] bg-[#D8C9ED]/20 px-4 py-2.5 text-sm text-[#302536]"
          >
            <span>{voiceFeedback}</span>
            {pendingPickerShotId && (
              <button
                type="button"
                onClick={() => {
                  galleryInputRefs.current[pendingPickerShotId]?.click();
                  setPendingPickerShotId(null);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#692D50] px-4 py-1.5 text-xs font-semibold text-white"
              >
                <ImagePlus className="h-4 w-4" />
                Open Photo Picker
              </button>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#692D50]/40 bg-[#EBC6D4]/30 p-4 text-sm text-[#302536]"
        >
          {errorMsg}
        </div>
      )}

      <div className="space-y-4">
        {instructions.map((shot, idx) => {
          const captured = assignedByShotId[shot.id];
          const isSkipped = !captured && skippedShotIds[shot.id];

          return (
            <div
              key={shot.id}
              className={`rounded-3xl border-2 bg-white p-5 transition-colors ${
                captured
                  ? "border-[#692D50]"
                  : isSkipped
                    ? "border-[#E6DDD0] opacity-75"
                    : "border-[#E6DDD0]"
              }`}
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                {/* Visual Reference / Captured Thumbnail */}
                <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] sm:w-44">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      captured
                        ? captured.previewUrl
                        : shot.reference_image || previewSampleUrl
                    }
                    alt={
                      captured
                        ? `Captured photo for ${shot.prompt}`
                        : `Visual guide for ${shot.prompt}`
                    }
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-2 left-2 rounded-full bg-[#302536]/85 px-2.5 py-0.5 text-xs font-semibold text-white">
                    Shot {idx + 1}
                  </span>
                </div>

                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-editorial text-xl font-semibold text-[#302536]">
                      {shot.prompt}
                    </h3>
                    {captured ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#CBD8EE]/60 px-3 py-1 text-xs font-semibold text-[#302536]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#692D50]" />
                        Ready
                      </span>
                    ) : isSkipped ? (
                      <span className="rounded-full bg-[#FAF6EF] px-3 py-1 text-xs font-medium text-[#5B4B63]">
                        Skipped
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#EBC6D4]/45 px-3 py-1 text-xs font-semibold text-[#692D50]">
                        {shot.optional ? "Optional" : "Suggested"}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-base text-[#5B4B63]">
                    <strong>Framing:</strong> {shot.pose_tip}
                  </p>
                  <p className="mt-1 text-sm text-[#5B4B63]">
                    <strong>Lighting:</strong> {shot.lighting_tip}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-xl bg-[#692D50] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#53223F]">
                      {captured ? (
                        <>
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          <span>Replace Photo</span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          <span>Select from Gallery</span>
                        </>
                      )}
                      <input
                        ref={(el) => {
                          galleryInputRefs.current[shot.id] = el;
                        }}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) =>
                          handleFileForShot(shot.id, e.target.files)
                        }
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => speakShotGuidance(shot, idx)}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-2.5 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                    >
                      <Volume2 className="h-4 w-4 text-[#692D50]" aria-hidden="true" />
                      <span>Hear Tip</span>
                    </button>

                    {/* Camera capture (triggers device camera on mobile/supported browsers, falls back to file picker) */}
                    <input
                      ref={(el) => {
                        cameraInputRefs.current[shot.id] = el;
                      }}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) =>
                        handleFileForShot(shot.id, e.target.files)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => cameraInputRefs.current[shot.id]?.click()}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#692D50]/30 bg-[#FAF6EF] px-4 py-2.5 text-sm font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>Take Photo</span>
                    </button>

                    {!captured && (
                      <button
                        type="button"
                        onClick={() => onSkipShot(shot.id)}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-white px-4 py-2.5 text-sm font-medium text-[#5B4B63] hover:border-[#692D50]"
                      >
                        <SkipForward className="h-4 w-4" aria-hidden="true" />
                        <span>{isSkipped ? "Skipped" : "Skip Shot"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl bg-[#692D50] px-7 py-3 text-base font-semibold text-white hover:bg-[#53223F]"
        >
          <span>Use These Photos ({completedCount})</span>
        </button>
      </div>
    </div>
  );
}
