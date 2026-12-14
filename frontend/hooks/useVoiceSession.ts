"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getAvailableSystemVoices,
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
} from "@/features/voice/speechSynthesis";
import type {
  SpeechRecognitionProvider,
  VoiceErrorCode,
  VoiceLanguage,
  VoiceSessionState,
} from "@/features/voice/types";
import { WebSpeechRecognitionProvider } from "@/features/voice/webSpeechProvider";

export interface UseVoiceSessionOptions {
  defaultLanguage?: VoiceLanguage;
  defaultSpokenResponses?: boolean;
  provider?: SpeechRecognitionProvider;
  onBeforeMicStart?: () => void;
  onAfterMicStop?: () => void;
}

export interface UseVoiceSessionResult {
  state: VoiceSessionState;
  language: VoiceLanguage;
  setLanguage: (lang: VoiceLanguage) => void;
  transcript: string;
  interimTranscript: string;
  setTranscript: (value: string) => void;
  errorCode: VoiceErrorCode | null;
  errorMessage: string | null;
  isSupported: boolean;
  usesExternalProcessing: boolean;
  voiceDisabled: boolean;
  setVoiceDisabled: (disabled: boolean) => void;
  spokenResponsesEnabled: boolean;
  setSpokenResponsesEnabled: (enabled: boolean) => void;
  ttsSupported: boolean;
  speechRate: number;
  setSpeechRate: (rate: number) => void;
  availableVoices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setSelectedVoiceURI: (uri: string) => void;
  lastSpokenText: string;
  startListening: () => void;
  stopListening: () => void;
  cancelListening: () => void;
  retry: () => void;
  clearError: () => void;
  resetTranscript: () => void;
  markUnderstanding: () => void;
  markApplying: () => void;
  markCompleted: () => void;
  speak: (text: string) => boolean;
  listenAgain: () => boolean;
  stopAudio: () => void;
}

