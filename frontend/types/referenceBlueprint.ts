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
  /** Phase 9.2 Structural Fidelity Metrics */
  slotCountMatchRate?: number; // 0..1
  meanIoU?: number; // 0..1
  boundaryAccuracy?: number; // 0..1
  layerOrderScore?: number; // 0..1
  aspectRatioScore?: number; // 0..1
  slotPersistenceScore?: number; // 0..1
  mediaReplacementTimingScore?: number; // 0..1
  textPlacementScore?: number; // 0..1
  overallStructuralFidelity?: number; // 0..1
  passed?: boolean;
  /** Reference Reconstruction 2.0 independent & per-dimension fidelity metrics */
  layoutFidelity?: number;
  motionFidelity?: number;
  timingFidelity?: number;
  transitionFidelity?: number;
  textFidelity?: number;
  framePixelIoU?: number;
  frameEdgeOverlap?: number;
  evaluationMode?: "blueprint" | "rendered-frames";
  /** Temporal analysis & element-level fidelity metrics */
  sceneBoundaryErrorSec?: number;
  elementPositionError?: number;
  elementSizeError?: number;
  elementTimingErrorSec?: number;
  motionTrajectoryError?: number;
  visualSimilarity?: number;
  unsupportedElements?: Array<{
    elementId: string;
    kind: string;
    reason: string;
    confidence: number;
  }>;
  /** Full-frame composition completeness metrics */
  missingElementCount?: number;
  spuriousElementCount?: number;
  compositionCompletenessScore?: number;
  backgroundColorError?: number;
  missingRegions?: Array<{
    timestampSec: number;
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
  }>;
  /** Separate per-dimension independent validation scores (0..1) */
  elementDetectionScore?: number;
  elementPositionSizeScore?: number;
  timingAccuracyScore?: number;
  geometryInterpolationScore?: number;
  layerOrderOverlapScore?: number;
  duplicateDetectionCount?: number;
  unresolvedIdentityConflicts?: number;
  rawDetectionCount?: number;
  uniqueVisualElementCount?: number;
  slotCreationReasons?: Array<{
    slotId: string;
    reason: string;
    startTimeSec: number;
    endTimeSec: number;
  }>;
  timestampDiagnostics?: Array<{
    timeSec: number;
    groundTruthVisualElements: number;
    detectedVisualElements: number;
    replaceableMediaSlots: number;
    renderingLayers: number;
    matchedIdentities: string[];
    unmatchedElements: string[];
    duplicateOrConflictingIdentities: string[];
    mismatchReasons: string[];
  }>;
}

export interface TemporalPrecisionInfo {
  sourceFps: number | null;
  isVariableFrameRate: boolean;
  precisionMode: "source-frame" | "estimated";
  meanSeekJitterSec: number;
  sampledTimestampsSec: number[];
  adaptiveRefinementCount: number;
}

export interface TemporalTransitionDetail {
  type: ReferenceTransitionType;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  overlapStartSec?: number;
  overlapEndSec?: number;
  direction?: "left" | "right" | "up" | "down" | "in" | "out";
  easing: EasingFunctionName;
  confidence: number;
}

export type TrackedElementKind =
  | "media"
  | "text"
  | "background"
  | "shape"
  | "ui"
  | "object"
  | "procedural";

export interface TrackedElementMotionPoint {
  timeSec: number;
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  opacity: number;
  easing: EasingFunctionName;
}

export interface TrackedElementAnimation {
  type: "none" | "fade" | "slide" | "zoom" | "wipe" | "pop" | "rotate";
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  easing: EasingFunctionName;
  params: {
    dx?: number;
    dy?: number;
    fromScale?: number;
    toScale?: number;
    fromOpacity?: number;
    toOpacity?: number;
    fromRotationDeg?: number;
    toRotationDeg?: number;
  };
}

export interface TrackedElement {
  elementId: string;
  kind: TrackedElementKind;
  isReplaceableMedia: boolean;
  slotIndex?: number;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  layerOrder: number;
  opacity: number;
  scale: number;
  rotationDeg: number;
  motionPath: TrackedElementMotionPoint[];
  entryAnimation: TrackedElementAnimation;
  exitAnimation: TrackedElementAnimation;
  dominantColor?: string;
  textHint?: string;
  maskType?: LayerMaskType;
  confidence: number;
  supported: boolean;
  unsupportedReason?: string;
}

