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
  Upload,
} from "lucide-react";
import { fetchCategories, fetchTemplates, isPublishedTemplate } from "@/lib/api";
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
import { ReferenceRecreatePanel } from "@/features/reference-recreation/ReferenceRecreatePanel";
import {
  getDetectedSlotsFromBlueprint,
  ReferenceSlotFiller,
} from "@/features/reference-recreation/ReferenceSlotFiller";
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
import { MusicPickerPanel } from "@/features/music/MusicPickerPanel";
import {
  evaluateClarificationStep,
  type ClarificationField,
  type ClarificationPrompt,
  type ConversationTurn,
} from "@/features/ai-director/conversationalFlow";
import { VoiceInputBar } from "@/features/voice/VoiceInputBar";
import { requestDirectorPlan } from "@/features/ai-director/directorClient";
import type { CreativePlan } from "@/types/director";
import type {
  Category,
  CreationMethod,
  LocalMediaItem,
  Template,
} from "@/types/template";

type StepId = "style" | "photos" | "studio";

const STEPS: { id: StepId; label: string; shortLabel: string }[] = [
  { id: "style", label: "1. Choose a Style", shortLabel: "Style" },
  { id: "photos", label: "2. Add Memories", shortLabel: "Memories" },
  { id: "studio", label: "3. Preview & Download", shortLabel: "Download" },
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
    if (session?.selectedTemplateId) return "photos";
    return "style";
  });

  const [method, setMethod] = useState<CreationMethod>(
    initialMethod ?? "template"
  );
  const [storyNote, setStoryNote] = useState(session?.storyNote ?? "");
  const [showStudioMusic, setShowStudioMusic] = useState(false);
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
    () => (templatesData as unknown as Template[]).filter(isPublishedTemplate)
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
  const [localBlueprint, setLocalBlueprint] = useState<typeof session extends { referenceBlueprint?: infer B } ? B : any>(session?.referenceBlueprint ?? null);
  const [slotMediaMap, setSlotMediaMap] = useState<Record<string, string>>({});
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
          const bundled = (templatesData as unknown as Template[]).filter(isPublishedTemplate);
          const seen = new Set(bundled.map((b) => b.id));
          const merged = [
            ...bundled,
            ...tpls.filter((t) => !seen.has(t.id)),
          ];
          setTemplates(merged);
        }
      } catch {
        if (!cancelled) {
          setTemplates((templatesData as unknown as Template[]).filter(isPublishedTemplate));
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
    try {
      const { validItems, errors } = validateAndCreateLocalMedia(
        fileList,
        photos.length
      );
      if (validItems.length > 0) {
        const enriched = await Promise.all(
          validItems.map(async (item) => {
            if (item.mediaType !== "video") return item;
            try {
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
            } catch {
              return item;
            }
          })
        );
        setPhotos((prev) => [...prev, ...enriched]);
      }
      setUploadErrors(errors);
    } catch {
      setUploadErrors(["Could not read one of the selected files. Please try again."]);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const buildReferenceTimeline = (
    bp: NonNullable<typeof localBlueprint>,
    items: LocalMediaItem[],
    slotMap: Record<string, string>,
    existing?: typeof history extends { present: infer P } | null ? P : never
  ) => {
    const compiled = compileBlueprintToTimeline({
      blueprint: bp,
      mediaIds: items.map((m) => m.id),
      mediaItems: items,
      mediaAnalyses,
      slotMediaMap: Object.keys(slotMap).length > 0 ? slotMap : undefined,
      occasionId: selectedOccasionId || selectedTemplate?.occasion || "custom",
      videoTitle: existing?.videoTitle ?? (storyNote.trim() || undefined),
      preferences: session?.recreationPrefs,
    });
    if (!existing) return compiled;
    return {
      ...compiled,
      filterPreset: existing.filterPreset,
      filterIntensity: existing.filterIntensity,
      music: existing.music,
    };
  };

  const enrichUploadedMedia = async (
    fileList: FileList | null
  ): Promise<LocalMediaItem[]> => {
    if (!fileList || fileList.length === 0) return [];
    const { validItems, errors } = validateAndCreateLocalMedia(
      fileList,
      photos.length
    );
    setUploadErrors(errors);
    if (validItems.length === 0) return [];
    return Promise.all(
      validItems.map(async (item) => {
        if (item.mediaType !== "video") return item;
        try {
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
        } catch {
          return item;
        }
      })
    );
  };

  const handleReferenceBulkUpload = async (fileList: FileList | null) => {
    const activeBp = localBlueprint ?? session?.referenceBlueprint ?? null;
    if (!activeBp) return;
    const enriched = await enrichUploadedMedia(fileList);
    if (enriched.length === 0) return;

    const nextPhotos = [...photos, ...enriched];
    const detectedSlots = getDetectedSlotsFromBlueprint(activeBp);
    const nextMap = { ...slotMediaMap };
    let addedIdx = 0;
    for (const slot of detectedSlots) {
      if (!nextMap[slot.slotId] && addedIdx < enriched.length) {
        nextMap[slot.slotId] = enriched[addedIdx].id;
        addedIdx++;
      }
    }
    setPhotos(nextPhotos);
    setSlotMediaMap(nextMap);
    const updated = buildReferenceTimeline(activeBp, nextPhotos, nextMap, history?.present);
    setHistory({ past: [], present: updated, future: [] });
  };

  const handleReferenceSlotUpload = async (
    slotId: string,
    fileList: FileList | null
  ) => {
    const activeBp = localBlueprint ?? session?.referenceBlueprint ?? null;
    if (!activeBp) return;
    const enriched = await enrichUploadedMedia(fileList);
    if (enriched.length === 0) return;

    const chosen = enriched[0];
    const nextPhotos = [...photos, ...enriched];
    const nextMap = { ...slotMediaMap, [slotId]: chosen.id };
    setPhotos(nextPhotos);
    setSlotMediaMap(nextMap);
    const updated = buildReferenceTimeline(activeBp, nextPhotos, nextMap, history?.present);
    setHistory({ past: [], present: updated, future: [] });
  };

  const handleReferenceSlotClear = (slotId: string) => {
    const activeBp = localBlueprint ?? session?.referenceBlueprint ?? null;
    if (!activeBp) return;
    const nextMap = { ...slotMediaMap };
    delete nextMap[slotId];
    setSlotMediaMap(nextMap);
    const updated = buildReferenceTimeline(activeBp, photos, nextMap, history?.present);
    setHistory({ past: [], present: updated, future: [] });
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
    setStep("style");
  };

  const handleGenerateVideo = async () => {
    const activeBlueprint = localBlueprint ?? session?.referenceBlueprint ?? null;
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
                promptText: storyNote,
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
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
      return;
    }

    if (!selectedTemplate) return;
    try {
    const track = findMusicTrackByMood(selectedTemplate.music_metadata?.mood ?? "Cinematic");
    const audioAnalysis = await Promise.race([
      analyzeLocalAudioUrl(
        track.fileUrl,
        track.id,
        selectedTemplate.music_metadata?.tempo_bpm ?? 84
      ).catch(() => undefined),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1800)),
    ]);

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
      promptText: storyNote,
      targetDurationSec: selectedTemplate.suggested_duration_sec,
      preferences: effectivePrefs,
    });

    const orderedSet = new Set(smartPlan.orderedMediaIds);
    const orderedMedia = [
      ...smartPlan.orderedMediaIds
        .map((id) => photos.find((p) => p.id === id))
        .filter((p): p is LocalMediaItem => Boolean(p)),
      ...(duplicateDecision === "recommended"
        ? []
        : photos.filter((p) => !orderedSet.has(p.id))),
    ];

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
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
    } catch (err) {
      setAnalysisStatusMsg(null);
      setUploadErrors([
        err instanceof Error ? err.message : "Could not build video timeline. Please try again.",
      ]);
    }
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

  const currentStepIndex = STEPS.findIndex((s) => s.id === step);

  const goToNext = () => {
    if (step === "style") {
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
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Privacy & Session Bar */}
      <div className="mb-7 flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DDD0] bg-white px-5 py-3.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 text-sm sm:text-base">
          <ShieldCheck
            className="h-5 w-5 shrink-0 text-[#70518F]"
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
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-2 text-sm font-semibold text-[#302536] transition-colors hover:border-[#70518F] hover:text-[#70518F]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Clear Session</span>
        </button>
      </div>

      {/* Step Progress Indicator */}
      <nav aria-label="Creation steps" className="mb-9">
        <ol className="grid grid-cols-3 gap-2">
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
                      ? "border-[#70518F] bg-[#70518F] text-white"
                      : isCompleted
                        ? "border-[#70518F]/30 bg-[#EBC6D4]/30 text-[#302536] hover:bg-[#EBC6D4]/50"
                        : "border-[#E6DDD0] bg-white text-[#5B4B63] hover:border-[#70518F]/40"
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
          className="mb-8 flex items-start gap-3 rounded-2xl border border-[#70518F]/40 bg-[#EBC6D4]/30 p-5 text-[#302536]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#70518F]" />
          <div>
            <p className="font-semibold">Backend connection needed</p>
            <p className="mt-1 text-base text-[#5B4B63]">{apiError}</p>
          </div>
        </div>
      )}

      {/* STEP 3: Choose Template or Upload Reference Video */}
      {step === "style" && (
        <section aria-labelledby="step-style-heading">
          <div className="mb-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setMethod("template"); setLocalBlueprint(null);
      session?.setReferenceBlueprint(null); }}
              className={`min-h-[42px] rounded-full px-4 text-sm font-semibold transition-colors ${
                method !== "reference"
                  ? "bg-[#392C49] text-white"
                  : "bg-[#E8DFF3]/70 text-[#392C49] hover:bg-[#E8DFF3]"
              }`}
            >
              Choose a Style
            </button>
            <button
              type="button"
              onClick={() => setMethod("reference")}
              className={`min-h-[42px] rounded-full px-4 text-sm font-semibold transition-colors ${
                method === "reference"
                  ? "bg-[#392C49] text-white"
                  : "bg-[#E8DFF3]/70 text-[#392C49] hover:bg-[#E8DFF3]"
              }`}
            >
              From Reference Video
            </button>
          </div>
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
          {method === "reference" ? (
            <ReferenceRecreatePanel
              blueprint={localBlueprint ?? session?.referenceBlueprint ?? null}
              onBlueprintExtracted={(bp) => {
                setLocalBlueprint(bp);
                session?.setReferenceBlueprint(bp);
                if (!bp) {
                  setSlotMediaMap({});
                  return;
                }
                const detectedSlots = getDetectedSlotsFromBlueprint(bp);
                const initialMap: Record<string, string> = {};
                detectedSlots.forEach((slot, idx) => {
                  if (photos[idx]) {
                    initialMap[slot.slotId] = photos[idx].id;
                  }
                });
                setSlotMediaMap(initialMap);
                const draftTimeline = buildReferenceTimeline(bp, photos, initialMap);
                setHistory({ past: [], present: draftTimeline, future: [] });
                setShowQuickEdit(false);
                setStep("studio");
              }}
              onContinueToMedia={() => setStep("studio")}
            />
          ) : (
          <>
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
                    <p className="text-xs font-semibold tracking-wider text-[#70518F] uppercase">
                      Complete Sample Preview · {samplePreview.template.aspect_ratio}
                    </p>
                    <h2 className="font-editorial text-2xl font-semibold text-[#302536]">
                      {samplePreview.template.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewingTemplateId(null)}
                    className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-white px-4 text-sm font-semibold text-[#302536] hover:border-[#70518F]"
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
                    className="inline-flex min-h-[50px] items-center gap-2 rounded-2xl bg-[#70518F] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#392C49]"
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
                        ? "border-[#70518F] shadow-md"
                        : "border-[#E6DDD0] hover:border-[#70518F]/40"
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
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#70518F] shadow-xs">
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
                              <Music className="h-4 w-4 text-[#70518F]" />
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
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#E6DDD0] bg-[#FAF6EF] px-4 py-2.5 text-sm font-semibold text-[#302536] hover:border-[#70518F]"
                      >
                        <Play className="h-4 w-4 text-[#70518F]" />
                        <span>Play Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          session?.setReferenceBlueprint(null);
                          setSelectedTemplateId(tpl.id);
                          setStep("photos");
                        }}
                        aria-pressed={isSelected}
                        className={`inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-base font-semibold transition-colors ${
                          isSelected
                            ? "bg-[#70518F] text-white"
                            : "border border-[#70518F]/30 bg-white text-[#70518F] hover:bg-[#70518F] hover:text-white"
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

          </>
          )}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-6 py-3 text-base font-semibold text-[#302536] hover:border-[#70518F]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={goToNext}
              disabled={!selectedTemplate && !apiError}
              className="inline-flex min-h-[54px] items-center gap-2 rounded-2xl bg-[#70518F] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#392C49] disabled:cursor-not-allowed disabled:opacity-50"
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
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1
                id="step-photos-heading"
                className="font-editorial text-3xl font-semibold text-[#302536] sm:text-4xl"
              >
                Add your memories
              </h1>
              <p className="mt-1 text-sm text-[#5B4B63]">
                Photos &amp; video clips
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2.5 text-right">
                <p className="text-xs font-medium text-[#5B4B63]">Selected</p>
                <p className="font-editorial text-xl font-semibold text-[#70518F]">
                  {photos.length}{" "}
                  <span className="font-sans text-sm font-normal text-[#5B4B63]">
                    {selectedTemplate
                      ? `/ ${selectedTemplate.recommended_photos}`
                      : "items"}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={handleGenerateVideo}
                disabled={photos.length === 0 || (!selectedTemplate && !localBlueprint && !session?.referenceBlueprint)}
                className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl bg-[#70518F] px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#392C49] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Film className="h-5 w-5" aria-hidden="true" />
                <span>Create My Video</span>
              </button>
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
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#70518F]"
                >
                  <Camera className="h-4 w-4 text-[#70518F]" aria-hidden="true" />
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
                    ? "border-[#70518F] bg-[#EBC6D4]/25"
                    : "border-[#70518F]/35 bg-white"
                }`}
              >
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF6EF] text-[#70518F]">
                  <ImagePlus className="h-7 w-7" aria-hidden="true" />
                </div>

                <h2 className="font-editorial mt-4 text-2xl font-semibold text-[#302536]">
                  Drop photos or clips
                </h2>
                <p className="mt-1 text-sm text-[#5B4B63]">
                  JPG, PNG, WebP · MP4, MOV, WebM
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  onChange={(e) => handleFilesAdded(e.target.files)}
                  className="sr-only"
                  id="local-photo-input"
                />
                <label
                  htmlFor="local-photo-input"
                  className="mt-5 inline-flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#70518F] px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#392C49]"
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
              className="mt-6 rounded-2xl border border-[#70518F]/40 bg-[#EBC6D4]/30 p-4 text-sm text-[#302536]"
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
                Personalize your {selectedTemplate?.name ?? "Reference Recreation"} (optional)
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

                {(selectedTemplate.id === "date-calendar" ||
                  selectedTemplate.id === "memory-orbit") && (
                  <div>
                    <label
                      htmlFor="wiz-special-date"
                      className="block text-sm font-medium text-[#302536]"
                    >
                      {selectedTemplate.id === "memory-orbit"
                        ? "Select Photo Album Date"
                        : "Select Special Date (Full Calendar)"}
                    </label>
                    <input
                      id="wiz-special-date"
                      type="date"
                      value={/^\d{4}-\d{2}-\d{2}$/.test(dateLabel) ? dateLabel : "2026-12-11"}
                      onChange={(e) => setDateLabel(e.target.value)}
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
                    className="h-4 w-4 accent-[#70518F]"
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
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#70518F] hover:bg-[#EBC6D4]/25"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Remove All Photos</span>
                </button>
              </div>

              {analysisStatusMsg && (
                <p
                  aria-live="polite"
                  className="mb-4 text-sm font-medium text-[#70518F]"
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
                      className="min-h-[42px] rounded-xl bg-[#70518F] px-4 text-xs font-semibold text-white"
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
                            ? "border-[#70518F] bg-[#70518F] text-white"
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

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMovePhoto(index, -1)}
                            disabled={index === 0}
                            aria-label={`Move photo ${index + 1} earlier`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm font-medium text-[#302536] hover:border-[#70518F] disabled:opacity-40"
                          >
                            <ChevronLeft className="h-4 w-4" />
                            <span>Earlier</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMovePhoto(index, 1)}
                            disabled={index === photos.length - 1}
                            aria-label={`Move photo ${index + 1} later`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6EF] px-3 text-sm font-medium text-[#302536] hover:border-[#70518F] disabled:opacity-40"
                          >
                            <span>Later</span>
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(photo.id)}
                          aria-label={`Remove photo ${index + 1}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E6DDD0] px-3 text-sm font-medium text-[#70518F] hover:bg-[#EBC6D4]/30"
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
              className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-6 py-3 text-base font-semibold text-[#302536] hover:border-[#70518F]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateVideo}
              disabled={photos.length === 0 || (!selectedTemplate && !localBlueprint && !session?.referenceBlueprint)}
              className="inline-flex min-h-[56px] items-center gap-2.5 rounded-2xl bg-[#70518F] px-9 py-3.5 text-lg font-semibold text-white shadow-sm transition-colors hover:bg-[#392C49] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Film className="h-5 w-5" aria-hidden="true" />
              <span>Create My Video</span>
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Live Preview, Conversational Changes & Download */}
      {step === "studio" && history && (selectedTemplate || localBlueprint || session?.referenceBlueprint) && (
        <section
          aria-labelledby="step-studio-heading"
          className="apne-fade-slide space-y-6"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#CBD8EE]/60 px-3.5 py-1 text-sm font-semibold text-[#302536]">
                <CheckCircle2 className="h-4 w-4 text-[#70518F]" />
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
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#70518F]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Undo</span>
                </button>
              )}

              {history.future.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDispatchTimeline({ type: "REDO" })}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-2 text-sm font-semibold text-[#302536] hover:border-[#70518F]"
                >
                  <span>Redo</span>
                </button>
              )}

              

              <button
                type="button"
                onClick={() =>
                  exportSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                  })
                }
                className="apne-pressable inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#70518F] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#392C49]"
              >
                <Film className="h-5 w-5" aria-hidden="true" />
                <span>{t.downloadAction}</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr] lg:items-start lg:gap-6">
            <div className="min-w-0 space-y-3">
              <div className="mx-auto w-full max-w-[400px] lg:max-w-none">
                <VideoPreviewPlayer
                  timeline={history.present}
                  imageSources={mediaLookup}
                  mediaTypes={mediaTypesLookup}
                />
              </div>

              {/* Compact Mobile Editing Toolbar */}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 lg:hidden">
                <button
                  type="button"
                  onClick={() => setStep("photos")}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 bg-white px-3 text-xs font-semibold text-[#392C49]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#70518F]" />
                  <span>Media</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowStudioMusic(true)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 bg-white px-3 text-xs font-semibold text-[#392C49]"
                >
                  <Music className="h-3.5 w-3.5 text-[#70518F]" />
                  <span>Music</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById("studio-title-input");
                    el?.focus();
                    el?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 bg-white px-3 text-xs font-semibold text-[#392C49]"
                >
                  <span>Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickEdit(true);
                    editSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 bg-white px-3 text-xs font-semibold text-[#392C49]"
                >
                  <span>Trim</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportSectionRef.current?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#70518F] px-3.5 text-xs font-semibold text-white"
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
                          {(localBlueprint ?? session?.referenceBlueprint) && (
                <ReferenceSlotFiller
                  blueprint={(localBlueprint ?? session?.referenceBlueprint)!}
                  photos={photos}
                  slotMediaMap={slotMediaMap}
                  onUploadBulk={handleReferenceBulkUpload}
                  onUploadForSlot={handleReferenceSlotUpload}
                  onClearSlot={handleReferenceSlotClear}
                />
              )}
            </div>

            <div className="space-y-4 rounded-3xl border border-[#B9A5D2]/40 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-3 border-b border-[#E8DFF3] pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#70518F]">
                    {(localBlueprint ?? session?.referenceBlueprint) ? "Reference Style" : "Selected Style"}
                  </p>
                  <p className="font-editorial text-lg font-semibold text-[#392C49]">
                    {(localBlueprint ?? session?.referenceBlueprint)
                      ? (localBlueprint ?? session?.referenceBlueprint)?.sourceLabel || "Reference Recreation"
                      : selectedTemplate.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep("style")}
                  className="min-h-[38px] rounded-xl border border-[#B9A5D2]/60 px-3 text-xs font-semibold text-[#392C49] hover:border-[#70518F]"
                >
                  Change Style
                </button>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#70518F]">
                  Duration
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[10, 15, 20, 30].map((sec) => {
                    const active = Math.round(history.present.totalDurationSec) === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() =>
                          handleDispatchTimeline({ type: "SET_VIDEO_DURATION", targetDurationSec: sec })
                        }
                        className={`min-h-[38px] rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                          active
                            ? "bg-[#70518F] text-white"
                            : "bg-[#E8DFF3]/60 text-[#392C49] hover:bg-[#E8DFF3]"
                        }`}
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#70518F]">
                      Music
                    </p>
                    <p className="text-sm font-medium text-[#392C49]">
                      {history.present.music.trackTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStudioMusic((s) => !s)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#B9A5D2]/60 px-3 text-xs font-semibold text-[#392C49] hover:border-[#70518F]"
                  >
                    <Music className="h-3.5 w-3.5 text-[#70518F]" />
                    <span>{showStudioMusic ? "Done" : "Change Music"}</span>
                  </button>
                </div>
                {showStudioMusic && (
                  <MusicPickerPanel
                    asSheet
                    currentMusic={history.present.music}
                    videoDurationSec={history.present.totalDurationSec}
                    templateId={selectedTemplate?.id}
                    onClose={() => setShowStudioMusic(false)}
                    onSelectMusic={(m) =>
                      handleDispatchTimeline({
                        type: "CHANGE_MUSIC",
                        music: m,
                      })
                    }
                  />
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="studio-title-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-[#70518F]"
                  >
                    Title Text (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDispatchTimeline({ type: "CLEAR_ALL_TEXT" })}
                    className="text-xs font-semibold text-[#70518F] hover:underline"
                  >
                    Remove All Text
                  </button>
                </div>
                <input
                  id="studio-title-input"
                  type="text"
                  value={history.present.videoTitle}
                  onChange={(e) =>
                    handleDispatchTimeline({
                      type: "UPDATE_TEXT",
                      text: e.target.value,
                    })
                  }
                  placeholder="Custom text (e.g. Happy Birthday, Happy Anniversary)"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#B9A5D2]/60 bg-[#FAF6EF] px-3 text-sm text-[#392C49]"
                />
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[#5B4B63]">Position:</span>
                  {(["top", "center", "bottom"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() =>
                        handleDispatchTimeline({
                          type: "SET_TEXT_POSITION",
                          position: pos,
                        })
                      }
                      className="rounded-lg border border-[#B9A5D2]/60 bg-[#FAF6EF] px-2.5 py-1 text-xs font-semibold capitalize text-[#392C49] hover:border-[#70518F]"
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[#FAF6EF] px-3.5 py-2.5">
                <span className="text-sm font-medium text-[#392C49]">
                  {photos.length} memories included
                </span>
                <button
                  type="button"
                  onClick={() => setStep("photos")}
                  className="text-xs font-semibold text-[#70518F] hover:underline"
                >
                  Edit Memories
                </button>
              </div>

              <div ref={exportSectionRef}>
                <ExportPanel
                  timeline={history.present}
                  imageSources={mediaLookup}
                  mediaTypes={mediaTypesLookup}
                />
              </div>
            </div>
          </div>

          <div ref={editSectionRef}>
            {!showQuickEdit ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowQuickEdit(true)}
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-7 py-3 text-base font-semibold text-[#302536] hover:border-[#70518F]"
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
                      className="h-4 w-4 accent-[#70518F]"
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
                      className="h-4 w-4 accent-[#70518F]"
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
                      className="h-4 w-4 accent-[#70518F]"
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
