import {
  computeDHashFromImageData,
  hammingDistanceHex,
} from "@/features/media-analysis/imageMetrics";
import type { CompositionLayer } from "@/types/timeline";

export interface VideoShotSegment {
  shotId: string;
  trimStartSec: number;
  trimEndSec: number;
  durationSec: number;
  sharpnessScore: number;
  shakeScore: number;
  isBlurry: boolean;
  isExcessivelyShaky: boolean;
  isDuplicate: boolean;
  recommendedPlaybackRate: number;
  keepSegment: boolean;
  fingerprint: string;
}

export interface VideoIntelligenceSummary {
  sourceDurationSec: number;
  shots: VideoShotSegment[];
  selectedShots: VideoShotSegment[];
  removedBlurryCount: number;
  removedShakyCount: number;
  removedDuplicateCount: number;
  supportsSlowMotion: boolean;
}

export interface AudioDuckingWindow {
  startTimeSec: number;
  endTimeSec: number;
  musicVolumeMultiplier: number; // e.g. 0.32 during original speech/laughter
  originalAudioGain: number;
}

function measureFrameSharpnessAndMotion(
  frame: ImageData,
  prevFrame: ImageData | null
): { sharpness: number; motionDelta: number } {
  const { width, height, data } = frame;
  if (width < 8 || height < 8) return { sharpness: 50, motionDelta: 0 };

  let gradSum = 0;
  let gradCount = 0;
  let diffSum = 0;
  let diffCount = 0;

  const step = Math.max(1, Math.floor(Math.min(width, height) / 36));
  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const i = (y * width + x) * 4;
      const r = (y * width + (x + 1)) * 4;
      const d = ((y + 1) * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const lumR = 0.299 * data[r] + 0.587 * data[r + 1] + 0.114 * data[r + 2];
      const lumD = 0.299 * data[d] + 0.587 * data[d + 1] + 0.114 * data[d + 2];
      gradSum += Math.abs(lum - lumR) + Math.abs(lum - lumD);
      gradCount++;

      if (prevFrame) {
        diffSum +=
          (Math.abs(data[i] - prevFrame.data[i]) +
            Math.abs(data[i + 1] - prevFrame.data[i + 1]) +
            Math.abs(data[i + 2] - prevFrame.data[i + 2])) /
          3;
        diffCount++;
      }
    }
  }

  const sharpness = Math.min(100, Math.round((gradSum / Math.max(1, gradCount)) * 2.2));
  const motionDelta = diffCount > 0 ? diffSum / diffCount : 0;
  return { sharpness, motionDelta };
}

/**
 * Local-only video intelligence: detects shots, filters blurry/shaky or duplicate
 * segments, computes automatic trim windows and slow-motion / speed-ramp rates.
 */
