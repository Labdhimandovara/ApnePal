import type { LocalMediaItem } from "@/types/template";
import type {
  CompositionLayer,
  FilterPreset,
  MosaicShape,
  StationeryTheme,
  TimelineScene,
} from "@/types/timeline";
import { buildBirthdayCollageRevealComposition } from "@/features/templates/collageRevealBuilder";

export interface FlagshipBuildParams {
  styleId: string;
  mediaItems: LocalMediaItem[];
  occasionLabel: string;
  titleText: string;
  closingText: string;
  totalDurationSec: number;
  filterPreset?: FilterPreset;
  filterIntensity?: number;
  introSpeedMultiplier?: number;
  globalSpeedMultiplier?: number;
  reducedFlash?: boolean;
  recipientName?: string;
  milestoneNumber?: number;
  dateLabel?: string;
  stationeryTheme?: StationeryTheme;
  mosaicShape?: MosaicShape;
}

export interface FlagshipBuildResult {
  compositionLayers: CompositionLayer[];
  scenes: TimelineScene[];
  totalDurationSec: number;
  defaultFilter: FilterPreset;
  flashTimesSec: number[];
}

function bg(color: string, dur: number): CompositionLayer {
  return {
    id: "bg-base",
    kind: "background",
    zIndex: 0,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    backgroundColor: color,
    keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
  };
}

function grain(dur: number): CompositionLayer {
  return {
    id: "grain-overlay",
    kind: "grain",
    zIndex: 85,
    startTimeSec: 0,
    endTimeSec: dur,
    widthNorm: 1,
    heightNorm: 1,
    keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
  };
}

function titleLayer(
  id: string,
  text: string,
  start: number,
  end: number,
  color: string,
  y = 0.5,
  sizeScale = 1.1,
  zIndex = 70
): CompositionLayer {
  const span = Math.max(0.4, end - start);
  return {
    id,
    kind: "text",
    zIndex,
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
      { timeOffsetSec: 0, x: 0.5, y: y + 0.025, scale: 0.92, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
      { timeOffsetSec: Math.min(0.35, span * 0.3), x: 0.5, y: y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
      { timeOffsetSec: Math.max(0.38, span - 0.18), x: 0.5, y: y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
      { timeOffsetSec: span, x: 0.5, y: y - 0.015, scale: 0.98, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
    ],
  };
}

function companionScenes(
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
      textStyle: { fontFamily: "serif", color: "#FAF6EF", position: "center", animation: "letter-reveal", sizeScale: 1.1 },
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
      textStyle: { fontFamily: "serif" as const, color: "#FAF6EF", position: "bottom" as const, animation: "fade-in" as const, sizeScale: 1 },
      backgroundColor: "#16111B",
      crop: { mode: "cover" as const, focalX: 0.5, focalY: 0.45, scale: 1 },
      locked: false,
    })),
  ];
}

function getMosaicCoords(shape: MosaicShape, count: number): { x: number; y: number }[] {
  if (shape === "circle") {
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      return { x: 0.5 + Math.cos(a) * 0.3, y: 0.48 + Math.sin(a) * 0.22 };
    });
  }
  if (shape === "star") {
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 0.34 : 0.16;
      return { x: 0.5 + Math.cos(a) * r, y: 0.48 + Math.sin(a) * (r * 0.72) };
    });
  }
  // Heart parametric curve
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return { x: 0.5 + (hx / 18) * 0.34, y: 0.47 + (hy / 18) * 0.25 };
  });
}

