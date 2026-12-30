export type AspectRatio = "9:16" | "1:1" | "16:9" | "4:5";

export type AdaptationMode =
  | "smart_adjust"
  | "keep_duration"
  | "adjust_duration";

export type SpeedPreset = "slow" | "normal" | "fast";

export type MoodOption =
  | "emotional"
  | "cinematic"
  | "energetic"
  | "elegant"
  | "nostalgic"
  | "fun";

export type PhotoAnimationType =
  | "slow-zoom-in"
  | "slow-zoom-out"
  | "pan-left"
  | "pan-right"
  | "pan-up"
  | "pan-down"
  | "gentle-rotate"
  | "pop-in"
  | "slide-in"
  | "ken-burns"
  | "soft-focus-reveal"
  | "floating"
  | "film-shutter"
  | "paper-unfold"
  | "photo-stack"
  | "sliding-panel"
  | "curtain-reveal"
  | "circular-reveal"
  | "photo-scatter"
  | "photo-gather"
  | "page-turn"
  | "smooth-parallax"
  | "mask-expand"
  | "gentle-spring"
  | "horizontal-strip-expand"
  | "vertical-strip-expand";

export type TransitionType =
  | "fade"
  | "cross-dissolve"
  | "slide"
  | "zoom"
  | "wipe"
  | "film-cut"
  | "hard-cut";

export type TextAnimationType =
  | "fade-in"
  | "slide-up"
  | "typewriter"
  | "letter-reveal"
  | "gentle-scale"
  | "cinematic-reveal";

export type SceneRole = "intro" | "photo" | "collage" | "text" | "outro";

export type SceneLayoutMode =
  | "fullscreen"
  | "framed-blur"
  | "scrapbook"
  | "split-screen"
  | "collage";

export type ColorGradePreset =
  | "none"
  | "warm-golden"
  | "direct-flash"
  | "nostalgic-film"
  | "soft-ivory";

export type FilterPreset =
  | "vintage-film"
  | "retro-flash"
  | "golden-glow"
  | "dreamy-pink"
  | "cinematic"
  | "monochrome"
  | "soft-pastel"
  | "warm-editorial"
  | "digital-camera"
  | "neutral-luxury"
  | "natural";

export type StationeryTheme = "ivory" | "dusty-rose" | "warm-beige" | "dark";
export type MosaicShape = "heart" | "circle" | "star" | "initial";

export type EasingFunctionName =
  | "linear"
  | "ease-out-cubic"
  | "ease-in-out-sine"
  | "spring-pop";

export type LayerFrameStyle =
  | "none"
  | "polaroid"
  | "editorial-border"
  | "film-strip";

export type LayerMaskType =
  | "none"
  | "rounded"
  | "circle"
  | "wipe-up"
  | "wipe-left"
  | "horizontal-window"
  | "vertical-window"
  | "heart"
  | "torn-paper"
  | "pill";

export interface CompositionKeyframe {
  timeOffsetSec: number;
  x: number; // normalized 0..1 center X
  y: number; // normalized 0..1 center Y
  scale: number;
  rotationDeg: number;
  opacity: number;
  clipProgress: number; // 0..1
  maskWidthNorm?: number; // independent mask width 0..1
  maskHeightNorm?: number; // independent mask height 0..1
  skewYDeg?: number; // 3D perspective foreshortening
  easing: EasingFunctionName;
}

export interface CompositionLayer {
  id: string;
  /** Traceable link to the upstream Visual Element ID */
  sourceElementId?: string;
  /** Traceable link to the Replaceable Media Slot ID (only for replaceable media) */
  slotId?: string;
  kind:
    | "background"
    | "media"
    | "text"
    | "shape"
    | "grain"
    | "flash"
    | "cassette"
    | "envelope"
    | "viewfinder"
    | "newspaper"
    | "film-strip-frame"
    | "instant-camera"
    | "light-leak"
    | "journal-page"
    | "washi-tape"
    | "double-exposure"
    | "streaming-intro"
    | "streaming-profile-hud"
    | "streaming-hero-hud"
    | "streaming-player-hud"
    | "date-calendar-hud";
  zIndex: number;
  startTimeSec: number;
  endTimeSec: number;
  widthNorm: number;
  heightNorm: number;
  mediaId?: string;
  sourceTrimStartSec?: number;
  sourceTrimEndSec?: number;
  playbackRate?: number;
  originalAudioGain?: number; // 0..1
  blendMode?: "normal" | "screen" | "overlay" | "multiply";
  crop?: SceneCrop;
  frameStyle?: LayerFrameStyle;
  mask?: LayerMaskType;
  filterPreset?: FilterPreset;
  filterIntensity?: number; // 0..1
  filterTransitionTo?: {
    preset: FilterPreset;
    atTimeSec: number;
  };
  backgroundColor?: string;
  text?: string;
  secondaryText?: string;
  stationeryTheme?: StationeryTheme;
  textStyle?: SceneTextStyle;
  keyframes: CompositionKeyframe[];
  /** Independently identifiable child elements exposed by composite/procedural layers */
  childElements?: Array<{
    id: string;
    kind: "media" | "text" | "shape" | "ui";
    x: number;
    y: number;
    widthNorm: number;
    heightNorm: number;
    zIndex: number;
    startTimeSec: number;
    endTimeSec: number;
    keyframes?: CompositionKeyframe[];
  }>;
}

