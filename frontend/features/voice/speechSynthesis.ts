import type { VoiceLanguage } from "@/features/voice/types";

export interface SpeakOptions {
  language?: VoiceLanguage;
  rate?: number; // 0.75 .. 1.25
  voiceURI?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function getAvailableSystemVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

export function pickVoiceForLanguage(
  lang: VoiceLanguage,
  voiceURI?: string
): SpeechSynthesisVoice | null {
  const voices = getAvailableSystemVoices();
  if (voices.length === 0) return null;

  if (voiceURI) {
    const exact = voices.find((v) => v.voiceURI === voiceURI);
    if (exact) return exact;
  }

  const targetPrefix = lang === "hi-IN" ? "hi" : "en";
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith(`${targetPrefix}-in`)) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix)) ??
    voices[0] ??
    null
  );
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synthesis cancel errors
  }
}

export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) {
    options.onError?.();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const lang = options.language ?? "en-IN";
    utterance.lang = lang === "hi-IN" ? "hi-IN" : "en-IN";
    utterance.rate = Math.max(0.7, Math.min(1.4, options.rate ?? 1.0));

    const voice = pickVoiceForLanguage(lang, options.voiceURI);
    if (voice) {
      utterance.voice = voice;
    }

    utterance.onstart = () => options.onStart?.();
    utterance.onend = () => options.onEnd?.();
    utterance.onerror = () => options.onError?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options.onError?.();
    return false;
  }
}