export interface FrameLayoutReconstruction {
  timestampSec: number;
  precision: "source-frame" | "estimated";
  background: {
    color: string;
    isGradient: boolean;
  };
  visibleElements: Array<{
    elementId: string;
    kind: TrackedElementKind;
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
    layerOrder: number;
    opacity: number;
    scale: number;
    rotationDeg: number;
    clipped: boolean;
    maskType: LayerMaskType;
  }>;
}

export interface LayoutSlotEvent {
  timeSec: number;
  endTimeSec: number;
  mediaIndex: number;
  transitionIn: ReferenceTransitionType;
  confidence: number;
}

export interface LayoutSlotGeometryKeyframe {
  timeSec: number;
  x: number; // normalized center 0..1
  y: number; // normalized center 0..1
  widthNorm: number; // 0..1
  heightNorm: number; // 0..1
  rotationDeg: number;
  opacity: number;
  clipProgress: number; // 0..1
  easing: EasingFunctionName;
}

export interface LayoutLockedSlot {
  slotId: string;
  slotIndex: number;
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  aspectRatio: number;
  rotationDeg: number;
  activeRange: {
    startTimeSec: number;
    endTimeSec: number;
  };
  geometryKeyframes: LayoutSlotGeometryKeyframe[];
  mediaAssignments: LayoutSlotEvent[];
  clippingMask: ExtractedMaskGeometry;
  zIndex: number;
  parentCompositionId: string;
  motionTrajectory: {
    tx: number;
    ty: number;
    scale: number;
    rotationDeg: number;
    easing: EasingFunctionName;
  };
  transitionIn: ReferenceTransitionType;
  transitionOut: ReferenceTransitionType;
  preferredOrientation: "portrait" | "landscape" | "square" | "any";
  confidence: number;
  /** Continuous scrolling conveyor keyframes (optional) */
  scrollDirection?: "up" | "down" | "left" | "right";
  /** Reference Reconstruction 2.0 video-in-slot & perspective metadata */
  mediaType?: "image" | "video" | "any";
  isVideoSlot?: boolean;
  internalMotionScore?: number;
  perspectiveSkew?: { rxDeg: number; ryDeg: number };
}

export interface ExtractedTextOverlay {
  id: string;
  text: string;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  fontCategory: "serif" | "sans" | "handwritten";
  fontSizeNorm: number;
  color: string;
  alignment: "left" | "center" | "right";
  opacity: number;
  startTimeSec: number;
  endTimeSec: number;
  animation: "fade-in" | "letter-reveal" | "slide-up" | "none";
  confidence: number;
}

export interface LayoutTimelineSample {
  timeSec: number;
  visibleSlotIds: string[];
  regions: Array<{
    slotId: string;
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
    zIndex: number;
  }>;
}

export interface UncertainExtractionInfo {
  isUncertain: boolean;
  reason: string;
  unsupportedEffects: string[];
  allowManualBoundaryEdit: boolean;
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
  transitionDetail?: TemporalTransitionDetail;
  overlappingWithPrevSec?: number;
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
  /** Phase 9.2 Layout-Locked Reference Template Extraction extensions */
  layoutLockedSlots?: LayoutLockedSlot[];
  layoutTimelineSamples?: LayoutTimelineSample[];
  extractedTextOverlays?: ExtractedTextOverlay[];
  durationExceedsLimit?: boolean;
  supportedMaxDurationSec?: number;
  selectedSegmentStartSec?: number;
  selectedSegmentEndSec?: number;
  uncertainExtraction?: UncertainExtractionInfo;
  /** Reference Reconstruction 2.0 hybrid validation & refinement tracking */
  proceduralOverlays?: Array<{
    kind: "streaming-intro" | "streaming-profile-hud" | "streaming-hero-hud";
    startTimeSec: number;
    endTimeSec: number;
    text?: string;
    zIndex: number;
  }>;
  hybridValidationSummary?: {
    usedMultimodal: boolean;
    cvConfirmedScenes: number;
    aiAdjustedTransitions: number;
    notes: string;
  };
  refinementIterations?: number;
  /** Temporal reverse-engineering extensions */
  sourceWidth?: number;
  sourceHeight?: number;
  temporalPrecision?: TemporalPrecisionInfo;
  trackedElements?: TrackedElement[];
  frameLayouts?: FrameLayoutReconstruction[];
  /** Canonical structured editing blueprint (v2.0) */
  editingBlueprint?: ReferenceEditingBlueprint;
}

