import type { CreativeStyleBlueprint, ReferenceLayoutPattern } from "@/types/referenceBlueprint";
import type { AspectRatio, MoodOption, PhotoAnimationType } from "@/types/timeline";

export type VisualAesthetic =
  | "vintage"
  | "minimal"
  | "cinematic"
  | "editorial"
  | "scrapbook"
  | "romantic"
  | "playful"
  | "nostalgic"
  | "luxury"
  | "documentary"
  | "retro-digital"
  | "soft-pastel"
  | "monochrome"
  | "celebration";

export type CompositionPattern =
  | "fullscreen"
  | "film-strip"
  | "rotating-panels"
  | "layered"
  | "polaroid"
  | "newspaper"
  | "heart-mosaic"
  | "split-screen"
  | "digital-camera"
  | "paper-envelope"
  | "photo-grid"
  | "expanding-frame"
  | "magazine"
  | "contact-sheet";

export type MotionPattern =
  | "mask-reveal"
  | "shutter-transition"
  | "photo-stacking"
  | "photo-scattering"
  | "page-turning"
  | "paper-unfolding"
  | "rotating-panels"
  | "sliding-photos"
  | "expanding-strips"
  | "cinematic-zoom"
  | "parallax"
  | "beat-driven-cuts"
  | "smooth-dissolves"
  | "typography-animation";

export type EmotionalTrait =
  | "emotional"
  | "romantic"
  | "energetic"
  | "celebratory"
  | "peaceful"
  | "funny"
  | "nostalgic"
  | "adventurous";

export type StylePublishingStatus =
  | "draft"
  | "analysed"
  | "compiled"
  | "preview_ready"
  | "needs_review"
  | "approved"
  | "published"
  | "archived";

export type TrendBadgeLabel =
  | "Trending"
  | "Newly Added"
  | "Popular in Apne Pal"
  | "Curated"
  | "Recommended";

export type DiscoveryCollectionId =
  | "all"
  | "trending"
  | "fresh-finds"
  | "cinematic-memories"
  | "retro-nostalgic"
  | "scrapbook-stories"
  | "celebrations"
  | "soft-emotional"
  | "playful-moments";

export interface TrendEvidence {
  sourceId: string;
  sourceType:
    | "curated_reference"
    | "local_video"
    | "local_screenshots"
    | "developer_collection"
    | "authorized_public_metadata"
    | "official_platform_api";
  authorizedUrl?: string;
  observedDate: string; // ISO date
  usageNotes?: string;
  hasVerifiedPopularitySignal: boolean;
  popularityScore: number; // 0..1 (0 when no verified signal)
  recencyScore: number; // 0..1
}

export interface StyleCapabilities {
  supportedAspectRatios: AspectRatio[];
  supportedMediaTypes: Array<"image" | "video">;
  minMediaCount: number;
  recommendedMediaCount: number;
  maxMediaCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  supportsCollageFallback: boolean;
  supportsBeatSync: boolean;
}

export interface StyleQualityReport {
  passed: boolean;
  score: number; // 0..100
  errors: string[];
  warnings: string[];
  checkedAt: string;
  requiresHumanApproval: true;
}

export interface StyleVersion {
  version: number;
  createdAt: string;
  blueprint: CreativeStyleBlueprint;
  changeNote: string;
}

export interface StyleFamily {
  familyId: string;
  name: string;
  primaryLayout: ReferenceLayoutPattern;
  styleIds: string[];
}

export interface CreativeStyle {
  id: string;
  name: string;
  familyId: string;
  sourceKind: "flagship" | "curated_blueprint" | "compiled_composition";
  collectionId: DiscoveryCollectionId;
  badgeLabel: TrendBadgeLabel;
  status: StylePublishingStatus;
  version: number;
  versions: StyleVersion[];
  blueprint: CreativeStyleBlueprint;
  capabilities: StyleCapabilities;
  compatibleOccasions: string[];
  mood: MoodOption;
  visualAesthetics: VisualAesthetic[];
  compositionPatterns: CompositionPattern[];
  motionPatterns: MotionPattern[];
  emotionalTraits: EmotionalTrait[];
  previewAssetUrl: string;
  previewVideoUrl?: string;
  accentColor: string;
  trendEvidence?: TrendEvidence;
  qualityReport?: StyleQualityReport;
}

export interface CuratedTrendCandidate {
  id: string;
  title: string;
  description: string;
  sourceType: TrendEvidence["sourceType"];
  authorizedUrl?: string;
  observedDate: string;
  occasions: string[];
  mood: MoodOption;
  openingMotion: PhotoAnimationType;
  middleMotion: PhotoAnimationType;
  highlightMotion: PhotoAnimationType;
  endingMotion: PhotoAnimationType;
  layoutPattern: ReferenceLayoutPattern;
  durationSec: number;
  isVintage?: boolean;
  isPastel?: boolean;
  isDarkCinematic?: boolean;
  hasVerifiedPopularitySignal?: boolean;
  usageNotes?: string;
}

export interface TrendSourceProvider {
  readonly id: string;
  readonly name: string;
  readonly sourceType: TrendEvidence["sourceType"];
  readonly requiresAuth: boolean;
  fetchCandidates(): Promise<CuratedTrendCandidate[]>;
}

export interface DiscoveryJobConfig {
  sourceIds: string[];
  maxCandidates: number;
  similarityThreshold: number; // 0..1
}

export interface DiscoveryJobResult {
  ranAt: string;
  candidatesInspected: number;
  createdDraftIds: string[];
  skippedDuplicateIds: string[];
  rejectedQualityIds: string[];
}
