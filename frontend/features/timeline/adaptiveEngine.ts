import type { MediaAnalysisResult } from "@/types/mediaAnalysis";
import type { LocalMediaItem, Template } from "@/types/template";
import { applyIntelligentFittingToLayers } from "@/features/media-analysis/photoFittingEngine";
import { buildFlagshipTemplate } from "@/features/templates/flagshipBuilders";
import { buildProgrammableStyle } from "@/features/templates/styleBuilders";
import { getOccasionPreset } from "@/features/templates/occasions";
import { selectIntelligentMusic } from "@/features/music/musicDirector";
import {
  computeAudioDuckingEnvelope,
  splitVideoIntoNonOverlappingSegments,
} from "@/features/media-analysis/videoIntelligenceEngine";
import type {
  AdaptationMode,
  AspectRatio,
  ColorGradePreset,
  FilterPreset,
  MoodOption,
  MosaicShape,
  PhotoAnimationType,
  SceneLayoutMode,
  SpeedPreset,
  StationeryTheme,
  TextAnimationType,
  TimelineMusic,
  TimelineScene,
  TransitionType,
  VideoProjectTimeline,
} from "@/types/timeline";

export function getResolutionForAspectRatio(ratio: AspectRatio): {
  width: number;
  height: number;
} {
  switch (ratio) {
    case "9:16":
      return { width: 720, height: 1280 };
    case "1:1":
      return { width: 720, height: 720 };
    case "4:5":
      return { width: 720, height: 900 };
    case "16:9":
    default:
      return { width: 1280, height: 720 };
  }
}

export function speedPresetToMultiplier(preset: SpeedPreset): number {
  if (preset === "slow") return 0.75;
  if (preset === "fast") return 1.35;
  return 1.0;
}

interface TemplateVisualSignature {
  colorGrade: ColorGradePreset;
  filmGrain: boolean;
  lightLeak: boolean;
  letterbox: boolean;
  getSceneLayout: (index: number, isCollage: boolean) => SceneLayoutMode;
  getFlashOnEntry: (index: number) => boolean;
}

function getVisualSignature(templateId: string): TemplateVisualSignature {
  switch (templateId) {
    case "another-year-of-you":
      return {
        colorGrade: "direct-flash",
        filmGrain: false,
        lightLeak: false,
        letterbox: false,
        getSceneLayout: (idx, isCollage) =>
          isCollage ? "collage" : idx % 3 === 1 ? "framed-blur" : "fullscreen",
        getFlashOnEntry: (idx) => idx >= 1,
      };
    case "in-every-lifetime":
      return {
        colorGrade: "warm-golden",
        filmGrain: true,
        lightLeak: true,
        letterbox: true,
        getSceneLayout: (_idx, isCollage) =>
          isCollage ? "split-screen" : "fullscreen",
        getFlashOnEntry: () => false,
      };
    case "home-is-a-person":
      return {
        colorGrade: "nostalgic-film",
        filmGrain: true,
        lightLeak: true,
        letterbox: false,
        getSceneLayout: (idx, isCollage) =>
          isCollage ? "collage" : idx % 2 === 0 ? "scrapbook" : "framed-blur",
        getFlashOnEntry: () => false,
      };
    case "years-of-us":
      return {
        colorGrade: "soft-ivory",
        filmGrain: false,
        lightLeak: false,
        letterbox: true,
        getSceneLayout: (_idx, isCollage) =>
          isCollage ? "split-screen" : "framed-blur",
        getFlashOnEntry: () => false,
      };
    default:
      return {
        colorGrade: "warm-golden",
        filmGrain: false,
        lightLeak: false,
        letterbox: false,
        getSceneLayout: (_idx, isCollage) =>
          isCollage ? "collage" : "fullscreen",
        getFlashOnEntry: () => false,
      };
  }
}

const DEFAULT_ANIMATIONS: PhotoAnimationType[] = [
  "ken-burns",
  "slow-zoom-in",
  "pan-right",
  "slow-zoom-out",
  "pan-left",
  "gentle-rotate",
];

function mapTemplateAnimation(style: string, index: number): PhotoAnimationType {
  const s = style.toLowerCase();
  if (s.includes("pop") || s.includes("beat")) {
    return index % 2 === 0 ? "pop-in" : "slide-in";
  }
  if (s.includes("drift") || s.includes("editorial")) {
    return index % 2 === 0 ? "pan-right" : "pan-left";
  }
  if (s.includes("zoom")) {
    return index % 2 === 0 ? "slow-zoom-in" : "slow-zoom-out";
  }
  return DEFAULT_ANIMATIONS[index % DEFAULT_ANIMATIONS.length];
}