export type CanonicalBlueprintElementRole =
  | "media_slot"
  | "text"
  | "shape"
  | "background"
  | "ui_chrome"
  | "effect";

export interface CanonicalBlueprintElement {
  elementId: string;
  parentId?: string;
  sceneIds: string[];
  role: CanonicalBlueprintElementRole;
  visibleRange: { startTimeSec: number; endTimeSec: number };
  zIndex: number;
  baseBox: {
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
    rotationDeg: number;
  };
  opacity: number;
  keyframes: Array<{
    timeSec: number;
    x: number;
    y: number;
    scaleX: number;
    scaleY: number;
    rotationDeg: number;
    opacity: number;
    clipBox?: {
      widthNorm: number;
      heightNorm: number;
      cornerRadiusNorm?: number;
    };
    easing: EasingFunctionName;
  }>;
  entryAnimation: TrackedElementAnimation;
  exitAnimation: TrackedElementAnimation;
  mask?: {
    type: LayerMaskType;
    cornerRadiusNorm?: number;
  };
  mediaSlot?: {
    slotId: string;
    slotIndex: number;
    preferredOrientation: "portrait" | "landscape" | "square" | "any";
    isVideoPreferred: boolean;
    cropMode: "cover" | "contain";
  };
  textSpec?: {
    content: string;
    fontFamily: "serif" | "sans" | "handwritten";
    fontWeight: number;
    fontSizeNorm: number;
    color: string;
    alignment: "left" | "center" | "right";
    source: "ocr" | "vlm" | "placeholder";
  };
  shapeSpec?: {
    primitive: "rect" | "rounded_rect" | "pill" | "circle" | "line" | "procedural";
    fillColor?: string;
    proceduralKind?: "streaming-intro" | "streaming-profile-hud" | "streaming-hero-hud";
  };
  confidence: number;
  evidence: {
    detector: "cv_track" | "cv_collage" | "cv_split" | "ocr" | "vlm" | "procedural";
    observedFrames: number;
    firstSeenSec: number;
    lastSeenSec: number;
    uncertainReasons?: string[];
  };
  supportedByRenderer: boolean;
}

export interface CanonicalBlueprintMediaSlot {
  slotId: string;
  elementId: string;
  slotIndex: number;
  startTimeSec: number;
  endTimeSec: number;
  preferredOrientation: "portrait" | "landscape" | "square" | "any";
}

export interface ReferenceEditingBlueprint {
  version: "2.0";
  blueprintId: string;
  source: {
    width: number;
    height: number;
    contentWidth?: number;
    contentHeight?: number;
    aspectRatio: AspectRatio;
    durationSec: number;
    fps: number | null;
    isVariableFrameRate: boolean;
    precisionMode: "source-frame" | "estimated";
    contentCropBox: ContentBox;
    excludedRegions: string[];
  };
  palette: {
    backgroundColor: string;
    isDark: boolean;
    dominantColors: string[];
    filterPreset: "vintage-film" | "monochrome" | "soft-pastel" | "cinematic" | "golden-glow";
  };
  audio: {
    bpm: number;
    beatMarkersSec: number[];
  };
  scenes: Array<{
    sceneId: string;
    startTimeSec: number;
    endTimeSec: number;
    transitionIn: ReferenceTransitionType;
    confidence: number;
  }>;
  elements: CanonicalBlueprintElement[];
  mediaSlots: CanonicalBlueprintMediaSlot[];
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
  recreationMode?: ReferenceRecreationMode;
  segmentStartSec?: number;
  segmentEndSec?: number;
  customSlotBounds?: Record<string, ContentBox>;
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
