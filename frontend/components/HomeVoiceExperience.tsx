"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  Mic,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useProjectSession } from "@/context/ProjectSessionContext";
import {
  evaluateClarificationStep,
  type ClarificationField,
  type ClarificationPrompt,
} from "@/features/ai-director/conversationalFlow";
import { requestDirectorPlan } from "@/features/ai-director/directorClient";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { sharedReferenceAnalysisEngine } from "@/features/reference-recreation/referenceAnalysisEngine";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import {
  detectUnsupportedSocialUrl,
  revokeReferenceAttachment,
  validateReferenceFiles,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import { getSampleMediaForTemplate } from "@/features/templates/flagshipSamples";
import { DynamicStyleRegistry } from "@/features/trend-discovery/dynamicStyleRegistry";
import { recommendDynamicStyles } from "@/features/trend-discovery/styleRecommender";
import { matchNavigationCommand } from "@/features/voice/navigationCommands";
import type { VoiceLanguage } from "@/features/voice/types";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import type { CreativePlan } from "@/types/director";
import type {
  CreativeStyleBlueprint,
  RecreationPreferences,
} from "@/types/referenceBlueprint";
import type { Template } from "@/types/template";

interface HomeVoiceExperienceProps {
  templates: Template[];
}

const VOICE_LANGUAGES: Array<{ id: VoiceLanguage; label: string }> = [
  { id: "hinglish", label: "Hinglish" },
  { id: "en-IN", label: "English" },
  { id: "hi-IN", label: "हिन्दी" },
];

export function HomeVoiceExperience({ templates }: HomeVoiceExperienceProps) {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const session = useProjectSession();

  const voice = useVoiceSession({
    defaultLanguage: locale === "hi" ? "hi-IN" : "hinglish",
  });

  const [promptText, setPromptText] = useState(
    session?.directorPrompt ?? ""
  );
  const [combinedPrompt, setCombinedPrompt] = useState(
    session?.combinedDirectorPrompt ?? ""
  );
  const [askedFields, setAskedFields] = useState<ClarificationField[]>(
    session?.askedFields ?? []
  );
  const [pendingClarification, setPendingClarification] =
    useState<ClarificationPrompt | null>(session?.pendingClarification ?? null);
  const [plan, setPlan] = useState<CreativePlan | null>(
    session?.creativePlan ?? null
  );
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [styleOffset, setStyleOffset] = useState(0);
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);

  const refInputRef = useRef<HTMLInputElement | null>(null);
  const [refAttachment, setRefAttachment] =
    useState<ReferenceAttachment | null>(null);
  const [refBlueprint, setRefBlueprint] =
    useState<CreativeStyleBlueprint | null>(
      session?.referenceBlueprint ?? null
    );
  const [refPrefs, setRefPrefs] = useState<RecreationPreferences>(
    session?.recreationPrefs ?? {
      keepTransitions: true,
      keepSpeed: true,
      keepColors: true,
      keepLayout: true,
      keepOpening: true,
      keepEnding: true,
      simplerMode: false,
    }
  );
  const [refStatusMsg, setRefStatusMsg] = useState<string | null>(null);
  const [refOccasionId, setRefOccasionId] = useState<string>("custom");
  const [refTitle, setRefTitle] = useState<string>("");

  // Sync voice transcript into visible input when user speaks
  const inputValue = voice.transcript || promptText;

  const commitStyleToSession = (tpl: Template, activePlan: CreativePlan | null) => {
    if (session) {
      if (activePlan) {
        session.setCreativePlan(activePlan);
        session.setSelectedOccasionId(activePlan.intent.occasion);
        session.setStoryNote(activePlan.suggested_opening_message);
        if (activePlan.intent.recipient) {
          session.setRecipientName(activePlan.intent.recipient);
        }
        if (activePlan.intent.milestone_years) {
          session.setMilestoneNumber(activePlan.intent.milestone_years);
        }
      }
      session.setSelectedTemplateId(tpl.id);
    }
    router.push(`/create?template=${encodeURIComponent(tpl.id)}&stage=memories`);
  };

  const styleRegistry = React.useMemo(
    () => new DynamicStyleRegistry(templates),
    [templates]
  );

  // Resolve up to 3 recommended templates for the active plan using DynamicStyleRegistry
  const recommendedTemplates: Template[] = React.useMemo(() => {
    if (!plan || templates.length === 0) return [];
    const dynamicRanked = recommendDynamicStyles(styleRegistry, {
      prompt: combinedPrompt,
      occasion: plan.intent.occasion,
      mood: plan.intent.mood,
      durationSec: plan.intent.duration_sec,
      limit: 3,
    });

    const candidateIds = [
      plan.recommended_template_id,
      ...plan.alternative_template_ids,
      ...dynamicRanked.map((d) => d.id),
      ...templates.map((item) => item.id),
    ];
    const unique: Template[] = [];
    for (const id of candidateIds) {
      if (unique.some((u) => u.id === id)) continue;
      const found = templates.find((item) => item.id === id);
      if (found) unique.push(found);
    }
    if (unique.length <= 3) return unique;
    const rotated = [
      ...unique.slice(styleOffset % unique.length),
      ...unique.slice(0, styleOffset % unique.length),
    ];
    return rotated.slice(0, 3);
  }, [plan, templates, styleOffset, styleRegistry, combinedPrompt]);

  const handleReferenceFilesChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPlanError(null);
    const check = validateReferenceFiles(files);
    if (!check.valid) {
      setPlanError(check.error ?? "Could not use that reference file.");
      return;
    }
    revokeReferenceAttachment(refAttachment);
    const urls = check.acceptedFiles.map((f) => URL.createObjectURL(f));
    setRefAttachment({
      id: `ref-${Date.now()}`,
      sourceType: check.sourceType,
      files: check.acceptedFiles,
      previewUrls: urls,
      label:
        check.sourceType === "screenshots"
          ? `${check.acceptedFiles.length} reference screenshot(s)`
          : check.acceptedFiles[0].name,
    });
  };

  const samplePreviewBundle = React.useMemo(() => {
    const { items, imageSources } = getSampleMediaForTemplate(
      "counting-memories",
      "/templates/counting-memories/cover.jpg"
    );
    return { ids: items.map((a) => a.id), imageSources };
  }, []);

  const compiledReferencePreview = React.useMemo(() => {
    if (!refBlueprint) return null;
    return compileBlueprintToTimeline({
      blueprint: refBlueprint,
      mediaIds: samplePreviewBundle.ids,
      occasionId: refOccasionId,
      videoTitle: refTitle || undefined,
      preferences: refPrefs,
    });
  }, [refBlueprint, samplePreviewBundle.ids, refOccasionId, refTitle, refPrefs]);

  const commitReferenceToSession = () => {
    if (!refBlueprint) return;
    if (session) {
      session.setReferenceBlueprint(refBlueprint);
      session.setRecreationPrefs(refPrefs);
      session.setSelectedOccasionId(refOccasionId);
      if (refTitle) session.setStoryNote(refTitle);
      if (templates[0]) {
        session.setSelectedTemplateId(templates[0].id);
      }
    }
    router.push("/create?stage=memories&reference=1");
  };

  const handleSubmitIdea = async (
    rawOverride?: string,
    options?: { skipClarification?: boolean }
  ) => {
    const incoming = (rawOverride ?? inputValue).trim();
    const isSkipping = Boolean(options?.skipClarification);

    if (incoming) {
      const socialUrl = detectUnsupportedSocialUrl(incoming);
      if (socialUrl) {
        setPlanError(
          "We cannot download videos directly from Instagram, YouTube, or Pinterest. Please attach a locally saved video, screen recording, or screenshots using the paperclip button."
        );
        return;
      }
    }

    // Reference-based recreation path when user attached a reference video/screenshots
    if (refAttachment) {
      if (planLoading) return;
      setPlanLoading(true);
      setPlanError(null);
      setRefStatusMsg("Understanding this video's style...");
      try {
        const bp = await sharedReferenceAnalysisEngine.analyzeAttachment(
          refAttachment,
          {
            onProgress: (p) => setRefStatusMsg(p.message),
          }
        );

        let occ = "custom";
        let title = "";
        if (incoming.length >= 2) {
          try {
            const p = await requestDirectorPlan(incoming, 0, false);
            occ = p.intent.occasion;
            title = p.suggested_opening_message;
          } catch {
            // Keep default occasion if director service is unavailable
          }
        }
        setRefOccasionId(occ);
        setRefTitle(title);
        setRefBlueprint(bp);
        setPlan(null);
        setRefStatusMsg(null);
        voice.resetTranscript();
        setPromptText("");
        voice.speak(bp.summaryText);
      } catch {
        setPlanError(
          "Could not analyze that reference file. You can still describe your idea or browse styles below."
        );
        setRefStatusMsg(null);
      } finally {
        setPlanLoading(false);
      }
      return;
    }

    // Check contextual selection commands when 3 styles are already visible
    if (plan && recommendedTemplates.length > 0 && incoming) {
      const nav = matchNavigationCommand(incoming);
      if (nav?.type === "SELECT_FIRST_STYLE" && recommendedTemplates[0]) {
        commitStyleToSession(recommendedTemplates[0], plan);
        return;
      }
      if (nav?.type === "SELECT_SECOND_STYLE" && recommendedTemplates[1]) {
        commitStyleToSession(recommendedTemplates[1], plan);
        return;
      }
      if (nav?.type === "SELECT_THIRD_STYLE" && recommendedTemplates[2]) {
        commitStyleToSession(recommendedTemplates[2], plan);
        return;
      }
      if (nav?.type === "SHOW_ANOTHER_STYLE") {
        setStyleOffset((prev) => prev + 1);
        voice.resetTranscript();
        setPromptText("");
        return;
      }
    }

    if (!incoming && !isSkipping) return;
    if (planLoading) return;

    const merged =
      pendingClarification && incoming
        ? `${combinedPrompt} ${incoming}`.trim()
        : incoming || combinedPrompt;
    if (!merged) return;

    setCombinedPrompt(merged);
    setPromptText("");
    voice.resetTranscript();
    setPlanError(null);

    if (session) {
      session.setDirectorPrompt(merged);
      session.setCombinedDirectorPrompt(merged);
      if (incoming) {
        session.setConversationTurns((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: "user", text: incoming },
        ]);
      }
    }

    if (!isSkipping) {
      const clarification = evaluateClarificationStep(merged, null, askedFields);
      if (clarification) {
        const nextAsked = [...askedFields, clarification.field];
        setPendingClarification(clarification);
        setAskedFields(nextAsked);
        session?.setPendingClarification(clarification);
        session?.setAskedFields(nextAsked);
        session?.setConversationTurns((prev) => [
          ...prev,
          { id: `d-${Date.now()}`, role: "director", text: clarification.question },
        ]);
        voice.speak(clarification.question);
        return;
      }
    }

    setPendingClarification(null);
    session?.setPendingClarification(null);
    setPlanLoading(true);
    voice.markUnderstanding();

    try {
      const result = await requestDirectorPlan(merged, 0, false);
      setPlan(result);
      setStyleOffset(0);
      session?.setCreativePlan(result);
      session?.setConversationTurns((prev) => [
        ...prev,
        { id: `d-${Date.now()}`, role: "director", text: result.summary_text },
      ]);
      if (!voice.speak(result.summary_text)) {
        voice.markCompleted();
      }
    } catch {
      setPlanError(
        "Could not reach the director service right now. You can still browse all styles below."
      );
      voice.clearError();
    } finally {
      setPlanLoading(false);
    }
  };

  // Curated 6 flagship templates for the homepage visual inspiration gallery
  const inspirationTemplates = React.useMemo(
    () => templates.slice(0, 6),
    [templates]
  );

  const isListening = voice.state === "listening";
  const isRequesting = voice.state === "requesting_permission";

  return (
    <div className="bg-[#FAF6EF]">
      {/* SECTION 1: Voice-First Creation Hero (fits cleanly above the fold) */}
      <section className="mx-auto max-w-4xl px-4 pt-10 pb-12 text-center sm:px-6 sm:pt-14 sm:pb-16">
        <p className="text-base font-medium text-[#692D50] sm:text-lg">
          {t.heroGreeting}
        </p>
        <h1 className="font-editorial mt-2 text-3xl font-semibold tracking-tight text-[#302536] sm:text-5xl">
          {t.heroQuestion}
        </h1>

        {/* Language & Spoken Reply Controls */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-full border border-[#E6DDD0] bg-white p-1"
            role="group"
            aria-label="Voice language"
          >
            {VOICE_LANGUAGES.map((lang) => {
              const active = voice.language === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => voice.setLanguage(lang.id)}
                  aria-pressed={active}
                  className={`min-h-[40px] rounded-full px-3.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#692D50] text-white"
                      : "text-[#302536] hover:bg-[#FAF6EF]"
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>

          {voice.ttsSupported && (
            <button
              type="button"
              onClick={() =>
                voice.setSpokenResponsesEnabled(!voice.spokenResponsesEnabled)
              }
              aria-pressed={voice.spokenResponsesEnabled}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors ${
                voice.spokenResponsesEnabled
                  ? "border-[#692D50] bg-[#EBC6D4]/30 text-[#692D50]"
                  : "border-[#E6DDD0] bg-white text-[#5B4B63]"
              }`}
            >
              {voice.spokenResponsesEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {voice.spokenResponsesEnabled ? "Voice On" : "Voice Off"}
              </span>
            </button>
          )}
        </div>

        {/* Large Primary Microphone Button */}
        <div className="mt-8 flex flex-col items-center">
          {!isListening && !isRequesting ? (
            <button
              type="button"
              onClick={() => voice.startListening()}
              disabled={planLoading}
              aria-label={t.tapToSpeak}
              className="apne-mic-breathe apne-pressable inline-flex h-24 w-24 items-center justify-center rounded-full bg-[#692D50] text-white shadow-lg transition hover:bg-[#53223F] disabled:opacity-50 sm:h-28 sm:w-28"
            >
              <Mic className="h-10 w-10 sm:h-11 sm:w-11" aria-hidden="true" />
            </button>
          ) : (
            <div className="apne-fade-slide flex flex-col items-center gap-3 rounded-3xl border-2 border-[#692D50] bg-white px-6 py-4 shadow-md">
              <div className="flex items-center gap-2.5 text-base font-semibold text-[#692D50]">
                {isRequesting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />
                    <span>Waiting for microphone...</span>
                  </>
                ) : (
                  <>
                    <span className="flex items-end gap-1" aria-hidden="true">
                      <span className="h-3 w-1.5 animate-pulse rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-6 w-1.5 animate-bounce rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-4 w-1.5 animate-pulse rounded-full bg-[#692D50] motion-reduce:animate-none" />
                      <span className="h-5 w-1.5 animate-bounce rounded-full bg-[#692D50] motion-reduce:animate-none" />
                    </span>
                    <span>Listening... Speak naturally</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => voice.stopListening()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#692D50] px-5 text-sm font-semibold text-white"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  onClick={() => voice.cancelListening()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536]"
                >
                  <X className="h-4 w-4" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          <p className="mt-3 text-base font-semibold text-[#302536]">
            {t.tapToSpeak}
          </p>

          {voice.interimTranscript && (
            <p
              aria-live="polite"
              className="mt-2 rounded-full bg-[#CBD8EE]/40 px-4 py-1.5 text-sm italic text-[#302536]"
            >
              &ldquo;{voice.interimTranscript}&rdquo;
            </p>
          )}
        </div>

        {/* Voice Error Alert */}
        {voice.state === "error" && voice.errorMessage && (
          <div
            role="alert"
            className="mx-auto mt-4 max-w-xl rounded-2xl border border-[#EBC6D4] bg-white p-4 text-left text-sm text-[#302536] shadow-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#692D50]" />
              <div className="flex-1">
                <p className="font-medium">{voice.errorMessage}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {voice.isSupported &&
                    voice.errorCode !== "unsupported_browser" && (
                      <button
                        type="button"
                        onClick={() => voice.retry()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#692D50] px-3.5 text-xs font-semibold text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Try Again</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => voice.clearError()}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3.5 text-xs font-semibold text-[#302536]"
                  >
                    Type Instead
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Simple Text Input Alternative */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitIdea();
          }}
          className="mx-auto mt-6 flex max-w-2xl flex-col gap-2.5 sm:flex-row"
        >
          <label htmlFor="home-idea-input" className="sr-only">
            {t.inputPlaceholder}
          </label>
          <input
            id="home-idea-input"
            type="text"
            value={inputValue}
            onChange={(e) => {
              if (voice.transcript) {
                voice.setTranscript(e.target.value);
              } else {
                setPromptText(e.target.value);
              }
            }}
            placeholder={t.inputPlaceholder}
            disabled={planLoading}
            className="min-h-[54px] flex-1 rounded-2xl border border-[#E6DDD0] bg-white px-5 text-base text-[#302536] shadow-xs placeholder:text-[#5B4B63]/65 focus:border-[#692D50] focus:outline-none"
          />
          <input
            ref={refInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            aria-label="Upload reference video or screenshots"
            onChange={(e) => handleReferenceFilesChange(e.target.files)}
          />
          <button
            type="button"
            onClick={() => refInputRef.current?.click()}
            disabled={planLoading}
            title="Add a reference video, screen recording, or screenshots"
            aria-label="Add reference video or screenshots"
            className={`inline-flex min-h-[54px] items-center justify-center gap-1.5 rounded-2xl border px-4 text-sm font-semibold transition-colors ${
              refAttachment
                ? "border-[#692D50] bg-[#EBC6D4]/30 text-[#692D50]"
                : "border-[#E6DDD0] bg-white text-[#302536] hover:border-[#692D50]"
            }`}
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Reference</span>
          </button>
          <button
            type="submit"
            disabled={
              planLoading ||
              (!refAttachment && inputValue.trim().length < 2)
            }
            className="apne-pressable inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-[#692D50] px-7 text-base font-semibold text-white shadow-sm transition hover:bg-[#53223F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {planLoading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Thinking...</span>
              </>
            ) : (
              <>
                <span>{t.createVideoBtn}</span>
                <Send className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        {/* Reference Attachment Chip & Optional Enhanced Analysis Consent */}
        {refAttachment && (
          <div className="mx-auto mt-3 max-w-2xl space-y-2 rounded-2xl border border-[#D8C9ED] bg-white px-4 py-2.5 text-left text-sm text-[#302536]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Reference attached: <strong>{refAttachment.label}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  revokeReferenceAttachment(refAttachment);
                  setRefAttachment(null);
                  if (refInputRef.current) refInputRef.current.value = "";
                }}
                aria-label="Remove attached reference"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#692D50] hover:bg-[#FAF6EF]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DDD0]/60 pt-2 text-xs text-[#5B4B63]">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#302536]">Mode:</span>
                <button
                  type="button"
                  onClick={() =>
                    setRefBlueprint((prev) =>
                      prev ? { ...prev, recreationMode: "match_reference" } : prev
                    )
                  }
                  className="rounded-full bg-[#692D50] px-3 py-1 font-semibold text-white"
                >
                  Match Reference
                </button>
                <span className="text-[11px] text-[#5B4B63]">
                  (Analyzed locally on your device)
                </span>
              </div>
            </div>
          </div>
        )}

        {refStatusMsg && (
          <p
            aria-live="polite"
            className="mt-3 text-sm font-medium text-[#692D50]"
          >
            {refStatusMsg}
          </p>
        )}

        {/* Contextual short privacy line */}
        <p className="mt-3 text-xs text-[#5B4B63]">
          {t.privacyShort} Browser speech recognition may use online speech
          services when microphone is tapped.
        </p>

        {/* Quick example starters */}
        {!plan && !pendingClarification && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {[
              "Mummy papa ki 25th anniversary ke liye emotional video",
              "Meri beti ka birthday video",
              "Best friend trip memories",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleSubmitIdea(sample)}
                className="min-h-[40px] rounded-full border border-[#E6DDD0] bg-white px-4 py-1.5 text-sm text-[#302536] transition-colors hover:border-[#692D50]"
              >
                {sample}
              </button>
            ))}
          </div>
        )}

        {/* Single Conversational Clarification Prompt */}
        {pendingClarification && (
          <div className="apne-fade-slide mx-auto mt-7 max-w-xl rounded-3xl border border-[#E6DDD0] bg-white p-6 text-left shadow-sm">
            <p className="font-editorial text-xl font-semibold text-[#302536]">
              {pendingClarification.question}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {pendingClarification.quickReplies.map((qr) => (
                <button
                  key={qr.value}
                  type="button"
                  onClick={() => handleSubmitIdea(qr.value)}
                  className="min-h-[44px] rounded-full border border-[#692D50]/40 bg-[#FAF6EF] px-4 py-2 text-sm font-semibold text-[#692D50] transition-colors hover:bg-[#EBC6D4]/35"
                >
                  {qr.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  handleSubmitIdea("", { skipClarification: true })
                }
                className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-medium text-[#5B4B63] hover:text-[#302536]"
              >
                Skip &amp; Use Defaults
              </button>
            </div>
          </div>
        )}

        {planError && (
          <p role="alert" className="mt-4 text-sm font-medium text-[#692D50]">
            {planError}
          </p>
        )}

        {/* SECTION 2A: Reference-Inspired Sample Preview */}
        {refBlueprint && compiledReferencePreview && (
          <div className="apne-fade-slide mt-10 rounded-3xl border border-[#E6DDD0] bg-white p-6 text-left shadow-sm sm:p-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
                  Style Inspired by Your Reference
                </h2>
                <p className="mt-1 text-base text-[#5B4B63]">
                  {refBlueprint.summaryText}
                </p>
              </div>
              <button
                type="button"
                onClick={commitReferenceToSession}
                className="apne-pressable inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-[#692D50] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#53223F]"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Use this style</span>
              </button>
            </div>

            {refBlueprint.unsupportedCharacteristics.length > 0 && (
              <p className="mt-3 rounded-2xl bg-[#FAF6EF] px-4 py-2.5 text-xs text-[#5B4B63]">
                {refBlueprint.unsupportedCharacteristics[0]}
              </p>
            )}

            <div className="mt-5">
              <VideoPreviewPlayer
                timeline={compiledReferencePreview}
                imageSources={samplePreviewBundle.imageSources}
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[#E6DDD0] pt-4">
              <button
                type="button"
                onClick={() =>
                  setRefBlueprint((prev) =>
                    prev
                      ? {
                          ...prev,
                          recreationMode:
                            prev.recreationMode === "inspired_by_reference"
                              ? "match_reference"
                              : "inspired_by_reference",
                        }
                      : prev
                  )
                }
                className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors ${
                  refBlueprint.recreationMode !== "inspired_by_reference"
                    ? "border-[#692D50] bg-[#EBC6D4]/30 text-[#692D50]"
                    : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536]"
                }`}
              >
                {refBlueprint.recreationMode === "inspired_by_reference"
                  ? "Mode: Inspired by Reference"
                  : "Mode: Match Reference"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setRefPrefs((p) => ({ ...p, simplerMode: !p.simplerMode }))
                }
                className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors ${
                  refPrefs.simplerMode
                    ? "border-[#692D50] bg-[#EBC6D4]/30 text-[#692D50]"
                    : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536]"
                }`}
              >
                {refPrefs.simplerMode ? "Simpler Mode: On" : "Make it simpler"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setRefPrefs((p) => ({
                    ...p,
                    customDurationSec:
                      (p.customDurationSec ??
                        refBlueprint.recommendedOutputDurationSec) >= 20
                        ? 12
                        : 20,
                  }))
                }
                className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
              >
                Change the pacing
              </button>
              <button
                type="button"
                onClick={() => {
                  setRefBlueprint(null);
                  session?.setReferenceBlueprint(null);
                }}
                className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-white px-4 text-sm font-medium text-[#5B4B63]"
              >
                Choose another style
              </button>
            </div>
          </div>
        )}

        {/* SECTION 2: Up to 3 Visual-First Style Recommendations */}
        {plan && recommendedTemplates.length > 0 && (
          <div className="apne-fade-slide mt-10 rounded-3xl border border-[#E6DDD0] bg-white p-6 text-left shadow-sm sm:p-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
                  {t.recommendedHeading}
                </h2>
                <p className="mt-1 text-sm text-[#5B4B63]">
                  {plan.summary_text}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  commitStyleToSession(recommendedTemplates[0], plan)
                }
                className="apne-pressable inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-[#692D50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#53223F]"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{t.pickForMe}</span>
              </button>
            </div>

            <div className="mt-6 grid gap-5 sm:grid-cols-3">
              {recommendedTemplates.map((tpl, idx) => {
                const isPlaying = activePreviewId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    style={{ animationDelay: `${idx * 80}ms` }}
                    className="apne-polaroid-in group flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] transition-shadow hover:shadow-md"
                  >
                    <div
                      className="relative aspect-[9/16] w-full overflow-hidden bg-[#302536]"
                      onMouseEnter={() => {
                        if (tpl.preview_video_url) setActivePreviewId(tpl.id);
                      }}
                      onMouseLeave={() => {
                        if (isPlaying) setActivePreviewId(null);
                      }}
                    >
                      {isPlaying && tpl.preview_video_url ? (
                        <video
                          src={tpl.preview_video_url}
                          autoPlay
                          muted
                          loop
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={tpl.preview_asset}
                          alt={tpl.name}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      )}

                      {tpl.preview_video_url && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePreviewId(isPlaying ? null : tpl.id);
                          }}
                          aria-label={
                            isPlaying
                              ? `Pause ${tpl.name} preview`
                              : `Play ${tpl.name} preview`
                          }
                          className="absolute right-3 bottom-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/90 text-[#302536] shadow-sm transition hover:bg-white"
                        >
                          {isPlaying ? (
                            <Square className="h-4 w-4 text-[#692D50]" />
                          ) : (
                            <Play className="h-4 w-4 text-[#692D50]" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 p-3.5">
                      <p className="font-editorial text-base font-semibold text-[#302536]">
                        {tpl.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => commitStyleToSession(tpl, plan)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[#692D50] px-3.5 text-sm font-semibold text-white hover:bg-[#53223F]"
                      >
                        <span>Use</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6DDD0] pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStyleOffset((prev) => prev + 1)}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  {t.showAnotherStyle}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlan(null);
                    setCombinedPrompt("");
                    setAskedFields([]);
                    setPendingClarification(null);
                    session?.resetProjectSession();
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-[#E6DDD0] bg-white px-4 text-sm font-medium text-[#5B4B63]"
                >
                  Start Over
                </button>
              </div>
              <Link
                href="/discover"
                className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#692D50] hover:underline"
              >
                <span>{t.browseAllStyles}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 3: Curated Visual Inspiration Gallery */}
      {inspirationTemplates.length > 0 && (
        <section className="border-t border-[#E6DDD0] bg-white/60 py-12 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-editorial text-2xl font-semibold text-[#302536] sm:text-3xl">
                {t.inspirationHeading}
              </h2>
              <Link
                href="/discover"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-4 text-sm font-semibold text-[#692D50] hover:border-[#692D50]"
              >
                <span>{t.browseAllStyles}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {inspirationTemplates.map((tpl, idx) => {
                const isPlaying = activePreviewId === `insp-${tpl.id}`;
                return (
                  <div
                    key={tpl.id}
                    style={{ animationDelay: `${idx * 60}ms` }}
                    className="apne-polaroid-in group flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white shadow-xs transition-shadow hover:shadow-md"
                  >
                    <div
                      className="relative aspect-[9/16] w-full overflow-hidden bg-[#302536]"
                      onMouseEnter={() => {
                        if (tpl.preview_video_url) {
                          setActivePreviewId(`insp-${tpl.id}`);
                        }
                      }}
                      onMouseLeave={() => {
                        if (isPlaying) setActivePreviewId(null);
                      }}
                    >
                      {isPlaying && tpl.preview_video_url ? (
                        <video
                          src={tpl.preview_video_url}
                          autoPlay
                          muted
                          loop
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={tpl.preview_asset}
                          alt={tpl.name}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      )}
                      {tpl.preview_video_url && (
                        <button
                          type="button"
                          onClick={() =>
                            setActivePreviewId(
                              isPlaying ? null : `insp-${tpl.id}`
                            )
                          }
                          aria-label={
                            isPlaying
                              ? `Pause ${tpl.name}`
                              : `Preview ${tpl.name}`
                          }
                          className="absolute right-2.5 bottom-2.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/90 text-[#302536] shadow-sm"
                        >
                          {isPlaying ? (
                            <Square className="h-3.5 w-3.5 text-[#692D50]" />
                          ) : (
                            <Play className="h-3.5 w-3.5 text-[#692D50]" />
                          )}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 p-3">
                      <p className="font-editorial truncate text-sm font-semibold text-[#302536]">
                        {tpl.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => commitStyleToSession(tpl, null)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#FAF6EF] text-xs font-semibold text-[#692D50] transition-colors hover:bg-[#692D50] hover:text-white"
                      >
                        Use Style
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
