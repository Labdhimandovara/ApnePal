import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateClarificationStep } from "@/features/ai-director/conversationalFlow";
import { matchNavigationCommand } from "@/features/voice/navigationCommands";
import { VoiceInputBar } from "@/features/voice/VoiceInputBar";
import { WebSpeechRecognitionProvider } from "@/features/voice/webSpeechProvider";
import { useVoiceSession } from "@/hooks/useVoiceSession";

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  startCalls = 0;
  stopCalls = 0;
  abortCalls = 0;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start() {
    this.startCalls += 1;
  }

  stop() {
    this.stopCalls += 1;
  }

  abort() {
    this.abortCalls += 1;
  }

  emitStart() {
    this.onstart?.();
  }

  emitResult(transcript: string, isFinal: boolean) {
    this.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal,
          0: { transcript },
        },
      },
    });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }

  emitEnd() {
    this.onend?.();
  }
}

function VoiceHarness({
  onSubmit = vi.fn(),
  onBeforeMicStart,
  onAfterMicStop,
}: {
  onSubmit?: (text: string) => void;
  onBeforeMicStart?: () => void;
  onAfterMicStop?: () => void;
}) {
  const voice = useVoiceSession({
    defaultLanguage: "hinglish",
    onBeforeMicStart,
    onAfterMicStop,
  });

  return (
    <div>
      <span data-testid="voice-state">{voice.state}</span>
      <button
        type="button"
        onClick={() => voice.speak("Video ready hai")}
        data-testid="trigger-speak"
      >
        Speak Test
      </button>
      <VoiceInputBar voice={voice} onSubmitInstruction={onSubmit} />
    </div>
  );
}

describe("Phase 4 Voice Session, Navigation & Multi-Turn Flow", () => {
  const cancelSpy = vi.fn();
  const speakSpy = vi.fn();

  beforeEach(() => {
    MockSpeechRecognition.instances = [];
    cancelSpy.mockReset();
    speakSpy.mockReset();

    (window as unknown as Record<string, unknown>).SpeechRecognition =
      MockSpeechRecognition;

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel: cancelSpy,
        speak: speakSpy,
        getVoices: () => [
          { name: "Google Hindi", lang: "hi-IN", voiceURI: "hi-in-1" },
          { name: "Google English India", lang: "en-IN", voiceURI: "en-in-1" },
        ],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance =
      class MockUtterance {
        text: string;
        lang = "";
        rate = 1;
        voice: unknown = null;
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      };
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });

  it("handles unsupported browser cleanly", () => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    const provider = new WebSpeechRecognitionProvider();
    expect(provider.isSupported()).toBe(false);

    render(<VoiceHarness />);
    fireEvent.click(screen.getByRole("button", { name: /tap to speak/i }));
    expect(screen.getByRole("alert").textContent).toMatch(/not supported/i);
    expect(screen.getByTestId("voice-state").textContent).toBe("error");
  });

  it("maps English, Hindi, and Hinglish languages and handles interim/final speech results", () => {
    const onSubmit = vi.fn();
    render(<VoiceHarness onSubmit={onSubmit} />);

    // Select Hindi
    fireEvent.click(screen.getByRole("button", { name: /hindi/i }));
    fireEvent.click(screen.getByRole("button", { name: /tap to speak/i }));

    // Stops TTS before opening mic
    expect(cancelSpy).toHaveBeenCalled();

    const rec = MockSpeechRecognition.instances[0];
    expect(rec.lang).toBe("hi-IN");

    act(() => rec.emitStart());
    expect(screen.getByTestId("voice-state").textContent).toBe("listening");

    // Rapid duplicate click guard: Stop button is shown instead of Tap to Speak
    expect(screen.queryByRole("button", { name: /tap to speak/i })).toBeNull();

    act(() => rec.emitResult("Meri beti ka", false));
    expect(screen.getByText(/hearing:/i).textContent).toContain("Meri beti ka");

    act(() => rec.emitResult("Meri beti ka 21st birthday hai", true));
    act(() => rec.emitEnd());

    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(input.value).toBe("Meri beti ka 21st birthday hai");

    // User edits transcript before sending
    fireEvent.change(input, {
      target: { value: "Meri beti ka 21st birthday hai emotional" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send instruction/i }));
    expect(onSubmit).toHaveBeenCalledWith(
      "Meri beti ka 21st birthday hai emotional"
    );
  });

  it("handles permission denied and cancel cleanly", () => {
    const onAfterMicStop = vi.fn();
    render(<VoiceHarness onAfterMicStop={onAfterMicStop} />);

    fireEvent.click(screen.getByRole("button", { name: /tap to speak/i }));
    const rec = MockSpeechRecognition.instances[0];
    act(() => rec.emitError("not-allowed"));

    expect(screen.getByRole("alert").textContent).toMatch(
      /permission was declined/i
    );
    expect(onAfterMicStop).toHaveBeenCalled();

    // Retry and cancel
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    const rec2 = MockSpeechRecognition.instances[1];
    act(() => rec2.emitStart());
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(rec2.abortCalls).toBe(1);
    expect(screen.getByTestId("voice-state").textContent).toBe("idle");
  });

  it("triggers TTS when spoken responses are enabled and cleans up on unmount", () => {
    const { unmount } = render(<VoiceHarness />);
    fireEvent.click(screen.getByRole("button", { name: /spoken replies: off/i }));
    fireEvent.click(screen.getByTestId("trigger-speak"));
    expect(speakSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(cancelSpy).toHaveBeenCalled();
  });

  it("evaluates multi-turn clarification without repeating known details", () => {
    const step1 = evaluateClarificationStep(
      "Mummy papa ki anniversary hai",
      null,
      []
    );
    expect(step1?.field).toBe("milestone");

    const step2 = evaluateClarificationStep(
      "Mummy papa ki anniversary hai 25 years",
      null,
      ["milestone"]
    );
    expect(step2?.field).toBe("mood");

    const step3 = evaluateClarificationStep(
      "Mummy papa ki anniversary hai 25 years emotional",
      null,
      ["milestone", "mood"]
    );
    expect(step3).toBeNull();

    // Complete prompt skips clarification entirely
    const complete = evaluateClarificationStep(
      "Meri beti ka 21st birthday hai. Ek emotional aur beautiful video banana hai.",
      null,
      []
    );
    expect(complete).toBeNull();
  });

  it("matches validated navigation commands and rejects timeline edit instructions", () => {
    expect(matchNavigationCommand("Next photo")?.type).toBe("NEXT_PHOTO");
    expect(matchNavigationCommand("Skip this")?.type).toBe("SKIP_SHOT");
    expect(matchNavigationCommand("Add more photos")?.type).toBe(
      "ADD_MORE_PHOTOS"
    );
    expect(matchNavigationCommand("Create my video")?.type).toBe("CREATE_VIDEO");
    expect(matchNavigationCommand("Undo")?.type).toBe("UNDO");
    expect(matchNavigationCommand("Download video")?.requiresUserActivation).toBe(
      true
    );
    expect(matchNavigationCommand("Starting thodi fast kar do")).toBeNull();
    expect(matchNavigationCommand("Make it 15 seconds")).toBeNull();
  });
});