export function useVoiceSession(
  options: UseVoiceSessionOptions = {}
): UseVoiceSessionResult {
  const provider = useMemo(
    () => options.provider ?? new WebSpeechRecognitionProvider(),
    [options.provider]
  );

  const [state, setState] = useState<VoiceSessionState>("idle");
  const [language, setLanguage] = useState<VoiceLanguage>(
    options.defaultLanguage ?? "hinglish"
  );
  const [transcript, setTranscriptState] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voiceDisabled, setVoiceDisabled] = useState(false);

  const [spokenResponsesEnabled, setSpokenResponsesEnabled] = useState(
    options.defaultSpokenResponses ?? false
  );
  const [speechRate, setSpeechRate] = useState(1.0);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>(
    []
  );
  const [selectedVoiceURI, setSelectedVoiceURI] = useState("");
  const [lastSpokenText, setLastSpokenText] = useState("");

  const [isSupported, setIsSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);

  const stateRef = useRef<VoiceSessionState>(state);
  stateRef.current = state;

  const isStartingRef = useRef(false);
  const transcriptRef = useRef("");
  const interimRef = useRef("");
  const callbacksRef = useRef({
    onBeforeMicStart: options.onBeforeMicStart,
    onAfterMicStop: options.onAfterMicStop,
  });
  callbacksRef.current = {
    onBeforeMicStart: options.onBeforeMicStart,
    onAfterMicStop: options.onAfterMicStop,
  };

  useEffect(() => {
    setIsSupported(provider.isSupported());
    const hasTts = isSpeechSynthesisSupported();
    setTtsSupported(hasTts);

    if (hasTts) {
      const loadVoices = () => {
        setAvailableVoices(getAvailableSystemVoices());
      };
      loadVoices();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
        return () => {
          window.speechSynthesis.removeEventListener?.(
            "voiceschanged",
            loadVoices
          );
        };
      }
    }
    return undefined;
  }, [provider]);

  useEffect(() => {
    return () => {
      provider.cancel();
      stopSpeaking();
    };
  }, [provider]);

  const setTranscript = useCallback((value: string) => {
    transcriptRef.current = value;
    setTranscriptState(value);
    if (value.trim() && stateRef.current === "idle") {
      setState("reviewing_transcript");
    }
  }, []);

  const stopAudio = useCallback(() => {
    stopSpeaking();
    if (stateRef.current === "speaking_response") {
      setState("completed");
    }
  }, []);

  const startListening = useCallback(() => {
    if (voiceDisabled) return;
    if (
      isStartingRef.current ||
      stateRef.current === "requesting_permission" ||
      stateRef.current === "listening"
    ) {
      return;
    }

    if (!provider.isSupported()) {
      setErrorCode("unsupported_browser");
      setErrorMessage(
        "Voice input is not supported in this browser. You can type your message below."
      );
      setState("error");
      return;
    }

    isStartingRef.current = true;
    // Prevent assistant from transcribing its own spoken output
    stopSpeaking();
    callbacksRef.current.onBeforeMicStart?.();

    setErrorCode(null);
    setErrorMessage(null);
    setInterimTranscript("");
    interimRef.current = "";
    setState("requesting_permission");

    provider.start(language, {
      onStart: () => {
        isStartingRef.current = false;
        setState("listening");
      },
      onInterimResult: (text) => {
        interimRef.current = text;
        setInterimTranscript(text);
      },
      onFinalResult: (text) => {
        const combined = transcriptRef.current
          ? `${transcriptRef.current.trim()} ${text}`.trim()
          : text.trim();
        transcriptRef.current = combined;
        setTranscriptState(combined);
        interimRef.current = "";
        setInterimTranscript("");
        setState("reviewing_transcript");
      },
      onError: (code, message) => {
        isStartingRef.current = false;
        callbacksRef.current.onAfterMicStop?.();
        if (code === "aborted") {
          setState(transcriptRef.current.trim() ? "reviewing_transcript" : "idle");
          return;
        }
        setErrorCode(code);
        setErrorMessage(message);
        setState("error");
      },
      onEnd: () => {
        isStartingRef.current = false;
        callbacksRef.current.onAfterMicStop?.();
        setState((prev) => {
          if (prev === "error") return prev;
          if (prev === "listening" || prev === "processing_transcription" || prev === "requesting_permission") {
            const fallbackText = (transcriptRef.current || interimRef.current).trim();
            if (fallbackText && !transcriptRef.current) {
              transcriptRef.current = fallbackText;
              setTranscriptState(fallbackText);
            }
            interimRef.current = "";
            setInterimTranscript("");
            return fallbackText ? "reviewing_transcript" : "idle";
          }
          return prev;
        });
      },
    });
  }, [language, provider, voiceDisabled]);

  const stopListening = useCallback(() => {
    isStartingRef.current = false;
    if (
      stateRef.current === "listening" ||
      stateRef.current === "requesting_permission"
    ) {
      setState("processing_transcription");
      provider.stop();
    }
  }, [provider]);

  const cancelListening = useCallback(() => {
    isStartingRef.current = false;
    provider.cancel();
    interimRef.current = "";
    setInterimTranscript("");
    callbacksRef.current.onAfterMicStop?.();
    setState(transcriptRef.current.trim() ? "reviewing_transcript" : "idle");
  }, [provider]);

  const retry = useCallback(() => {
    setErrorCode(null);
    setErrorMessage(null);
    startListening();
  }, [startListening]);

  const clearError = useCallback(() => {
    setErrorCode(null);
    setErrorMessage(null);
    setState(transcriptRef.current.trim() ? "reviewing_transcript" : "idle");
  }, []);

  const resetTranscript = useCallback(() => {
    transcriptRef.current = "";
    interimRef.current = "";
    setTranscriptState("");
    setInterimTranscript("");
    setErrorCode(null);
    setErrorMessage(null);
    setState("idle");
  }, []);

  const markUnderstanding = useCallback(() => {
    setErrorCode(null);
    setErrorMessage(null);
    setState("understanding_instruction");
  }, []);

  const markApplying = useCallback(() => {
    setState("applying_changes");
  }, []);

  const markCompleted = useCallback(() => {
    setState("completed");
  }, []);

  const speak = useCallback(
    (text: string): boolean => {
      const clean = text.trim();
      if (!clean) return false;
      setLastSpokenText(clean);

      if (!spokenResponsesEnabled || !isSpeechSynthesisSupported()) {
        return false;
      }

      if (
        stateRef.current === "listening" ||
        stateRef.current === "requesting_permission"
      ) {
        provider.cancel();
      }

      return speakText(clean, {
        language,
        rate: speechRate,
        voiceURI: selectedVoiceURI || undefined,
        onStart: () => {
          setState("speaking_response");
        },
        onEnd: () => {
          setState((prev) => (prev === "speaking_response" ? "completed" : prev));
        },
        onError: () => {
          setState((prev) => (prev === "speaking_response" ? "completed" : prev));
        },
      });
    },
    [language, provider, selectedVoiceURI, speechRate, spokenResponsesEnabled]
  );

  const listenAgain = useCallback((): boolean => {
    if (!lastSpokenText.trim() || !isSpeechSynthesisSupported()) return false;
    return speakText(lastSpokenText, {
      language,
      rate: speechRate,
      voiceURI: selectedVoiceURI || undefined,
      onStart: () => setState("speaking_response"),
      onEnd: () =>
        setState((prev) => (prev === "speaking_response" ? "completed" : prev)),
      onError: () =>
        setState((prev) => (prev === "speaking_response" ? "completed" : prev)),
    });
  }, [language, lastSpokenText, selectedVoiceURI, speechRate]);

  return {
    state,
    language,
    setLanguage,
    transcript,
    interimTranscript,
    setTranscript,
    errorCode,
    errorMessage,
    isSupported,
    usesExternalProcessing: provider.usesExternalProcessing,
    voiceDisabled,
    setVoiceDisabled,
    spokenResponsesEnabled,
    setSpokenResponsesEnabled,
    ttsSupported,
    speechRate,
    setSpeechRate,
    availableVoices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    lastSpokenText,
    startListening,
    stopListening,
    cancelListening,
    retry,
    clearError,
    resetTranscript,
    markUnderstanding,
    markApplying,
    markCompleted,
    speak,
    listenAgain,
    stopAudio,
  };
}
