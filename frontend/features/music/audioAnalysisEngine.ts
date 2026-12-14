import type { AudioAnalysisResult } from "@/types/mediaAnalysis";

const audioCache = new Map<string, AudioAnalysisResult>();

/**
 * Generates deterministic fallback beat markers when Web Audio API is unavailable
 * or beat detection confidence is low.
 */
export function buildFallbackBeats(
  trackId: string,
  bpm = 96,
  durationSec = 30
): AudioAnalysisResult {
  const safeBpm = Math.max(60, Math.min(160, bpm));
  const interval = 60 / safeBpm;
  const beats: number[] = [];
  for (let t = 0.5; t < durationSec; t += interval) {
    beats.push(Number(t.toFixed(2)));
  }
  return {
    trackId,
    tempoBpm: safeBpm,
    beatTimestampsSec: beats,
    onsetTimestampsSec: beats,
    energyProfile: Array.from({ length: Math.ceil(durationSec * 2) }, () => 0.55),
    quietSectionsSec: [],
    confidence: 0.45,
    durationSec,
  };
}

/**
 * Signal-processing analysis of a decoded PCM AudioBuffer using energy-flux
 * onset detection and lag autocorrelation tempo estimation (60..160 BPM).
 */
export function analyzeAudioBufferSignal(
  samples: Float32Array,
  sampleRate: number,
  trackId: string,
  fallbackBpm = 96
): AudioAnalysisResult {
  const durationSec = sampleRate > 0 ? samples.length / sampleRate : 30;
  if (samples.length < sampleRate * 0.5 || sampleRate <= 0) {
    return buildFallbackBeats(trackId, fallbackBpm, durationSec || 30);
  }

  // 20ms RMS energy windows (50 fps)
  const hop = Math.max(1, Math.floor(sampleRate * 0.02));
  const energies: number[] = [];
  let maxEnergy = 1e-6;

  for (let i = 0; i + hop <= samples.length; i += hop) {
    let sumSq = 0;
    for (let j = 0; j < hop; j++) {
      const s = samples[i + j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / hop);
    energies.push(rms);
    if (rms > maxEnergy) maxEnergy = rms;
  }

  const norm = energies.map((e) => e / maxEnergy);

  // Spectral-flux approximation via positive energy differences
  const flux: number[] = [0];
  for (let i = 1; i < norm.length; i++) {
    flux.push(Math.max(0, norm[i] - norm[i - 1]));
  }

  // Peak picking with local adaptive threshold
  const onsets: number[] = [];
  const win = 8; // +/-160ms
  for (let i = 2; i < flux.length - 2; i++) {
    const start = Math.max(0, i - win);
    const end = Math.min(flux.length, i + win + 1);
    let localSum = 0;
    for (let k = start; k < end; k++) localSum += flux[k];
    const localMean = localSum / (end - start);

    if (
      flux[i] > localMean * 1.45 &&
      flux[i] > 0.05 &&
      flux[i] >= flux[i - 1] &&
      flux[i] >= flux[i + 1]
    ) {
      const t = Number((i * 0.02).toFixed(2));
      if (onsets.length === 0 || t - onsets[onsets.length - 1] >= 0.28) {
        onsets.push(t);
      }
    }
  }

  // Lag autocorrelation on flux for tempo in 60..160 BPM
  let bestBpm = fallbackBpm;
  let bestCorr = 0;
  for (let bpm = 60; bpm <= 160; bpm += 2) {
    const lag = Math.round((60 / bpm) / 0.02);
    let corr = 0;
    for (let i = 0; i + lag < flux.length; i++) {
      corr += flux[i] * flux[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestBpm = bpm;
    }
  }

  const beatInterval = 60 / bestBpm;
  const firstAnchor = onsets[0] ?? 0.5;
  const beatTimestampsSec: number[] = [];
  for (let t = firstAnchor; t < durationSec; t += beatInterval) {
    // Snap to nearby onset within 90ms when available
    const snapped = onsets.find((o) => Math.abs(o - t) <= 0.09);
    beatTimestampsSec.push(Number((snapped ?? t).toFixed(2)));
  }

  // 0.5s energy profile + quiet section detection
  const energyProfile: number[] = [];
  const quietSectionsSec: Array<{ startSec: number; endSec: number }> = [];
  const step = 25; // 25 * 20ms = 0.5s
  for (let i = 0; i < norm.length; i += step) {
    const slice = norm.slice(i, i + step);
    const avg =
      slice.reduce((acc, v) => acc + v, 0) / Math.max(1, slice.length);
    energyProfile.push(Number(avg.toFixed(2)));
    if (avg < 0.22) {
      const startSec = Number((i * 0.02).toFixed(2));
      const endSec = Number(Math.min(durationSec, (i + step) * 0.02).toFixed(2));
      const prev = quietSectionsSec[quietSectionsSec.length - 1];
      if (prev && Math.abs(prev.endSec - startSec) < 0.1) {
        prev.endSec = endSec;
      } else {
        quietSectionsSec.push({ startSec, endSec });
      }
    }
  }

  const confidence =
    onsets.length >= 4 && bestCorr > 0.02
      ? Math.min(0.95, 0.55 + Math.min(0.4, onsets.length / 40))
      : 0.45;

  return {
    trackId,
    tempoBpm: bestBpm,
    beatTimestampsSec:
      beatTimestampsSec.length >= 3
        ? beatTimestampsSec
        : buildFallbackBeats(trackId, fallbackBpm, durationSec).beatTimestampsSec,
    onsetTimestampsSec: onsets,
    energyProfile,
    quietSectionsSec,
    confidence: Number(confidence.toFixed(2)),
    durationSec: Number(durationSec.toFixed(2)),
  };
}

/**
 * Local Web Audio API analyzer for bundled tracks or user-selected local audio files.
 * Caches results per session and never uploads audio externally.
 */
export async function analyzeLocalAudioUrl(
  url: string,
  trackId: string,
  fallbackBpm = 96
): Promise<AudioAnalysisResult> {
  const cached = audioCache.get(trackId);
  if (cached) return cached;

  if (
    typeof window === "undefined" ||
    (!("AudioContext" in window) && !("webkitAudioContext" in window))
  ) {
    const fb = buildFallbackBeats(trackId, fallbackBpm, 30);
    audioCache.set(trackId, fb);
    return fb;
  }

  try {
    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      const channel = decoded.getChannelData(0);
      const analyzed = analyzeAudioBufferSignal(
        channel,
        decoded.sampleRate,
        trackId,
        fallbackBpm
      );
      audioCache.set(trackId, analyzed);
      return analyzed;
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    const fb = buildFallbackBeats(trackId, fallbackBpm, 30);
    audioCache.set(trackId, fb);
    return fb;
  }
}

export function clearAudioAnalysisCache(): void {
  audioCache.clear();
}
