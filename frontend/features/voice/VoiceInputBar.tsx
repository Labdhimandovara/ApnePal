"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { UseVoiceSessionResult } from "@/hooks/useVoiceSession";
import type { VoiceLanguage } from "@/features/voice/types";

interface VoiceInputBarProps {
  voice: UseVoiceSessionResult;
  onSubmitInstruction: (text: string) => void | Promise<void>;
  placeholder?: string;
  submitLabel?: string;
  busy?: boolean;
  compact?: boolean;
  title?: string;
}

const LANGUAGE_OPTIONS: Array<{ id: VoiceLanguage; label: string }> = [
  { id: "hinglish", label: "Hinglish" },
  { id: "en-IN", label: "English (India)" },
  { id: "hi-IN", label: "Hindi (हिन्दी)" },
];

export function VoiceInputBar({
  voice,
  onSubmitInstruction,
  placeholder = "Tap to Speak or type what you want...",
  submitLabel = "Send Instruction",
  busy = false,
  compact = false,
  title,
}: VoiceInputBarProps) {
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

  const isListening = voice.state === "listening";
  const isRequesting = voice.state === "requesting_permission";
  const isProcessing = voice.state === "processing_transcription";
  const isSpeaking = voice.state === "speaking_response";
  const isWorking =
    busy ||
    voice.state === "understanding_instruction" ||
    voice.state === "applying_changes";

  const activeText = voice.transcript;
  const canSubmit = activeText.trim().length > 0 && !isWorking && !isListening;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = activeText.trim();
    if (!cleaned || isWorking) return;
    await onSubmitInstruction(cleaned);
  };

  return (
    <div className="rounded-3xl border border-[#E6DDD0] bg-white p-4 shadow-sm sm:p-5">
      {title && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-[#302536]">
            {title}
          </h3>
          {voice.isSupported && (
            <button
              type="button"
              onClick={() => voice.setVoiceDisabled(!voice.voiceDisabled)}
              className="text-xs font-medium text-[#5B4B63] underline-offset-2 hover:text-[#692D50] hover:underline"
            >
              {voice.voiceDisabled ? "Enable Voice Input" : "Turn Off Voice"}
            </button>
          )}
        </div>
      )}

      {/* Language & Spoken Reply Controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Voice recognition language"
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = voice.language === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => voice.setLanguage(opt.id)}
                disabled={isListening || isRequesting}
                aria-pressed={active}
                className={`min-h-[38px] rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#692D50] text-white"
                    : "border border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#692D50]/50"
                } disabled:opacity-50`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {voice.ttsSupported && (
            <button
              type="button"
              onClick={() =>
                voice.setSpokenResponsesEnabled(!voice.spokenResponsesEnabled)
              }
              aria-pressed={voice.spokenResponsesEnabled}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                voice.spokenResponsesEnabled
                  ? "border-[#692D50] bg-[#EBC6D4]/30 text-[#692D50]"
                  : "border-[#E6DDD0] bg-[#FAF6EF] text-[#5B4B63]"
              }`}
            >
              {voice.spokenResponsesEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>
                {voice.spokenResponsesEnabled
                  ? "Spoken Replies: On"
                  : "Spoken Replies: Off"}
              </span>
            </button>
          )}

          {voice.ttsSupported && voice.spokenResponsesEnabled && (
            <button
              type="button"
              onClick={() => setShowVoiceSettings((v) => !v)}
              className="min-h-[38px] rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3 py-1.5 text-xs font-medium text-[#302536] hover:border-[#692D50]/40"
            >
              {showVoiceSettings ? "Hide Voice Options" : "Voice Options"}
            </button>
          )}
        </div>
      </div>

      {/* Optional TTS voice & speed controls */}
      {showVoiceSettings && voice.ttsSupported && (
        <div className="mb-3 grid gap-3 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="voice-speed-select"
              className="mb-1 block text-xs font-semibold text-[#302536]"
            >
              Speaking Speed: {voice.speechRate.toFixed(2)}x
            </label>
            <input
              id="voice-speed-select"
              type="range"
              min="0.75"
              max="1.25"
              step="0.05"
              value={voice.speechRate}
              onChange={(e) => voice.setSpeechRate(parseFloat(e.target.value))}
              className="w-full accent-[#692D50]"
            />
          </div>
          {voice.availableVoices.length > 0 && (
            <div>
              <label
                htmlFor="tts-voice-select"
                className="mb-1 block text-xs font-semibold text-[#302536]"
              >
                Assistant Voice
              </label>
              <select
                id="tts-voice-select"
                value={voice.selectedVoiceURI}
                onChange={(e) => voice.setSelectedVoiceURI(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[#E6DDD0] bg-white px-2.5 text-xs text-[#302536]"
              >
                <option value="">Automatic (Best Match)</option>
                {voice.availableVoices.slice(0, 20).map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Spoken playback bar */}
      {(isSpeaking || (voice.ttsSupported && voice.lastSpokenText)) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D8C9ED] bg-[#D8C9ED]/20 px-3 py-2 text-xs text-[#302536]">
          <span className="font-medium">
            {isSpeaking ? "Speaking response..." : "Last response ready"}
          </span>
          <div className="flex items-center gap-2">
            {voice.lastSpokenText && !isSpeaking && (
              <button
                type="button"
                onClick={() => voice.listenAgain()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#692D50]/30 bg-white px-3 py-1 font-semibold text-[#692D50] hover:bg-[#FAF6EF]"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen Again
              </button>
            )}
            {isSpeaking && (
              <button
                type="button"
                onClick={() => voice.stopAudio()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#692D50] px-3 py-1 font-semibold text-white"
              >
                <Square className="h-3 w-3" />
                Stop Speaking
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary Mic Action & Listening Indicator */}
      {!voice.voiceDisabled && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          {!isListening && !isRequesting ? (
            <button
              type="button"
              onClick={() => voice.startListening()}
              disabled={isWorking}
              aria-label="Tap to Speak"
              className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2.5 rounded-2xl bg-[#692D50] px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-[#572442] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              <Mic className="h-5 w-5" />
              <span>Tap to Speak</span>
            </button>
          ) : (
            <div className="flex flex-1 flex-wrap items-center gap-2.5 rounded-2xl border-2 border-[#692D50] bg-[#EBC6D4]/25 px-4 py-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#692D50]">
                {isRequesting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                    <span>Waiting for microphone...</span>
                  </>
                ) : (
                  <>
                    <span
                      className="flex items-end gap-0.5"
                      aria-hidden="true"
                    >
                      <span className="h-3 w-1 animate-pulse rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-5 w-1 animate-bounce rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-4 w-1 animate-pulse rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-2.5 w-1 animate-bounce rounded-full bg-[#692D50] motion-reduce:animate-none" />
                    </span>
                    <span>Listening... Speak naturally</span>
                  </>
                )}
              </div>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => voice.stopListening()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#692D50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#572442]"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </button>
                <button
                  type="button"
                  onClick={() => voice.cancelListening()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3.5 py-2 text-sm font-semibold text-[#302536] hover:bg-[#FAF6EF]"
                >
                  <X className="h-4 w-4" />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {isProcessing && (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5B4B63]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Finalizing words...
            </span>
          )}
        </div>
      )}

      {/* Live Interim Transcript */}
      {voice.interimTranscript && (
        <div
          aria-live="polite"
          className="mb-3 rounded-2xl border border-[#CBD8EE] bg-[#CBD8EE]/20 px-4 py-2.5 text-sm italic text-[#302536]"
        >
          Hearing: &ldquo;{voice.interimTranscript}&rdquo;
        </div>
      )}

      {/* Error Alert with Retry & Text Fallback */}
      {voice.state === "error" && voice.errorMessage && (
        <div
          role="alert"
          className="mb-3 rounded-2xl border border-[#EBC6D4] bg-[#EBC6D4]/25 p-3.5 text-sm text-[#302536]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#692D50]" />
            <div className="flex-1">
              <p className="font-medium text-[#302536]">{voice.errorMessage}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {voice.isSupported &&
                  voice.errorCode !== "unsupported_browser" && (
                    <button
                      type="button"
                      onClick={() => voice.retry()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#692D50] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Try Again
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => voice.clearError()}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-[#E6DDD0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#302536]"
                >
                  Type Instead
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editable Transcript / Text Instruction Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor="voice-transcript-input" className="sr-only">
            Your video instruction
          </label>
          <textarea
            id="voice-transcript-input"
            rows={compact ? 2 : 3}
            value={activeText}
            onChange={(e) => voice.setTranscript(e.target.value)}
            placeholder={placeholder}
            disabled={isWorking}
            className="w-full rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-3 text-base text-[#302536] placeholder:text-[#5B4B63]/65 focus:border-[#692D50] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-[#5B4B63]">
            {voice.voiceDisabled ? (
              <>
                <MicOff className="h-3.5 w-3.5" />
                <span>Voice is turned off. Type your instruction above.</span>
              </>
            ) : voice.usesExternalProcessing ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-[#692D50]" />
                <span>
                  Browser speech recognition may use online speech services.
                  Photos stay on your device.
                </span>
              </>
            ) : (
              <span>Your photos stay private on your device.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeText.trim() && !isWorking && (
              <button
                type="button"
                onClick={() => voice.resetTranscript()}
                className="min-h-[48px] rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#5B4B63] hover:text-[#302536]"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#692D50] px-5 py-2.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#572442] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isWorking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Working...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>{submitLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
