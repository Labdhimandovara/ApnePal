import type { LocalMediaItem, Template } from "@/types/template";
import type {
  AdaptationMode,
  AspectRatio,
  FilterPreset,
  MoodOption,
  MosaicShape,
  PhotoAnimationType,
  SpeedPreset,
  TimelineMusic,
  TimelineScene,
  TransitionType,
  VideoProjectTimeline,
} from "@/types/timeline";
import {
  buildAdaptiveTimeline,
  getResolutionForAspectRatio,
  recalculateSceneTimings,
  speedPresetToMultiplier,
} from "@/features/timeline/adaptiveEngine";
import { getOccasionPreset } from "@/features/templates/occasions";

export type TimelineOperation =
  | { type: "SET_INTRO_SPEED"; multiplier: number }
  | { type: "SET_GLOBAL_SPEED"; preset: SpeedPreset }
  | { type: "SET_SCENE_DURATION"; sceneId: string; durationSec: number }
  | { type: "SET_VIDEO_DURATION"; targetDurationSec: number }
  | {
      type: "SET_OCCASION";
      occasionId: string;
      preserveManualTitle?: boolean;
      replaceText?: boolean;
    }
  | { type: "SET_STYLE"; template: Template; mediaItems: LocalMediaItem[] }
  | { type: "CHANGE_MOOD"; mood: MoodOption }
  | { type: "UPDATE_TEXT"; sceneId?: string; text: string }
  | { type: "CLEAR_ALL_TEXT" }
  | { type: "SET_TEXT_POSITION"; position: "top" | "center" | "bottom" }
  | { type: "REMOVE_SCENE"; sceneId: string }
  | { type: "REORDER_SCENES"; fromIndex: number; toIndex: number }
  | {
      type: "CHANGE_TRANSITION";
      sceneId: string;
      transition: TransitionType;
    }
  | {
      type: "CHANGE_SCENE_ANIMATION";
      sceneId: string;
      animation: PhotoAnimationType;
      animationSpeed?: number;
    }
  | { type: "CHANGE_MUSIC"; music: Partial<TimelineMusic> }
  | { type: "SET_FILTER"; filterPreset: FilterPreset; intensity?: number }
  | {
      type: "SET_LAYER_FILTER";
      layerId: string;
      filterPreset: FilterPreset;
      intensity?: number;
    }
  | {
      type: "SET_LAYER_TIMING";
      layerId: string;
      startTimeSec: number;
      endTimeSec: number;
    }
  | { type: "SET_LAYER_POSITION"; layerId: string; x: number; y: number }
  | { type: "SET_BEAT_MARKERS"; beatMarkersSec: number[] }
  | { type: "SET_MUSIC_VOLUME"; volume: number }
  | { type: "SET_BACKGROUND_COLOR"; color: string }
  | { type: "SET_TEXT_COLOR"; color: string }
  | { type: "SET_TYPOGRAPHY"; fontFamily: "serif" | "sans" }
  | { type: "SET_MILESTONE"; milestoneNumber: number }
  | { type: "SET_SHAPE"; shape: MosaicShape }
  | { type: "SET_MAIN_PHOTO"; mediaId: string }
  | { type: "REMOVE_PHOTO"; index: number }
  | { type: "LOCK_LAYER"; layerId: string; locked: boolean }
  | { type: "APPLY_BATCH"; ops: TimelineOperation[] }
  | { type: "REPLACE_MEDIA"; sceneId: string; mediaId: string }
  | { type: "LOCK_SCENE"; sceneId: string; locked: boolean }
  | { type: "SET_ASPECT_RATIO"; aspectRatio: AspectRatio }
  | {
      type: "ADAPT_PHOTO_COUNT";
      template: Template;
      mediaItems: LocalMediaItem[];
      mode: AdaptationMode;
    }
  | { type: "SET_SMART_CROP"; enabled: boolean }
  | {
      type: "ADJUST_PHOTO_FIT";
      mediaId?: string;
      deltaX?: number;
      deltaY?: number;
      deltaScale?: number;
      mode?: "cover" | "contain" | "auto";
    }
  | {
      type: "SET_COLOR_ENHANCEMENT";
      mode: "original" | "natural" | "warmer" | "preserve_monochrome";
    }
  | { type: "SYNC_TO_MUSIC"; enabled: boolean }
  | { type: "TRIM_VIDEO_CLIP"; trimStartSec: number }
  | { type: "MUTE_CLIP_AUDIO"; muted: boolean }
  | { type: "UNDO" }
  | { type: "REDO" };