export function analyzeVideoSegmentsFromFrames(
  frames: ImageData[],
  timestamps: number[],
  sourceDurationSec: number,
  sourceFps = 30
): VideoIntelligenceSummary {
  const supportsSlowMotion = sourceFps >= 48;
  if (frames.length === 0) {
    return {
      sourceDurationSec,
      shots: [],
      selectedShots: [],
      removedBlurryCount: 0,
      removedShakyCount: 0,
      removedDuplicateCount: 0,
      supportsSlowMotion,
    };
  }

  const frameStats = frames.map((f, idx) => ({
    t: timestamps[idx] ?? idx * (sourceDurationSec / Math.max(1, frames.length)),
    fp: computeDHashFromImageData(f),
    ...measureFrameSharpnessAndMotion(f, idx > 0 ? frames[idx - 1] : null),
  }));

  // Group frames into shots split on high inter-frame delta (> 30)
  const shotBuckets: Array<typeof frameStats> = [[]];
  for (let i = 0; i < frameStats.length; i++) {
    if (i > 0 && frameStats[i].motionDelta > 30 && shotBuckets[shotBuckets.length - 1].length >= 1) {
      shotBuckets.push([]);
    }
    shotBuckets[shotBuckets.length - 1].push(frameStats[i]);
  }

  const seenFingerprints: string[] = [];
  let removedBlurryCount = 0;
  let removedShakyCount = 0;
  let removedDuplicateCount = 0;

  const shots: VideoShotSegment[] = shotBuckets.map((bucket, idx) => {
    const tStart = bucket[0].t;
    const tEnd =
      idx < shotBuckets.length - 1
        ? shotBuckets[idx + 1][0].t
        : Math.max(tStart + 0.5, sourceDurationSec);
    const meanSharp =
      bucket.reduce((a, b) => a + b.sharpness, 0) / Math.max(1, bucket.length);
    const meanMotion =
      bucket.reduce((a, b) => a + b.motionDelta, 0) / Math.max(1, bucket.length);
    const midFp = bucket[Math.floor(bucket.length / 2)].fp;

    const isBlurry = meanSharp < 14;
    const isExcessivelyShaky = meanMotion > 26;
    const isDuplicate = seenFingerprints.some(
      (fp) => hammingDistanceHex(fp, midFp) <= 4
    );

    if (!isDuplicate) seenFingerprints.push(midFp);
    if (isBlurry) removedBlurryCount++;
    if (isExcessivelyShaky) removedShakyCount++;
    if (isDuplicate) removedDuplicateCount++;

    const keepSegment = !isBlurry && !isExcessivelyShaky && !isDuplicate;
    const dur = Math.max(0.4, Number((tEnd - tStart).toFixed(2)));
    const recommendedPlaybackRate =
      supportsSlowMotion && meanMotion < 12
        ? 0.72
        : dur > 5.0 && meanMotion < 10
          ? 1.2
          : 1.0;

    return {
      shotId: `shot-${idx + 1}`,
      trimStartSec: Number(tStart.toFixed(2)),
      trimEndSec: Number(tEnd.toFixed(2)),
      durationSec: dur,
      sharpnessScore: Math.round(meanSharp),
      shakeScore: Math.round(Math.min(100, meanMotion * 3)),
      isBlurry,
      isExcessivelyShaky,
      isDuplicate,
      recommendedPlaybackRate,
      keepSegment,
      fingerprint: midFp,
    };
  });

  const selectedShots = shots.filter((s) => s.keepSegment);
  return {
    sourceDurationSec,
    shots,
    selectedShots: selectedShots.length > 0 ? selectedShots : shots.slice(0, 1),
    removedBlurryCount,
    removedShakyCount,
    removedDuplicateCount,
    supportsSlowMotion,
  };
}

/**
 * Computes automatic background music ducking windows whenever a video layer
 * preserves original speech, laughter, or applause.
 */
export function computeAudioDuckingEnvelope(
  layers: CompositionLayer[],
  baseMusicVolume = 0.75
): AudioDuckingWindow[] {
  return layers
    .filter((l) => l.kind === "media" && (l.originalAudioGain ?? 0) > 0.05)
    .map((l) => ({
      startTimeSec: l.startTimeSec,
      endTimeSec: l.endTimeSec,
      musicVolumeMultiplier: Number(Math.max(0.22, baseMusicVolume * 0.38).toFixed(2)),
      originalAudioGain: l.originalAudioGain ?? 0.85,
    }));
}

/**
 * Explicit-consent gate for optional external semantic AI video analysis.
 * Never sends personal media externally without explicit user consent.
 */
export async function requestOptionalSemanticVideoAnalysis(params: {
  consentGranted: boolean;
}): Promise<{ allowed: boolean; mode: "local_only" | "external_authorized"; message: string }> {
  if (!params.consentGranted) {
    return {
      allowed: false,
      mode: "local_only",
      message: "External AI analysis skipped (no user consent); using local on-device analysis.",
    };
  }
  return {
    allowed: true,
    mode: "external_authorized",
    message: "User consent verified for optional semantic analysis.",
  };
}