function mapTemplateTransition(transition: string): TransitionType {
  const t = transition.toLowerCase();
  if (t.includes("cut") && t.includes("film")) return "film-cut";
  if (t.includes("hard") || t.includes("crisp")) return "hard-cut";
  if (t.includes("slide")) return "slide";
  if (t.includes("zoom")) return "zoom";
  if (t.includes("wipe")) return "wipe";
  if (t.includes("fade")) return "fade";
  return "cross-dissolve";
}

function mapTemplateTextAnimation(anim: string): TextAnimationType {
  const a = anim.toLowerCase();
  if (a.includes("type")) return "typewriter";
  if (a.includes("letter") || a.includes("serif")) return "letter-reveal";
  if (a.includes("pop") || a.includes("scale")) return "gentle-scale";
  if (a.includes("cinematic")) return "cinematic-reveal";
  if (a.includes("up")) return "slide-up";
  return "fade-in";
}

function inferMoodFromTemplate(template: Template): MoodOption {
  const m = template.mood.toLowerCase();
  if (m.includes("romantic") || m.includes("dreamy")) return "emotional";
  if (m.includes("upbeat") || m.includes("energetic")) return "energetic";
  if (m.includes("nostalgic") || m.includes("vintage")) return "nostalgic";
  if (m.includes("cinematic")) return "cinematic";
  if (m.includes("joyful") || m.includes("fun")) return "fun";
  return "elegant";
}

export function recalculateSceneTimings(
  scenes: TimelineScene[]
): { scenes: TimelineScene[]; totalDurationSec: number } {
  let cursor = 0;
  const updated = scenes.map((scene) => {
    const duration = Math.max(0.8, Number(scene.durationSec.toFixed(2)));
    const startTimeSec = Number(cursor.toFixed(2));
    const endTimeSec = Number((cursor + duration).toFixed(2));
    cursor = endTimeSec;
    return {
      ...scene,
      durationSec: duration,
      startTimeSec,
      endTimeSec,
    };
  });
  return {
    scenes: updated,
    totalDurationSec: Number(cursor.toFixed(2)),
  };
}

export const FLAGSHIP_12_IDS = new Set([
  "recap-collage-2027",
  "corridor-2027",
  "now-streaming",
  "year-in-grid",
  "camera-rewind",
  "this-is-your-sign",
  "life-in-slices",
  "lyric-story",
  "bw-to-color-grid",
  "life-in-365",
  "memory-orbit",
  "summer-evening",
  "tunnel-2026",
  "date-calendar",
  "polaroid-flip",
  "beyond-the-frame",
  "memoir",
  "rolling-stack",
  "nocturne-collage",
  "storybook-scrapbook",
  "beige-grid",
  "noir-editorial",
  "polaroid-dump",
  "flash-recap",
  "sunlit-days",
  "vows-trio",
  "press-play",
  "counting-memories",
  "a-letter-for-you",
  "heart-full-of-memories",
  "fast-film-roll",
  "digital-camera",
  "torn-memories",
  "breaking-news",
  "memory-carousel",
  "polaroid-memories",
  "birthday-collage-reveal",
  "editorial-collage",
]);

export const PROGRAMMABLE_STYLE_IDS = new Set([
  ...FLAGSHIP_12_IDS,
  "the-film-roll",
  "flashback",
  "little-things",
  "the-magazine-edit",
  "in-every-lifetime",
  "into-colour",
  "life-lately",
  "less-is-more",
  "a-thousand-memories",
]);

export interface BuildTimelineOptions {
  template: Template;
  mediaItems: LocalMediaItem[];
  occasionId?: string;
  adaptationMode?: AdaptationMode;
  targetDurationSec?: number;
  aspectRatio?: AspectRatio;
  videoTitle?: string;
  closingText?: string;
  filterPreset?: FilterPreset;
  filterIntensity?: number;
  reducedFlash?: boolean;
  recipientName?: string;
  milestoneNumber?: number;
  dateLabel?: string;
  stationeryTheme?: StationeryTheme;
  mosaicShape?: MosaicShape;
  music?: TimelineMusic;
  mediaAnalyses?: Record<string, MediaAnalysisResult>;
}

