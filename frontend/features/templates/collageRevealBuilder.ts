import type { LocalMediaItem } from "@/types/template";
import type {
  CompositionLayer,
  FilterPreset,
  TimelineScene,
} from "@/types/timeline";

export interface CollageRevealParams {
  mediaItems: LocalMediaItem[];
  titleText: string;
  totalDurationSec?: number;
  filterPreset?: FilterPreset;
  filterIntensity?: number;
  introSpeedMultiplier?: number;
  globalSpeedMultiplier?: number;
}

export function buildBirthdayCollageRevealComposition(
  params: CollageRevealParams
): {
  compositionLayers: CompositionLayer[];
  scenes: TimelineScene[];
  totalDurationSec: number;
  flashTimesSec: number[];
} {
  const {
    mediaItems,
    titleText,
    totalDurationSec = 10,
    filterPreset = "retro-flash",
    filterIntensity = 1.0,
    introSpeedMultiplier = 1.0,
    globalSpeedMultiplier = 1.0,
  } = params;

  const dur = Math.min(30, Math.max(5, totalDurationSec));
  const scaleT = (t: number) => Number(((t / 10) * dur).toFixed(2));
  const introEnd = Number(
    Math.max(0.5, scaleT(1.0) / Math.max(0.5, introSpeedMultiplier)).toFixed(2)
  );

  const count = mediaItems.length;
  const pickMedia = (slotIdx: number): string | undefined => {
    if (count === 0) return undefined;
    return mediaItems[slotIdx % count].id;
  };

  const layers: CompositionLayer[] = [];

  // 1. Dark cinematic background across full 10s
  layers.push({
    id: "bg-dark-cinema",
    kind: "background",
    zIndex: 0,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    backgroundColor: "#16111B",
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "linear",
      },
    ],
  });

  // 2. Persistent Typography Layer (stays ABOVE all photos: zIndex 60)
  layers.push({
    id: "text-main-title",
    kind: "text",
    zIndex: 60,
    startTimeSec: 0,
    endTimeSec: scaleT(8.9),
    widthNorm: 0.86,
    heightNorm: 0.2,
    text: titleText || "Happy Birthday!",
    textStyle: {
      fontFamily: "serif",
      color: "#FAF6EF",
      position: "center",
      animation: "letter-reveal",
      sizeScale: 1.15,
    },
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.52,
        scale: 0.86,
        rotationDeg: 0,
        opacity: 0,
        clipProgress: 1,
        easing: "linear",
      },
      {
        timeOffsetSec: Math.min(0.45, introEnd * 0.5),
        x: 0.5,
        y: 0.5,
        scale: 1.04,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
      {
        timeOffsetSec: introEnd,
        x: 0.5,
        y: 0.11,
        scale: 0.7,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "ease-in-out-sine",
      },
      {
        timeOffsetSec: scaleT(8.6),
        x: 0.5,
        y: 0.11,
        scale: 0.7,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "linear",
      },
      {
        timeOffsetSec: scaleT(8.9),
        x: 0.5,
        y: 0.09,
        scale: 0.68,
        rotationDeg: 0,
        opacity: 0,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
    ],
  });

  // 3. Progressive Collage Reveal (1.0s - 5.2s): 4 photos enter & stay visible simultaneously!
  const collageSpecs = [
    {
      slot: 0,
      start: introEnd,
      end: scaleT(5.2),
      z: 10,
      w: 0.52,
      h: 0.34,
      fromX: 0.22,
      fromY: 0.34,
      toX: 0.31,
      toY: 0.34,
      rot: -3.5,
      frame: "polaroid" as const,
      mask: "rounded" as const,
      startFilter: "monochrome" as FilterPreset,
      beatShiftAt: scaleT(1.55),
    },
    {
      slot: 1,
      start: scaleT(2.0),
      end: scaleT(5.2),
      z: 14,
      w: 0.5,
      h: 0.32,
      fromX: 1.15,
      fromY: 0.48,
      toX: 0.7,
      toY: 0.47,
      rot: 4.0,
      frame: "polaroid" as const,
      mask: "rounded" as const,
      startFilter: filterPreset,
      beatShiftAt: undefined,
    },
    {
      slot: 2,
      start: scaleT(3.0),
      end: scaleT(5.2),
      z: 18,
      w: 0.5,
      h: 0.32,
      fromX: 0.32,
      fromY: 0.72,
      toX: 0.32,
      toY: 0.69,
      rot: -2.0,
      frame: "editorial-border" as const,
      mask: "wipe-up" as const,
      startFilter: filterPreset,
      beatShiftAt: undefined,
    },
    {
      slot: 3,
      start: scaleT(3.8),
      end: scaleT(5.2),
      z: 22,
      w: 0.46,
      h: 0.28,
      fromX: 0.69,
      fromY: 0.85,
      toX: 0.69,
      toY: 0.77,
      rot: 2.5,
      frame: "editorial-border" as const,
      mask: "rounded" as const,
      startFilter: filterPreset,
      beatShiftAt: undefined,
    },
  ];

  collageSpecs.forEach((spec, idx) => {
    const mediaId = pickMedia(spec.slot);
    if (!mediaId) return;
    const enterDur = Math.max(0.25, 0.42 / globalSpeedMultiplier);
    layers.push({
      id: `collage-enter-${idx + 1}`,
      kind: "media",
      zIndex: spec.z,
      startTimeSec: spec.start,
      endTimeSec: spec.end,
      widthNorm: spec.w,
      heightNorm: spec.h,
      mediaId,
      frameStyle: spec.frame,
      mask: spec.mask,
      filterPreset: spec.startFilter,
      filterIntensity,
      filterTransitionTo:
        spec.beatShiftAt !== undefined
          ? { preset: filterPreset, atTimeSec: spec.beatShiftAt }
          : undefined,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: spec.fromX,
          y: spec.fromY,
          scale: 0.78,
          rotationDeg: spec.rot * 1.5,
          opacity: 0,
          clipProgress: spec.mask === "wipe-up" ? 0.15 : 1,
          easing: "linear",
        },
        {
          timeOffsetSec: enterDur,
          x: spec.toX,
          y: spec.toY,
          scale: 1,
          rotationDeg: spec.rot,
          opacity: 1,
          clipProgress: 1,
          easing: "spring-pop",
        },
        {
          timeOffsetSec: Math.max(enterDur + 0.1, spec.end - spec.start),
          x: spec.toX,
          y: spec.toY - 0.015,
          scale: 1.03,
          rotationDeg: spec.rot,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-in-out-sine",
        },
      ],
    });
  });

  // 4. Collage Rearrangement (5.0s - 7.0s): Two simultaneous side/stacked panels
  const rearrangePairs = [
    { start: scaleT(5.0), end: scaleT(6.05), slotA: 4, slotB: 5 },
    { start: scaleT(6.05), end: scaleT(7.05), slotA: 2, slotB: 0 },
  ];

  rearrangePairs.forEach((pair, pIdx) => {
    const idA = pickMedia(pair.slotA);
    const idB = pickMedia(pair.slotB);
    if (idA) {
      layers.push({
        id: `rearrange-top-${pIdx}`,
        kind: "media",
        zIndex: 26,
        startTimeSec: pair.start,
        endTimeSec: pair.end,
        widthNorm: 0.84,
        heightNorm: 0.34,
        mediaId: idA,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset,
        filterIntensity,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 0.35,
            y: 0.36,
            scale: 0.94,
            rotationDeg: -1.5,
            opacity: 0,
            clipProgress: 1,
            easing: "linear",
          },
          {
            timeOffsetSec: 0.22,
            x: 0.5,
            y: 0.36,
            scale: 1.0,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
          {
            timeOffsetSec: Math.max(0.3, pair.end - pair.start),
            x: 0.5,
            y: 0.36,
            scale: 1.04,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
      });
    }
    if (idB) {
      layers.push({
        id: `rearrange-bot-${pIdx}`,
        kind: "media",
        zIndex: 28,
        startTimeSec: pair.start + 0.12,
        endTimeSec: pair.end,
        widthNorm: 0.84,
        heightNorm: 0.34,
        mediaId: idB,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset,
        filterIntensity,
        keyframes: [
          {
            timeOffsetSec: 0,
            x: 0.65,
            y: 0.74,
            scale: 0.94,
            rotationDeg: 1.5,
            opacity: 0,
            clipProgress: 1,
            easing: "linear",
          },
          {
            timeOffsetSec: 0.22,
            x: 0.5,
            y: 0.74,
            scale: 1.0,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "ease-out-cubic",
          },
          {
            timeOffsetSec: Math.max(0.3, pair.end - pair.start - 0.12),
            x: 0.5,
            y: 0.74,
            scale: 1.04,
            rotationDeg: 0,
            opacity: 1,
            clipProgress: 1,
            easing: "linear",
          },
        ],
      });
    }
  });

  // 5. Fast Montage (7.0s - 9.0s): Beat-synced punch cuts covering any extra user photos
  const montageCount = Math.max(3, Math.min(6, count));
  const montageStart = scaleT(7.0);
  const montageSpan = scaleT(9.0) - montageStart;
  const beatDur = montageSpan / montageCount;
  const flashTimesSec: number[] = [scaleT(5.0), scaleT(6.05), scaleT(7.0)];

  for (let i = 0; i < montageCount; i++) {
    const slot = (6 + i) % Math.max(1, count);
    const mId = pickMedia(slot);
    if (!mId) continue;
    const s = montageStart + i * beatDur;
    const e = s + beatDur;
    if (i > 0) flashTimesSec.push(Number(s.toFixed(2)));

    layers.push({
      id: `montage-cut-${i}`,
      kind: "media",
      zIndex: 35 + i,
      startTimeSec: s,
      endTimeSec: e,
      widthNorm: 0.92,
      heightNorm: 0.66,
      mediaId: mId,
      frameStyle: "editorial-border",
      mask: "rounded",
      filterPreset: i % 2 === 0 ? filterPreset : "golden-glow",
      filterIntensity,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.53,
          scale: 1.1,
          rotationDeg: i % 2 === 0 ? -1.5 : 1.5,
          opacity: 1,
          clipProgress: 1,
          easing: "linear",
        },
        {
          timeOffsetSec: beatDur,
          x: 0.5,
          y: 0.53,
          scale: 1.0,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }

  // 6. Personalized Closing Message (9.0s - 10.0s)
  const outroMediaId = pickMedia(Math.max(0, count - 1));
  if (outroMediaId) {
    layers.push({
      id: "closing-portrait",
      kind: "media",
      zIndex: 45,
      startTimeSec: scaleT(9.0),
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      mediaId: outroMediaId,
      frameStyle: "none",
      mask: "none",
      filterPreset: "cinematic",
      filterIntensity,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1.08,
          rotationDeg: 0,
          opacity: 0.85,
          clipProgress: 1,
          easing: "linear",
        },
        {
          timeOffsetSec: dur - scaleT(9.0),
          x: 0.5,
          y: 0.5,
          scale: 1.0,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "ease-out-cubic",
        },
      ],
    });
  }

  layers.push({
    id: "closing-text",
    kind: "text",
    zIndex: 65,
    startTimeSec: scaleT(8.95),
    endTimeSec: dur,
    widthNorm: 0.84,
    heightNorm: 0.25,
    text: "Made with love",
    textStyle: {
      fontFamily: "serif",
      color: "#FAF6EF",
      position: "center",
      animation: "fade-in",
      sizeScale: 1.15,
    },
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.54,
        scale: 0.92,
        rotationDeg: 0,
        opacity: 0,
        clipProgress: 1,
        easing: "linear",
      },
      {
        timeOffsetSec: 0.35,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
    ],
  });

  // 7. Camera Flashes on Beats + Film Grain Overlay
  flashTimesSec.forEach((ft, idx) => {
    layers.push({
      id: `beat-flash-${idx}`,
      kind: "flash",
      zIndex: 75,
      startTimeSec: ft,
      endTimeSec: Math.min(dur, ft + 0.16),
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [
        {
          timeOffsetSec: 0,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          clipProgress: 1,
          easing: "linear",
        },
      ],
    });
  });

  layers.push({
    id: "grain-overlay",
    kind: "grain",
    zIndex: 80,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "linear",
      },
    ],
  });

  // Companion scenes array for Quick Edit scene-strip compatibility
  const scenes: TimelineScene[] = [
    {
      id: "scene-intro",
      role: "intro",
      mediaIds: [],
      startTimeSec: 0,
      endTimeSec: introEnd,
      durationSec: introEnd,
      animation: "pop-in",
      animationSpeed: introSpeedMultiplier,
      transition: "fade",
      transitionDurationSec: 0.25,
      textOverlay: titleText || "Happy Birthday!",
      textStyle: {
        fontFamily: "serif",
        color: "#FAF6EF",
        position: "center",
        animation: "letter-reveal",
        sizeScale: 1.15,
      },
      backgroundColor: "#16111B",
      crop: { mode: "cover", focalX: 0.5, focalY: 0.5, scale: 1 },
      locked: false,
    },
    ...mediaItems.map((m, idx) => ({
      id: `scene-photo-${idx + 1}`,
      role: "photo" as const,
      mediaIds: [m.id],
      startTimeSec: introEnd,
      endTimeSec: dur,
      durationSec: Number(((dur - introEnd) / Math.max(1, count)).toFixed(2)),
      animation: "pop-in" as const,
      animationSpeed: globalSpeedMultiplier,
      transition: "hard-cut" as const,
      transitionDurationSec: 0.2,
      textOverlay: "",
      textStyle: {
        fontFamily: "serif" as const,
        color: "#FAF6EF",
        position: "bottom" as const,
        animation: "fade-in" as const,
        sizeScale: 1,
      },
      backgroundColor: "#16111B",
      crop: { mode: "cover" as const, focalX: 0.5, focalY: 0.45, scale: 1 },
      locked: false,
    })),
  ];

  return {
    compositionLayers: layers,
    scenes,
    totalDurationSec: dur,
    flashTimesSec,
  };
}