export interface TimelineHistoryState {
  past: VideoProjectTimeline[];
  present: VideoProjectTimeline;
  future: VideoProjectTimeline[];
}

const MAX_HISTORY = 30;

export function applyTimelineOperation(
  timeline: VideoProjectTimeline,
  op: TimelineOperation
): VideoProjectTimeline {
  switch (op.type) {
    case "SET_INTRO_SPEED": {
      const clamped = Math.min(2.0, Math.max(0.5, Number(op.multiplier)));
      const scenes = timeline.scenes.map((scene) =>
        scene.role === "intro"
          ? {
              ...scene,
              animationSpeed: clamped,
            }
          : scene
      );
      return {
        ...timeline,
        introSpeedMultiplier: clamped,
        scenes,
      };
    }

    case "SET_GLOBAL_SPEED": {
      const mult = speedPresetToMultiplier(op.preset);
      const scenes = timeline.scenes.map((scene) => {
        if (scene.locked) return scene;
        if (scene.role === "intro") {
          return { ...scene, animationSpeed: timeline.introSpeedMultiplier };
        }
        return {
          ...scene,
          animationSpeed: mult,
        };
      });
      return {
        ...timeline,
        globalSpeed: op.preset,
        scenes,
      };
    }

    case "SET_SCENE_DURATION": {
      const duration = Math.min(12.0, Math.max(0.8, Number(op.durationSec)));
      const updated = timeline.scenes.map((scene) =>
        scene.id === op.sceneId ? { ...scene, durationSec: duration } : scene
      );
      const { scenes, totalDurationSec } = recalculateSceneTimings(updated);
      return { ...timeline, scenes, totalDurationSec };
    }

    case "SET_VIDEO_DURATION": {
      const target = Math.min(30, Math.max(5, Number(op.targetDurationSec)));
      if (timeline.compositionLayers && timeline.compositionLayers.length > 0) {
        const oldDur = Math.max(1, timeline.totalDurationSec);
        const ratio = target / oldDur;
        const scaledLayers = timeline.compositionLayers.map((layer) => ({
          ...layer,
          startTimeSec: Number((layer.startTimeSec * ratio).toFixed(2)),
          endTimeSec: Number((layer.endTimeSec * ratio).toFixed(2)),
          keyframes: layer.keyframes.map((kf) => ({
            ...kf,
            timeOffsetSec: Number((kf.timeOffsetSec * ratio).toFixed(2)),
          })),
        }));
        const scaledScenes = timeline.scenes.map((s) => ({
          ...s,
          durationSec: Math.max(0.8, Number((s.durationSec * ratio).toFixed(2))),
        }));
        const { scenes, totalDurationSec } = recalculateSceneTimings(scaledScenes);
        return {
          ...timeline,
          compositionLayers: scaledLayers,
          scenes,
          totalDurationSec: Number(target.toFixed(2)),
          adaptationNotice: null,
        };
      }
      const lockedTotal = timeline.scenes
        .filter((s) => s.locked)
        .reduce((sum, s) => sum + s.durationSec, 0);
      const unlockedScenes = timeline.scenes.filter((s) => !s.locked);

      if (unlockedScenes.length === 0) {
        return {
          ...timeline,
          adaptationNotice:
            "All scenes are currently locked, so total duration could not be changed.",
        };
      }

      const remaining = Math.max(
        unlockedScenes.length * 0.9,
        target - lockedTotal
      );
      const currentUnlockedSum = unlockedScenes.reduce(
        (sum, s) => sum + s.durationSec,
        0
      );
      const factor = remaining / Math.max(0.1, currentUnlockedSum);

      const updated = timeline.scenes.map((scene) =>
        scene.locked
          ? scene
          : {
              ...scene,
              durationSec: Math.max(0.9, scene.durationSec * factor),
            }
      );
      const { scenes, totalDurationSec } = recalculateSceneTimings(updated);

      const notice =
        lockedTotal >= target
          ? `Locked scenes already take ${lockedTotal.toFixed(1)}s, so unlocked scenes were kept at minimum comfortable speed.`
          : null;

      return {
        ...timeline,
        scenes,
        totalDurationSec,
        adaptationNotice: notice,
      };
    }

    case "SET_OCCASION": {
      const nextPreset = getOccasionPreset(op.occasionId);
      const shouldUpdateTitle = op.replaceText || !op.preserveManualTitle;
      const nextTitle = shouldUpdateTitle
        ? nextPreset.suggestedTitle
        : timeline.videoTitle;
      const compositionLayers = timeline.compositionLayers?.map((layer) => {
        if (layer.id === "text-main-title" && shouldUpdateTitle) {
          return { ...layer, text: nextPreset.suggestedTitle };
        }
        if (layer.id === "closing-text" && shouldUpdateTitle) {
          return { ...layer, text: nextPreset.closingMessage };
        }
        return layer;
      });
      const scenes = timeline.scenes.map((s) =>
        s.role === "intro" && shouldUpdateTitle
          ? { ...s, textOverlay: nextPreset.suggestedTitle }
          : s
      );
      return {
        ...timeline,
        occasion: op.occasionId,
        videoTitle: nextTitle,
        scenes,
        compositionLayers,
      };
    }

    case "SET_STYLE": {
      return buildAdaptiveTimeline({
        template: op.template,
        mediaItems: op.mediaItems,
        occasionId: timeline.occasion,
        adaptationMode: timeline.adaptationMode,
        aspectRatio: timeline.aspectRatio,
        videoTitle: timeline.videoTitle,
        filterPreset: timeline.filterPreset,
        filterIntensity: timeline.filterIntensity,
        music: timeline.music,
      });
    }

    case "SET_LAYER_FILTER": {
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.id === op.layerId
          ? {
              ...layer,
              filterPreset: op.filterPreset,
              filterIntensity: op.intensity ?? layer.filterIntensity ?? 1.0,
              filterTransitionTo: undefined,
            }
          : layer
      );
      return { ...timeline, compositionLayers };
    }

    case "SET_LAYER_TIMING": {
      const s = Math.max(0, Number(op.startTimeSec));
      const e = Math.max(s + 0.2, Math.min(30, Number(op.endTimeSec)));
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.id === op.layerId
          ? { ...layer, startTimeSec: s, endTimeSec: e }
          : layer
      );
      return { ...timeline, compositionLayers };
    }

    case "SET_LAYER_POSITION": {
      const x = Math.max(0, Math.min(1, op.x));
      const y = Math.max(0, Math.min(1, op.y));
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.id === op.layerId
          ? {
              ...layer,
              keyframes: layer.keyframes.map((kf) => ({ ...kf, x, y })),
            }
          : layer
      );
      return { ...timeline, compositionLayers };
    }

    case "SET_BEAT_MARKERS": {
      return {
        ...timeline,
        music: {
          ...timeline.music,
          beatMarkersSec: op.beatMarkersSec,
        },
      };
    }

    case "CHANGE_MOOD": {
      const moodAnim: Record<MoodOption, PhotoAnimationType> = {
        emotional: "slow-zoom-in",
        cinematic: "ken-burns",
        energetic: "pop-in",
        elegant: "pan-right",
        nostalgic: "slow-zoom-out",
        fun: "slide-in",
      };
      const moodTransition: Record<MoodOption, TransitionType> = {
        emotional: "cross-dissolve",
        cinematic: "fade",
        energetic: "hard-cut",
        elegant: "cross-dissolve",
        nostalgic: "film-cut",
        fun: "slide",
      };
      const scenes = timeline.scenes.map((scene) =>
        scene.locked || scene.role === "intro" || scene.role === "outro"
          ? scene
          : {
              ...scene,
              animation: moodAnim[op.mood],
              transition: moodTransition[op.mood],
            }
      );
      return { ...timeline, mood: op.mood, scenes };
    }

    case "UPDATE_TEXT": {
      const PRIMARY_TITLE_LAYER_IDS = new Set([
        "text-main-title",
        "ns-hero-hud",
        "ns-player-hud",
        "yg-main-title",
        "cr-rewind-title",
        "sign-explore-title",
        "slices-title",
        "lyric-line-1",
        "bwc-title",
        "l365-num",
        "orbit-title",
        "se-title-main",
        "tunnel-custom-title",
        "rc27-title",
        "cor27-title",
        "dc-header",
        "pf-header",
        "sd-title",
        "vt-opening",
      ]);
      const targetId = op.sceneId ?? timeline.scenes[0]?.id;
      const scenes = timeline.scenes.map((scene) =>
        scene.id === targetId ? { ...scene, textOverlay: op.text } : scene
      );
      const isIntro = targetId === timeline.scenes[0]?.id;
      const trimmed = op.text.trim();
      const tunnelDefaults: Record<string, string> = {
        "tunnel-sub-1": "THANKYOU",
        "tunnel-sub-2": "WELCOME",
        "tunnel-yr-prefix": "202",
        "tunnel-yr-5": "6",
        "tunnel-yr-6": "7",
      };
      const compositionLayers = timeline.compositionLayers?.map((layer) => {
        if (!isIntro) return layer;
        if (layer.id in tunnelDefaults) {
          return { ...layer, text: trimmed ? "" : tunnelDefaults[layer.id] };
        }
        if (PRIMARY_TITLE_LAYER_IDS.has(layer.id)) {
          return { ...layer, text: op.text };
        }
        return layer;
      });
      return {
        ...timeline,
        videoTitle: isIntro ? op.text : timeline.videoTitle,
        scenes,
        compositionLayers,
      };
    }

    case "CLEAR_ALL_TEXT": {
      const scenes = timeline.scenes.map((scene) => ({
        ...scene,
        textOverlay: "",
      }));
      const textLayerKinds = new Set([
        "text",
        "streaming-profile-hud",
        "streaming-hero-hud",
        "streaming-player-hud",
        "date-calendar-hud",
        "cassette",
        "envelope",
        "viewfinder",
        "newspaper",
        "journal-page",
      ]);
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        textLayerKinds.has(layer.kind)
          ? { ...layer, text: "", secondaryText: "" }
          : layer
      );
      return {
        ...timeline,
        videoTitle: "",
        scenes,
        compositionLayers,
      };
    }

    case "SET_TEXT_POSITION": {
      const targetY =
        op.position === "top" ? 0.16 : op.position === "bottom" ? 0.84 : 0.5;
      const primaryIds = new Set([
        "text-main-title",
        "yg-main-title",
        "cr-rewind-title",
        "sign-explore-title",
        "slices-title",
        "lyric-line-1",
        "bwc-title",
        "l365-num",
        "orbit-title",
        "se-title-main",
        "tunnel-custom-title",
        "rc27-title",
        "cor27-title",
        "dc-header",
        "pf-header",
        "sd-title",
        "vt-opening",
      ]);
      const compositionLayers = timeline.compositionLayers?.map((layer) => {
        if (!primaryIds.has(layer.id)) return layer;
        return {
          ...layer,
          textStyle: layer.textStyle
            ? { ...layer.textStyle, position: op.position }
            : undefined,
          keyframes: layer.keyframes.map((kf) => ({ ...kf, y: targetY })),
        };
      });
      return { ...timeline, compositionLayers };
    }

    case "SET_FILTER": {
      const intensity =
        op.intensity !== undefined
          ? Math.max(0, Math.min(1, op.intensity))
          : timeline.filterIntensity ?? 1.0;
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.kind === "media"
          ? {
              ...layer,
              filterPreset: op.filterPreset,
              filterIntensity: intensity,
              filterTransitionTo: undefined,
            }
          : layer
      );
      return {
        ...timeline,
        filterPreset: op.filterPreset,
        filterIntensity: intensity,
        compositionLayers,
      };
    }

    case "REMOVE_SCENE": {
      if (timeline.scenes.length <= 1) return timeline;
      const filtered = timeline.scenes.filter((s) => s.id !== op.sceneId);
      const { scenes, totalDurationSec } = recalculateSceneTimings(filtered);
      return { ...timeline, scenes, totalDurationSec };
    }

    case "REORDER_SCENES": {
      const { fromIndex, toIndex } = op;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= timeline.scenes.length ||
        toIndex >= timeline.scenes.length ||
        fromIndex === toIndex
      ) {
        return timeline;
      }
      const copy = [...timeline.scenes];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      const { scenes, totalDurationSec } = recalculateSceneTimings(copy);
      return { ...timeline, scenes, totalDurationSec };
    }

    case "CHANGE_TRANSITION": {
      const scenes = timeline.scenes.map((scene) =>
        scene.id === op.sceneId
          ? { ...scene, transition: op.transition }
          : scene
      );
      return { ...timeline, scenes };
    }

    case "CHANGE_SCENE_ANIMATION": {
      const scenes = timeline.scenes.map((scene) =>
        scene.id === op.sceneId
          ? {
              ...scene,
              animation: op.animation,
              animationSpeed: op.animationSpeed ?? scene.animationSpeed,
            }
          : scene
      );
      return { ...timeline, scenes };
    }

    case "CHANGE_MUSIC": {
      return {
        ...timeline,
        music: {
          ...timeline.music,
          ...op.music,
        },
      };
    }

    case "SET_MUSIC_VOLUME": {
      const vol = Math.max(0, Math.min(1, Number(op.volume)));
      return {
        ...timeline,
        music: { ...timeline.music, volume: vol },
      };
    }

    case "SET_BACKGROUND_COLOR": {
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.kind === "background"
          ? { ...layer, backgroundColor: op.color }
          : layer
      );
      const scenes = timeline.scenes.map((s) => ({
        ...s,
        backgroundColor: op.color,
      }));
      return { ...timeline, scenes, compositionLayers };
    }

    case "SET_TEXT_COLOR": {
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.kind === "text" && layer.textStyle
          ? { ...layer, textStyle: { ...layer.textStyle, color: op.color } }
          : layer
      );
      const scenes = timeline.scenes.map((s) => ({
        ...s,
        textStyle: { ...s.textStyle, color: op.color },
      }));
      return { ...timeline, scenes, compositionLayers };
    }

    case "SET_TYPOGRAPHY": {
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.kind === "text" && layer.textStyle
          ? { ...layer, textStyle: { ...layer.textStyle, fontFamily: op.fontFamily } }
          : layer
      );
      return { ...timeline, compositionLayers };
    }

    case "SET_MILESTONE": {
      const num = Math.max(1, Math.min(120, Math.round(op.milestoneNumber)));
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.id === "text-main-title" && /^\d+$/.test(layer.text ?? "")
          ? { ...layer, text: String(num) }
          : layer
      );
      return { ...timeline, milestoneNumber: num, compositionLayers };
    }

    case "SET_SHAPE": {
      return { ...timeline, mosaicShape: op.shape };
    }

    case "SET_MAIN_PHOTO": {
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.id === "mosaic-center"
          ? { ...layer, mediaId: op.mediaId }
          : layer
      );
      return { ...timeline, compositionLayers };
    }

    case "REMOVE_PHOTO": {
      const photoScenes = timeline.scenes.filter((s) => s.role === "photo");
      const target = photoScenes[op.index];
      if (!target || timeline.scenes.length <= 1) return timeline;
      const filteredScenes = timeline.scenes.filter((s) => s.id !== target.id);
      const { scenes, totalDurationSec } = recalculateSceneTimings(filteredScenes);
      const targetMediaId = target.mediaIds[0];
      const compositionLayers = targetMediaId
        ? timeline.compositionLayers?.filter((l) => l.mediaId !== targetMediaId)
        : timeline.compositionLayers;
      return { ...timeline, scenes, totalDurationSec, compositionLayers };
    }

    case "LOCK_LAYER": {
      const scenes = timeline.scenes.map((s) =>
        s.id === op.layerId ? { ...s, locked: op.locked } : s
      );
      return { ...timeline, scenes };
    }

    case "APPLY_BATCH": {
      let current = timeline;
      for (const subOp of op.ops) {
        current = applyTimelineOperation(current, subOp);
      }
      return current;
    }

    case "REPLACE_MEDIA": {
      const scenes = timeline.scenes.map((scene) =>
        scene.id === op.sceneId
          ? { ...scene, mediaIds: [op.mediaId] }
          : scene
      );
      return { ...timeline, scenes };
    }

    case "LOCK_SCENE": {
      const scenes = timeline.scenes.map((scene) =>
        scene.id === op.sceneId ? { ...scene, locked: op.locked } : scene
      );
      return { ...timeline, scenes };
    }

    case "SET_ASPECT_RATIO": {
      return {
        ...timeline,
        aspectRatio: op.aspectRatio,
        resolution: getResolutionForAspectRatio(op.aspectRatio),
      };
    }

    case "ADAPT_PHOTO_COUNT": {
      return buildAdaptiveTimeline({
        template: op.template,
        mediaItems: op.mediaItems,
        adaptationMode: op.mode,
        targetDurationSec: timeline.totalDurationSec,
        aspectRatio: timeline.aspectRatio,
        videoTitle: timeline.videoTitle,
        music: timeline.music,
      });
    }

    case "SET_SMART_CROP": {
      const scenes = timeline.scenes.map((scene) =>
        scene.locked
          ? scene
          : {
              ...scene,
              containBlur: op.enabled ? scene.containBlur : false,
              crop: {
                ...scene.crop,
                focalX: op.enabled ? scene.focalX ?? scene.crop.focalX : 0.5,
                focalY: op.enabled ? scene.focalY ?? scene.crop.focalY : 0.38,
              },
            }
      );
      const compositionLayers = timeline.compositionLayers?.map((layer) =>
        layer.kind !== "media"
          ? layer
          : {
              ...layer,
              crop: {
                mode: op.enabled ? layer.crop?.mode ?? "cover" : "cover",
                focalX: op.enabled ? layer.crop?.focalX ?? 0.5 : 0.5,
                focalY: op.enabled ? layer.crop?.focalY ?? 0.38 : 0.38,
                scale: layer.crop?.scale ?? 1,
              },
            }
      );
      return { ...timeline, scenes, compositionLayers };
    }

    case "ADJUST_PHOTO_FIT": {
      const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
      const targetId = op.mediaId;
      const scenes = timeline.scenes.map((scene) => {
        if (scene.locked) return scene;
        if (targetId && !scene.mediaIds.includes(targetId)) return scene;
        if (op.mode === "auto") {
          return {
            ...scene,
            containBlur: false,
            focalX: 0.5,
            focalY: 0.38,
            crop: { mode: "cover" as const, focalX: 0.5, focalY: 0.38, scale: 1 },
          };
        }
        const nextMode =
          op.mode === "contain"
            ? ("contain" as const)
            : op.mode === "cover"
              ? ("cover" as const)
              : scene.crop.mode;
        const nextFx = Number(clamp01((scene.crop.focalX ?? 0.5) + (op.deltaX ?? 0)).toFixed(3));
        const nextFy = Number(clamp01((scene.crop.focalY ?? 0.38) + (op.deltaY ?? 0)).toFixed(3));
        const nextScale = Number(
          Math.max(0.8, Math.min(1.8, (scene.crop.scale ?? 1) + (op.deltaScale ?? 0))).toFixed(2)
        );
        return {
          ...scene,
          containBlur: nextMode === "contain",
          focalX: nextFx,
          focalY: nextFy,
          crop: { mode: nextMode, focalX: nextFx, focalY: nextFy, scale: nextScale },
        };
      });

      const compositionLayers = timeline.compositionLayers?.map((layer) => {
        if (layer.kind !== "media" || !layer.mediaId) return layer;
        if (targetId && layer.mediaId !== targetId) return layer;
        if (op.mode === "auto") {
          return {
            ...layer,
            crop: { mode: "cover" as const, focalX: 0.5, focalY: 0.38, scale: 1 },
          };
        }
        const curr = layer.crop ?? { mode: "cover" as const, focalX: 0.5, focalY: 0.38, scale: 1 };
        const nextMode =
          op.mode === "contain"
            ? ("contain" as const)
            : op.mode === "cover"
              ? ("cover" as const)
              : curr.mode;
        const nextFx = Number(clamp01(curr.focalX + (op.deltaX ?? 0)).toFixed(3));
        const nextFy = Number(clamp01(curr.focalY + (op.deltaY ?? 0)).toFixed(3));
        const nextScale = Number(
          Math.max(0.8, Math.min(1.8, curr.scale + (op.deltaScale ?? 0))).toFixed(2)
        );
        return {
          ...layer,
          crop: { mode: nextMode, focalX: nextFx, focalY: nextFy, scale: nextScale },
        };
      });

      return { ...timeline, scenes, compositionLayers };
    }

    case "SET_COLOR_ENHANCEMENT": {
      const scenes = timeline.scenes.map((scene) => {
        if (scene.locked) return scene;
        if (op.mode === "original") {
          return { ...scene, colorAdjustment: undefined };
        }
        if (op.mode === "warmer") {
          return {
            ...scene,
            colorAdjustment: {
              brightness: 1.03,
              contrast: 1.05,
              saturation: 1.06,
              warmth: 0.14,
            },
          };
        }
        if (op.mode === "preserve_monochrome") {
          return {
            ...scene,
            colorAdjustment: {
              brightness: 1.02,
              contrast: 1.08,
              saturation: 0,
              warmth: 0,
            },
          };
        }
        return {
          ...scene,
          colorAdjustment: {
            brightness: 1.04,
            contrast: 1.06,
            saturation: 1.03,
            warmth: 0.02,
          },
        };
      });
      return { ...timeline, scenes };
    }

    case "SYNC_TO_MUSIC": {
      const beats = timeline.music.beatMarkersSec;
      if (!op.enabled || beats.length === 0) return timeline;
      const scenes = timeline.scenes.map((scene) => {
        if (scene.locked || scene.role !== "photo") return scene;
        const nearBeat = beats.find(
          (b) => Math.abs(b - scene.startTimeSec) <= 0.25
        );
        return typeof nearBeat === "number"
          ? { ...scene, startTimeSec: nearBeat }
          : scene;
      });
      return { ...timeline, scenes };
    }

    case "TRIM_VIDEO_CLIP": {
      const scenes = timeline.scenes.map((scene) =>
        scene.locked
          ? scene
          : {
              ...scene,
              trimStartSec: Math.max(0, (scene.trimStartSec ?? 0) + op.trimStartSec),
            }
      );
      return { ...timeline, scenes };
    }

    case "MUTE_CLIP_AUDIO": {
      const scenes = timeline.scenes.map((scene) =>
        scene.locked
          ? scene
          : { ...scene, muteOriginalAudio: op.muted, clipVolume: op.muted ? 0 : 1 }
      );
      return { ...timeline, scenes };
    }

    default:
      return timeline;
  }
}

export function reduceTimelineHistory(
  state: TimelineHistoryState,
  op: TimelineOperation
): TimelineHistoryState {
  if (op.type === "UNDO") {
    if (state.past.length === 0) return state;
    const previous = state.past[state.past.length - 1];
    return {
      past: state.past.slice(0, -1),
      present: previous,
      future: [state.present, ...state.future].slice(0, MAX_HISTORY),
    };
  }

  if (op.type === "REDO") {
    if (state.future.length === 0) return state;
    const next = state.future[0];
    return {
      past: [...state.past, state.present].slice(-MAX_HISTORY),
      present: next,
      future: state.future.slice(1),
    };
  }

  const nextPresent = applyTimelineOperation(state.present, op);
  if (nextPresent === state.present) return state;

  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: nextPresent,
    future: [],
  };
}
