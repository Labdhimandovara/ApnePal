export type VoiceLanguage = "en-IN" | "hi-IN" | "hinglish";

export type VoiceSessionState =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing_transcription"
  | "reviewing_transcript"
  | "understanding_instruction"
  | "applying_changes"
  | "speaking_response"
  | "completed"
  | "error";

export type VoiceErrorCode =
  | "unsupported_browser"
  | "permission_denied"
  | "microphone_unavailable"
  | "network_error"
  | "no_speech"
  | "aborted"
  | "unknown";

export interface SpeechRecognitionCallbacks {
  onStart?: () => void;
  onInterimResult?: (transcript: string) => void;
  onFinalResult?: (transcript: string) => void;
  onError?: (code: VoiceErrorCode, message: string) => void;
  onEnd?: () => void;
}

/**
 * Reusable provider interface so future local Whisper or custom speech engines
 * can be swapped in without changing the UI or voice session controller.
 */
export interface SpeechRecognitionProvider {
  readonly id: string;
  readonly usesExternalProcessing: boolean;
  isSupported(): boolean;
  start(language: VoiceLanguage, callbacks: SpeechRecognitionCallbacks): void;
  stop(): void;
  cancel(): void;
}
