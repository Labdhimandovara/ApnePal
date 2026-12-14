import type {
  AspectRatio,
  EasingFunctionName,
  LayerFrameStyle,
  LayerMaskType,
  MoodOption,
  PhotoAnimationType,
  TransitionType,
} from "@/types/timeline";

export type ReferenceRecreationMode =
  | "match_reference"
  | "inspired_by_reference";

export type ProceduralObjectType =
  | "none"
  | "cassette_player"
  | "digital_camera"
  | "film_strip"
  | "polaroid_frame"
  | "envelope_letter"
  | "newspaper"
  | "heart_mosaic"
  | "milestone_number";

export interface MotionKeyframe {
  timeSec: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  skewYDeg?: number;
  opacity: number;
  maskWidthNorm?: number;
  maskHeightNorm?: number;
  clipProgress: number; // 0..1
  easing: EasingFunctionName;
}

export interface ExtractedMaskGeometry {
  maskType: LayerMaskType;
  progression: Array<{
    timeSec: number;
    widthNorm: number;
    heightNorm: number;
    clipProgress: number;
  }>;
}

export interface ExtractedLayer {
  id: string;
  slotIndex?: number; // maps to user media slot
  layerType: "background" | "media" | "text" | "frame" | "object";
  x: number; // 0..1 center
  y: number; // 0..1 center
  widthNorm: number;
  heightNorm: number;
  rotationDeg: number;
  opacity: number;
  zIndex: number;
  startTimeSec: number;
  endTimeSec: number;
  frameStyle: LayerFrameStyle;
  mask: ExtractedMaskGeometry;
  keyframes: MotionKeyframe[];
  confidence: number;
}

export interface ReferenceMediaSlot {
  slotIndex: number;
  role: "opening" | "collage_tile" | "highlight" | "panel" | "closing" | "standard";
  startTimeSec: number;
  endTimeSec: number;
  preferredOrientation: "portrait" | "landscape" | "square" | "any";
  label: string;
}

export interface ReferenceFidelityReport {
  sceneTimingDeviationSec: number;
  sceneCountMatch: boolean;
  layerGeometryScore: number; // 0..1
  maskProgressionScore: number; // 0..1
  motionTrajectoryScore: number; // 0..1
  beatAlignmentScore: number; // 0..1
  deviations: string[];
  approximationsUsed: string[];
}

export type ReferenceSourceType =
  | "local_video"
  | "screen_recording"
  | "screenshots"
  | "unsupported_url";

export type ReferenceTransitionType =
  | "fade-in"
  | "fade-out"
  | "cross-dissolve"
  | "horizontal-slide"
  | "vertical-slide"
  | "zoom-in"
  | "zoom-out"
  | "expanding-frame"
  | "mask-reveal"
  | "camera-shutter"
  | "flash"
  | "rotation"
  | "paper-reveal"
  | "photo-stacking"
  | "film-strip"
  | "hard-cut"
  | "unknown";

export type ReferenceLayoutPattern =
  | "fullscreen"
  | "split-screen"
  | "multi-panel"
  | "film-strip"
  | "polaroid"
  | "photo-grid"
  | "layered"
  | "collage"
  | "circular-heart"
  | "framed"
  | "editorial";

export interface ReferenceSceneSegment {
  id: string;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  transitionIn: ReferenceTransitionType;
  transitionConfidence: number; // 0..1
  motionType: PhotoAnimationType;
  motionIntensity: number; // 0.5..2.0
  layoutPattern: ReferenceLayoutPattern;
  dominantColors: string[];
  isOpening?: boolean;
  isClosing?: boolean;
}

export interface StylePalette {
  dominantColors: string[];
  backgroundColor: string;
  textColor: string;
  temperature: "warm" | "cool" | "neutral";
  brightness: number; // 0..100
  contrast: number; // 0..100
  saturation: number; // 0..100
  isMonochrome: boolean;
  isPastel: boolean;
  isVintage: boolean;
  isDarkCinematic: boolean;
}

