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
  Music,
  Paperclip,
  Pause,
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
import { MusicPickerPanel } from "@/features/music/MusicPickerPanel";
import type { TimelineMusic } from "@/types/timeline";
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
import { personalizeOccasionContext } from "@/features/templates/occasions";
import { DynamicStyleRegistry } from "@/features/trend-discovery/dynamicStyleRegistry";
import { recommendDynamicStyles } from "@/features/trend-discovery/styleRecommender";
import {
  buildCoverTimelineForStyle,
  generateCoverDataUrlFromTimeline,
  generateReferenceCoverDataUrl,
} from "@/features/video-engine/coverGenerationEngine";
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
  const refAbortRef = useRef<AbortController | null>(null);
  const origVideoRef = useRef<HTMLVideoElement | null>(null);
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
  const [refProgress, setRefProgress] = useState<number>(0);
  const [refAnalyzing, setRefAnalyzing] = useState<boolean>(false);
  const [refDecodeError, setRefDecodeError] = useState<string | null>(null);
  const [syncPlaying, setSyncPlaying] = useState<boolean>(false);
  const [refOccasionId, setRefOccasionId] = useState<string>("custom");
  const [refTitle, setRefTitle] = useState<string>("");
  const [showTemplateCode, setShowTemplateCode] = useState<boolean>(false);
  const [templateCodeDraft, setTemplateCodeDraft] = useState<string>("");
  const [templateCodeError, setTemplateCodeError] = useState<string | null>(null);
  const [refLocalCoverUrl, setRefLocalCoverUrl] = useState<string | null>(null);
  const [personalizedRecCovers, setPersonalizedRecCovers] = useState<
    Record<string, string>
  >({});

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

  // Dynamically personalize recommended style covers based on the user's occasion/milestone
  React.useEffect(() => {
    if (!plan || recommendedTemplates.length === 0) {
      setPersonalizedRecCovers({});
      return;
    }
    let cancelled = false;
    const ctx = personalizeOccasionContext({
      occasionId: plan.intent.occasion,
      recipientName: plan.intent.recipient ?? undefined,
      milestoneNumber: plan.intent.milestone_years ?? undefined,
      customOpening: plan.suggested_opening_message,
      customClosing: plan.suggested_closing_message,
    });
    (async () => {
      const next: Record<string, string> = {};
      for (const tpl of recommendedTemplates) {
        if (cancelled) return;
        const { items, imageSources } = getSampleMediaForTemplate(
          tpl.id,
          tpl.preview_asset
        );
        const timeline = buildCoverTimelineForStyle({
          template: tpl,
          mediaItems: items,
          occasionId: ctx.occasionId,
          titleText: ctx.titleText,
          closingText: ctx.closingText,
          recipientName: ctx.recipientName,
          milestoneNumber: ctx.milestoneNumber,
        });
        const res = await generateCoverDataUrlFromTimeline({
          timeline,
          imageSources,
          styleId: tpl.id,
        });
        if (res.dataUrl) next[tpl.id] = res.dataUrl;
      }
      if (!cancelled) setPersonalizedRecCovers(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [plan, recommendedTemplates]);

  const runReferenceAnalysis = async (
    attachment: ReferenceAttachment,
    optionalPrompt = ""
  ) => {
    refAbortRef.current?.abort();
    const controller = new AbortController();
    refAbortRef.current = controller;

    setRefAnalyzing(true);
    setPlanLoading(true);
    setPlanError(null);
    setRefDecodeError(null);
    setRefProgress(0.08);
    setRefStatusMsg("Reading your reference video...");
    setSyncPlaying(false);

    try {
      const bp = await sharedReferenceAnalysisEngine.analyzeAttachment(
        attachment,
        {
          signal: controller.signal,
          onProgress: (p) => {
            setRefStatusMsg(p.message);
            setRefProgress(p.progress);
          },
        }
      );
      if (controller.signal.aborted) return;

      let occ = "custom";
      let title = "";
      const trimmedPrompt = optionalPrompt.trim();
      if (trimmedPrompt.length >= 2) {
        try {
          const p = await requestDirectorPlan(trimmedPrompt, 0, false);
          occ = p.intent.occasion;
          title = p.suggested_opening_message;
        } catch {
          // Keep default occasion if director service is unavailable
        }
      }

      // Refresh attachment reference so thumbnailUrl & durationSec appear in UI
      setRefAttachment((prev) =>
        prev && prev.id === attachment.id ? { ...attachment } : prev
      );
      setRefOccasionId(occ);
      setRefTitle(title);
      setRefBlueprint(bp);
      setPlan(null);
      setRefProgress(1);
      setRefStatusMsg(null);
      voice.resetTranscript();
      if (trimmedPrompt) setPromptText("");
      voice.speak(bp.summaryText);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Could not decode this reference file. Please try another MP4 or WebM video.";
      setRefDecodeError(msg);
      setPlanError(msg);
      setRefStatusMsg(null);
      setRefProgress(0);
    } finally {
      if (refAbortRef.current === controller) {
        setRefAnalyzing(false);
        setPlanLoading(false);
      }
    }
  };

  const handleReferenceFilesChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPlanError(null);
    setRefDecodeError(null);
    const check = validateReferenceFiles(files);
    if (!check.valid) {
      setPlanError(check.error ?? "Could not use that reference file.");
      return;
    }
    refAbortRef.current?.abort();
    revokeReferenceAttachment(refAttachment);
    const urls = check.acceptedFiles.map((f) => URL.createObjectURL(f));
    const nextAttachment: ReferenceAttachment = {
      id: `ref-${Date.now()}`,
      sourceType: check.sourceType,
      files: check.acceptedFiles,
      previewUrls: urls,
      label:
        check.sourceType === "screenshots"
          ? `${check.acceptedFiles.length} reference screenshot(s)`
          : check.acceptedFiles[0].name,
    };
    setRefAttachment(nextAttachment);
    setRefBlueprint(null);
    setSyncPlaying(false);
    void runReferenceAnalysis(nextAttachment, inputValue);
  };

  const toggleSyncPlay = () => {
    setSyncPlaying((prev) => {
      const next = !prev;
      const vid = origVideoRef.current;
      if (vid) {
        if (next) {
          if (vid.currentTime >= (vid.duration || 0) - 0.1) {
            vid.currentTime = 0;
          }
          void vid.play().catch(() => {});
        } else {
          vid.pause();
        }
      }
      return next;
    });
  };

  const samplePreviewBundle = React.useMemo(() => {
    const travel = getSampleMediaForTemplate(
      "polaroid-dump",
      "/samples/themes/travel-dump/travel-dump-01.jpg"
    );
    const sunlit = getSampleMediaForTemplate(
      "sunlit-days",
      "/samples/themes/sunlit-days/sunlit-days-01.jpg"
    );
    const items = [...travel.items, ...sunlit.items];
    return {
      ids: items.map((a) => a.id),
      imageSources: { ...travel.imageSources, ...sunlit.imageSources },
    };
  }, []);

  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [refMusicOverride, setRefMusicOverride] = useState<Partial<TimelineMusic> | null>(null);

  const compiledReferencePreview = React.useMemo(() => {
    if (!refBlueprint) return null;
    const compiled = compileBlueprintToTimeline({
      blueprint: refBlueprint,
      mediaIds: samplePreviewBundle.ids,
      occasionId: refOccasionId,
      videoTitle: refTitle || undefined,
      preferences: refPrefs,
    });
    if (refMusicOverride) {
      return {
        ...compiled,
        music: {
          ...compiled.music,
          ...refMusicOverride,
        },
      };
    }
    return compiled;
  }, [refBlueprint, samplePreviewBundle.ids, refOccasionId, refTitle, refPrefs, refMusicOverride]);

  // Session-local cover generation for reference-derived compositions (never uploaded/published)
  React.useEffect(() => {
    if (!refBlueprint || !compiledReferencePreview) {
      setRefLocalCoverUrl(null);
      return;
    }
    let cancelled = false;
    void generateReferenceCoverDataUrl({
      blueprint: refBlueprint,
      timeline: compiledReferencePreview,
      imageSources: samplePreviewBundle.imageSources,
    }).then((res) => {
      if (!cancelled && res.dataUrl) {
        setRefLocalCoverUrl(res.dataUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refBlueprint, compiledReferencePreview, samplePreviewBundle.imageSources]);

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
      if (refAnalyzing || planLoading) return;
      await runReferenceAnalysis(refAttachment, incoming);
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

        {/* Compact Visual Reference Card */}
        {refAttachment && (
          <div className="mx-auto mt-4 max-w-2xl rounded-2xl border border-[#D8C9ED] bg-white p-3.5 text-left text-sm text-[#302536] shadow-sm">
            <div className="flex items-center gap-3.5">
              {/* Visual Thumbnail */}
              <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E6DDD0] bg-[#FAF6EF]">
                {refAttachment.thumbnailUrl ? (
                  <img
                    src={refAttachment.thumbnailUrl}
                    alt={refAttachment.label}
                    className="h-full w-full object-cover"
                  />
                ) : refAttachment.sourceType === "screenshots" &&
                  refAttachment.previewUrls[0] ? (
                  <img
                    src={refAttachment.previewUrls[0]}
                    alt={refAttachment.label}
                    className="h-full w-full object-cover"
                  />
                ) : refAttachment.previewUrls[0] ? (
                  <video
                    src={refAttachment.previewUrls[0]}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[#302536]">
                  {refAttachment.label}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5B4B63]">
                  {typeof refAttachment.durationSec === "number" && (
                    <span className="rounded-full bg-[#FAF6EF] px-2.5 py-0.5 font-medium text-[#302536]">
                      {refAttachment.durationSec}s
                    </span>
                  )}
                  <span className="rounded-full bg-[#EBC6D4]/30 px-2.5 py-0.5 font-semibold text-[#692D50]">
                    {refBlueprint?.recreationMode === "inspired_by_reference"
                      ? "Inspired by Reference"
                      : "Match Reference"}
                  </span>
                  <span>Analyzed locally on your device</span>
                </div>

                {refAnalyzing && (
                  <div className="mt-2 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FAF6EF]">
                      <div
                        className="h-full rounded-full bg-[#692D50] transition-all duration-300"
                        style={{
                          width: `${Math.max(8, Math.round(refProgress * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs font-medium text-[#692D50]">
                      {refStatusMsg ?? "Analyzing reference..."} (
                      {Math.round(refProgress * 100)}%)
                    </p>
                  </div>
                )}

                {refDecodeError && !refAnalyzing && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runReferenceAnalysis(refAttachment, inputValue)
                      }
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#692D50] px-3 text-xs font-semibold text-white hover:bg-[#53223F]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => refInputRef.current?.click()}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-xs font-semibold text-[#302536]"
                    >
                      <span>Replace video</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => refInputRef.current?.click()}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-[#E6DDD0] px-3 text-xs font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refAbortRef.current?.abort();
                    revokeReferenceAttachment(refAttachment);
                    setRefAttachment(null);
                    setRefBlueprint(null);
                    setRefDecodeError(null);
                    setRefStatusMsg(null);
                    setRefAnalyzing(false);
                    setSyncPlaying(false);
                    if (refInputRef.current) refInputRef.current.value = "";
                  }}
                  aria-label="Remove attached reference"
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#692D50] hover:bg-[#FAF6EF]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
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
                {refLocalCoverUrl && (
                  <p className="mt-1 text-xs font-medium text-[#692D50]">
                    Representative cover generated locally · stays on your device
                  </p>
                )}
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

            {refBlueprint.detectedContentRegion?.isScreenRecording && (
              <p className="mt-3 rounded-2xl bg-[#FAF6EF] px-4 py-2.5 text-xs text-[#5B4B63]">
                Screen recording detected ({refBlueprint.aspectRatio} creative area isolated; excluded{" "}
                {refBlueprint.detectedContentRegion.excludedRegions.slice(0, 2).join(" & ").toLowerCase()}).
              </p>
            )}

            {refBlueprint.unsupportedCharacteristics.length > 0 && (
              <p className="mt-3 rounded-2xl bg-[#FAF6EF] px-4 py-2.5 text-xs text-[#5B4B63]">
                {refBlueprint.unsupportedCharacteristics[0]}
              </p>
            )}

            <div className="mt-5 space-y-4">
              {refAttachment && refAttachment.sourceType !== "screenshots" && (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#5B4B63]">
                    Side-by-side preview
                  </span>
                  <button
                    type="button"
                    onClick={toggleSyncPlay}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#692D50]/30 bg-[#FAF6EF] px-4 text-sm font-semibold text-[#692D50] hover:bg-[#EBC6D4]/30"
                  >
                    {syncPlaying ? (
                      <>
                        <Pause className="h-4 w-4" />
                        <span>Pause Both</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        <span>Play Both Together</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <div
                className={
                  refAttachment
                    ? "grid gap-4 md:grid-cols-2"
                    : "mx-auto max-w-md"
                }
              >
                {refAttachment && (
                  <div className="rounded-3xl border border-[#E6DDD0] bg-[#FAF6EF] p-4 shadow-sm">
                    <p className="mb-2.5 text-sm font-semibold text-[#302536]">
                      Original Reference
                    </p>
                    {refAttachment.sourceType === "screenshots" ? (
                      <img
                        src={refAttachment.previewUrls[0]}
                        alt="Original reference"
                        className="mx-auto max-h-[360px] w-auto rounded-2xl object-contain"
                      />
                    ) : (
                      <video
                        ref={origVideoRef}
                        src={refAttachment.previewUrls[0]}
                        controls
                        muted
                        playsInline
                        onEnded={() => setSyncPlaying(false)}
                        className="mx-auto max-h-[360px] w-full rounded-2xl bg-black object-contain"
                      />
                    )}
                  </div>
                )}

                <div>
                  <p className="mb-2.5 text-sm font-semibold text-[#692D50]">
                    Recreated Version
                  </p>
                  <VideoPreviewPlayer
                    timeline={compiledReferencePreview}
                    imageSources={samplePreviewBundle.imageSources}
                    compact
                    externalPlaying={syncPlaying}
                    onPlayingChange={(playing) => {
                      setSyncPlaying(playing);
                      const vid = origVideoRef.current;
                      if (vid) {
                        if (playing) {
                          void vid.play().catch(() => {});
                        } else {
                          vid.pause();
                        }
                      }
                    }}
                  />
                </div>
              </div>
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
                    ? "border-[#5B3E96] bg-[#EDE8F8] text-[#5B3E96]"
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
                    ? "border-[#5B3E96] bg-[#EDE8F8] text-[#5B3E96]"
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
                className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#5B3E96]"
              >
                Change the pacing
              </button>
              <button
                type="button"
                onClick={() =>
                  setRefPrefs((p) => {
                    const current =
                      p.aspectRatioOverride ?? refBlueprint.aspectRatio;
                    return {
                      ...p,
                      aspectRatioOverride:
                        current === "16:9" ? "9:16" : "16:9",
                    };
                  })
                }
                className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 text-sm font-semibold text-[#302536] hover:border-[#5B3E96]"
              >
                Format: {refPrefs.aspectRatioOverride ?? refBlueprint.aspectRatio}
              </button>
              <button
                type="button"
                onClick={() => setShowMusicPicker((prev) => !prev)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                  showMusicPicker
                    ? "border-[#5B3E96] bg-[#EDE8F8] text-[#5B3E96]"
                    : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#5B3E96]"
                }`}
              >
                <Music className="h-4 w-4" />
                {showMusicPicker ? "Hide Music" : "Add / Change Music"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showTemplateCode;
                  setShowTemplateCode(next);
                  if (next) {
                    setTemplateCodeDraft(
                      JSON.stringify(
                        {
                          layoutLockedSlots: refBlueprint.layoutLockedSlots ?? [],
                          extractedTextOverlays: refBlueprint.extractedTextOverlays ?? [],
                          recommendedOutputDurationSec:
                            refBlueprint.recommendedOutputDurationSec,
                        },
                        null,
                        2
                      )
                    );
                    setTemplateCodeError(null);
                  }
                }}
                className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors ${
                  showTemplateCode
                    ? "border-[#5B3E96] bg-[#EDE8F8] text-[#5B3E96]"
                    : "border-[#E6DDD0] bg-[#FAF6EF] text-[#302536] hover:border-[#5B3E96]"
                }`}
              >
                {showTemplateCode ? "Hide Template Code" : "Edit Template Code"}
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

            {showMusicPicker && (
              <div className="mt-4">
                <MusicPickerPanel
                  currentMusic={compiledReferencePreview.music}
                  onSelectMusic={(m) =>
                    setRefMusicOverride((prev) => ({ ...(prev ?? {}), ...m }))
                  }
                />
              </div>
            )}

            {/* Editable Reference Template & Overlay Text Controls */}
            <div className="mt-4 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF]/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#5B3E96]">
                    Extracted Reference Template ({refBlueprint.layoutLockedSlots?.length ?? 0} Regions)
                  </p>
                  <p className="text-xs text-[#5B4B63]">
                    Customize overlay text, snap region layout, or edit the generated template code directly.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "3-stacked", label: "3 Stacked", count: 3, vertical: false },
                      { id: "2-stacked", label: "2 Stacked", count: 2, vertical: false },
                      { id: "2-split", label: "2 Split", count: 2, vertical: true },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const dur = refBlueprint.referenceDurationSec || 10;
                        const slots = Array.from({ length: preset.count }, (_, idx) => {
                          const span = Number((1 / preset.count).toFixed(3));
                          const pos = Number(((idx + 0.5) / preset.count).toFixed(3));
                          const x = preset.vertical ? pos : 0.5;
                          const y = preset.vertical ? 0.5 : pos;
                          const w = preset.vertical ? span : 1;
                          const h = preset.vertical ? 1 : span;
                          return {
                            slotId: `slot-${idx + 1}`,
                            slotIndex: idx,
                            x,
                            y,
                            widthNorm: w,
                            heightNorm: h,
                            aspectRatio: Number((w / h).toFixed(3)),
                            rotationDeg: 0,
                            activeRange: { startTimeSec: 0, endTimeSec: dur },
                            geometryKeyframes: [
                              {
                                timeSec: 0,
                                x,
                                y,
                                widthNorm: w,
                                heightNorm: h,
                                rotationDeg: 0,
                                opacity: 1,
                                clipProgress: 1,
                                easing: "linear" as const,
                              },
                            ],
                            mediaAssignments: [
                              {
                                timeSec: 0,
                                endTimeSec: dur,
                                mediaIndex: idx,
                                transitionIn: "fade-in" as const,
                                confidence: 1,
                              },
                            ],
                            clippingMask: { maskType: "none" as const, progression: [] },
                            zIndex: 2 + idx,
                            parentCompositionId: "root",
                            motionTrajectory: {
                              tx: 0,
                              ty: 0,
                              scale: 1,
                              rotationDeg: 0,
                              easing: "linear" as const,
                            },
                            transitionIn: "fade-in" as const,
                            transitionOut: "fade-out" as const,
                            preferredOrientation: preset.vertical
                              ? ("portrait" as const)
                              : ("landscape" as const),
                            confidence: 1,
                          };
                        });
                        setRefBlueprint((prev) => {
                          if (!prev) return prev;
                          const updated = {
                            ...prev,
                            isProgressiveCollage: false,
                            layoutPatterns: [
                              preset.vertical ? ("split-screen" as const) : ("multi-panel" as const),
                            ],
                            layoutLockedSlots: slots,
                          };
                          session?.setReferenceBlueprint(updated);
                          return updated;
                        });
                      }}
                      className="rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-1 text-xs font-medium text-[#302536] hover:border-[#5B3E96] hover:text-[#5B3E96]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#302536]">
                  Motion:
                </span>
                {(
                  [
                    { id: "scroll-up", label: "Scroll Up ↑", ty: -0.42, scale: 1 },
                    { id: "glide-up", label: "Glide Up ↑", ty: -0.18, scale: 1 },
                    { id: "zoom-in", label: "Zoom In", ty: 0, scale: 1.08 },
                    { id: "static", label: "Static", ty: 0, scale: 1 },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setRefBlueprint((prev) => {
                        if (!prev || !prev.layoutLockedSlots) return prev;
                        const updated = {
                          ...prev,
                          layoutLockedSlots: prev.layoutLockedSlots.map((slot) => ({
                            ...slot,
                            motionTrajectory: {
                              ...slot.motionTrajectory,
                              ty: m.ty,
                              scale: m.scale,
                              easing: "linear" as const,
                            },
                          })),
                        };
                        session?.setReferenceBlueprint(updated);
                        return updated;
                      });
                    }}
                    className="rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-1 text-xs font-medium text-[#302536] hover:border-[#5B3E96] hover:text-[#5B3E96]"
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="text-xs font-medium text-[#302536]">
                  Overlay Text:
                </label>
                <input
                  type="text"
                  value={refTitle}
                  onChange={(e) => setRefTitle(e.target.value)}
                  placeholder="Optional title at extracted placement (e.g. Happy Birthday)"
                  className="flex-1 rounded-xl border border-[#E6DDD0] bg-white px-3 py-1.5 text-xs text-[#302536] focus:border-[#5B3E96] focus:outline-none"
                />
              </div>

              {showTemplateCode && (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={templateCodeDraft}
                    onChange={(e) => setTemplateCodeDraft(e.target.value)}
                    rows={8}
                    className="w-full rounded-xl border border-[#E6DDD0] bg-white p-3 font-mono text-[11px] text-[#302536] focus:border-[#5B3E96] focus:outline-none"
                  />
                  {templateCodeError && (
                    <p className="text-xs text-red-600">{templateCodeError}</p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const parsed = JSON.parse(templateCodeDraft);
                          setRefBlueprint((prev) => {
                            if (!prev) return prev;
                            const updated = {
                              ...prev,
                              layoutLockedSlots: Array.isArray(parsed.layoutLockedSlots)
                                ? parsed.layoutLockedSlots
                                : prev.layoutLockedSlots,
                              extractedTextOverlays: Array.isArray(parsed.extractedTextOverlays)
                                ? parsed.extractedTextOverlays
                                : prev.extractedTextOverlays,
                              recommendedOutputDurationSec:
                                typeof parsed.recommendedOutputDurationSec === "number"
                                  ? parsed.recommendedOutputDurationSec
                                  : prev.recommendedOutputDurationSec,
                            };
                            session?.setReferenceBlueprint(updated);
                            return updated;
                          });
                          setTemplateCodeError(null);
                        } catch (err) {
                          setTemplateCodeError(
                            err instanceof Error ? err.message : "Invalid JSON"
                          );
                        }
                      }}
                      className="rounded-xl bg-[#5B3E96] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4A307D]"
                    >
                      Apply Template Code
                    </button>
                  </div>
                </div>
              )}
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
                          src={personalizedRecCovers[tpl.id] ?? tpl.preview_asset}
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
                          src={personalizedRecCovers[tpl.id] ?? tpl.preview_asset}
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
