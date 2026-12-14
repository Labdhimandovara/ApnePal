import type { FilterPreset } from "@/types/timeline";

export interface FilterConfig {
  id: FilterPreset;
  label: string;
  brightness: number; // 1 = normal
  contrast: number; // 1 = normal
  saturate: number; // 1 = normal
  sepia: number; // 0..1
  grayscale: number; // 0..1
  blurPx: number;
  overlayColor: string;
  overlayAlpha: number;
  vignette: number; // 0..1
  grain: number; // 0..1
}

export const FILTER_PRESETS: Record<FilterPreset, FilterConfig> = {
  natural: {
    id: "natural",
    label: "Natural",
    brightness: 1.0,
    contrast: 1.0,
    saturate: 1.0,
    sepia: 0,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(0,0,0,0)",
    overlayAlpha: 0,
    vignette: 0,
    grain: 0,
  },
  "retro-flash": {
    id: "retro-flash",
    label: "Retro Flash",
    brightness: 1.06,
    contrast: 1.16,
    saturate: 1.08,
    sepia: 0.06,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(255, 240, 224, 1)",
    overlayAlpha: 0.05,
    vignette: 0.34,
    grain: 0.04,
  },
  "vintage-film": {
    id: "vintage-film",
    label: "Vintage Film",
    brightness: 1.02,
    contrast: 0.96,
    saturate: 0.86,
    sepia: 0.24,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(218, 180, 128, 1)",
    overlayAlpha: 0.14,
    vignette: 0.28,
    grain: 0.06,
  },
  "golden-glow": {
    id: "golden-glow",
    label: "Golden Glow",
    brightness: 1.05,
    contrast: 1.04,
    saturate: 1.14,
    sepia: 0.12,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(255, 204, 136, 1)",
    overlayAlpha: 0.12,
    vignette: 0.18,
    grain: 0.02,
  },
  "dreamy-pink": {
    id: "dreamy-pink",
    label: "Dreamy Pink",
    brightness: 1.06,
    contrast: 0.98,
    saturate: 1.04,
    sepia: 0.04,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(235, 198, 212, 1)",
    overlayAlpha: 0.14,
    vignette: 0.14,
    grain: 0.02,
  },
  cinematic: {
    id: "cinematic",
    label: "Cinematic",
    brightness: 0.98,
    contrast: 1.12,
    saturate: 0.94,
    sepia: 0.08,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(48, 37, 54, 1)",
    overlayAlpha: 0.08,
    vignette: 0.32,
    grain: 0.03,
  },
  monochrome: {
    id: "monochrome",
    label: "Monochrome",
    brightness: 1.02,
    contrast: 1.15,
    saturate: 0,
    sepia: 0.05,
    grayscale: 1.0,
    blurPx: 0,
    overlayColor: "rgba(0,0,0,0)",
    overlayAlpha: 0,
    vignette: 0.28,
    grain: 0.05,
  },
  "soft-pastel": {
    id: "soft-pastel",
    label: "Soft Pastel",
    brightness: 1.07,
    contrast: 0.94,
    saturate: 0.95,
    sepia: 0.05,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(216, 201, 237, 1)",
    overlayAlpha: 0.1,
    vignette: 0.1,
    grain: 0,
  },
  "warm-editorial": {
    id: "warm-editorial",
    label: "Warm Editorial",
    brightness: 1.03,
    contrast: 1.08,
    saturate: 1.04,
    sepia: 0.14,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(250, 224, 194, 1)",
    overlayAlpha: 0.1,
    vignette: 0.22,
    grain: 0.03,
  },
  "digital-camera": {
    id: "digital-camera",
    label: "Digital Camera",
    brightness: 1.05,
    contrast: 1.18,
    saturate: 1.12,
    sepia: 0.04,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(203, 216, 238, 1)",
    overlayAlpha: 0.06,
    vignette: 0.28,
    grain: 0.04,
  },
  "neutral-luxury": {
    id: "neutral-luxury",
    label: "Neutral Luxury",
    brightness: 1.01,
    contrast: 1.06,
    saturate: 0.92,
    sepia: 0.06,
    grayscale: 0,
    blurPx: 0,
    overlayColor: "rgba(250, 246, 239, 1)",
    overlayAlpha: 0.08,
    vignette: 0.16,
    grain: 0.02,
  },
};

export const FILTER_PRESET_OPTIONS = Object.values(FILTER_PRESETS);

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

export function resolveFilterForTime(
  basePreset: FilterPreset,
  intensity = 1.0,
  transition?: { preset: FilterPreset; atTimeSec: number },
  globalTimeSec = 0
): FilterConfig {
  const safeIntensity = Math.max(0, Math.min(1, intensity));
  const nat = FILTER_PRESETS.natural;
  const fromCfg = FILTER_PRESETS[basePreset] ?? nat;

  let active = fromCfg;
  if (transition && globalTimeSec >= transition.atTimeSec) {
    const toCfg = FILTER_PRESETS[transition.preset] ?? nat;
    const t = Math.min(1, (globalTimeSec - transition.atTimeSec) / 0.35);
    active = {
      ...toCfg,
      brightness: lerp(fromCfg.brightness, toCfg.brightness, t),
      contrast: lerp(fromCfg.contrast, toCfg.contrast, t),
      saturate: lerp(fromCfg.saturate, toCfg.saturate, t),
      sepia: lerp(fromCfg.sepia, toCfg.sepia, t),
      grayscale: lerp(fromCfg.grayscale, toCfg.grayscale, t),
      overlayAlpha: lerp(fromCfg.overlayAlpha, toCfg.overlayAlpha, t),
      vignette: lerp(fromCfg.vignette, toCfg.vignette, t),
      grain: lerp(fromCfg.grain, toCfg.grain, t),
    };
  }

  return {
    ...active,
    brightness: lerp(nat.brightness, active.brightness, safeIntensity),
    contrast: lerp(nat.contrast, active.contrast, safeIntensity),
    saturate: lerp(nat.saturate, active.saturate, safeIntensity),
    sepia: lerp(0, active.sepia, safeIntensity),
    grayscale: lerp(0, active.grayscale, safeIntensity),
    overlayAlpha: lerp(0, active.overlayAlpha, safeIntensity),
    vignette: lerp(0, active.vignette, safeIntensity),
    grain: lerp(0, active.grain, safeIntensity),
  };
}

export function buildCanvasFilterString(cfg: FilterConfig): string {
  const parts: string[] = [];
  if (Math.abs(cfg.brightness - 1) > 0.005) {
    parts.push(`brightness(${cfg.brightness.toFixed(2)})`);
  }
  if (Math.abs(cfg.contrast - 1) > 0.005) {
    parts.push(`contrast(${cfg.contrast.toFixed(2)})`);
  }
  if (Math.abs(cfg.saturate - 1) > 0.005) {
    parts.push(`saturate(${cfg.saturate.toFixed(2)})`);
  }
  if (cfg.sepia > 0.005) {
    parts.push(`sepia(${cfg.sepia.toFixed(2)})`);
  }
  if (cfg.grayscale > 0.005) {
    parts.push(`grayscale(${cfg.grayscale.toFixed(2)})`);
  }
  if (cfg.blurPx > 0.1) {
    parts.push(`blur(${cfg.blurPx.toFixed(1)}px)`);
  }
  return parts.length > 0 ? parts.join(" ") : "none";
}