export interface TypographySpec {
  hasOpeningTitle: boolean;
  hasClosingMessage: boolean;
  position: "top" | "center" | "bottom";
  fontCategory: "serif" | "sans";
  textColor: string;
  entranceTimingSec: number;
}

export interface ContentBox {
  xNorm: number; // 0..1
  yNorm: number; // 0..1
  widthNorm: number; // 0..1
  heightNorm: number; // 0..1
}

export interface ContentRegionDetection {
  isScreenRecording: boolean;
  detectedPlatformHint:
    | "instagram-reels"
    | "youtube-shorts"
    | "phone-screen"
    | "none";
  contentBox: ContentBox;
  contentAspectRatio: AspectRatio;
  excludedRegions: string[];
  confidence: number;
}

export interface PersistentTitleSpec {
  primaryText: string;
  secondaryLine?: string;
  subtitleText?: string;
  color: string;
  fontCategory: "serif" | "sans" | "handwritten";
  startTimeSec: number;
  endTimeSec: number;
  revealDurationSec: number;
  xNorm: number;
  yNorm: number;
}

export interface ProgressiveCollagePanel {
  id: string;
  slotIndex: number;
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  appearanceTimeSec: number;
  disappearanceTimeSec: number;
  zIndex: number;
  revealAnimation: "fade-in" | "pop-in" | "slide-up" | "zoom-in";
  opacity: number;
}

export interface BlueprintConfidenceScores {
  sceneDetection: number;
  transitionClassification: number;
  motionAnalysis: number;
  layoutAnalysis: number;
  overall: number;
}

/**
 * Programmable CreativeStyleBlueprint extracted locally from a reference video
 * or reference screenshots. Contains zero copied frames, assets, or code.
 */
export interface CreativeStyleBlueprint {
  blueprintId: string;
  sourceType: ReferenceSourceType;
  referenceDurationSec: number;
  recommendedOutputDurationSec: number; // 5..30
  aspectRatio: AspectRatio;
  visualMood: MoodOption;
  stylePalette: StylePalette;
  scenes: ReferenceSceneSegment[];
  layoutPatterns: ReferenceLayoutPattern[];
  motionPrimitives: PhotoAnimationType[];
  transitionSequence: TransitionType[];
  beatMarkersSec: number[];
  suggestedBpm: number;
  typography: TypographySpec;
  openingStructure: string;
  closingStructure: string;
  recommendedMediaCount: number;
  compatibleMediaTypes: Array<"image" | "video">;
  confidenceScores: BlueprintConfidenceScores;
  unsupportedCharacteristics: string[];
  recommendedApproximations: string[];
  summaryText: string;
  /** Phase 7.5 High-Fidelity Reverse-Engineered Animation Blueprint */
  recreationMode?: ReferenceRecreationMode;
  proceduralObjects?: ProceduralObjectType[];
  extractedLayers?: ExtractedLayer[];
  mediaSlots?: ReferenceMediaSlot[];
  fidelityReport?: ReferenceFidelityReport;
  enhancedMultimodalUsed?: boolean;
  /** Screen recording & Progressive Collage Assembly extensions */
  detectedContentRegion?: ContentRegionDetection;
  isProgressiveCollage?: boolean;
  persistentTitle?: PersistentTitleSpec;
  progressivePanels?: ProgressiveCollagePanel[];
  closingClipStartSec?: number;
}

export interface RecreationPreferences {
  keepTransitions: boolean;
  keepSpeed: boolean;
  keepColors: boolean;
  keepLayout: boolean;
  keepOpening: boolean;
  keepEnding: boolean;
  simplerMode: boolean;
  customDurationSec?: number;
  moodOverride?: MoodOption;
  aspectRatioOverride?: AspectRatio;
  customContentBox?: ContentBox;
}

/**
 * Extensible provider interface for future authorized reference URL sources.
 */
export interface ReferenceSourceProvider {
  readonly id: string;
  canHandle(input: File[] | string): boolean;
  validateSource(input: File[] | string): {
    valid: boolean;
    error?: string;
    sourceType: ReferenceSourceType;
  };
}
