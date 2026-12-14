import type { CreativeStyle, StyleQualityReport } from "@/types/trendDiscovery";
import type { PhotoAnimationType, VideoProjectTimeline } from "@/types/timeline";

const SUPPORTED_ANIMATIONS = new Set<PhotoAnimationType>([
  "slow-zoom-in",
  "slow-zoom-out",
  "pan-left",
  "pan-right",
  "pan-up",
  "pan-down",
  "gentle-rotate",
  "pop-in",
  "slide-in",
  "ken-burns",
  "soft-focus-reveal",
  "floating",
  "film-shutter",
  "paper-unfold",
  "photo-stack",
  "sliding-panel",
  "curtain-reveal",
  "circular-reveal",
  "photo-scatter",
  "photo-gather",
  "page-turn",
  "smooth-parallax",
  "mask-expand",
  "gentle-spring",
  "horizontal-strip-expand",
  "vertical-strip-expand",
]);

function hexBrightness(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 128;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Evaluates a CreativeStyle (and optional compiled VideoProjectTimeline) for
 * technical validity, readability, pacing, and accessibility.
 */
export function evaluateStyleQuality(
  style: CreativeStyle,
  timeline?: VideoProjectTimeline
): StyleQualityReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let score = 100;

  const bp = style.blueprint;

  if (!style.name.trim()) {
    errors.push("Style name is missing.");
    score -= 25;
  }

  if (bp.scenes.length === 0) {
    errors.push("Style blueprint has zero scenes.");
    score -= 40;
  }

  if (
    bp.recommendedOutputDurationSec < 5 ||
    bp.recommendedOutputDurationSec > 30
  ) {
    errors.push(
      `Duration (${bp.recommendedOutputDurationSec}s) is outside the 5–30s limit.`
    );
    score -= 25;
  }

  for (const anim of bp.motionPrimitives) {
    if (!SUPPORTED_ANIMATIONS.has(anim)) {
      errors.push(`Unsupported animation primitive: ${anim}`);
      score -= 20;
    }
  }

  // Check transition frequency & insufficient viewing time
  const shortScenes = bp.scenes.filter((s) => s.durationSec < 0.45);
  if (shortScenes.length > 0) {
    warnings.push(
      `${shortScenes.length} scene(s) are shorter than 0.45s and may feel too fast.`
    );
    score -= 10;
  }

  // Check excessive flashing
  const flashCount = bp.scenes.filter(
    (s) => s.transitionIn === "flash"
  ).length;
  if (flashCount > 3) {
    warnings.push(
      `Contains ${flashCount} flash transitions; consider reducing flashes for comfort.`
    );
    score -= 12;
  }

  // Check typography contrast between background and text color
  const bgLum = hexBrightness(bp.stylePalette.backgroundColor);
  const txtLum = hexBrightness(bp.stylePalette.textColor);
  if (Math.abs(bgLum - txtLum) < 55) {
    warnings.push(
      "Typography contrast against background colour may be low."
    );
    score -= 10;
  }

  if (!style.previewAssetUrl) {
    warnings.push("Missing sample preview cover asset.");
    score -= 8;
  }

  if (timeline) {
    const emptyMediaScenes = timeline.scenes.filter(
      (s) => s.role === "photo" && s.mediaIds.length === 0
    );
    if (emptyMediaScenes.length > 0) {
      errors.push(
        `${emptyMediaScenes.length} photo scene(s) have empty media slots.`
      );
      score -= 20;
    }
    if (
      Math.abs(timeline.totalDurationSec - bp.recommendedOutputDurationSec) >
      3.5
    ) {
      warnings.push("Compiled timeline duration differs noticeably from blueprint.");
      score -= 5;
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  return {
    passed: errors.length === 0 && finalScore >= 60,
    score: finalScore,
    errors,
    warnings,
    checkedAt: new Date().toISOString(),
    requiresHumanApproval: true,
  };
}
