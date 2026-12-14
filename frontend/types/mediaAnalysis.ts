import type { MoodOption, PhotoAnimationType } from "@/types/timeline";

export type MediaOrientation = "portrait" | "landscape" | "square";

export type ExposureStatus = "normal" | "underexposed" | "overexposed";

export type QualityWarningCode =
  | "blurry"
  | "underexposed"
  | "overexposed"
  | "low_contrast"
  | "low_resolution";

export type MediaImportance = "normal" | "favourite" | "must_include";

export interface FaceBoundingBox {
  /** Normalized 0..1 coordinates relative to image width/height */
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export interface CropRegion {
  /** Normalized 0..1 crop box and focal point */
  x: number;
  y: number;
  width: number;
  height: number;
  focalX: number;
  focalY: number;
  mode: "fill" | "contain-blur";
}

export interface ColorAdjustment {
  brightness: number; // 0.75 .. 1.35 (1 = neutral)
  contrast: number; // 0.8 .. 1.35 (1 = neutral)
  saturation: number; // 0 .. 1.35 (1 = neutral)
  warmth: number; // -0.25 .. 0.25 (0 = neutral)
  isMonochromeSource?: boolean;
}

export interface MediaAnalysisResult {
  mediaId: string;
  mediaType: "image" | "video";
  width: number;
  height: number;
  aspectRatio: number;
  orientation: MediaOrientation;
  durationSec?: number;
  faces: FaceBoundingBox[];
  faceCount: number;
  subjectRegion: CropRegion;
  sharpnessScore: number; // 0..100
  brightnessScore: number; // 0..100
  contrastScore: number; // 0..100
  exposureStatus: ExposureStatus;
  colorPalette: string[];
  similarityFingerprint: string; // 64-bit dHash hex
  captureTimestampMs?: number;
  recommendedCrop: CropRegion;
  qualityWarnings: QualityWarningCode[];
  recommendedColorAdjustment: ColorAdjustment;
  userDescription?: string;
  importance: MediaImportance;
  analysisConfidence: number; // 0..1
}

export interface DuplicateGroup {
  id: string;
  representativeId: string;
  memberIds: string[];
  similarity: number; // 0..1
}

export interface AudioAnalysisResult {
  trackId: string;
  tempoBpm: number;
  beatTimestampsSec: number[];
  onsetTimestampsSec: number[];
  energyProfile: number[]; // normalized 0..1 per ~0.5s window
  quietSectionsSec: Array<{ startSec: number; endSec: number }>;
  confidence: number; // 0..1
  durationSec: number;
}

export type StorytellingPattern =
  | "childhood-to-present"
  | "wedding-to-anniversary"
  | "friendship-journey"
  | "family-memories"
  | "travel-diary"
  | "birthday-celebration"
  | "graduation-journey"
  | "romantic-memories"
  | "favourite-moments";

export interface SmartPreferences {
  smartCropping: boolean;
  autoEnhance: boolean;
  keepOriginalColors: boolean;
  musicSync: boolean;
  removeDuplicates: boolean;
  chronologicalOrder: boolean;
  moodOverride?: MoodOption;
}

export interface SmartCompositionPlan {
  selectedMediaIds: string[];
  orderedMediaIds: string[];
  excludedMediaIds: string[];
  openingMediaId?: string;
  closingMediaId?: string;
  sceneDurationsSec: Record<string, number>;
  cropRegionsByMediaId: Record<string, CropRegion>;
  colorAdjustmentsByMediaId: Record<string, ColorAdjustment>;
  animationsByMediaId: Record<string, PhotoAnimationType>;
  beatMarkersSec: number[];
  pacingStyle: "slow-emotional" | "medium-cinematic" | "fast-energetic";
  storytellingPattern: StorytellingPattern;
  warnings: string[];
}
