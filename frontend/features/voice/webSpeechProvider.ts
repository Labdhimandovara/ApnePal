import type {
  SpeechRecognitionCallbacks,
  SpeechRecognitionProvider,
  VoiceErrorCode,
  VoiceLanguage,
} from "@/features/voice/types";

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapVoiceLanguageToBcp47(lang: VoiceLanguage): string {
  if (lang === "hi-IN") return "hi-IN";
  // Hinglish mixes Hindi & English words; en-IN handles Indian English + common Hinglish well
  return "en-IN";
}

function mapBrowserError(errorCode: string): {
  code: VoiceErrorCode;
  message: string;
} {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        code: "permission_denied",
        message:
          "Microphone permission was declined. Please allow microphone access in your browser, or type your request below.",
      };
    case "audio-capture":
      return {
        code: "microphone_unavailable",
        message:
          "No microphone was found on this device. You can type your request below instead.",
      };
    case "network":
      return {
        code: "network_error",
        message:
          "Browser speech recognition could not reach its speech service. Please check your connection or type below.",
      };
    case "no-speech":
      return {
        code: "no_speech",
        message:
          "No speech was heard. Tap the microphone to try again, or type your request.",
      };
    case "aborted":
      return {
        code: "aborted",
        message: "Voice recording was canceled.",
      };
    default:
      return {
        code: "unknown",
        message:
          "Could not transcribe speech right now. Please try again or type your request.",
      };
  }
}

export class WebSpeechRecognitionProvider implements SpeechRecognitionProvider {
  readonly id = "web-speech-api";
  readonly usesExternalProcessing = true;
  private instance: BrowserSpeechRecognitionInstance | null = null;
  private canceled = false;

  isSupported(): boolean {
    return getSpeechRecognitionCtor() !== null;
  }

  start(language: VoiceLanguage, callbacks: SpeechRecognitionCallbacks): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        "unsupported_browser",
        "Voice input is not supported in this browser. Please type your request below."
      );
      return;
    }

    this.cancel();
    this.canceled = false;

    const rec = new Ctor();
    rec.lang = mapVoiceLanguageToBcp47(language);
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let accumulatedFinal = "";

    rec.onstart = () => {
      callbacks.onStart?.();
    };

    rec.onresult = (event) => {
      if (this.canceled) return;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const piece = result[0]?.transcript ?? "";
        if (result.isFinal) {
          accumulatedFinal += (accumulatedFinal ? " " : "") + piece.trim();
        } else {
          interim += piece;
        }
      }
      if (interim.trim()) {
        callbacks.onInterimResult?.(
          [accumulatedFinal, interim.trim()].filter(Boolean).join(" ")
        );
      }
      if (accumulatedFinal.trim()) {
        callbacks.onFinalResult?.(accumulatedFinal.trim());
      }
    };

    rec.onerror = (ev) => {
      if (this.canceled && ev.error === "aborted") return;
      const mapped = mapBrowserError(ev.error);
      callbacks.onError?.(mapped.code, mapped.message);
    };

    rec.onend = () => {
      this.instance = null;
      callbacks.onEnd?.();
    };

    this.instance = rec;
    try {
      rec.start();
    } catch {
      this.instance = null;
      callbacks.onError?.(
        "unknown",
        "Could not start microphone. Please try again or type your request."
      );
    }
  }

  stop(): void {
    try {
      this.instance?.stop();
    } catch {
      // Ignore stop errors if already ended
    }
  }

  cancel(): void {
    this.canceled = true;
    try {
      this.instance?.abort();
    } catch {
      // Ignore abort errors
    }
    this.instance = null;
  }
}
