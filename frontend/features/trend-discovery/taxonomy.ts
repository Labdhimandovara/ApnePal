import type { CreativeStyleBlueprint, ReferenceLayoutPattern } from "@/types/referenceBlueprint";
import type { PhotoAnimationType } from "@/types/timeline";
import type {
  CompositionPattern,
  DiscoveryCollectionId,
  EmotionalTrait,
  MotionPattern,
  VisualAesthetic,
} from "@/types/trendDiscovery";

export function mapLayoutToCompositionPatterns(
  layouts: ReferenceLayoutPattern[]
): CompositionPattern[] {
  const out = new Set<CompositionPattern>();
  for (const l of layouts) {
    switch (l) {
      case "film-strip":
        out.add("film-strip");
        break;
      case "polaroid":
        out.add("polaroid");
        break;
      case "split-screen":
        out.add("split-screen");
        break;
      case "photo-grid":
      case "multi-panel":
        out.add("photo-grid");
        break;
      case "circular-heart":
        out.add("heart-mosaic");
        break;
      case "editorial":
        out.add("magazine");
        break;
      case "layered":
      case "collage":
        out.add("layered");
        break;
      case "framed":
        out.add("expanding-frame");
        break;
      default:
        out.add("fullscreen");
    }
  }
  if (out.size === 0) out.add("fullscreen");
  return Array.from(out);
}

export function mapAnimationsToMotionPatterns(
  anims: PhotoAnimationType[]
): MotionPattern[] {
  const out = new Set<MotionPattern>();
  for (const a of anims) {
    switch (a) {
      case "horizontal-strip-expand":
      case "vertical-strip-expand":
        out.add("expanding-strips");
        break;
      case "film-shutter":
        out.add("shutter-transition");
        break;
      case "photo-stack":
        out.add("photo-stacking");
        break;
      case "photo-scatter":
      case "photo-gather":
        out.add("photo-scattering");
        break;
      case "page-turn":
        out.add("page-turning");
        break;
      case "paper-unfold":
        out.add("paper-unfolding");
        break;
      case "sliding-panel":
      case "slide-in":
        out.add("sliding-photos");
        break;
      case "smooth-parallax":
        out.add("parallax");
        break;
      case "mask-expand":
      case "curtain-reveal":
      case "circular-reveal":
        out.add("mask-reveal");
        break;
      default:
        out.add("cinematic-zoom");
    }
  }
  if (out.size === 0) out.add("cinematic-zoom");
  return Array.from(out);
}

export function classifyBlueprintTaxonomy(blueprint: CreativeStyleBlueprint): {
  visualAesthetics: VisualAesthetic[];
  compositionPatterns: CompositionPattern[];
  motionPatterns: MotionPattern[];
  emotionalTraits: EmotionalTrait[];
  collectionId: DiscoveryCollectionId;
} {
  const aesthetics = new Set<VisualAesthetic>();
  const p = blueprint.stylePalette;
  if (p.isVintage) aesthetics.add("vintage");
  if (p.isDarkCinematic) aesthetics.add("cinematic");
  if (p.isPastel) aesthetics.add("soft-pastel");
  if (p.isMonochrome) aesthetics.add("monochrome");

  if (blueprint.visualMood === "nostalgic") aesthetics.add("nostalgic");
  if (blueprint.visualMood === "energetic" || blueprint.visualMood === "fun") {
    aesthetics.add("playful");
    aesthetics.add("celebration");
  }
  if (blueprint.visualMood === "emotional") aesthetics.add("romantic");
  if (blueprint.visualMood === "elegant") aesthetics.add("editorial");
  if (aesthetics.size === 0) aesthetics.add("minimal");

  const compositionPatterns = mapLayoutToCompositionPatterns(
    blueprint.layoutPatterns
  );
  const motionPatterns = mapAnimationsToMotionPatterns(
    blueprint.motionPrimitives
  );

  const emotionalTraits = new Set<EmotionalTrait>();
  if (blueprint.visualMood === "emotional") emotionalTraits.add("emotional");
  if (blueprint.visualMood === "nostalgic") emotionalTraits.add("nostalgic");
  if (blueprint.visualMood === "energetic") emotionalTraits.add("energetic");
  if (blueprint.visualMood === "fun") {
    emotionalTraits.add("funny");
    emotionalTraits.add("celebratory");
  }
  if (blueprint.visualMood === "cinematic" || blueprint.visualMood === "elegant") {
    emotionalTraits.add("romantic");
  }
  if (emotionalTraits.size === 0) emotionalTraits.add("peaceful");

  let collectionId: DiscoveryCollectionId = "fresh-finds";
  if (aesthetics.has("vintage") || aesthetics.has("nostalgic")) {
    collectionId = "retro-nostalgic";
  } else if (
    compositionPatterns.includes("polaroid") ||
    compositionPatterns.includes("layered")
  ) {
    collectionId = "scrapbook-stories";
  } else if (aesthetics.has("cinematic") || aesthetics.has("editorial")) {
    collectionId = "cinematic-memories";
  } else if (emotionalTraits.has("celebratory") || emotionalTraits.has("energetic")) {
    collectionId = "celebrations";
  } else if (emotionalTraits.has("emotional") || emotionalTraits.has("romantic")) {
    collectionId = "soft-emotional";
  } else if (emotionalTraits.has("funny")) {
    collectionId = "playful-moments";
  }

  return {
    visualAesthetics: Array.from(aesthetics),
    compositionPatterns,
    motionPatterns,
    emotionalTraits: Array.from(emotionalTraits),
    collectionId,
  };
}