export interface SceneLayer {
  id: string;
  kind: "background" | "image" | "video" | "overlay" | "text";
  zIndex: number;
  opacity: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  scale: number;
  rotationDeg: number;
  easing: EasingFunctionName;
  mediaId?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackRate?: number;
  locked?: boolean;
  focalX?: number;
  focalY?: number;
  containBlur?: boolean;
  colorAdjustment?: {
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
  };
}

export interface SceneTextStyle {
  fontFamily: "serif" | "sans";
  color: string;
  position: "top" | "center" | "bottom";
  animation: TextAnimationType;
  sizeScale: number;
}

export interface SceneCrop {
  mode: "cover" | "contain";
  focalX: number; // 0..1
  focalY: number; // 0..1
  scale: number;
}

export interface TimelineScene {
  id: string;
  role: SceneRole;
  mediaIds: string[];
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  animation: PhotoAnimationType;
  animationSpeed: number; // 0.5..2.0
  transition: TransitionType;
  transitionDurationSec: number;
  textOverlay: string;
  textStyle: SceneTextStyle;
  backgroundColor: string;
  crop: SceneCrop;
  locked: boolean;
  layout?: SceneLayoutMode;
  colorGrade?: ColorGradePreset;
  filmGrain?: boolean;
  lightLeak?: boolean;
  letterbox?: boolean;
  flashOnEntry?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackRate?: number;
  muteOriginalAudio?: boolean;
  clipVolume?: number;
  focalX?: number;
  focalY?: number;
  containBlur?: boolean;
  colorAdjustment?: {
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
  };
  layers?: SceneLayer[];
}

export interface TimelineMusic {
  trackId: string | null;
  trackTitle: string;
  sourceUrl: string | null;
  isCustomUpload: boolean;
  volume: number; // 0..1
  startOffsetSec?: number; // selected start timestamp inside the music track
  fadeInSec?: number;
  fadeOutSec: number;
  audioDuckingApplied?: boolean;
  originalAudioPreserved?: boolean;
  originalAudioVolume?: number; // 0..1
  muteOriginalAudio?: boolean;
  beatMarkersSec: number[];
}

export interface VideoProjectTimeline {
  projectId: string;
  templateId: string;
  occasion: string;
  videoTitle: string;
  mood: MoodOption;
  aspectRatio: AspectRatio;
  resolution: {
    width: number;
    height: number;
  };
  fps: number;
  totalDurationSec: number;
  adaptationMode: AdaptationMode;
  adaptationNotice: string | null;
  globalSpeed: SpeedPreset;
  introSpeedMultiplier: number; // independent opening speed 0.5..2.0
  filterPreset?: FilterPreset;
  filterIntensity?: number; // 0..1
  recipientName?: string;
  milestoneNumber?: number;
  dateLabel?: string;
  stationeryTheme?: StationeryTheme;
  mosaicShape?: MosaicShape;
  reducedFlash?: boolean;
  scenes: TimelineScene[];
  compositionLayers?: CompositionLayer[];
  flashTimesSec?: number[];
  music: TimelineMusic;
}

export interface MusicTrackOption {
  id: string;
  title: string;
  artist?: string;
  mood: string;
  category?: string;
  categories?: string[];
  durationSec: number;
  defaultStartSec?: number;
  tempoBpm: number;
  fileUrl: string;
  sourceUrl?: string;
  licenseNote: string;
  licenseUrl?: string;
  attributionRequired?: boolean;
  beatMarkersSec: number[];
}
