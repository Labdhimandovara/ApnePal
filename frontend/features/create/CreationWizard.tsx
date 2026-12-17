"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useProjectSession } from "@/context/ProjectSessionContext";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Heart,
  ImagePlus,
  LayoutTemplate,
  Mic,
  Music,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { fetchCategories, fetchTemplates } from "@/lib/api";
import templatesData from "@/data/templates.json";
import {
  extractVideoThumbnail,
  formatFileSize,
  readVideoDuration,
  revokeMediaList,
  validateAndCreateLocalMedia,
} from "@/lib/media-validation";
import { groupSimilarPhotos } from "@/features/media-analysis/imageMetrics";
import { sharedMediaAnalysisEngine } from "@/features/media-analysis/mediaAnalysisEngine";
import {
  applySmartPlanToTimeline,
  buildSmartCompositionPlan,
} from "@/features/media-analysis/smartCompositionPlanner";
import { compileBlueprintToTimeline } from "@/features/reference-recreation/referenceCompiler";
import { analyzeLocalAudioUrl } from "@/features/music/audioAnalysisEngine";
import type {
  DuplicateGroup,
  MediaAnalysisResult,
  SmartPreferences,
} from "@/types/mediaAnalysis";
import { buildAdaptiveTimeline } from "@/features/timeline/adaptiveEngine";
import {
  reduceTimelineHistory,
  type TimelineHistoryState,
  type TimelineOperation,
} from "@/features/timeline/operations";
import { findMusicTrackByMood } from "@/features/music/tracks";
import { VideoPreviewPlayer } from "@/features/editor/VideoPreviewPlayer";
import { QuickEditPanel } from "@/features/editor/QuickEditPanel";
import { ExportPanel } from "@/features/export/ExportPanel";
import { GuidedCaptureChecklist } from "@/features/guided-capture/GuidedCaptureChecklist";
import { getSampleMediaForTemplate } from "@/features/templates/flagshipSamples";
import { DirectorEditPanel } from "@/features/ai-director/DirectorEditPanel";
import {
  evaluateClarificationStep,
  type ClarificationField,
  type ClarificationPrompt,
  type ConversationTurn,
} from "@/features/ai-director/conversationalFlow";
import { VoiceInputBar } from "@/features/voice/VoiceInputBar";
import { useVoiceSession } from "@/hooks/useVoiceSession";
import { requestDirectorPlan } from "@/features/ai-director/directorClient";
import type { CreativePlan } from "@/types/director";
import type {
  Category,
  CreationMethod,
  LocalMediaItem,
  Template,
} from "@/types/template";

type StepId = "method" | "occasion" | "style" | "photos" | "studio";

const STEPS: { id: StepId; label: string; shortLabel: string }[] = [
  { id: "method", label: "1. How to Start", shortLabel: "Start" },
  { id: "occasion", label: "2. Occasion", shortLabel: "Occasion" },
  { id: "style", label: "3. Style", shortLabel: "Style" },
  { id: "photos", label: "4. Add Photos", shortLabel: "Photos" },
  { id: "studio", label: "5. Preview & Save", shortLabel: "Video" },
];

const FLAGSHIP_IDS = new Set([
  "birthday-collage-reveal",
  "another-year-of-you",
  "in-every-lifetime",
  "home-is-a-person",
  "years-of-us",
]);

interface CreationWizardProps {
  initialMethod?: CreationMethod;
  initialOccasion?: string;
  initialTemplateId?: string;
}