export function buildFlagshipTemplate(params: FlagshipBuildParams): FlagshipBuildResult {
  const {
    styleId,
    mediaItems,
    occasionLabel,
    titleText,
    closingText,
    totalDurationSec,
    filterPreset,
    filterIntensity = 1.0,
    introSpeedMultiplier = 1.0,
    globalSpeedMultiplier = 1.0,
    reducedFlash = false,
    recipientName = "",
    milestoneNumber = 25,
    dateLabel = "2026 · 12 · 14",
    stationeryTheme = "ivory",
    mosaicShape = "heart",
  } = params;

  const dur = Math.min(30, Math.max(5, totalDurationSec));
  const sc = (t: number, base: number) => Number(((t / base) * dur).toFixed(2));
  const count = mediaItems.length;
  const pick = (i: number) => (count > 0 ? mediaItems[i % count].id : undefined);

  // 01. Beyond the Frame (12s)
  if (styleId === "beyond-the-frame") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#0C0A0E", dur)];
    const openEnd = sc(5.0, 12);
    layers.push(titleLayer("text-main-title", titleText, 0, openEnd, "#FAF6EF", 0.16, 1.05));

    // 0-5s: Expanding horizontal window while photos swap rapidly
    const openSlots = Math.max(3, Math.min(5, Math.max(count, 3)));
    const winStep = openEnd / openSlots;
    for (let i = 0; i < openSlots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = i * winStep;
      const e = s + winStep;
      const hStart = 0.14 + (i / openSlots) * 0.72;
      const hEnd = Math.min(1.0, 0.28 + ((i + 1) / openSlots) * 0.72);
      layers.push({
        id: `btf-win-${i}`,
        kind: "media",
        zIndex: 15 + i,
        startTimeSec: s,
        endTimeSec: e,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: mId,
        mask: "horizontal-window",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: hStart, easing: "linear" },
          { timeOffsetSec: winStep, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, maskWidthNorm: 1, maskHeightNorm: hEnd, easing: "ease-out-cubic" },
        ],
      });
    }

    // 5-10.5s: Full-screen rhythmic montage
    const bodyStart = openEnd;
    const bodyEnd = sc(10.5, 12);
    const bodyCount = Math.max(3, count);
    const bodyStep = (bodyEnd - bodyStart) / bodyCount;
    for (let i = 0; i < bodyCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = bodyStart + i * bodyStep;
      layers.push({
        id: `btf-full-${i}`,
        kind: "media",
        zIndex: 30 + i,
        startTimeSec: s,
        endTimeSec: s + bodyStep,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: mId,
        mask: "none",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: bodyStep, x: 0.5, y: 0.5, scale: 1.08, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    }

    // 10.5-12s: Final photo + closing message
    const lastId = pick(Math.max(0, count - 1));
    if (lastId) {
      layers.push({
        id: "btf-final",
        kind: "media",
        zIndex: 45,
        startTimeSec: bodyEnd,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: lastId,
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.04, rotationDeg: 0, opacity: 0.88, clipProgress: 1, easing: "linear" }],
      });
    }
    layers.push(titleLayer("closing-text", closingText, bodyEnd - 0.1, dur, "#FAF6EF", 0.5, 1.1));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, sc(3.0, 12)), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 02. Press Play (15s)
  if (styleId === "press-play") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#18141C", dur)];
    const deckEnd = sc(3.1, 15);
    layers.push({
      id: "retro-cassette-deck",
      kind: "cassette",
      zIndex: 30,
      startTimeSec: 0,
      endTimeSec: deckEnd,
      widthNorm: 1,
      heightNorm: 1,
      text: occasionLabel || titleText,
      keyframes: [
        { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: deckEnd - 0.35, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        { timeOffsetSec: deckEnd, x: 0.5, y: 0.5, scale: 1.15, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "ease-out-cubic" },
      ],
    });

    const bodyEnd = sc(13.5, 15);
    const slots = Math.max(4, count);
    const step = (bodyEnd - deckEnd) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = deckEnd + i * step;
      layers.push({
        id: `pp-photo-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: s + step,
        widthNorm: 0.9,
        heightNorm: 0.78,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.07, rotationDeg: i % 2 === 0 ? -1 : 1, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: step, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, bodyEnd - 0.2, dur, "#FAF6EF", 0.5, 1.1));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, deckEnd), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 03. Counting Memories (20s)
  if (styleId === "counting-memories") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    const label = `${milestoneNumber} Years · ${titleText}`;
    layers.push(titleLayer("text-main-title", `${milestoneNumber}`, 0, sc(5.5, 20), "#692D50", 0.46, 2.2, 65));
    layers.push(titleLayer("text-subtitle", label, sc(0.6, 20), sc(6.0, 20), "#302536", 0.62, 0.85, 66));

    // Photos appear around the number (1-12s), then monochrome->colour highlights (12-17s)
    const wallSlots = Math.min(6, Math.max(2, count));
    const wallCoords = [
      { x: 0.24, y: 0.24 }, { x: 0.76, y: 0.24 },
      { x: 0.22, y: 0.76 }, { x: 0.78, y: 0.76 },
      { x: 0.5, y: 0.2 }, { x: 0.5, y: 0.82 },
    ];
    const wallEnd = sc(12.0, 20);
    for (let i = 0; i < wallSlots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const wc = wallCoords[i % wallCoords.length];
      layers.push({
        id: `cm-wall-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: sc(1.0 + i * 0.7, 20),
        endTimeSec: wallEnd,
        widthNorm: 0.38,
        heightNorm: 0.24,
        mediaId: mId,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: "monochrome",
        filterIntensity,
        filterTransitionTo: { preset: activeFilter, atTimeSec: sc(8.5, 20) },
        keyframes: [
          { timeOffsetSec: 0, x: wc.x, y: wc.y, scale: 0.75, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: wc.x, y: wc.y, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }

    const hlEnd = sc(17.5, 20);
    const hlCount = Math.max(3, count);
    const hlStep = (hlEnd - wallEnd) / hlCount;
    for (let i = 0; i < hlCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = wallEnd + i * hlStep;
      layers.push({
        id: `cm-hl-${i}`,
        kind: "media",
        zIndex: 35 + i,
        startTimeSec: s,
        endTimeSec: s + hlStep,
        widthNorm: 0.88,
        heightNorm: 0.68,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.05, rotationDeg: 0, opacity: 0.2, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.35, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    layers.push(titleLayer("closing-text", closingText, hlEnd - 0.2, dur, "#302536", 0.5, 1.1));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, sc(2.0, 20)), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 04. A Letter for You (12s)
  if (styleId === "a-letter-for-you") {
    const activeFilter = filterPreset ?? "dreamy-pink";
    const layers: CompositionLayer[] = [bg("#F4EDE2", dur)];
    const envEnd = sc(4.1, 12);
    layers.push({
      id: "luxury-envelope",
      kind: "envelope",
      zIndex: 30,
      startTimeSec: 0,
      endTimeSec: envEnd,
      widthNorm: 1,
      heightNorm: 1,
      stationeryTheme,
      text: titleText,
      secondaryText: recipientName,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const bodyEnd = sc(10.5, 12);
    const slots = Math.max(3, count);
    const step = (bodyEnd - envEnd) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = envEnd + i * step;
      layers.push({
        id: `letter-photo-${i}`,
        kind: "media",
        zIndex: 35 + i,
        startTimeSec: s,
        endTimeSec: s + step,
        widthNorm: 0.84,
        heightNorm: 0.66,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "wipe-up",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.58, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 0.25, easing: "linear" },
          { timeOffsetSec: 0.4, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, bodyEnd - 0.15, dur, "#302536", 0.5, 1.1));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, envEnd), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 05. Heart Full of Memories (12s)
  if (styleId === "heart-full-of-memories") {
    const activeFilter = filterPreset ?? "golden-glow";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    const centerId = pick(0);
    if (centerId) {
      layers.push({
        id: "mosaic-center",
        kind: "media",
        zIndex: 30,
        startTimeSec: 0,
        endTimeSec: sc(10.2, 12),
        widthNorm: 0.34,
        heightNorm: 0.24,
        mediaId: centerId,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.48, scale: 1.5, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: sc(1.2, 12), x: 0.5, y: 0.48, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }

    const tileCount = Math.max(8, Math.min(14, Math.max(count, 8)));
    const coords = getMosaicCoords(mosaicShape, tileCount);
    const mosaicEnd = sc(10.2, 12);
    coords.forEach((pt, i) => {
      const mId = pick(i + 1);
      if (!mId) return;
      const enterAt = sc(0.7 + (i / tileCount) * 6.0, 12);
      layers.push({
        id: `mosaic-tile-${i}`,
        kind: "media",
        zIndex: 15 + i,
        startTimeSec: enterAt,
        endTimeSec: mosaicEnd,
        widthNorm: 0.22,
        heightNorm: 0.15,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: i % 2 === 0 ? -0.2 : 1.2, y: pt.y, scale: 0.7, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: pt.x, y: pt.y, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    });

    layers.push(titleLayer("closing-text", `${titleText} · ${closingText}`, sc(9.8, 12), dur, "#692D50", 0.86, 0.95));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 06. Fast Film Roll (10s)
  if (styleId === "fast-film-roll") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#141116", dur)];
    layers.push({
      id: "film-sprockets",
      kind: "film-strip-frame",
      zIndex: 60,
      startTimeSec: 0,
      endTimeSec: dur,
      widthNorm: 1,
      heightNorm: 1,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });
    layers.push(titleLayer("text-main-title", titleText, 0, sc(1.8, 10), "#FAF6EF", 0.5, 1.1, 75));

    const stripEnd = sc(5.2, 10);
    const total = Math.max(5, count);
    const stagger = (stripEnd - 0.5) / total;
    for (let i = 0; i < total; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.3 + i * stagger;
      layers.push({
        id: `ffr-strip-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.min(stripEnd, s + 1.45),
        widthNorm: 0.68,
        heightNorm: 0.48,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: i % 3 === 0 ? "monochrome" : activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 1.35, y: 0.5, scale: 0.95, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 1.45, x: -0.35, y: 0.5, scale: 0.98, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
        ],
      });
    }

    const popEnd = sc(8.6, 10);
    const popCount = Math.max(3, Math.min(5, count));
    const popStep = (popEnd - stripEnd) / popCount;
    for (let i = 0; i < popCount; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = stripEnd + i * popStep;
      layers.push({
        id: `ffr-pop-${i}`,
        kind: "media",
        zIndex: 35 + i,
        startTimeSec: s,
        endTimeSec: s + popStep,
        widthNorm: 0.92,
        heightNorm: 0.72,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 0.85, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.25, x: 0.5, y: 0.5, scale: 1.02, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, popEnd - 0.1, dur, "#FAF6EF", 0.5, 1.1, 75));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 07. Digital Camera (10s)
  if (styleId === "digital-camera") {
    const activeFilter = filterPreset ?? "digital-camera";
    const layers: CompositionLayer[] = [bg("#121215", dur)];
    layers.push({
      id: "cam-viewfinder",
      kind: "viewfinder",
      zIndex: 72,
      startTimeSec: 0,
      endTimeSec: sc(8.2, 10),
      widthNorm: 1,
      heightNorm: 1,
      text: dateLabel,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const slots = Math.max(4, count);
    const shutterEnd = sc(8.2, 10);
    const step = (shutterEnd - 0.4) / slots;
    const flashTimes: number[] = [];
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.4 + i * step;
      if (!reducedFlash) {
        flashTimes.push(Number(s.toFixed(2)));
        layers.push({
          id: `dc-flash-${i}`,
          kind: "flash",
          zIndex: 76,
          startTimeSec: s,
          endTimeSec: s + 0.12,
          widthNorm: 1,
          heightNorm: 1,
          keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
        });
      }
      layers.push({
        id: `dc-shot-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: s + step,
        widthNorm: 0.94,
        heightNorm: 0.84,
        mediaId: mId,
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.06, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: step, x: 0.5, y: 0.5, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    const lastId = pick(Math.max(0, count - 1));
    if (lastId) {
      layers.push({
        id: "dc-final",
        kind: "media",
        zIndex: 45,
        startTimeSec: shutterEnd,
        endTimeSec: dur,
        widthNorm: 1,
        heightNorm: 1,
        mediaId: lastId,
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1.03, rotationDeg: 0, opacity: 0.9, clipProgress: 1, easing: "linear" }],
      });
    }
    layers.push(titleLayer("closing-text", `${titleText} · ${closingText}`, shutterEnd - 0.1, dur, "#FAF6EF", 0.5, 1.0, 80));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 0.8), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: flashTimes };
  }

  // 08. Torn Memories (12s)
  if (styleId === "torn-memories") {
    const activeFilter = filterPreset ?? "vintage-film";
    const layers: CompositionLayer[] = [bg("#F2ECE1", dur)];
    layers.push(titleLayer("text-main-title", titleText, 0, sc(10.2, 12), "#302536", 0.12, 1.05));
    const slots = Math.max(4, count);
    const step = (dur - 2.2) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.7 + i * step;
      layers.push({
        id: `torn-panel-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.min(dur - 1.2, s + step * 1.9),
        widthNorm: 0.76,
        heightNorm: 0.54,
        mediaId: mId,
        mask: "torn-paper",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: i % 2 === 0 ? 0.44 : 0.56, y: 0.52, scale: 0.92, rotationDeg: i % 2 === 0 ? -2.5 : 2.5, opacity: 0, clipProgress: 0.15, easing: "linear" },
          { timeOffsetSec: 0.45, x: 0.5, y: 0.52, scale: 1.0, rotationDeg: i % 2 === 0 ? -1.5 : 1.5, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.6, dur, "#692D50", 0.5, 1.1));
    layers.push(grain(dur));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 09. Breaking News (15s)
  if (styleId === "breaking-news") {
    const activeFilter = filterPreset ?? "monochrome";
    const layers: CompositionLayer[] = [bg("#F3EEE3", dur)];
    layers.push({
      id: "chronicle-masthead",
      kind: "newspaper",
      zIndex: 60,
      startTimeSec: 0,
      endTimeSec: dur - 1.2,
      widthNorm: 1,
      heightNorm: 1,
      text: titleText,
      secondaryText: dateLabel,
      keyframes: [{ timeOffsetSec: 0, x: 0.5, y: 0.5, scale: 1, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "linear" }],
    });

    const slots = Math.max(3, count);
    const step = (dur - 2.8) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 1.2 + i * step;
      layers.push({
        id: `news-photo-${i}`,
        kind: "media",
        zIndex: 25 + i,
        startTimeSec: s,
        endTimeSec: Math.min(dur - 1.2, s + step + 0.3),
        widthNorm: 0.86,
        heightNorm: 0.54,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: i === slots - 1 ? "warm-editorial" : activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 0.5, y: 0.62, scale: 0.94, rotationDeg: 0, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.4, x: 0.5, y: 0.62, scale: 1.0, rotationDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.5, dur, "#302536", 0.5, 1.1));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.4), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 10. Memory Carousel (12s) — 3D Perspective Rotating Panels
  if (styleId === "memory-carousel") {
    const activeFilter = filterPreset ?? "neutral-luxury";
    const layers: CompositionLayer[] = [bg("#FAF6EF", dur)];
    layers.push(titleLayer("text-main-title", titleText, 0, dur - 1.4, "#302536", 0.11, 1.0));
    const slots = Math.max(3, count);
    const step = (dur - 2.2) / slots;
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const s = 0.7 + i * step;
      const e = s + step * 1.6;
      layers.push({
        id: `carousel-panel-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: Math.min(dur - 1.0, e),
        widthNorm: 0.68,
        heightNorm: 0.54,
        mediaId: mId,
        frameStyle: "editorial-border",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: 1.15, y: 0.54, scale: 0.78, rotationDeg: 0, skewYDeg: -8, opacity: 0.4, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: step * 0.5, x: 0.5, y: 0.52, scale: 1.04, rotationDeg: 0, skewYDeg: 0, opacity: 1, clipProgress: 1, easing: "ease-out-cubic" },
          { timeOffsetSec: Math.max(step, e - s), x: -0.15, y: 0.54, scale: 0.78, rotationDeg: 0, skewYDeg: 8, opacity: 0.3, clipProgress: 1, easing: "ease-in-out-sine" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.5, dur, "#692D50", 0.5, 1.1));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 1.0), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 11. Polaroid Memories (10s) — Girls celebrating, falling & stacking Polaroids
  if (styleId === "polaroid-memories") {
    const activeFilter = filterPreset ?? "warm-editorial";
    const layers: CompositionLayer[] = [bg("#F6EFE6", dur)];
    layers.push(titleLayer("text-main-title", titleText, 0, dur - 1.2, "#692D50", 0.11, 1.0));
    const slots = Math.max(3, count);
    const step = (dur - 2.0) / slots;
    const spots = [
      { x: 0.38, y: 0.4, r: -6 },
      { x: 0.62, y: 0.52, r: 5 },
      { x: 0.42, y: 0.66, r: -3.5 },
      { x: 0.56, y: 0.48, r: 2.5 },
    ];
    for (let i = 0; i < slots; i++) {
      const mId = pick(i);
      if (!mId) continue;
      const sp = spots[i % spots.length];
      const s = 0.5 + i * step;
      layers.push({
        id: `pol-${i}`,
        kind: "media",
        zIndex: 20 + i,
        startTimeSec: s,
        endTimeSec: dur - 0.9,
        widthNorm: 0.56,
        heightNorm: 0.38,
        mediaId: mId,
        frameStyle: "polaroid",
        mask: "rounded",
        filterPreset: activeFilter,
        filterIntensity,
        keyframes: [
          { timeOffsetSec: 0, x: sp.x, y: -0.2, scale: 1.15, rotationDeg: sp.r * 2, opacity: 0, clipProgress: 1, easing: "linear" },
          { timeOffsetSec: 0.45, x: sp.x, y: sp.y, scale: 1.0, rotationDeg: sp.r, opacity: 1, clipProgress: 1, easing: "spring-pop" },
        ],
      });
    }
    layers.push(titleLayer("closing-text", closingText, dur - 1.3, dur, "#302536", 0.5, 1.1));
    return { compositionLayers: layers, scenes: companionScenes(mediaItems, dur, titleText, 0.9), totalDurationSec: dur, defaultFilter: activeFilter, flashTimesSec: [] };
  }

  // 12. Editorial Collage (birthday-collage-reveal)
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
