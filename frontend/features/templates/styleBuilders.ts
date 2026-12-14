import type { LocalMediaItem } from "@/types/template";
import type {
  CompositionLayer,
  FilterPreset,
  TimelineScene,
} from "@/types/timeline";
import { buildBirthdayCollageRevealComposition } from "@/features/templates/collageRevealBuilder";

export interface StyleBuildParams {
  styleId: string;
  mediaItems: LocalMediaItem[];
  titleText: string;
  closingText: string;
  totalDurationSec: number;
  filterPreset?: FilterPreset;
  filterIntensity?: number;
  introSpeedMultiplier?: number;
  globalSpeedMultiplier?: number;
  reducedFlash?: boolean;
}

export interface StyleBuildResult {
  compositionLayers: CompositionLayer[];
  scenes: TimelineScene[];
  totalDurationSec: number;
  defaultFilter: FilterPreset;
  flashTimesSec: number[];
}

function makeBgLayer(color: string, dur: number): CompositionLayer {
  return {
    id: "bg-base",
    kind: "background",
    zIndex: 0,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    backgroundColor: color,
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
  };
}

function makeGrainLayer(dur: number): CompositionLayer {
  return {
    id: "grain-overlay",
    kind: "grain",
    zIndex: 85,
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
  };
}

function makeTitleLayer(
  id: string,
  text: string,
  start: number,
  end: number,
  color: string,
  yPos = 0.5,
  sizeScale = 1.15
): CompositionLayer {
  return {
    id,
    kind: "text",
    zIndex: 70,
    startTimeSec: start,
    endTimeSec: end,
    widthNorm: 0.86,
    heightNorm: 0.24,
    text,
    textStyle: {
      fontFamily: "serif",
      color,
      position: "center",
      animation: "letter-reveal",
      sizeScale,
    },
    keyframes: [
      {
        timeOffsetSec: 0,
        x: 0.5,
        y: yPos + 0.03,
        scale: 0.9,
        rotationDeg: 0,
        opacity: 0,
        clipProgress: 1,
        easing: "linear",
      },
      {
        timeOffsetSec: Math.min(0.4, (end - start) * 0.35),
        x: 0.5,
        y: yPos,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
      {
        timeOffsetSec: Math.max(0.45, end - start - 0.2),
        x: 0.5,
        y: yPos,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        clipProgress: 1,
        easing: "linear",
      },
      {
        timeOffsetSec: end - start,
        x: 0.5,
        y: yPos - 0.02,
        scale: 0.98,
        rotationDeg: 0,
        opacity: 0,
        clipProgress: 1,
        easing: "ease-out-cubic",
      },
    ],
  };
}

function makeCompanionScenes(
  mediaItems: LocalMediaItem[],
  dur: number,
  titleText: string,
  introDur: number
): TimelineScene[] {
  const count = Math.max(1, mediaItems.length);
  return [
    {
      id: "scene-intro",
      role: "intro",
      mediaIds: [],
      startTimeSec: 0,
      endTimeSec: introDur,
      durationSec: introDur,
      animation: "pop-in",
      animationSpeed: 1,
      transition: "fade",
      transitionDurationSec: 0.25,
      textOverlay: titleText,
      textStyle: {
        fontFamily: "serif",
        color: "#FAF6EF",
        position: "center",
        animation: "letter-reveal",
        sizeScale: 1.1,
      },
      backgroundColor: "#16111B",
      crop: { mode: "cover", focalX: 0.5, focalY: 0.5, scale: 1 },
      locked: false,
    },
    ...mediaItems.map((m, idx) => ({
      id: `scene-photo-${idx + 1}`,
      role: "photo" as const,
      mediaIds: [m.id],
      startTimeSec: introDur,
      endTimeSec: dur,
      durationSec: Number(((dur - introDur) / count).toFixed(2)),
      animation: "ken-burns" as const,
      animationSpeed: 1,
      transition: "cross-dissolve" as const,
      transitionDurationSec: 0.3,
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
}

export function buildProgrammableStyle(
  params: StyleBuildParams
): StyleBuildResult {
  const {
    styleId,
    mediaItems,
    titleText,
    closingText,
    totalDurationSec,
    filterPreset,
    filterIntensity = 1.0,
    introSpeedMultiplier = 1.0,
    globalSpeedMultiplier = 1.0,
    reducedFlash = false,
  } = params;

  const dur = Math.min(30, Math.max(5, totalDurationSec));
  const count = mediaItems.length;
  const pick = (i: number) =>
    count > 0 ? mediaItems[i % count].id : undefined;

  // 1. Editorial Collage (formerly Birthday Collage Reveal)
  if (
    styleId === "birthday-collage-reveal" ||
    styleId === "editorial-collage"
  ) {
    const activeFilter = filterPreset ?? "retro-flash";
    const res = buildBirthdayCollageRevealComposition({
      mediaItems,
      titleText,
      totalDurationSec: dur,
      filterPreset: activeFilter,
      filterIntensity,
      introSpeedMultiplier,
      globalSpeedMultiplier,
    });
    const layers = res.compositionLayers.map((l) =>
      l.id === "closing-text" ? { ...l, text: closingText || "Made with love" } : l
    );
    return {
      compositionLayers: layers,
      scenes: res.scenes,
      totalDurationSec: res.totalDurationSec,
      defaultFilter: activeFilter,
      flashTimesSec: res.flashTimesSec,
    };
  }

  // 2. The Film Roll (15s): Continuous horizontal scrolling film strip + perforations
  if (styleId === "the-film-roll") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [makeBgLayer("#1B171D", dur)];
    const introEnd = Math.max(0.8, 1.8 / introSpeedMultiplier);
    layers.push(
      makeTitleLayer("text-main-title", titleText, 0, introEnd + 1.0, "#FAF6EF", 0.14, 1.05)
    );

    // Top and bottom film strip borders
    layers.push({
      id: "film-bar-top",
      kind: "shape",
      zIndex: 40,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 0.08,
      backgroundColor: "#110E13",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.04, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });
    layers.push({
      id: "film-bar-bot",
      kind: "shape",
      zIndex: 40,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 0.08,
      backgroundColor: "#110E13",
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.96, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const totalSlots = Math.max(4, count);
    const travelDur = Math.max(2.6, (dur - 1.5) / Math.max(1, totalSlots * 0.45));
    const stagger = (dur - 2.0) / totalSlots;

    for (let i = 0; i < totalSlots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const start = 0.8 + i * stagger;
      const end = Math.min(dur - 0.8, start + travelDur);
      layers.push({
        id: `film-frame-${i}`,
        kind: "media",
        zIndex: 15 + (i % 4),
        startTimeSec: start,
        endTimeSec: end,
        widthNorm: 0.72,
        heightNorm: 0.52,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 1.45, y: 0.5, scale: 0.96, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: end - start, x: -0.45, y: 0.5, scale: 0.98, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.8, dur, "#FAF6EF", 0.5, 1.1));
    layers.push(makeGrainLayer(dur));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 3. Flashback (10s): Rapid beat-synced cuts, zoom punches, optional reduced flash
  if (styleId === "flashback") {
    const activeFilter = filterPreset ?? "retro-flash";
    const layers: CompositionLayer[] = [makeBgLayer("#141018", dur)];
    const introEnd = Math.max(0.5, 1.0 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText, 0, introEnd + 0.3, "#FAF6EF", 0.5, 1.2));

    const cutCount = Math.max(6, Math.min(18, Math.max(count, 8)));
    const bodyStart = introEnd;
    const bodySpan = Math.max(2.5, dur - bodyStart - 1.2);
    const cutDur = bodySpan / cutCount;
    const flashTimes: number[] = [];

    for (let i = 0; i < cutCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = bodyStart + i * cutDur;
      const e = s + cutDur;
      if (!reducedFlash && i % 2 === 0) {
        flashTimes.push(Number(s.toFixed(2)));
        layers.push({
          id: `fb-flash-${i}`,
          kind: "flash",
          zIndex: 78,
          startTimeSec: s,
          endTimeSec: Math.min(dur, s + 0.14),
          widthNorm: 1,
          heightNorm: 1,
          keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
        });
      }
      layers.push({
        id: `fb-cut-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.96,
        heightNorm: 0.88,
        mediaId: mId,
        frameStyle: "none",
        mask: "rounded",
        filterPreset: i % 4 === 0 ? "monochrome" : activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.14, rotationDeg: i % 2 === 0 ? -1.2 : 1.2, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: cutDur, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.3, dur, "#FAF6EF", 0.5, 1.1));
    layers.push(makeGrainLayer(dur));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: flashTimes,
    };
  }

  // 4. Little Things (15s): Warm scrapbook Polaroids, wipe-up reveals, stacking
  if (styleId === "little-things") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [makeBgLayer("#F5EFE4", dur)];
    const introEnd = Math.max(0.8, 1.5 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText, 0, dur - 1.4, "#302536", 0.11, 0.95));

    const slots = Math.max(4, count);
    const step = (dur - 2.6) / slots;
    const positions = [
      { x: 0.34, y: 0.36, r: -4 },
      { x: 0.66, y: 0.52, r: 3.5 },
      { x: 0.36, y: 0.7, r: -2.5 },
      { x: 0.64, y: 0.38, r: 4.5 },
    ];

    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const pos = positions[i % positions.length];
      const s = 1.0 + i * step;
      const e = Math.min(dur - 1.2, s + step * 2.4);
      layers.push({
        id: `scrap-${i}`,
        kind: "media",
        zIndex: 15 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.54,
        heightNorm: 0.36,
        mediaId: mId,
        frameStyle: "polaroid",
        mask: "wipe-up",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: pos.x, y: pos.y + 0.08, scale: 0.85, rotationDeg: pos.r * 1.4, opacity: 0, clipProgress: 0.2, easing: "linear" },
          { timeOffsetSec: 0.45, x: pos.x, y: pos.y, scale: 1, rotationDeg: pos.r, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.5, dur, "#302536", 0.5, 1.1));
    layers.push(makeGrainLayer(dur));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 5. The Magazine Edit (15s): Oversized typography, masked panels, editorial rules
  if (styleId === "the-magazine-edit") {
    const activeFilter = filterPreset ?? "cinematic";
    const layers: CompositionLayer[] = [makeBgLayer("#FAF6EF", dur)];
    const introEnd = Math.max(0.8, 1.5 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText.toUpperCase(), 0, dur - 1.5, "#692D50", 0.14, 1.25));

    const slots = Math.max(3, count);
    const per = (dur - 2.6) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 1.0 + i * per;
      const e = s + per + 0.35;
      layers.push({
        id: `mag-panel-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.min(dur - 1.2, e),
        widthNorm: 0.84,
        heightNorm: 0.62,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: i % 2 === 0 ? "wipe-left" : "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.56, scale: 1.04, rotationDeg: 0, opacity: 0.2, clipProgress: 0.1, easing: "linear" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.56, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.5, dur, "#302536", 0.5, 1.15));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 6. In Every Lifetime (20s): Dynamic split-screens + letterbox + dreamy-pink/golden
  if (styleId === "in-every-lifetime") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [makeBgLayer("#1B1420", dur)];
    const introEnd = Math.max(0.8, 1.8 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText, 0, introEnd + 0.8, "#FAF6EF", 0.5, 1.15));

    const pairs = Math.max(2, Math.ceil(count / 2));
    const span = (dur - introEnd - 2.0) / pairs;
    for (let p = 0; p < pairs; p++) {
      const idA = pick(p * 2);
      const idB = pick(p * 2 + 1);
      const s = introEnd + p * span;
      const e = s + span;
      if (idA) {
        layers.push({
          id: `split-top-${p}`,
          kind: "media",
          zIndex: 20 + p * 2,
          startTimeSec: s,
          endTimeSec: e,
          widthNorm: 0.88,
          heightNorm: 0.41,
          mediaId: idA,
          frameStyle: "editorial-border",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          keyframes: [
            { timeOffsetSec: 0, x: 0.42, y: 0.27, scale: 1.06, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
            { timeOffsetSec: 0.4, x: 0.5, y: 0.27, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          ],
        });
      }
      if (idB) {
        layers.push({
          id: `split-bot-${p}`,
          kind: "media",
          zIndex: 21 + p * 2,
          startTimeSec: s + 0.18,
          endTimeSec: e,
          widthNorm: 0.88,
          heightNorm: 0.41,
          mediaId: idB,
          frameStyle: "editorial-border",
          mask: "rounded",
          filterPreset: activeFilter,
          filterIntensity,
          keyframes: [
            { timeOffsetSec: 0, x: 0.58, y: 0.73, scale: 1.06, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
            { timeOffsetSec: 0.4, x: 0.5, y: 0.73, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          ],
        });
      }
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 2.2, dur, "#FAF6EF", 0.5, 1.15));
    layers.push(makeGrainLayer(dur));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 7. Into Colour (10s): Monochrome -> vibrant colour via circle/wipe reveals on beats
  if (styleId === "into-colour") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [makeBgLayer("#151218", dur)];
    const introEnd = Math.max(0.6, 1.0 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText, 0, introEnd + 0.6, "#FAF6EF", 0.14, 1.1));

    const slots = Math.max(3, count);
    const per = (dur - 2.0) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.8 + i * per;
      const e = s + per;
      layers.push({
        id: `colour-reveal-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.9,
        heightNorm: 0.72,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: i % 2 === 0 ? "circle" : "wipe-up",
        filterPreset: "monochrome",
        filterIntensity,
        filterTransitionTo: {
          preset: activeFilter,
          atTimeSec: s + per * 0.45,
        },
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.52, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 0.25, easing: "linear" },
          { timeOffsetSec: Math.min(0.55, per * 0.6), x: 0.5, y: 0.52, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.4, dur, "#FAF6EF", 0.5, 1.1));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 8. Life Lately (10s): Fast 2x2 photo dump grid + date stamp
  if (styleId === "life-lately") {
    const activeFilter = filterPreset ?? "natural";
    const layers: CompositionLayer[] = [makeBgLayer("#FAF6EF", dur)];
    const introEnd = Math.max(0.5, 0.9 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", `${titleText} · 2026`, 0, dur - 1.0, "#302536", 0.09, 0.95));

    const quadrants = [
      { x: 0.28, y: 0.34 },
      { x: 0.72, y: 0.34 },
      { x: 0.28, y: 0.68 },
      { x: 0.72, y: 0.68 },
    ];
    const total = Math.max(4, count);
    const waveDur = (dur - 1.8) / Math.ceil(total / 4);
    for (let i = 0; i < total; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const wave = Math.floor(i / 4);
      const q = quadrants[i % 4];
      const s = 0.6 + wave * waveDur + (i % 4) * 0.14;
      const e = Math.min(dur - 0.8, 0.6 + (wave + 1) * waveDur);
      layers.push({
        id: `grid-tile-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.max(s + 0.5, e),
        widthNorm: 0.42,
        heightNorm: 0.31,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: q.x, y: q.y, scale: 0.82, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.25, x: q.x, y: q.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.1, dur, "#302536", 0.5, 1.05));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 9. Less Is More (5s): Minimalist typography, 1-4 photos, calm masked reveals
  if (styleId === "less-is-more") {
    const activeFilter = filterPreset ?? "soft-pastel";
    const layers: CompositionLayer[] = [makeBgLayer("#FAF6EF", dur)];
    const introEnd = Math.max(0.5, 0.8 / introSpeedMultiplier);
    layers.push(makeTitleLayer("text-main-title", titleText, 0, dur - 0.9, "#302536", 0.13, 1.0));

    const slots = Math.min(4, Math.max(1, count));
    const per = (dur - 1.6) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.7 + i * per;
      const e = s + per;
      layers.push({
        id: `minimal-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 0.76,
        heightNorm: 0.58,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "circle",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.53, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 0.3, easing: "linear" },
          { timeOffsetSec: 0.4, x: 0.5, y: 0.53, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(makeTitleLayer("closing-text", closingText, dur - 1.0, dur, "#692D50", 0.5, 1.05));
    return {
      compositionLayers: layers,
      scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
      totalDurationSec: dur,
      defaultFilter: activeFilter,
      flashTimesSec: [],
    };
  }

  // 10. A Thousand Memories (30s): Chronological photo wall + nostalgic chapters
  const activeFilter = filterPreset ?? "vintage-film";
  const layers: CompositionLayer[] = [makeBgLayer("#1A141D", dur)];
  const introEnd = Math.max(1.0, 2.0 / introSpeedMultiplier);
  layers.push(makeTitleLayer("text-main-title", titleText, 0, introEnd + 1.0, "#FAF6EF", 0.12, 1.1));

  // Expanding 6-tile wall in first third
  const wallSlots = Math.min(6, Math.max(2, count));
  const wallCoords = [
    { x: 0.28, y: 0.3 },
    { x: 0.72, y: 0.3 },
    { x: 0.28, y: 0.54 },
    { x: 0.72, y: 0.54 },
    { x: 0.28, y: 0.78 },
    { x: 0.72, y: 0.78 },
  ];
  const wallEnd = Math.min(dur * 0.38, 10.0);
  for (let i = 0; i < wallSlots; i++) {
    const mId = pick(i);
    if (!mId) continue;
    const wc = wallCoords[i];
    layers.push({
      id: `wall-${i}`,
      kind: "media",
      zIndex: 15 + i,
      startTimeSec: 1.0 + i * 0.6,
      endTimeSec: wallEnd,
      widthNorm: 0.4,
      heightNorm: 0.22,
      mediaId: mId,
      frameStyle: "polaroid",
      mask: "rounded",
      filterPreset: activeFilter,
      filterIntensity,
      keyframes: [
        { timeOffsetSec: 0, x: wc.x, y: wc.y, scale: 0.8, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: 0.45, x: wc.x, y: wc.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
      ],
    });
  }

  // Full-frame chronological chapters for remaining photos
  const chapterCount = Math.max(3, count);
  const chapterSpan = Math.max(4, dur - wallEnd - 2.2) / chapterCount;
  for (let i = 0; i < chapterCount; i++) {
    const mId = pick(i);
    if (!mId) continue;
    const s = wallEnd + i * chapterSpan;
    const e = s + chapterSpan;
    layers.push({
      id: `chapter-${i}`,
      kind: "media",
      zIndex: 30 + i,
      startTimeSec: s,
      endTimeSec: e,
      widthNorm: 0.88,
      heightNorm: 0.7,
      mediaId: mId,
      frameStyle: "editorial-border",
      mask: "rounded",
      filterPreset: activeFilter,
      filterIntensity,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: 0.4, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });
  }

  layers.push(makeTitleLayer("closing-text", closingText, dur - 2.2, dur, "#FAF6EF", 0.5, 1.15));
  layers.push(makeGrainLayer(dur));
  return {
    compositionLayers: layers,
    scenes: makeCompanionScenes(mediaItems, dur, titleText, introEnd),
    totalDurationSec: dur,
    defaultFilter: activeFilter,
    flashTimesSec: [],
  };
}