export function CreationWizard({
  initialMethod,
  initialOccasion,
  initialTemplateId,
}: CreationWizardProps) {
  const { t } = useLanguage();
  const session = useProjectSession();

  const [step, setStep] = useState<StepId>(() => {
    if (initialTemplateId) return "photos";
    if (session?.history) return "studio";
    if (session?.referenceBlueprint) return "photos";
    if (session?.selectedTemplateId) return "photos";
    if (initialOccasion) return "style";
    if (initialMethod === "trending") return "style";
    if (initialMethod) return "occasion";
    return "method";
  });

  const [method, setMethod] = useState<CreationMethod>(
    initialMethod ?? "template"
  );
  const [storyNote, setStoryNote] = useState(session?.storyNote ?? "");
  const [directorPrompt, setDirectorPrompt] = useState(
    session?.directorPrompt ?? ""
  );
  const [creativePlan, setCreativePlan] = useState<CreativePlan | null>(
    session?.creativePlan ?? null
  );
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [altIndex, setAltIndex] = useState(0);
  const [conversationTurns, setConversationTurns] = useState<ConversationTurn[]>(
    session?.conversationTurns ?? []
  );
  const [askedFields, setAskedFields] = useState<ClarificationField[]>(
    session?.askedFields ?? []
  );
  const [pendingClarification, setPendingClarification] =
    useState<ClarificationPrompt | null>(session?.pendingClarification ?? null);
  const [combinedDirectorPrompt, setCombinedDirectorPrompt] = useState(
    session?.combinedDirectorPrompt ?? ""
  );
  const creationVoice = useVoiceSession({ defaultLanguage: "hinglish" });
  const [recipientName, setRecipientName] = useState(
    session?.recipientName ?? ""
  );
  const [dateLabel, setDateLabel] = useState("");
  const [milestoneNumber, setMilestoneNumber] = useState(
    session?.milestoneNumber ?? 25
  );
  const [stationeryTheme, setStationeryTheme] = useState<
    "ivory" | "dusty-rose" | "warm-beige" | "dark"
  >("ivory");
  const [mosaicShape, setMosaicShape] = useState<"heart" | "circle" | "star">(
    "heart"
  );
  const [reducedFlash, setReducedFlash] = useState(false);
  const [selectedOccasionId, setSelectedOccasionId] = useState<string>(
    initialOccasion ?? session?.selectedOccasionId ?? ""
  );
  const [showAllOccasions, setShowAllOccasions] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [templates, setTemplates] = useState<Template[]>(
    () => templatesData as unknown as Template[]
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialTemplateId ?? session?.selectedTemplateId ?? ""
  );

  useEffect(() => {
    if (initialTemplateId) {
      setSelectedTemplateId(initialTemplateId);
      setStep("photos");
    }
  }, [initialTemplateId]);
  const [previewingTemplateId, setPreviewingTemplateId] = useState<string | null>(
    null
  );

  const [loadingData, setLoadingData] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [showGuidedChecklist, setShowGuidedChecklist] = useState(false);
  const [photos, setPhotos] = useState<LocalMediaItem[]>(session?.photos ?? []);
  const [guidedByShotId, setGuidedByShotId] = useState<
    Record<string, LocalMediaItem | undefined>
  >({});
  const [skippedShots, setSkippedShots] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<TimelineHistoryState | null>(
    session?.history ?? null
  );
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [showQuickEdit, setShowQuickEdit] = useState(false);
  const [mediaAnalyses, setMediaAnalyses] = useState<
    Record<string, MediaAnalysisResult>
  >({});
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [duplicateDecision, setDuplicateDecision] = useState<
    "pending" | "keep_all" | "recommended"
  >("pending");
  const [analysisStatusMsg, setAnalysisStatusMsg] = useState<string | null>(
    null
  );
  const [smartPrefs, setSmartPrefs] = useState<SmartPreferences>({
    smartCropping: true,
    autoEnhance: true,
    keepOriginalColors: false,
    musicSync: true,
    removeDuplicates: false,
    chronologicalOrder: false,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editSectionRef = useRef<HTMLDivElement | null>(null);
  const exportSectionRef = useRef<HTMLDivElement | null>(null);
  const directorSectionRef = useRef<HTMLDivElement | null>(null);

  // Sync active project state to browser-memory session so "Current Creation" persists across pages
  useEffect(() => {
    if (!session) return;
    session.setSelectedTemplateId(selectedTemplateId);
    session.setSelectedOccasionId(selectedOccasionId);
    session.setStoryNote(storyNote);
    session.setRecipientName(recipientName);
    session.setMilestoneNumber(milestoneNumber);
    session.setPhotos(photos);
    session.setHistory(history);
  }, [
    session,
    selectedTemplateId,
    selectedOccasionId,
    storyNote,
    recipientName,
    milestoneNumber,
    photos,
    history,
  ]);

  // Load categories and templates from FastAPI backend
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingData(true);
      setApiError(null);
      try {
        const [cats, tpls] = await Promise.all([
          fetchCategories(false),
          fetchTemplates(),
        ]);
        if (!cancelled) {
          setCategories(cats);
          const bundled = templatesData as unknown as Template[];
          const seen = new Set(bundled.map((b) => b.id));
          const merged = [
            ...bundled,
            ...tpls.filter((t) => !seen.has(t.id)),
          ];
          setTemplates(merged);
        }
      } catch {
        if (!cancelled) {
          setTemplates(templatesData as unknown as Template[]);
        }
      } finally {
        if (!cancelled) {
          setLoadingData(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleCategories = useMemo(() => {
    if (showAllOccasions) return categories;
    return categories.filter((c) => c.featured);
  }, [categories, showAllOccasions]);

  const selectedOccasion = useMemo(
    () => categories.find((c) => c.id === selectedOccasionId) ?? null,
    [categories, selectedOccasionId]
  );

  const filteredTemplates = useMemo(() => {
    if (method === "trending") {
      const trending = templates.filter((t) => t.is_trending);
      return trending.length > 0 ? trending : templates;
    }
    return templates;
  }, [templates, method]);

  const usingFallbackTemplates = false;

  const selectedTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ??
      filteredTemplates[0] ??
      null,
    [templates, selectedTemplateId, filteredTemplates]
  );

  const mediaLookup = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of photos) {
      map[item.id] = item.previewUrl;
    }
    return map;
  }, [photos]);

  const mediaTypesLookup = useMemo(() => {
    const map: Record<string, "image" | "video"> = {};
    for (const item of photos) {
      map[item.id] = item.mediaType;
    }
    return map;
  }, [photos]);

  // Playable template preview timeline using bundled photorealistic sample assets
  const samplePreview = useMemo(() => {
    const tpl = templates.find((t) => t.id === previewingTemplateId);
    if (!tpl) return null;
    const { items, imageSources } = getSampleMediaForTemplate(
      tpl.id,
      tpl.preview_asset
    );
    const track = findMusicTrackByMood(tpl.music_metadata.mood);
    const timeline = buildAdaptiveTimeline({
      template: tpl,
      mediaItems: items,
      adaptationMode: "smart_adjust",
      music: {
        trackId: track.id,
        trackTitle: track.title,
        sourceUrl: track.fileUrl,
        isCustomUpload: false,
        volume: 0.7,
        fadeOutSec: 2.0,
        beatMarkersSec: track.beatMarkersSec,
      },
    });
    return { template: tpl, timeline, imageSources };
  }, [templates, previewingTemplateId]);

  // Progressive background media analysis (on-device only, non-blocking)
  useEffect(() => {
    if (photos.length === 0) {
      setMediaAnalyses({});
      setDuplicateGroups([]);
      setDuplicateDecision("pending");
      setAnalysisStatusMsg(null);
      return;
    }

    const controller = new AbortController();
    const importanceById: Record<string, "normal" | "favourite" | "must_include"> = {};
    for (const p of photos) {
      importanceById[p.id] = p.importance ?? "normal";
    }
    const targetAspect =
      selectedTemplate?.aspect_ratio === "16:9"
        ? 16 / 9
        : selectedTemplate?.aspect_ratio === "1:1"
          ? 1
          : 9 / 16;

    sharedMediaAnalysisEngine
      .analyzeBatch(photos, {
        targetAspectRatio: targetAspect,
        importanceById,
        signal: controller.signal,
        onProgress: (prog) => {
          setAnalysisStatusMsg(
            prog.completed < prog.total ? prog.message : null
          );
        },
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        setMediaAnalyses(res);
        setDuplicateGroups(groupSimilarPhotos(Object.values(res)));
        setAnalysisStatusMsg(null);
      })
      .catch(() => {
        setAnalysisStatusMsg(null);
      });

    return () => controller.abort();
  }, [photos, selectedTemplate]);

  const handleToggleImportance = (id: string) => {
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextImp = p.importance === "favourite" ? "normal" : "favourite";
        sharedMediaAnalysisEngine.setImportance(id, nextImp);
        return { ...p, importance: nextImp };
      })
    );
  };

  const handleFilesAdded = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const { validItems, errors } = validateAndCreateLocalMedia(
      fileList,
      photos.length
    );
    if (validItems.length > 0) {
      const enriched = await Promise.all(
        validItems.map(async (item) => {
          if (item.mediaType !== "video") return item;
          const [dur, thumb] = await Promise.all([
            readVideoDuration(item.previewUrl),
            extractVideoThumbnail(item.previewUrl),
          ]);
          return {
            ...item,
            durationSec: dur ?? undefined,
            trimEndSec: dur ? Math.min(dur, 10) : undefined,
            thumbnailUrl: thumb ?? undefined,
          };
        })
      );
      setPhotos((prev) => [...prev, ...enriched]);
    }
    setUploadErrors(errors);
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) revokeMediaList([target]);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleMovePhoto = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= photos.length) return;
    setPhotos((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const handleAssignGuidedShot = (shotId: string, item: LocalMediaItem) => {
    const existing = guidedByShotId[shotId];
    setGuidedByShotId((prev) => ({ ...prev, [shotId]: item }));
    setPhotos((prev) => {
      if (existing) {
        revokeMediaList([existing]);
        return prev.map((p) => (p.id === existing.id ? item : p));
      }
      return [...prev, item];
    });
  };

  const handleClearPhotosOnly = () => {
    revokeMediaList(photos);
    setPhotos([]);
    setGuidedByShotId({});
    setSkippedShots({});
    setUploadErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClearSession = () => {
    handleClearPhotosOnly();
    setSelectedOccasionId("");
    setSelectedTemplateId("");
    setStoryNote("");
    setHistory(null);
    setShowQuickEdit(false);
    setMethod("template");
    setStep("method");
  };

  const handleGenerateVideo = async () => {
    const activeBlueprint = session?.referenceBlueprint ?? null;
    if ((!selectedTemplate && !activeBlueprint) || photos.length === 0) return;

    const isMatchReference =
      Boolean(activeBlueprint) &&
      activeBlueprint?.recreationMode !== "inspired_by_reference";

    setAnalysisStatusMsg(
      isMatchReference
        ? "Applying your photos to the reference structure..."
        : "Matching your photos to the music..."
    );

    if (activeBlueprint) {
      const compiledTimeline = compileBlueprintToTimeline({
        blueprint: activeBlueprint,
        mediaIds: photos.map((p) => p.id),
        mediaItems: photos,
        mediaAnalyses,
        occasionId: selectedOccasionId || selectedTemplate?.occasion || "custom",
        videoTitle: storyNote.trim() || undefined,
        preferences: session?.recreationPrefs,
      });

      const finalTimeline =
        isMatchReference || !selectedTemplate
          ? compiledTimeline
          : applySmartPlanToTimeline(
              compiledTimeline,
              buildSmartCompositionPlan({
                items: photos,
                analyses: mediaAnalyses,
                template: selectedTemplate,
                occasion: selectedOccasionId || selectedTemplate.occasion,
                promptText: directorPrompt,
                targetDurationSec: compiledTimeline.totalDurationSec,
                preferences: {
                  ...smartPrefs,
                  removeDuplicates: duplicateDecision === "recommended",
                },
              })
            );

      setAnalysisStatusMsg(null);
      setHistory({
        past: [],
        present: finalTimeline,
        future: [],
      });
      setShowQuickEdit(false);
      setStep("studio");
      return;
    }

    if (!selectedTemplate) return;
    const track = findMusicTrackByMood(selectedTemplate.music_metadata.mood);
    const audioAnalysis = await analyzeLocalAudioUrl(
      track.fileUrl,
      track.id,
      selectedTemplate.music_metadata.tempo_bpm
    ).catch(() => undefined);

    const effectivePrefs: SmartPreferences = {
      ...smartPrefs,
      removeDuplicates: duplicateDecision === "recommended",
    };

    const smartPlan = buildSmartCompositionPlan({
      items: photos,
      analyses: mediaAnalyses,
      audioAnalysis,
      template: selectedTemplate,
      occasion: selectedOccasionId || selectedTemplate.occasion,
      promptText: directorPrompt,
      targetDurationSec: selectedTemplate.suggested_duration_sec,
      preferences: effectivePrefs,
    });

    const orderedMedia = smartPlan.orderedMediaIds
      .map((id) => photos.find((p) => p.id === id))
      .filter((p): p is LocalMediaItem => Boolean(p));

    const initialTimeline = buildAdaptiveTimeline({
      template: selectedTemplate,
      mediaItems: orderedMedia.length > 0 ? orderedMedia : photos,
      mediaAnalyses,
      occasionId: selectedOccasionId || selectedTemplate.occasion,
      adaptationMode: "smart_adjust",
      videoTitle: storyNote.trim() || undefined,
      recipientName: recipientName.trim() || undefined,
      dateLabel: dateLabel.trim() || undefined,
      milestoneNumber,
      stationeryTheme,
      mosaicShape,
      reducedFlash,
      music: {
        trackId: track.id,
        trackTitle: track.title,
        sourceUrl: track.fileUrl,
        isCustomUpload: false,
        volume: 0.75,
        fadeOutSec: 2.0,
        beatMarkersSec:
          smartPlan.beatMarkersSec.length > 0
            ? smartPlan.beatMarkersSec
            : track.beatMarkersSec,
      },
    });

    const smartTimeline = applySmartPlanToTimeline(initialTimeline, smartPlan);
    setAnalysisStatusMsg(null);
    setHistory({
      past: [],
      present: smartTimeline,
      future: [],
    });
    setShowQuickEdit(false);
    setStep("studio");
  };

  const handleDispatchTimeline = (op: TimelineOperation) => {
    setHistory((prev) => (prev ? reduceTimelineHistory(prev, op) : prev));
  };

  const handleSwitchTemplateInStudio = (newTpl: Template) => {
    setSelectedTemplateId(newTpl.id);
    if (!history) return;
    const track = findMusicTrackByMood(newTpl.music_metadata.mood);
    const rebuilt = buildAdaptiveTimeline({
      template: newTpl,
      mediaItems: photos,
      adaptationMode: history.present.adaptationMode,
      videoTitle: history.present.videoTitle,
      aspectRatio: history.present.aspectRatio,
      music: {
        trackId: track.id,
        trackTitle: track.title,
        sourceUrl: track.fileUrl,
        isCustomUpload: false,
        volume: history.present.music.volume,
        fadeOutSec: 2.0,
        beatMarkersSec: track.beatMarkersSec,
      },
    });
    setHistory((prev) =>
      prev
        ? {
            past: [...prev.past, prev.present].slice(-30),
            present: rebuilt,
            future: [],
          }
        : null
    );
  };

  const handleRequestPlan = async (
    rawInput?: string,
    options?: { skipClarification?: boolean }
  ) => {
    const incoming = (rawInput ?? creationVoice.transcript ?? directorPrompt).trim();
    const isSkipping = Boolean(options?.skipClarification);
    if (!incoming && !isSkipping) return;
    if (planLoading) return;

    const mergedPrompt =
      pendingClarification && incoming
        ? `${combinedDirectorPrompt} ${incoming}`.trim()
        : incoming || combinedDirectorPrompt;

    if (!mergedPrompt) return;

    if (incoming) {
      setDirectorPrompt(mergedPrompt);
      setCombinedDirectorPrompt(mergedPrompt);
      setConversationTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: incoming },
      ]);
    }

    setPlanError(null);
    creationVoice.resetTranscript();

    if (!isSkipping) {
      const nextClarification = evaluateClarificationStep(
        mergedPrompt,
        null,
        askedFields
      );
      if (nextClarification) {
        setPendingClarification(nextClarification);
        setAskedFields((prev) => [...prev, nextClarification.field]);
        setConversationTurns((prev) => [
          ...prev,
          {
            id: `d-${Date.now()}`,
            role: "director",
            text: nextClarification.question,
          },
        ]);
        creationVoice.speak(nextClarification.question);
        return;
      }
    }

    setPendingClarification(null);
    setPlanLoading(true);
    creationVoice.markUnderstanding();
    try {
      const plan = await requestDirectorPlan(mergedPrompt, photos.length, false);
      setCreativePlan(plan);
      setAltIndex(0);
      setConversationTurns((prev) => [
        ...prev,
        {
          id: `d-${Date.now()}`,
          role: "director",
          text: plan.summary_text,
        },
      ]);
      const spoken = creationVoice.speak(plan.summary_text);
      if (!spoken) {
        creationVoice.markCompleted();
      }
    } catch {
      setPlanError(
        "Could not connect to the AI Director service. You can still choose a template directly."
      );
      creationVoice.clearError();
    } finally {
      setPlanLoading(false);
    }
  };

  const handleAcceptCreativePlan = () => {
    if (!creativePlan) return;
    const allIds = [
      creativePlan.recommended_template_id,
      ...creativePlan.alternative_template_ids,
    ];
    const chosenId = allIds[altIndex % allIds.length];
    setSelectedOccasionId(creativePlan.intent.occasion);
    setSelectedTemplateId(chosenId);
    setStoryNote(creativePlan.suggested_opening_message);
    if (creativePlan.intent.recipient) {
      setRecipientName(creativePlan.intent.recipient);
    }
    if (creativePlan.intent.milestone_years) {
      setMilestoneNumber(creativePlan.intent.milestone_years);
    }
    setStep("photos");
  };

  const currentStepIndex = STEPS.findIndex((s) => s.id === step);

  const goToNext = () => {
    if (step === "method") {
      setStep(method === "trending" ? "style" : "occasion");
    } else if (step === "occasion") {
      setStep("style");
    } else if (step === "style") {
      if (!selectedTemplateId && filteredTemplates[0]) {
        setSelectedTemplateId(filteredTemplates[0].id);
      }
      setStep("photos");
    } else if (step === "photos") {
      handleGenerateVideo();
    }
  };

  const goBack = () => {
    if (step === "studio") setStep("photos");
    else if (step === "photos") setStep("style");
    else if (step === "style") {
      setStep(method === "trending" ? "method" : "occasion");
    } else if (step === "occasion") setStep("method");
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Privacy & Session Bar */}
      <div className="mb-7 flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DDD0] bg-white px-5 py-3.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 text-sm sm:text-base">
          <ShieldCheck
            className="h-5 w-5 shrink-0 text-[#692D50]"
            aria-hidden="true"
          />
          <span>
            <strong>On-device only:</strong> Your photos and music stay in your
            browser. Refreshing or closing this tab clears the session.
          </span>
        </div>
        <button
          type="button"
          onClick={handleClearSession}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-2 text-sm font-semibold text-[#302536] transition-colors hover:border-[#692D50] hover:text-[#692D50]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Clear Session</span>
        </button>
      </div>

      {/* Step Progress Indicator */}
      <nav aria-label="Creation steps" className="mb-9">
        <ol className="grid grid-cols-5 gap-2">
          {STEPS.map((s, idx) => {
            const isActive = s.id === step;
            const isCompleted = idx < currentStepIndex;
            const isDisabled = s.id === "studio" && !history;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => setStep(s.id)}
                  aria-current={isActive ? "step" : undefined}
                  className={`flex min-h-[48px] w-full flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:px-3 ${
                    isActive
                      ? "border-[#692D50] bg-[#692D50] text-white"
                      : isCompleted
                        ? "border-[#692D50]/30 bg-[#EBC6D4]/30 text-[#302536] hover:bg-[#EBC6D4]/50"
                        : "border-[#E6DDD0] bg-white text-[#5B4B63] hover:border-[#692D50]/40"
                  }`}
                >
                  <span className="hidden text-sm font-semibold sm:inline">
                    {s.label}
                  </span>
                  <span className="text-xs font-semibold sm:hidden">
                    {idx + 1}. {s.shortLabel}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* API Error Banner */}
      {apiError && (
        <div
          role="alert"
          className="mb-8 flex items-start gap-3 rounded-2xl border border-[#692D50]/40 bg-[#EBC6D4]/30 p-5 text-[#302536]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#692D50]" />
          <div>
            <p className="font-semibold">Backend connection needed</p>
            <p className="mt-1 text-base text-[#5B4B63]">{apiError}</p>
          </div>
        </div>
      )}

      {/* STEP 1: Choose Creation Method */}
      {step === "method" && (
        <section aria-labelledby="step-method-heading">
          <h1
            id="step-method-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            How would you like to begin?
          </h1>
          <p className="mt-3 text-lg text-[#5B4B63]">
            Choose the option that feels easiest. You can always change your
            mind later.
          </p>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                id: "template" as CreationMethod,
                title: "Choose a Template",
                desc: "Pick an occasion and a ready-made story style.",
                badge: "Recommended",
                icon: LayoutTemplate,
              },
              {
                id: "trending" as CreationMethod,
                title: "Explore Curated Styles",
                desc: "Start with crisp, modern reel styles ready for music.",
                badge: "Curated Reels",
                icon: TrendingUp,
              },
              {
                id: "describe" as CreationMethod,
                title: "Tell Us What You Want",
                desc: "Write your video title or message now (AI voice/text coming in Phase 3).",
                badge: "Phase 3 Preview",
                icon: Mic,
              },
            ].map((item) => {
              const Icon = item.icon;
              const selected = method === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMethod(item.id)}
                  aria-pressed={selected}
                  className={`flex flex-col justify-between rounded-3xl border-2 p-6 text-left transition-all ${
                    selected
                      ? "border-[#692D50] bg-white shadow-md"
                      : "border-[#E6DDD0] bg-white/75 hover:border-[#692D50]/40 hover:bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF6EF] text-[#692D50]">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <span className="rounded-full bg-[#FAF6EF] px-3 py-1 text-xs font-semibold text-[#302536]">
                        {item.badge}
                      </span>
                    </div>
                    <h2 className="font-editorial mt-5 text-2xl font-semibold text-[#302536]">
                      {item.title}
                    </h2>
                    <p className="mt-2 text-base text-[#5B4B63]">{item.desc}</p>
                  </div>

                  <div className="mt-6 flex items-center gap-2 text-sm font-semibold text-[#692D50]">
                    {selected ? (
                      <>
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        <span>Selected</span>
                      </>
                    ) : (
                      <span>Select this option</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {method === "describe" && (
            <div className="mt-8 rounded-3xl border border-[#E6DDD0] bg-white p-6 space-y-5">
              <div>
                <label
                  htmlFor="director-create-prompt"
                  className="block text-lg font-semibold text-[#302536]"
                >
                  Describe the video you want (English, Hindi, or Hinglish)
                </label>
                <p className="mt-1 text-sm text-[#5B4B63]">
                  Our AI Director will recommend a style, duration, music, and
                  photo checklist—no editing terms needed.
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    "Meri beti ka 21st birthday hai. Ek emotional aur beautiful video banana hai.",
                    "Parents' 25th anniversary, warm and nostalgic 20 seconds",
                    "Mummy papa ki anniversary hai",
                    "Best friend's birthday party, energetic 10 second reel",
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setDirectorPrompt(example);
                        creationVoice.setTranscript(example);
                      }}
                      className="rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3.5 py-1.5 text-left text-xs font-medium text-[#302536] hover:border-[#692D50]"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                {conversationTurns.length > 0 && (
                  <div
                    aria-label="Conversation with AI Director"
                    className="mt-4 space-y-2.5 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] p-4"
                  >
                    {conversationTurns.map((turn) => (
                      <div
                        key={turn.id}
                        className={`flex ${
                          turn.role === "user" ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                            turn.role === "user"
                              ? "bg-[#692D50] text-white"
                              : "border border-[#E6DDD0] bg-white text-[#302536]"
                          }`}
                        >
                          {turn.text}
                        </div>
                      </div>
                    ))}

                    {pendingClarification && (
                      <div className="pt-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {pendingClarification.quickReplies.map((qr) => (
                            <button
                              key={qr.value}
                              type="button"
                              onClick={() => handleRequestPlan(qr.value)}
                              className="min-h-[40px] rounded-full border border-[#692D50]/40 bg-white px-4 py-1.5 text-xs font-semibold text-[#692D50] hover:bg-[#EBC6D4]/30"
                            >
                              {qr.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              handleRequestPlan("", { skipClarification: true })
                            }
                            className="min-h-[40px] rounded-full border border-[#E6DDD0] bg-white px-4 py-1.5 text-xs font-medium text-[#5B4B63] hover:text-[#302536]"
                          >
                            Skip &amp; Use Defaults
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4">
                  <VoiceInputBar
                    voice={creationVoice}
                    busy={planLoading}
                    onSubmitInstruction={(text) => handleRequestPlan(text)}
                    placeholder={
                      pendingClarification
                        ? "Speak or type your answer (or tap Skip above)..."
                        : 'e.g. "Meri beti ka 21st birthday hai. Ek emotional aur beautiful video banana hai."'
                    }
                    submitLabel={
                      pendingClarification ? "Send Answer" : "Get Creative Plan"
                    }
                  />
                </div>
              </div>

              {planError && (
                <p role="alert" className="text-sm font-medium text-[#692D50]">
                  {planError}
                </p>
              )}

              {creativePlan && (
                <div className="rounded-2xl border-2 border-[#692D50]/30 bg-[#FAF6EF] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#EBC6D4]/60 px-3 py-1 text-xs font-semibold text-[#692D50]">
                      AI Director Plan
                    </span>
                    <span className="text-xs font-medium text-[#5B4B63]">
                      {creativePlan.intent.duration_sec}s ·{" "}
                      {creativePlan.suggested_music_mood}
                    </span>
                  </div>

                  <p className="font-editorial text-2xl font-semibold text-[#302536]">
                    {creativePlan.summary_text}
                  </p>

                  {creativePlan.intent.clarification_needed && (
                    <p className="rounded-xl bg-white p-3 text-sm text-[#692D50]">
                      {creativePlan.intent.clarification_needed}
                    </p>
                  )}

                  <div className="grid gap-3 rounded-2xl bg-white p-4 text-sm sm:grid-cols-3">
                    <div>
                      <p className="font-semibold text-[#302536]">Style</p>
                      <p className="text-[#5B4B63]">
                        {templates.find(
                          (t) =>
                            t.id ===
                            [
                              creativePlan.recommended_template_id,
                              ...creativePlan.alternative_template_ids,
                            ][
                              altIndex %
                                (1 +
                                  creativePlan.alternative_template_ids.length)
                            ]
                        )?.name ?? creativePlan.recommended_template_name}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#302536]">
                        Opening Message
                      </p>
                      <p className="text-[#5B4B63]">
                        {creativePlan.suggested_opening_message}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#302536]">
                        Suggested Shots
                      </p>
                      <p className="text-[#5B4B63]">
                        {creativePlan.photography_checklist
                          .slice(0, 3)
                          .map((s) => s.prompt)
                          .join(", ")}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleAcceptCreativePlan}
                      className="inline-flex min-h-[50px] items-center gap-2 rounded-2xl bg-[#692D50] px-6 text-base font-semibold text-white hover:bg-[#53223F]"
                    >
                      <span>Create This Video</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    {creativePlan.alternative_template_ids.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAltIndex((i) => i + 1)}
                        className="inline-flex min-h-[50px] items-center rounded-2xl border border-[#E6DDD0] bg-white px-5 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                      >
                        Show Another Style
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setCreativePlan(null);
                        setDirectorPrompt("");
                        setCombinedDirectorPrompt("");
                        setConversationTurns([]);
                        setAskedFields([]);
                        setPendingClarification(null);
                        creationVoice.resetTranscript();
                      }}
                      className="inline-flex min-h-[50px] items-center rounded-2xl border border-[#E6DDD0] bg-white px-5 text-sm font-medium text-[#5B4B63]"
                    >
                      Change My Idea
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-10 flex justify-end">
            <button
              type="button"
              onClick={goToNext}
              className="inline-flex min-h-[54px] items-center gap-2 rounded-2xl bg-[#692D50] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F]"
            >
              <span>Continue</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Select Occasion */}
      {step === "occasion" && (
        <section aria-labelledby="step-occasion-heading">
          <h1
            id="step-occasion-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            What are you celebrating?
          </h1>
          <p className="mt-3 text-lg text-[#5B4B63]">
            Pick an occasion so we can suggest matching styles and photo tips.
          </p>

          {loadingData ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-44 animate-pulse rounded-3xl border border-[#E6DDD0] bg-white/70"
                />
              ))}
            </div>
          ) : (
            <>
              <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleCategories.map((cat) => {
                  const isSelected = selectedOccasionId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedOccasionId(cat.id);
                        setSelectedTemplateId("");
                      }}
                      aria-pressed={isSelected}
                      className={`flex flex-col justify-between rounded-3xl border-2 p-6 text-left transition-all ${
                        isSelected
                          ? "border-[#692D50] bg-white shadow-md"
                          : "border-[#E6DDD0] bg-white/80 hover:border-[#692D50]/40 hover:bg-white"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span
                            className="inline-block h-4 w-10 rounded-full"
                            style={{ backgroundColor: cat.accent_color }}
                            aria-hidden="true"
                          />
                          {isSelected && (
                            <CheckCircle2
                              className="h-6 w-6 text-[#692D50]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <h2 className="font-editorial mt-4 text-2xl font-semibold text-[#302536]">
                          {cat.name}
                        </h2>
                        <p className="mt-1 text-sm font-semibold text-[#692D50]">
                          {cat.tagline}
                        </p>
                        <p className="mt-2 text-base text-[#5B4B63]">
                          {cat.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {categories.length > visibleCategories.length && (
                <div className="mt-6 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllOccasions(true)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-white px-6 py-2.5 text-base font-semibold text-[#302536] hover:border-[#692D50]"
                  >
                    <span>Show More Occasions</span>
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </>
          )}

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-6 py-3 text-base font-semibold text-[#302536] hover:border-[#692D50]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={goToNext}
              disabled={!selectedOccasionId && !apiError}
              className="inline-flex min-h-[54px] items-center gap-2 rounded-2xl bg-[#692D50] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Next: Choose Style</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Choose Template (with Playable Preview!) */}
      {step === "style" && (
        <section aria-labelledby="step-style-heading">
          <h1
            id="step-style-heading"
            className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
          >
            {method === "trending"
              ? "Choose a curated style"
              : selectedOccasion
                ? `Choose a style for ${selectedOccasion.name}`
                : "Choose your video style"}
          </h1>
          <p className="mt-3 text-lg text-[#5B4B63]">
            Every style adapts automatically to your photo count. Tap{" "}
            <strong>Preview Style</strong> to watch a sample.
          </p>

          {usingFallbackTemplates && (
            <div className="mt-6 rounded-2xl border border-[#E6DDD0] bg-[#CBD8EE]/35 p-4 text-base text-[#302536]">
              Showing our versatile styles for{" "}
              <strong>{selectedOccasion?.name}</strong>—each one adapts smoothly
              to your photos.
            </div>
          )}

          {/* Large Playable Template Preview Modal */}
          {samplePreview && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Preview of ${samplePreview.template.name}`}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#302536]/75 p-4 backdrop-blur-xs"
            >
              <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-[#FAF6EF] p-5 shadow-2xl sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-[#692D50] uppercase">
                      Complete Sample Preview · {samplePreview.template.aspect_ratio}
                    </p>
                    <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
                      {samplePreview.template.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewingTemplateId(null)}
                    className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-white px-4 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                  >
                    Close
                  </button>
                </div>

                <VideoPreviewPlayer
                  timeline={samplePreview.timeline}
                  imageSources={samplePreview.imageSources}
                  compact
                />

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-[#5B4B63]">
                    Recommended: {samplePreview.template.recommended_photos} photos
                    (adapts from {samplePreview.template.min_photos} to{" "}
                    {samplePreview.template.max_photos}).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTemplateId(samplePreview.template.id);
                      setPreviewingTemplateId(null);
                      setStep("photos");
                    }}
                    className="inline-flex min-h-[50px] items-center gap-2 rounded-2xl bg-[#692D50] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#53223F]"
                  >
                    <span>Use This Template</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {loadingData ? (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-64 animate-pulse rounded-3xl border border-[#E6DDD0] bg-white/70"
                />
              ))}
            </div>
          ) : (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {filteredTemplates.map((tpl) => {
                const isSelected = selectedTemplate?.id === tpl.id;
                return (
                  <article
                    key={tpl.id}
                    className={`flex flex-col justify-between overflow-hidden rounded-3xl border-2 bg-white transition-all ${
                      isSelected
                        ? "border-[#692D50] shadow-md"
                        : "border-[#E6DDD0] hover:border-[#692D50]/40"
                    }`}
                  >
                    <div>
                      <div className="relative aspect-[16/9] bg-[#FAF6EF]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={tpl.preview_asset}
                          alt={`${tpl.name} visual style`}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute top-3 left-3 flex flex-wrap gap-2">
                          <span
                            className="rounded-full px-3 py-1 text-xs font-semibold text-[#302536] shadow-xs"
                            style={{ backgroundColor: tpl.accent_color }}
                          >
                            {tpl.mood}
                          </span>
                          {tpl.is_trending && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#692D50] shadow-xs">
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              Curated Style
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-6 pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
                            {tpl.name}
                          </h2>
                          <span className="shrink-0 rounded-full border border-[#E6DDD0] bg-[#FAF6EF] px-3 py-1 text-xs font-medium text-[#5B4B63]">
                            {tpl.aspect_ratio} · ~{tpl.suggested_duration_sec}s
                          </span>
                        </div>
                        <p className="mt-2 text-base leading-relaxed text-[#5B4B63]">
                          {tpl.description}
                        </p>

                        <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-[#FAF6EF] p-3.5 text-sm">
                          <div>
                            <p className="font-semibold text-[#302536]">
                              Photos
                            </p>
                            <p className="text-[#5B4B63]">
                              {tpl.min_photos}–{tpl.max_photos} supported
                            </p>
                          </div>
                          <div>
                            <p className="flex items-center gap-1.5 font-semibold text-[#302536]">
                              <Music className="h-4 w-4 text-[#692D50]" />
                              Music
                            </p>
                            <p className="text-[#5B4B63]">
                              {tpl.music_metadata.suggested_genre}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5 p-6">
                      <button
                        type="button"
                        onClick={() => setPreviewingTemplateId(tpl.id)}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-2.5 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                      >
                        <Play className="h-4 w-4 text-[#692D50]" />
                        <span>Play Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          setStep("photos");
                        }}
                        aria-pressed={isSelected}
                        className={`inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-base font-semibold transition-colors ${
                          isSelected
                            ? "bg-[#692D50] text-white"
                            : "border border-[#692D50]/30 bg-white text-[#692D50] hover:bg-[#692D50] hover:text-white"
                        }`}
                      >
                        <span>Use This Template</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-6 py-3 text-base font-semibold text-[#302536] hover:border-[#692D50]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={goToNext}
              disabled={!selectedTemplate && !apiError}
              className="inline-flex min-h-[54px] items-center gap-2 rounded-2xl bg-[#692D50] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Next: Add Photos</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Add Photos OR Guided Photography */}
      {step === "photos" && (
        <section aria-labelledby="step-photos-heading">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1
                id="step-photos-heading"
                className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
              >
                {t.addPhotosHeading}
              </h1>
              <p className="mt-2 text-base text-[#5B4B63]">
                Select multiple photos or short clips from your phone or computer.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E6DDD0] bg-white px-4 py-3 text-right">
              <p className="text-sm font-medium text-[#5B4B63]">Selected</p>
              <p className="font-editorial text-2xl font-semibold text-[#692D50]">
                {photos.length}{" "}
                <span className="font-sans text-base font-normal text-[#5B4B63]">
                  {selectedTemplate
                    ? `/ ${selectedTemplate.recommended_photos} ideal`
                    : "photos"}
                </span>
              </p>
            </div>
          </div>

          {/* Optional collapsible Guided Photography Checklist */}
          {selectedTemplate &&
            (selectedTemplate.guided_photo_instructions?.length ?? 0) > 0 && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => setShowGuidedChecklist((v) => !v)}
                  aria-expanded={showGuidedChecklist}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  <Camera className="h-4 w-4 text-[#692D50]" aria-hidden="true" />
                  <span>{t.guidedToggle}</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      showGuidedChecklist ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showGuidedChecklist && (
                  <div className="apne-fade-slide mt-4">
                    <GuidedCaptureChecklist
                      instructions={selectedTemplate.guided_photo_instructions ?? []}
                      previewSampleUrl={selectedTemplate.preview_asset}
                      assignedByShotId={guidedByShotId}
                      skippedShotIds={skippedShots}
                      onAssignShot={handleAssignGuidedShot}
                      onSkipShot={(shotId) =>
                        setSkippedShots((prev) => ({ ...prev, [shotId]: true }))
                      }
                      onDone={() => setShowGuidedChecklist(false)}
                    />
                  </div>
                )}
              </div>
            )}

          {true && (
            <>
              {/* Drag & Drop + File Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFilesAdded(e.dataTransfer.files);
                }}
                className={`mt-6 rounded-3xl border-2 border-dashed p-8 text-center transition-colors sm:p-10 ${
                  isDragging
                    ? "border-[#692D50] bg-[#EBC6D4]/25"
                    : "border-[#692D50]/35 bg-white"
                }`}
              >
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF6EF] text-[#692D50]">
                  <ImagePlus className="h-7 w-7" aria-hidden="true" />
                </div>

                <h2 className="font-editorial mt-4 text-2xl font-semibold text-[#302536]">
                  Drag and drop photos or clips here
                </h2>
                <p className="mt-1 text-base text-[#5B4B63]">
                  JPG, PNG, WebP photos (up to 20 MB) or MP4, WebM, MOV clips (up to 80 MB).
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                  onChange={(e) => handleFilesAdded(e.target.files)}
                  className="sr-only"
                  id="local-photo-input"
                />
                <label
                  htmlFor="local-photo-input"
                  className="mt-5 inline-flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#692D50] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#53223F]"
                >
                  <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  <span>Choose Photos or Clips</span>
                </label>
              </div>
            </>
          )}

          {/* Validation Errors */}
          {uploadErrors.length > 0 && (
            <div
              role="alert"
              className="mt-6 rounded-2xl border border-[#692D50]/40 bg-[#EBC6D4]/30 p-4 text-sm text-[#302536]"
            >
              <p className="font-semibold">Some files could not be added:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {uploadErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Conditional Template Personalization (only shown when relevant) */}
          {selectedTemplate && (
            <div className="mt-6 rounded-3xl border border-[#E6DDD0] bg-white p-5 space-y-4">
              <p className="text-base font-semibold text-[#302536]">
                Personalize your {selectedTemplate.name} (optional)
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wiz-custom-title"
                    className="block text-sm font-medium text-[#302536]"
                  >
                    Opening Message / Title
                  </label>
                  <input
                    id="wiz-custom-title"
                    type="text"
                    value={storyNote}
                    onChange={(e) => setStoryNote(e.target.value)}
                    placeholder="Leave blank for occasion default"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                  />
                </div>

                {(selectedTemplate.id === "a-letter-for-you" ||
                  selectedTemplate.id === "breaking-news" ||
                  selectedTemplate.id === "birthday-collage-reveal" ||
                  selectedTemplate.id === "vows-trio") && (
                  <div>
                    <label
                      htmlFor="wiz-recipient"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      {selectedTemplate.id === "vows-trio"
                        ? "Groom Name (Photo 1)"
                        : "Recipient Name"}
                    </label>
                    <input
                      id="wiz-recipient"
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder={
                        selectedTemplate.id === "vows-trio"
                          ? "e.g. Aditya (Our Groom)"
                          : "e.g. Ananya, Mom & Dad"
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                    />
                  </div>
                )}

                {selectedTemplate.id === "vows-trio" && (
                  <div>
                    <label
                      htmlFor="wiz-bride"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      Bride Name (Photo 2) & Together (Photo 3+)
                    </label>
                    <input
                      id="wiz-bride"
                      type="text"
                      value={dateLabel}
                      onChange={(e) => setDateLabel(e.target.value)}
                      placeholder="e.g. Saranya (Our Bride)"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                    />
                    <p className="mt-1 text-xs text-[#5B4B63]">
                      Upload 3 photos in order: 1) Groom, 2) Bride, 3) Together (plus optional extras).
                    </p>
                  </div>
                )}

                {(selectedTemplate.id === "counting-memories" ||
                  selectedTemplate.id === "breaking-news") && (
                  <div>
                    <label
                      htmlFor="wiz-milestone"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      Age or Milestone Number
                    </label>
                    <input
                      id="wiz-milestone"
                      type="number"
                      min={1}
                      max={100}
                      value={milestoneNumber}
                      onChange={(e) =>
                        setMilestoneNumber(
                          Math.max(1, parseInt(e.target.value || "25", 10))
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                    />
                  </div>
                )}

                {selectedTemplate.id === "a-letter-for-you" && (
                  <div>
                    <label
                      htmlFor="wiz-stationery"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      Stationery Theme
                    </label>
                    <select
                      id="wiz-stationery"
                      value={stationeryTheme}
                      onChange={(e) =>
                        setStationeryTheme(
                          e.target.value as
                            | "ivory"
                            | "dusty-rose"
                            | "warm-beige"
                            | "dark"
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                    >
                      <option value="ivory">Warm Ivory</option>
                      <option value="dusty-rose">Dusty Rose</option>
                      <option value="warm-beige">Warm Beige</option>
                      <option value="dark">Midnight Dark</option>
                    </select>
                  </div>
                )}

                {selectedTemplate.id === "heart-full-of-memories" && (
                  <div>
                    <label
                      htmlFor="wiz-mosaic-shape"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      Mosaic Shape
                    </label>
                    <select
                      id="wiz-mosaic-shape"
                      value={mosaicShape}
                      onChange={(e) =>
                        setMosaicShape(
                          e.target.value as "heart" | "circle" | "star"
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm text-[#302536]"
                    >
                      <option value="heart">Heart</option>
                      <option value="circle">Circle</option>
                      <option value="star">Star</option>
                    </select>
                  </div>
                )}
              </div>

              {(selectedTemplate.id === "digital-camera" ||
                selectedTemplate.id === "birthday-collage-reveal") && (
                <label className="inline-flex items-center gap-2 text-sm font-medium text-[#302536]">
                  <input
                    type="checkbox"
                    checked={reducedFlash}
                    onChange={(e) => setReducedFlash(e.target.checked)}
                    className="h-4 w-4 accent-[#692D50]"
                  />
                  <span>Gentle mode (reduce camera flash effects)</span>
                </label>
              )}
            </div>
          )}

          {/* Selected Photos Grid */}
          {photos.length > 0 && (
            <div className="mt-8">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-editorial text-xl font-semibold text-[#302536]">
                  Your photo order ({photos.length})
                </h3>
                <button
                  type="button"
                  onClick={handleClearPhotosOnly}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#692D50] hover:bg-[#EBC6D4]/25"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Remove All Photos</span>
                </button>
              </div>

              {analysisStatusMsg && (
                <p
                  aria-live="polite"
                  className="mb-4 text-sm font-medium text-[#692D50]"
                >
                  {analysisStatusMsg}
                </p>
              )}

              {duplicateGroups.length > 0 && duplicateDecision === "pending" && (
                <div className="apne-fade-slide mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-[#D8C9ED] bg-[#D8C9ED]/25 p-4 sm:flex-row sm:items-center">
                  <p className="text-sm font-medium text-[#302536]">
                    These photos look similar. Shall we use the clearest one?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDuplicateDecision("recommended")}
                      className="min-h-[42px] rounded-xl bg-[#692D50] px-4 text-xs font-semibold text-white"
                    >
                      Use Recommended
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateDecision("keep_all")}
                      className="min-h-[42px] rounded-xl border border-[#E6DDD0] bg-white px-4 text-xs font-semibold text-[#302536]"
                    >
                      Keep All
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {photos.map((photo, index) => (
                  <div
                    key={photo.id}
                    className="overflow-hidden rounded-3xl border border-[#E6DDD0] bg-white shadow-xs"
                  >
                    <div className="relative aspect-[4/3] bg-[#FAF6EF]">
                      {photo.mediaType === "video" ? (
                        <video
                          src={photo.previewUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photo.previewUrl}
                          alt={`Selected photo ${index + 1}: ${photo.name}`}
                          className="h-full w-full object-cover"
                        />
                      )}
                      <span className="absolute top-3 left-3 rounded-full bg-[#302536]/85 px-3 py-1 text-xs font-semibold text-white">
                        #{index + 1}
                        {photo.mediaType === "video" && photo.durationSec
                          ? ` · Video ${photo.durationSec.toFixed(1)}s`
                          : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleImportance(photo.id)}
                        aria-label={
                          photo.importance === "favourite"
                            ? `Unmark ${photo.name} as favourite`
                            : `Mark ${photo.name} as favourite`
                        }
                        aria-pressed={photo.importance === "favourite"}
                        className={`absolute top-2.5 right-2.5 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border transition-colors ${
                          photo.importance === "favourite"
                            ? "border-[#692D50] bg-[#692D50] text-white"
                            : "border-white/60 bg-white/90 text-[#302536] hover:bg-white"
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            photo.importance === "favourite" ? "fill-current" : ""
                          }`}
                        />
                      </button>
                    </div>

                    <div className="p-4">
                      <p className="truncate text-sm font-semibold text-[#302536]">
                        {photo.name}
                      </p>
                      <p className="text-xs text-[#5B4B63]">
                        {formatFileSize(photo.sizeBytes)}
                      </p>

                      <div className="mt-4 flex items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMovePhoto(index, -1)}
                            disabled={index === 0}
                            aria-label={`Move photo ${index + 1} earlier`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm font-medium text-[#302536] hover:border-[#692D50] disabled:opacity-40"
                          >
                            <ChevronLeft className="h-4 w-4" />
                            <span>Earlier</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMovePhoto(index, 1)}
                            disabled={index === photos.length - 1}
                            aria-label={`Move photo ${index + 1} later`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm font-medium text-[#302536] hover:border-[#692D50] disabled:opacity-40"
                          >
                            <span>Later</span>
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(photo.id)}
                          aria-label={`Remove photo ${index + 1}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] px-3 text-sm font-medium text-[#692D50] hover:bg-[#EBC6D4]/30"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Bar with Prominent Create My Video Button */}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-6 py-3 text-base font-semibold text-[#302536] hover:border-[#692D50]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateVideo}
              disabled={photos.length === 0 || !selectedTemplate}
              className="inline-flex min-h-[56px] items-center gap-2.5 rounded-2xl bg-[#692D50] px-9 py-3.5 text-lg font-semibold text-white shadow-sm transition-colors hover:bg-[#53223F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Film className="h-5 w-5" aria-hidden="true" />
              <span>Create My Video</span>
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Live Preview, Conversational Changes & Download */}
      {step === "studio" && history && selectedTemplate && (
        <section
          aria-labelledby="step-studio-heading"
          className="apne-fade-slide space-y-6"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#CBD8EE]/60 px-3.5 py-1 text-sm font-semibold text-[#302536]">
                <CheckCircle2 className="h-4 w-4 text-[#692D50]" />
                <span>Your video is ready!</span>
              </div>
              <h1
                id="step-studio-heading"
                className="font-editorial mt-2 text-3xl font-semibold text-[#302536] sm:text-4xl"
              >
                {history.present.videoTitle}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {history.past.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDispatchTimeline({ type: "UNDO" })}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Undo</span>
                </button>
              )}

              {history.future.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDispatchTimeline({ type: "REDO" })}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  <span>Redo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  directorSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                  })
                }
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border-2 border-[#692D50]/30 bg-white px-5 py-2.5 text-base font-semibold text-[#692D50] hover:border-[#692D50]"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>{t.changeAction}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                  })
                }
                className="apne-pressable inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#692D50] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#53223F]"
              >
                <Film className="h-5 w-5" aria-hidden="true" />
                <span>{t.downloadAction}</span>
              </button>
            </div>
          </div>

          <VideoPreviewPlayer
            timeline={history.present}
            imageSources={mediaLookup}
            mediaTypes={mediaTypesLookup}
          />

          <div ref={directorSectionRef}>
            <DirectorEditPanel
              timeline={history.present}
              templates={templates}
              mediaItems={photos}
              canUndo={history.past.length > 0}
              onDispatch={handleDispatchTimeline}
              onNavigate={(cmd) => {
                if (cmd === "GO_BACK" || cmd === "ADD_MORE_PHOTOS") {
                  setStep("photos");
                } else if (cmd === "CHANGE_TEMPLATE") {
                  setStep("style");
                } else if (
                  cmd === "SHOW_PREVIEW" ||
                  cmd === "PLAY_VIDEO" ||
                  cmd === "PAUSE_VIDEO"
                ) {
                  document
                    .getElementById("step-studio-heading")
                    ?.scrollIntoView({ behavior: "smooth" });
                } else if (cmd === "DOWNLOAD_VIDEO") {
                  exportSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                  });
                }
              }}
            />
          </div>

          <div ref={exportSectionRef}>
            <ExportPanel
              timeline={history.present}
              imageSources={mediaLookup}
              mediaTypes={mediaTypesLookup}
            />
          </div>

          <div ref={editSectionRef}>
            {!showQuickEdit ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowQuickEdit(true)}
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-7 py-3 text-base font-semibold text-[#302536] hover:border-[#692D50]"
                >
                  <span>{t.moreOptions}</span>
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E6DDD0] bg-white p-4 text-sm text-[#302536]">
                  <span className="font-semibold">Smart Options:</span>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={smartPrefs.smartCropping}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setSmartPrefs((p) => ({ ...p, smartCropping: enabled }));
                        handleDispatchTimeline({ type: "SET_SMART_CROP", enabled });
                      }}
                      className="h-4 w-4 accent-[#692D50]"
                    />
                    <span>Smart Face Framing</span>
                  </label>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={smartPrefs.keepOriginalColors}
                      onChange={(e) => {
                        const keepOrig = e.target.checked;
                        setSmartPrefs((p) => ({
                          ...p,
                          keepOriginalColors: keepOrig,
                          autoEnhance: !keepOrig,
                        }));
                        handleDispatchTimeline({
                          type: "SET_COLOR_ENHANCEMENT",
                          mode: keepOrig ? "original" : "natural",
                        });
                      }}
                      className="h-4 w-4 accent-[#692D50]"
                    />
                    <span>Keep Original Colours</span>
                  </label>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={smartPrefs.musicSync}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setSmartPrefs((p) => ({ ...p, musicSync: enabled }));
                        handleDispatchTimeline({ type: "SYNC_TO_MUSIC", enabled });
                      }}
                      className="h-4 w-4 accent-[#692D50]"
                    />
                    <span>Music Beat Sync</span>
                  </label>
                </div>

                <QuickEditPanel
                  timeline={history.present}
                  mediaItems={photos}
                  mediaLookup={mediaLookup}
                  templates={templates}
                  activeTemplate={selectedTemplate}
                  canUndo={history.past.length > 0}
                  canRedo={history.future.length > 0}
                  onDispatch={handleDispatchTimeline}
                  onSwitchTemplate={handleSwitchTemplateInStudio}
                  onChangePhotos={() => setStep("photos")}
                />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
