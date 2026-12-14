"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  fetchDirectorStatus,
  mapDirectorOpsToTimelineOps,
  parsePhotoFramingVoiceCommand,
  requestDirectorInterpret,
} from "@/features/ai-director/directorClient";
import {
  matchNavigationCommand,
  type NavigationCommandType,
} from "@/features/voice/navigationCommands";
import { VoiceInputBar } from "@/features/voice/VoiceInputBar";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import type { ConversationTurn, DirectorStatus } from "@/types/director";
import type { LocalMediaItem, Template } from "@/types/template";
import type { VideoProjectTimeline } from "@/types/timeline";
import type { TimelineOperation } from "@/features/timeline/operations";

const SUGGESTED_COMMANDS = [
  "Make it emotional",
  "Make it faster",
  "Make it 15 seconds",
  "Starting thodi fast kar do",
  "Use golden glow filter",
  "Change music to romantic",
  "Make the first photo black and white",
  "Undo",
];

interface DirectorEditPanelProps {
  timeline: VideoProjectTimeline;
  templates: Template[];
  mediaItems: LocalMediaItem[];
  canUndo: boolean;
  onDispatch: (op: TimelineOperation) => void;
  onNavigate?: (command: NavigationCommandType) => void;
  onBeforeMicStart?: () => void;
  onAfterMicStop?: () => void;
}