export function buildAdaptiveTimeline(
  options: BuildTimelineOptions
): VideoProjectTimeline {
  const {
    template,
    mediaItems,
    occasionId,
    adaptationMode = "smart_adjust",
    targetDurationSec,
    aspectRatio,
    videoTitle,
    closingText,
    filterPreset,
    filterIntensity,
    reducedFlash,
    recipientName,
    milestoneNumber,
    dateLabel,
    stationeryTheme,
    mosaicShape,
    music,
    mediaAnalyses,
  } = options;

  const chosenRatio: AspectRatio =
    aspectRatio ??
    ((["9:16", "1:1", "16:9", "4:5"].includes(template.aspect_ratio)
      ? template.aspect_ratio
      : "9:16") as AspectRatio);
  const res = getResolutionForAspectRatio(chosenRatio);
  const canvasAspect = res.width / Math.max(1, res.height);

  const activeOccasionId = occasionId || template.occasion || "custom";
  const occasionPreset = getOccasionPreset(activeOccasionId);

  // Route the 12 flagship templates through buildFlagshipTemplate
  if (FLAGSHIP_12_IDS.has(template.id)) {
    const resolvedTitle = videoTitle?.trim() || "";
    const resolvedClosing = closingText?.trim() || "";
    const comp = buildFlagshipTemplate({
      styleId: template.id,
      mediaItems,
      mediaAnalyses,
      occasionLabel: occasionPreset.suggestedTitle,
      titleText: resolvedTitle,
      closingText: resolvedClosing,
      totalDurationSec: targetDurationSec ?? template.suggested_duration_sec,
      filterPreset,
      filterIntensity: filterIntensity ?? 1.0,
      reducedFlash,
      recipientName,
      milestoneNumber,
      dateLabel,
      stationeryTheme,
      mosaicShape,
    });
    const fittedLayers = applyIntelligentFittingToLayers(
      comp.compositionLayers,
      mediaAnalyses,
      canvasAspect
    );
    // Assign non-overlapping automatic video trim segments when a video appears across slots
    const videoCursorById = new Map<string, number>();
    const segmentsByVideoId = new Map<
      string,
      ReturnType<typeof splitVideoIntoNonOverlappingSegments>
    >();
    for (const item of mediaItems) {
      if (item.mediaType !== "video") continue;
      const uses = fittedLayers.filter((l) => l.mediaId === item.id).length;
      if (uses > 0) {
        segmentsByVideoId.set(
          item.id,
          splitVideoIntoNonOverlappingSegments({
            sourceMediaId: item.id,
            sourceDurationSec: item.durationSec ?? 10,
            desiredSegmentCount: uses,
            preserveOriginalAudio: !item.muteOriginalAudio,
          })
        );
      }
    }
    const videoAssignedLayers = fittedLayers.map((layer) => {
      if (!layer.mediaId || !segmentsByVideoId.has(layer.mediaId)) return layer;
      const item = mediaItems.find((m) => m.id === layer.mediaId);
      if (item && item.trimStartSec !== undefined && item.trimEndSec !== undefined) {
        return {
          ...layer,
          sourceStartTimeSec: item.trimStartSec,
          sourceEndTimeSec: item.trimEndSec,
          originalAudioGain: item.muteOriginalAudio ? 0 : (layer.originalAudioGain ?? 0.85),
        };
      }
      const segs = segmentsByVideoId.get(layer.mediaId)!;
      const idx = videoCursorById.get(layer.mediaId) ?? 0;
      videoCursorById.set(layer.mediaId, idx + 1);
      const seg = segs[idx % segs.length];
      return {
        ...layer,
        sourceStartTimeSec: seg.sourceStartTimeSec,
        sourceEndTimeSec: seg.sourceEndTimeSec,
        playbackRate: seg.playbackSpeed,
        originalAudioGain: seg.volume,
      };
    });
    return {
      projectId: `apne-pal-${Date.now()}`,
      templateId: template.id,
      occasion: activeOccasionId,
      videoTitle: resolvedTitle,
      mood: inferMoodFromTemplate(template),
      aspectRatio: chosenRatio,
      resolution: res,
      fps: 30,
      totalDurationSec: comp.totalDurationSec,
      adaptationMode,
      adaptationNotice: null,
      globalSpeed: "normal",
      introSpeedMultiplier: 1.0,
      filterPreset: comp.defaultFilter,
      filterIntensity: filterIntensity ?? 1.0,
      recipientName,
      milestoneNumber,
      dateLabel,
      stationeryTheme,
      mosaicShape,
      reducedFlash,
      scenes: comp.scenes,
      compositionLayers: videoAssignedLayers,
      flashTimesSec: comp.flashTimesSec,
      music: music ?? (() => {
        const autoTrack = selectIntelligentMusic({
          styleId: template.id,
          occasionId: activeOccasionId,
          moodHint: template.music_metadata.mood,
        });
        const duckWindows = computeAudioDuckingEnvelope(videoAssignedLayers, 0.72);
        const hasOrigAudio = mediaItems.some(
          (m) => m.mediaType === "video" && !m.muteOriginalAudio
        );
        return {
          trackId: autoTrack.id,
          trackTitle: autoTrack.title,
          sourceUrl: autoTrack.fileUrl,
          isCustomUpload: false,
          volume: hasOrigAudio ? 0.55 : 0.72,
          startOffsetSec: autoTrack.defaultStartSec ?? 0,
          fadeInSec: 0.6,
          fadeOutSec: 1.8,
          beatMarkersSec: autoTrack.beatMarkersSec,
          audioDuckingApplied: duckWindows.length > 0 && hasOrigAudio,
          originalAudioPreserved: hasOrigAudio,
        };
      })(),
    };
  }

  // Backward-compatible legacy programmable styles
  if (PROGRAMMABLE_STYLE_IDS.has(template.id)) {
    const resolvedTitle = videoTitle?.trim() || "";
    const resolvedClosing = closingText?.trim() || "";
    const comp = buildProgrammableStyle({
      styleId: template.id,
      mediaItems,
      titleText: resolvedTitle,
      closingText: resolvedClosing,
      totalDurationSec: targetDurationSec ?? template.suggested_duration_sec,
      filterPreset,
      filterIntensity: filterIntensity ?? 1.0,
      reducedFlash,
    });
    return {
      projectId: `apne-pal-${Date.now()}`,
      templateId: template.id,
      occasion: activeOccasionId,
      videoTitle: resolvedTitle,
      mood: inferMoodFromTemplate(template),
      aspectRatio: chosenRatio,
      resolution: getResolutionForAspectRatio(chosenRatio),
      fps: 30,
      totalDurationSec: comp.totalDurationSec,
      adaptationMode,
      adaptationNotice: null,
      globalSpeed: "normal",
      introSpeedMultiplier: 1.0,
      filterPreset: comp.defaultFilter,
      filterIntensity: filterIntensity ?? 1.0,
      scenes: comp.scenes,
      compositionLayers: comp.compositionLayers,
      flashTimesSec: comp.flashTimesSec,
      music: music ?? (() => {
        const autoTrack = selectIntelligentMusic({
          styleId: template.id,
          occasionId: activeOccasionId,
          moodHint: template.music_metadata.mood,
        });
        const duckWindows = computeAudioDuckingEnvelope(comp.compositionLayers, 0.72);
        const hasOrigAudio = mediaItems.some(
          (m) => m.mediaType === "video" && !m.muteOriginalAudio
        );
        return {
          trackId: autoTrack.id,
          trackTitle: autoTrack.title,
          sourceUrl: autoTrack.fileUrl,
          isCustomUpload: false,
          volume: hasOrigAudio ? 0.55 : 0.72,
          startOffsetSec: autoTrack.defaultStartSec ?? 0,
          fadeInSec: 0.6,
          fadeOutSec: 1.8,
          beatMarkersSec: autoTrack.beatMarkersSec,
          audioDuckingApplied: duckWindows.length > 0 && hasOrigAudio,
          originalAudioPreserved: hasOrigAudio,
        };
      })(),
    };
  }

  const signature = getVisualSignature(template.id);
  const introTemplateScene = template.scenes.find((s) => s.role === "intro");
  const outroTemplateScene = template.scenes.find((s) => s.role === "outro");
  const storyTemplateScene = template.scenes.find((s) => s.role === "story");

  const bgPalette = template.accent_color || "#FAF6EF";
  const baseTransition = mapTemplateTransition(
    storyTemplateScene?.transition ?? "cross-dissolve"
  );
  const introTextAnim = mapTemplateTextAnimation(
    introTemplateScene?.animation ?? "cinematic-reveal"
  );

  const desiredTotal = targetDurationSec ?? template.suggested_duration_sec;
  const photoCount = mediaItems.length;
  let adaptationNotice: string | null = null;

  const scenes: TimelineScene[] = [];

  // 1. Opening Sequence
  const introDuration = Math.min(
    4.0,
    Math.max(2.0, introTemplateScene?.duration_sec ?? 2.8)
  );
  const titleText =
    videoTitle?.trim() ||
    introTemplateScene?.text_overlay_hint ||
    template.name;

  scenes.push({
    id: "scene-intro",
    role: "intro",
    mediaIds: photoCount > 0 ? [mediaItems[0].id] : [],
    startTimeSec: 0,
    endTimeSec: introDuration,
    durationSec: introDuration,
    animation: "slow-zoom-in",
    animationSpeed: 1.0,
    transition: mapTemplateTransition(introTemplateScene?.transition ?? "fade"),
    transitionDurationSec: 0.55,
    textOverlay: titleText,
    textStyle: {
      fontFamily: "serif",
      color: "#FFFFFF",
      position: "center",
      animation: introTextAnim,
      sizeScale: 1.15,
    },
    backgroundColor: bgPalette,
    crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
    locked: false,
    layout: "fullscreen",
    colorGrade: signature.colorGrade,
    filmGrain: signature.filmGrain,
    lightLeak: signature.lightLeak,
    letterbox: signature.letterbox,
    flashOnEntry: false,
  });

  // 2. Photo Scenes
  const outroDuration = Math.min(
    4.0,
    Math.max(2.0, outroTemplateScene?.duration_sec ?? 2.8)
  );
  const availableBodySec = Math.max(4, desiredTotal - introDuration - outroDuration);
  const minComfortablePerPhoto = 1.4;
  const maxComfortablePerPhoto = 5.5;

  const shouldUseCollages =
    adaptationMode === "keep_duration" &&
    photoCount > 0 &&
    availableBodySec / photoCount < minComfortablePerPhoto;

  if (shouldUseCollages) {
    for (let i = 0; i < photoCount; i += 2) {
      const pair = mediaItems.slice(i, i + 2);
      const isCollage = pair.length === 2;
      scenes.push({
        id: `scene-photo-${i + 1}`,
        role: isCollage ? "collage" : "photo",
        mediaIds: pair.map((m) => m.id),
        startTimeSec: 0,
        endTimeSec: 2.2,
        durationSec: 2.2,
        animation: mapTemplateAnimation(
          template.animation_settings?.motion_style ?? "cinematic-zoom",
          i
        ),
        animationSpeed: 1.0,
        transition: baseTransition,
        transitionDurationSec: 0.45,
        textOverlay: "",
        textStyle: {
          fontFamily: "sans",
          color: "#FFFFFF",
          position: "bottom",
          animation: "fade-in",
          sizeScale: 0.9,
        },
        backgroundColor: bgPalette,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        locked: false,
        layout: signature.getSceneLayout(i, isCollage),
        colorGrade: signature.colorGrade,
        filmGrain: signature.filmGrain,
        lightLeak: signature.lightLeak,
        letterbox: signature.letterbox,
        flashOnEntry: signature.getFlashOnEntry(i),
      });
    }
    adaptationNotice = `${Math.round(desiredTotal)}s is brief for ${photoCount} photos, so we paired photos into collages to include every memory.`;
  } else {
    let perPhotoSec =
      photoCount > 0 ? availableBodySec / photoCount : 3.0;

    if (adaptationMode === "smart_adjust") {
      const ideal =
        template.animation_settings?.pacing === "lively" ? 2.1 : 3.2;
      perPhotoSec =
        photoCount <= 4
          ? Math.min(4.5, Math.max(2.6, ideal))
          : photoCount >= 18
            ? Math.max(1.6, Math.min(2.4, availableBodySec / photoCount))
            : Math.min(4.0, Math.max(2.0, ideal));
    } else if (adaptationMode === "adjust_duration") {
      perPhotoSec =
        template.animation_settings?.pacing === "lively" ? 2.1 : 3.2;
    } else {
      perPhotoSec = Math.min(
        maxComfortablePerPhoto,
        Math.max(minComfortablePerPhoto, perPhotoSec)
      );
    }

    if (
      adaptationMode === "keep_duration" &&
      photoCount > 0 &&
      availableBodySec / photoCount > maxComfortablePerPhoto
    ) {
      adaptationNotice = `With ${photoCount} photos over ${Math.round(desiredTotal)}s, we added a keepsake quote frame so each photo stays comfortable to watch.`;
    }

    mediaItems.forEach((media, idx) => {
      // Rhythmic beat-drop pacing for Birthday Beat Drop
      const sceneDur =
        template.id === "birthday-beat-drop" && idx >= 1
          ? Math.max(1.2, perPhotoSec * (idx % 2 === 1 ? 0.78 : 1.05))
          : perPhotoSec;

      scenes.push({
        id: `scene-photo-${media.id.slice(0, 8)}-${idx + 1}`,
        role: "photo",
        mediaIds: [media.id],
        startTimeSec: 0,
        endTimeSec: sceneDur,
        durationSec: sceneDur,
        animation: mapTemplateAnimation(
          template.animation_settings?.motion_style ?? "cinematic-zoom",
          idx
        ),
        animationSpeed: 1.0,
        transition: baseTransition,
        transitionDurationSec:
          template.id === "birthday-beat-drop" ? 0.22 : 0.45,
        textOverlay:
          idx === 0 && storyTemplateScene?.text_overlay_hint
            ? storyTemplateScene.text_overlay_hint
            : "",
        textStyle: {
          fontFamily: "serif",
          color: "#FFFFFF",
          position: "bottom",
          animation: "slide-up",
          sizeScale: 0.95,
        },
        backgroundColor: bgPalette,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
        locked: false,
        layout: signature.getSceneLayout(idx, false),
        colorGrade: signature.colorGrade,
        filmGrain: signature.filmGrain,
        lightLeak: signature.lightLeak,
        letterbox: signature.letterbox,
        flashOnEntry: signature.getFlashOnEntry(idx),
      });
    });

    if (
      adaptationMode === "keep_duration" &&
      photoCount > 0 &&
      photoCount <= 3 &&
      desiredTotal >= 25
    ) {
      scenes.push({
        id: "scene-story-note",
        role: "text",
        mediaIds: [],
        startTimeSec: 0,
        endTimeSec: 3.5,
        durationSec: 3.5,
        animation: "slow-zoom-in",
        animationSpeed: 1.0,
        transition: "fade",
        transitionDurationSec: 0.6,
        textOverlay:
          storyTemplateScene?.text_overlay_hint || "Every moment matters",
        textStyle: {
          fontFamily: "serif",
          color: "#302536",
          position: "center",
          animation: "letter-reveal",
          sizeScale: 1.05,
        },
        backgroundColor: bgPalette,
        crop: { mode: "cover", focalX: 0.5, focalY: 0.5, scale: 1 },
        locked: false,
        layout: "fullscreen",
        colorGrade: signature.colorGrade,
        filmGrain: signature.filmGrain,
        lightLeak: false,
        letterbox: signature.letterbox,
        flashOnEntry: false,
      });
    }
  }

  // 3. Closing Sequence
  scenes.push({
    id: "scene-outro",
    role: "outro",
    mediaIds: photoCount > 0 ? [mediaItems[photoCount - 1].id] : [],
    startTimeSec: 0,
    endTimeSec: outroDuration,
    durationSec: outroDuration,
    animation: "slow-zoom-out",
    animationSpeed: 1.0,
    transition: "fade",
    transitionDurationSec: 0.6,
    textOverlay: outroTemplateScene?.text_overlay_hint || "Made with love",
    textStyle: {
      fontFamily: "serif",
      color: "#FFFFFF",
      position: "center",
      animation: "fade-in",
      sizeScale: 1.1,
    },
    backgroundColor: bgPalette,
    crop: { mode: "cover", focalX: 0.5, focalY: 0.45, scale: 1 },
    locked: false,
    layout: "fullscreen",
    colorGrade: signature.colorGrade,
    filmGrain: signature.filmGrain,
    lightLeak: signature.lightLeak,
    letterbox: signature.letterbox,
    flashOnEntry: false,
  });

  const { scenes: timedScenes, totalDurationSec } =
    recalculateSceneTimings(scenes);

  return {
    projectId: `apne-pal-${Date.now()}`,
    templateId: template.id,
    occasion: activeOccasionId,
    videoTitle: titleText,
    mood: inferMoodFromTemplate(template),
    aspectRatio: chosenRatio,
    resolution: getResolutionForAspectRatio(chosenRatio),
    fps: 30,
    totalDurationSec,
    adaptationMode,
    adaptationNotice,
    globalSpeed: "normal",
    introSpeedMultiplier: 1.0,
    scenes: timedScenes,
    music: music ?? {
      trackId: null,
      trackTitle: "No music selected",
      sourceUrl: null,
      isCustomUpload: false,
      volume: 0.75,
      fadeOutSec: 2.0,
      beatMarkersSec: [],
    },
  };
}