export function DirectorEditPanel({
  timeline,
  templates,
  mediaItems,
  canUndo,
  onDispatch,
  onNavigate,
  onBeforeMicStart,
  onAfterMicStop,
}: DirectorEditPanelProps) {
  const [loading, setLoading] = useState(false);
  const [useGemini, setUseGemini] = useState(false);
  const [status, setStatus] = useState<DirectorStatus | null>(null);
  const [history, setHistory] = useState<ConversationTurn[]>([]);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<{
    type: NavigationCommandType;
    label: string;
  } | null>(null);

  const voice = useVoiceSession({
    defaultLanguage: "hinglish",
    onBeforeMicStart,
    onAfterMicStop,
  });

  useEffect(() => {
    fetchDirectorStatus()
      .then((s) => {
        setStatus(s);
        setUseGemini(s.gemini_configured);
      })
      .catch(() => {});
  }, []);

  const handleSend = async (textOverride?: string) => {
    const prompt = (textOverride ?? voice.transcript).trim();
    if (!prompt || loading) return;

    voice.resetTranscript();
    setPendingNavConfirm(null);

    const userTurn: ConversationTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      text: prompt,
    };

    const nav = matchNavigationCommand(prompt);
    if (nav) {
      if (nav.type === "UNDO") {
        onDispatch({ type: "UNDO" });
        const msg = "Undid the last change.";
        setHistory((prev) => [
          ...prev,
          userTurn,
          { id: `d-${Date.now()}`, role: "director", text: msg, source: "local" },
        ]);
        voice.speak(msg);
        return;
      }
      if (nav.type === "REDO") {
        onDispatch({ type: "REDO" });
        const msg = "Redid the change.";
        setHistory((prev) => [
          ...prev,
          userTurn,
          { id: `d-${Date.now()}`, role: "director", text: msg, source: "local" },
        ]);
        voice.speak(msg);
        return;
      }
      if (onNavigate) {
        if (nav.requiresUserActivation) {
          setPendingNavConfirm({ type: nav.type, label: nav.label });
          const msg = `Tap "${nav.label}" below to confirm.`;
          setHistory((prev) => [
            ...prev,
            userTurn,
            { id: `d-${Date.now()}`, role: "director", text: msg, source: "local" },
          ]);
          voice.speak(msg);
          return;
        }
        onNavigate(nav.type);
        const msg = `${nav.label}.`;
        setHistory((prev) => [
          ...prev,
          userTurn,
          { id: `d-${Date.now()}`, role: "director", text: msg, source: "local" },
        ]);
        voice.speak(msg);
        return;
      }
    }

    const framing = parsePhotoFramingVoiceCommand(prompt);
    if (framing) {
      onDispatch(framing.op);
      setHistory((prev) => [
        ...prev,
        userTurn,
        { id: `d-${Date.now()}`, role: "director", text: framing.reply, source: "local" },
      ]);
      voice.speak(framing.reply);
      return;
    }

    setLoading(true);
    voice.markUnderstanding();

    try {
      const res = await requestDirectorInterpret(
        prompt,
        timeline,
        mediaItems.length,
        useGemini
      );

      if (res.understood && res.operations.length > 0) {
        voice.markApplying();
        const mapped = mapDirectorOpsToTimelineOps(
          res.operations,
          timeline,
          templates,
          mediaItems
        );

        if (mapped.length === 1 && mapped[0].type === "UNDO") {
          onDispatch({ type: "UNDO" });
        } else if (mapped.length === 1 && mapped[0].type === "REDO") {
          onDispatch({ type: "REDO" });
        } else if (mapped.length > 0) {
          onDispatch({ type: "APPLY_BATCH", ops: mapped });
        }

        setHistory((prev) => [
          ...prev,
          userTurn,
          {
            id: `d-${Date.now()}`,
            role: "director",
            text: res.interpretation,
            changes: res.change_summary,
            source: res.source,
          },
        ]);
        if (!voice.speak(res.interpretation)) {
          voice.markCompleted();
        }
      } else {
        const reply =
          res.unsupported_reason ||
          res.clarification ||
          "Could not apply that instruction.";
        setHistory((prev) => [
          ...prev,
          userTurn,
          {
            id: `d-${Date.now()}`,
            role: "director",
            text: reply,
            source: res.source,
          },
        ]);
        if (!voice.speak(reply)) {
          voice.markCompleted();
        }
      }
    } catch {
      const errReply =
        "Could not reach the AI Director service right now. You can still use Quick Edit below.";
      setHistory((prev) => [
        ...prev,
        userTurn,
        {
          id: `d-${Date.now()}`,
          role: "director",
          text: errReply,
        },
      ]);
      voice.speak(errReply);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[#692D50]/25 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBC6D4]/50 text-[#692D50]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
              Ask Your Video Director
            </h2>
            <p className="text-sm text-[#5B4B63]">
              Type any change in English, Hindi, or Hinglish—your preview updates
              right away.
            </p>
          </div>
        </div>

        {canUndo && (
          <button
            type="button"
            onClick={() => onDispatch({ type: "UNDO" })}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            <span>Undo Changes</span>
          </button>
        )}
      </div>

      {/* Privacy Notice & Optional Gemini Toggle */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FAF6EF] px-4 py-2.5 text-xs text-[#5B4B63]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#692D50]" />
          <span>
            {status?.gemini_configured && useGemini
              ? "Advanced AI active: sends typed text only (your photos never leave your device)."
              : "Local AI Director active: runs on-device without external AI calls."}
          </span>
        </div>
        {status?.gemini_configured && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#302536]">
            <input
              type="checkbox"
              checked={useGemini}
              onChange={(e) => setUseGemini(e.target.checked)}
              className="h-4 w-4 accent-[#692D50]"
            />
            <span>Use Gemini for complex requests</span>
          </label>
        )}
      </div>

      {/* Voice & Text Instruction Input */}
      <div className="mt-4">
        <VoiceInputBar
          voice={voice}
          compact
          busy={loading}
          placeholder='e.g. "Make this emotional", "Starting thodi fast kar do", "Make it 15 seconds", or "Play video"'
          submitLabel="Apply"
          onSubmitInstruction={(text) => handleSend(text)}
        />
      </div>

      {pendingNavConfirm && onNavigate && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#692D50]/30 bg-[#EBC6D4]/25 px-4 py-3 text-sm text-[#302536]">
          <span className="font-medium">
            Confirm action: <strong>{pendingNavConfirm.label}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onNavigate(pendingNavConfirm.type);
                setPendingNavConfirm(null);
              }}
              className="min-h-[42px] rounded-xl bg-[#692D50] px-4 py-1.5 text-xs font-semibold text-white"
            >
              {pendingNavConfirm.label}
            </button>
            <button
              type="button"
              onClick={() => setPendingNavConfirm(null)}
              className="min-h-[42px] rounded-xl border border-[#E6DDD0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5B4B63]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Suggested Senior-Friendly Chips */}
      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTED_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => handleSend(cmd)}
            disabled={loading}
            className="min-h-[40px] rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3.5 text-sm font-medium text-[#302536] transition-colors hover:border-[#692D50] hover:bg-[#EBC6D4]/25"
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Session Conversation History */}
      {history.length > 0 && (
        <div className="mt-5 max-h-56 space-y-2.5 overflow-y-auto rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4">
          {history.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-xl px-3.5 py-2.5 text-sm ${
                turn.role === "user"
                  ? "ml-auto max-w-[85%] bg-[#692D50] text-white"
                  : "mr-auto max-w-[90%] border border-[#E6DDD0] bg-white text-[#302536]"
              }`}
            >
              <p className="font-medium">{turn.text}</p>
              {turn.changes && turn.changes.length > 0 && (
                <ul className="mt-1.5 space-y-1 text-xs text-[#5B4B63]">
                  {turn.changes.map((c, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#692D50]" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
