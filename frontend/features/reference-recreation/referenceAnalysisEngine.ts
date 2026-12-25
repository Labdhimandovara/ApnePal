import { analyzeLocalAudioUrl } from "@/features/music/audioAnalysisEngine";
import {
  computeFrameDelta,
  detectSceneBoundaries,
  estimateSegmentMotion,
  extractStylePaletteAndLayout,
  type FrameDeltaMetrics,
} from "@/features/reference-recreation/frameAnalyzer";
import {
  extractMaskProgression,
  extractSceneLayers,
} from "@/features/reference-recreation/layerExtractor";
import { analyzePersistentLayersAndCollage } from "@/features/reference-recreation/persistentLayerTracker";
import { extractLayoutLockedTemplate } from "@/features/reference-recreation/layoutExtractionEngine";
import {
  requestOptionalReferenceUnderstanding,
  validateAndFuseSemanticHints,
} from "@/features/reference-recreation/hybridReferenceAnalyzer";
import {
  cropImageDataToRegion,
  detectReferenceContentRegion,
} from "@/features/reference-recreation/referenceContentDetector";
import {
  summarizeSegmentTrajectory,
  trackBlockMotion,
  type MotionVectorEstimate,
} from "@/features/reference-recreation/motionTracker";
import {
  MAX_REFERENCE_VIDEO_SEC,
  type ReferenceAttachment,
} from "@/features/reference-recreation/referenceValidation";
import type {
  CreativeStyleBlueprint,
  ExtractedLayer,
  MotionKeyframe,
  ProceduralObjectType,
  ReferenceMediaSlot,
  ReferenceSceneSegment,
} from "@/types/referenceBlueprint";
import type {
  AspectRatio,
  LayerFrameStyle,
  MoodOption,
  PhotoAnimationType,
  TransitionType,
} from "@/types/timeline";

export interface ReferenceAnalysisProgress {
  message: string;
  progress: number; // 0..1
}

const COARSE_DIM = 200;
const MOTION_DIM = 360;
const KEYFRAME_DIM = 720;
const blueprintCache = new Map<string, CreativeStyleBlueprint>();

function mapTransitionToEngine(t: string): TransitionType {
  switch (t) {
    case "flash":
    case "camera-shutter":
    case "hard-cut":
      return "hard-cut";
    case "horizontal-slide":
    case "vertical-slide":
      return "slide";
    case "zoom-in":
    case "zoom-out":
    case "expanding-frame":
      return "zoom";
    case "cross-dissolve":
      return "cross-dissolve";
    case "mask-reveal":
    case "paper-reveal":
      return "wipe";
    case "fade-in":
    case "fade-out":
    default:
      return "fade";
  }
}

function inferMood(
  bpm: number,
  avgSceneDur: number,
  isDark: boolean,
  isVintage: boolean
): MoodOption {
  if (bpm >= 115 || avgSceneDur <= 1.2) return "energetic";
  if (isDark && avgSceneDur >= 2.0) return "cinematic";
  if (isVintage) return "nostalgic";
  if (avgSceneDur >= 2.4) return "emotional";
  return "elegant";
}

function buildHumanSummary(bp: CreativeStyleBlueprint): string {
  const layerCount = bp.extractedLayers?.length ?? bp.scenes.length;
  const hasMask = bp.extractedLayers?.some(
    (l) => l.mask.maskType === "horizontal-window" || l.mask.maskType === "vertical-window"
  );
  const paceWord =
    bp.suggestedBpm >= 112 ||
    bp.referenceDurationSec / Math.max(1, bp.scenes.length) < 1.3
      ? "fast"
      : "gentle";
  const toneWord = bp.stylePalette.isVintage
    ? "warm vintage"
    : bp.stylePalette.isDarkCinematic
      ? "cinematic"
      : bp.stylePalette.isPastel
        ? "soft pastel"
        : bp.stylePalette.temperature === "warm"
          ? "warm"
          : "clean";

  if (bp.isProgressiveCollage && bp.progressivePanels) {
    const screenNote = bp.detectedContentRegion?.isScreenRecording
      ? ` (cropped cleanly to ${bp.aspectRatio} content)`
      : "";
    return `Matched progressive collage with persistent title and ${bp.progressivePanels.length} sequential photo panels${screenNote}. Let's add your memories.`;
  }
  if (bp.layoutLockedSlots && bp.layoutLockedSlots.length >= 2 && bp.layoutPatterns.includes("multi-panel")) {
    return `Extracted ${bp.layoutLockedSlots.length} layout-locked media regions (${bp.referenceDurationSec.toFixed(1)}s) with a ${toneWord} look. Let's add your memories.`;
  }
  if (hasMask) {
    return `Matched ${bp.scenes.length} scenes (${layerCount} layers) with expanding strip reveals and a ${toneWord} look. Let's add your memories.`;
  }
  return `Matched ${bp.scenes.length} scenes (${layerCount} layers) with ${paceWord} transitions and a ${toneWord} look. Let's add your memories.`;
}

/**
 * Builds timestamped MotionKeyframes for an ExtractedLayer using measured
 * optical-flow trajectories and mask progression.
 */
export function buildLayerKeyframes(
  layer: ExtractedLayer,
  totalTx: number,
  totalTy: number,
  netScale: number,
  totalRotDeg: number,
  easing: MotionKeyframe["easing"]
): MotionKeyframe[] {
  const dur = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
  const prog = layer.mask.progression;

  if (prog.length >= 2) {
    return prog.map((pt, i) => {
      const frac = i / Math.max(1, prog.length - 1);
      return {
        timeSec: Number((pt.timeSec - layer.startTimeSec).toFixed(2)),
        x: Number((layer.x + totalTx * frac * 0.5).toFixed(3)),
        y: Number((layer.y + totalTy * frac * 0.5).toFixed(3)),
        scaleX: Number((1 + (netScale - 1) * frac).toFixed(3)),
        scaleY: Number((1 + (netScale - 1) * frac).toFixed(3)),
        rotationDeg: Number((layer.rotationDeg + totalRotDeg * frac).toFixed(2)),
        opacity: i === 0 ? 0.92 : 1,
        maskWidthNorm: pt.widthNorm,
        maskHeightNorm: pt.heightNorm,
        clipProgress: pt.clipProgress,
        easing,
      };
    });
  }

  return [
    {
      timeSec: 0,
      x: layer.x,
      y: layer.y,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: layer.rotationDeg,
      opacity: 0.95,
      clipProgress: 1,
      easing,
    },
    {
      timeSec: Number(dur.toFixed(2)),
      x: Number((layer.x + totalTx * 0.5).toFixed(3)),
      y: Number((layer.y + totalTy * 0.5).toFixed(3)),
      scaleX: netScale,
      scaleY: netScale,
      rotationDeg: Number((layer.rotationDeg + totalRotDeg).toFixed(2)),
      opacity: 1,
      clipProgress: 1,
      easing,
    },
  ];
}

/**
 * High-Fidelity Multi-Resolution ReferenceAnalysisEngine.
 * Pipeline:
 * 1) Coarse (200px) adaptive sampling -> scene boundaries & transitions
 * 2) Medium (360px) temporal pass -> block-matching motion + mask progression
 * 3) High-res (up to 720px) keyframe pass -> multi-layer extraction & objects
 */
export class ReferenceAnalysisEngine {
  clearCache(): void {
    blueprintCache.clear();
  }

  async analyzeAttachment(
    attachment: ReferenceAttachment,
    options?: {
      signal?: AbortSignal;
      onProgress?: (p: ReferenceAnalysisProgress) => void;
      consentForMultimodalAnalysis?: boolean;
      userPrompt?: string;
    }
  ): Promise<CreativeStyleBlueprint> {
    const cached = blueprintCache.get(attachment.id);
    if (cached) return cached;

    options?.onProgress?.({
      message: "Understanding the transitions...",
      progress: 0.1,
    });

    const bp =
      attachment.sourceType === "screenshots"
        ? await this.analyzeScreenshots(attachment, options)
        : await this.analyzeVideoMultiRes(attachment, options);

    if (!options?.signal?.aborted) {
      blueprintCache.set(attachment.id, bp);
    }
    return bp;
  }

  private async analyzeScreenshots(
    attachment: ReferenceAttachment,
    options?: {
      signal?: AbortSignal;
      onProgress?: (p: ReferenceAnalysisProgress) => void;
    }
  ): Promise<CreativeStyleBlueprint> {
    const frames: ImageData[] = [];
    let firstW = 720;
    let firstH = 1280;

    for (let i = 0; i < attachment.previewUrls.length; i++) {
      if (options?.signal?.aborted) break;
      const decoded = await this.decodeImageToFrame(
        attachment.previewUrls[i],
        KEYFRAME_DIM
      );
      if (decoded) {
        if (i === 0) {
          firstW = decoded.origW;
          firstH = decoded.origH;
        }
        frames.push(decoded.frame);
      }
      options?.onProgress?.({
        message: "Recreating the animation...",
        progress: 0.2 + ((i + 1) / attachment.previewUrls.length) * 0.65,
      });
    }

    const { stylePalette, layoutPattern, textPosition } =
      extractStylePaletteAndLayout(frames);
    const aspectRatio: AspectRatio =
      firstW / firstH > 1.2
        ? "16:9"
        : Math.abs(firstW / firstH - 1) < 0.15
          ? "1:1"
          : "9:16";

    const sceneCount = Math.max(3, Math.min(12, frames.length));
    const totalDur = Math.max(10, Math.min(24, sceneCount * 2.5));
    const perScene = Number((totalDur / sceneCount).toFixed(2));

    const frameStyle: LayerFrameStyle =
      layoutPattern === "polaroid" ? "polaroid" : "none";

    const extractedLayers: ExtractedLayer[] = [];
    const mediaSlots: ReferenceMediaSlot[] = [];
    const detectedObjects = new Set<ProceduralObjectType>();

    const scenes: ReferenceSceneSegment[] = Array.from(
      { length: sceneCount },
      (_, idx) => {
        const start = Number((idx * perScene).toFixed(2));
        const end = Number(((idx + 1) * perScene).toFixed(2));
        const frame = frames[idx % frames.length];
        if (frame) {
          const ex = extractSceneLayers({
            frame,
            sceneId: `ref-s-${idx + 1}`,
            startTimeSec: start,
            endTimeSec: end,
            maskGeometry: {
              maskType: "none",
              progression: [
                { timeSec: start, widthNorm: 1, heightNorm: 1, clipProgress: 1 },
              ],
            },
            slotOffset: mediaSlots.length,
            frameStyle,
            isOpening: idx === 0,
            isClosing: idx === sceneCount - 1,
          });
          ex.layers.forEach((l) => {
            l.keyframes = buildLayerKeyframes(
              l,
              0,
              0,
              1.08,
              0,
              "ease-in-out-sine"
            );
            extractedLayers.push(l);
          });
          mediaSlots.push(...ex.slots);
          ex.objects.forEach((o) => detectedObjects.add(o));
        }

        return {
          id: `ref-s-${idx + 1}`,
          startTimeSec: start,
          endTimeSec: end,
          durationSec: perScene,
          transitionIn: idx === 0 ? "fade-in" : "cross-dissolve",
          transitionConfidence: 0.65,
          motionType: idx % 2 === 0 ? "slow-zoom-in" : "ken-burns",
          motionIntensity: 1.0,
          layoutPattern,
          dominantColors: stylePalette.dominantColors,
          isOpening: idx === 0,
          isClosing: idx === sceneCount - 1,
        };
      }
    );

    const bp: CreativeStyleBlueprint = {
      blueprintId: `bp-${attachment.id}`,
      sourceType: "screenshots",
      recreationMode: "match_reference",
      referenceDurationSec: totalDur,
      recommendedOutputDurationSec: totalDur,
      aspectRatio,
      visualMood: stylePalette.isVintage ? "nostalgic" : "emotional",
      stylePalette,
      scenes,
      layoutPatterns: [layoutPattern],
      motionPrimitives: ["slow-zoom-in", "ken-burns"],
      transitionSequence: scenes.map((s) => mapTransitionToEngine(s.transitionIn)),
      beatMarkersSec: [],
      suggestedBpm: 92,
      typography: {
        hasOpeningTitle: true,
        hasClosingMessage: true,
        position: textPosition,
        fontCategory:
          stylePalette.isDarkCinematic || stylePalette.isVintage
            ? "serif"
            : "sans",
        textColor: stylePalette.textColor,
        entranceTimingSec: 0.4,
      },
      openingStructure: "Title reveal over opening memory",
      closingStructure: "Warm closing message",
      recommendedMediaCount: Math.max(3, mediaSlots.length),
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.65,
        transitionClassification: 0.6,
        motionAnalysis: 0.55,
        layoutAnalysis: 0.78,
        overall: 0.65,
      },
      unsupportedCharacteristics: [
        "Reference screenshots do not contain continuous motion; layout and colour aesthetic were extracted with smooth Ken Burns motion.",
      ],
      recommendedApproximations: ["Layout-matched multi-layer composition"],
      proceduralObjects: Array.from(detectedObjects),
      extractedLayers,
      mediaSlots,
      summaryText: "",
    };
    bp.summaryText = buildHumanSummary(bp);
    return bp;
  }

  private async analyzeVideoMultiRes(
    attachment: ReferenceAttachment,
    options?: {
      signal?: AbortSignal;
      onProgress?: (p: ReferenceAnalysisProgress) => void;
      consentForMultimodalAnalysis?: boolean;
      userPrompt?: string;
    }
  ): Promise<CreativeStyleBlueprint> {
    const url = attachment.previewUrls[0];
    if (typeof document === "undefined" || !url) {
      return this.buildFallbackBlueprint(attachment);
    }

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";

    try {
      await new Promise<void>((resolve, reject) => {
        if (options?.signal?.aborted) {
          reject(new DOMException("Analysis cancelled", "AbortError"));
          return;
        }
        const timer = setTimeout(() => {
          cleanup();
          reject(
            new Error(
              "Video loading timed out. Please try a shorter MP4 or WebM video."
            )
          );
        }, 12000);

        const onReady = () => {
          if (video.readyState >= 2 && video.videoWidth > 0) {
            cleanup();
            resolve();
          }
        };
        const onError = () => {
          cleanup();
          reject(
            new Error(
              "Could not decode this video in your browser. Please try another MP4 or WebM file."
            )
          );
        };
        const onAbort = () => {
          cleanup();
          reject(new DOMException("Analysis cancelled", "AbortError"));
        };
        const cleanup = () => {
          clearTimeout(timer);
          video.removeEventListener("loadeddata", onReady);
          video.removeEventListener("canplay", onReady);
          video.removeEventListener("error", onError);
          options?.signal?.removeEventListener("abort", onAbort);
        };

        video.addEventListener("loadeddata", onReady);
        video.addEventListener("canplay", onReady);
        video.addEventListener("error", onError);
        options?.signal?.addEventListener("abort", onAbort);
        video.src = url;
        video.load();
      });

      if (options?.signal?.aborted) {
        throw new DOMException("Analysis cancelled", "AbortError");
      }

      // Handle Infinity duration seen on some WebM / screen recordings
      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        await this.seekVideo(video, 1e6, options?.signal);
        await this.seekVideo(video, 0, options?.signal);
      }

      const rawDur =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 15;
      const refDuration = Math.min(MAX_REFERENCE_VIDEO_SEC, rawDur);
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) {
        throw new Error(
          "This video has no readable picture frames. Please choose another MP4 or WebM clip."
        );
      }
      attachment.durationSec = Number(rawDur.toFixed(1));
      const aspectRatio: AspectRatio =
        vw / vh > 1.2
          ? "16:9"
          : Math.abs(vw / vh - 1) < 0.15
            ? "1:1"
            : "9:16";

      // Pass 1: Dense ~4 fps coarse sampling (up to 64 samples) for screen-recording & layer detection
      const coarseScale = Math.min(1, COARSE_DIM / Math.max(vw, vh));
      const cw = Math.max(24, Math.round(vw * coarseScale));
      const ch = Math.max(24, Math.round(vh * coarseScale));
      const coarseCanvas = document.createElement("canvas");
      coarseCanvas.width = cw;
      coarseCanvas.height = ch;
      const coarseCtx = coarseCanvas.getContext("2d", { willReadFrequently: true });
      if (!coarseCtx) {
        throw new Error("Could not initialize frame analysis canvas.");
      }

      const sampleCount = Math.max(16, Math.min(96, Math.ceil(refDuration * 4.0)));
      const step = refDuration / sampleCount;
      const rawFrames: ImageData[] = [];
      const timestamps: number[] = [];
      const consentKeyframesBase64: string[] = [];
      const keyframeIndices = new Set([
        0,
        Math.floor(sampleCount * 0.28),
        Math.floor(sampleCount * 0.62),
        Math.max(0, sampleCount - 1),
      ]);

      for (let i = 0; i < sampleCount; i++) {
        if (options?.signal?.aborted) {
          throw new DOMException("Analysis cancelled", "AbortError");
        }
        const t = Math.min(Math.max(0, refDuration - 0.04), i * step);
        await this.seekVideo(video, t, options?.signal);
        coarseCtx.drawImage(video, 0, 0, cw, ch);
        if (i === 0 && !attachment.thumbnailUrl) {
          try {
            attachment.thumbnailUrl = coarseCanvas.toDataURL("image/jpeg", 0.78);
          } catch {
            // Ignore thumbnail encoding issues
          }
        }
        if (options?.consentForMultimodalAnalysis && keyframeIndices.has(i)) {
          try {
            consentKeyframesBase64.push(coarseCanvas.toDataURL("image/jpeg", 0.72));
          } catch {
            // Ignore encoding issues
          }
        }
        rawFrames.push(coarseCtx.getImageData(0, 0, cw, ch));
        timestamps.push(t);

        options?.onProgress?.({
          message: "Detecting creative region & transitions...",
          progress: 0.1 + ((i + 1) / sampleCount) * 0.3,
        });
      }

      const regionFrames =
        rawFrames.length > 6
          ? rawFrames.slice(Math.floor(rawFrames.length * 0.15))
          : rawFrames;
      const contentRegion = detectReferenceContentRegion(regionFrames, vw, vh);
      const effectiveAspect: AspectRatio = contentRegion.contentAspectRatio;
      const croppedFrames = rawFrames.map((rf) =>
        cropImageDataToRegion(rf, contentRegion.contentBox)
      );

      const paletteSamples: ImageData[] = [];
      const deltas: FrameDeltaMetrics[] = [];
      for (let i = 0; i < croppedFrames.length; i++) {
        if (i === 0) {
          deltas.push({
            timestampSec: 0,
            mae: 0,
            histDiff: 0,
            lumDelta: 0,
            flashScore: 0,
            centerDiff: 0,
            borderDiff: 0,
            dx: 0,
            dy: 0,
            currLumMean: 128,
          });
        } else {
          deltas.push(
            computeFrameDelta(croppedFrames[i - 1], croppedFrames[i], timestamps[i])
          );
        }
        if (
          paletteSamples.length < 6 &&
          (i === 0 || i >= Math.floor(croppedFrames.length * 0.45))
        ) {
          paletteSamples.push(croppedFrames[i]);
        }
      }

      const collageAnalysis = analyzePersistentLayersAndCollage(
        croppedFrames,
        timestamps,
        refDuration
      );

      const boundaries = detectSceneBoundaries(deltas, refDuration);
      const { stylePalette, layoutPattern, textPosition } =
        extractStylePaletteAndLayout(paletteSamples);

      const sx = Math.round(contentRegion.contentBox.xNorm * vw);
      const sy = Math.round(contentRegion.contentBox.yNorm * vh);
      const sw = Math.max(16, Math.round(contentRegion.contentBox.widthNorm * vw));
      const sh = Math.max(16, Math.round(contentRegion.contentBox.heightNorm * vh));

      // Pass 2 & 3: Medium (360px) motion/mask tracking + High-res (up to 720px) layer extraction on content region
      const medScale = Math.min(1, MOTION_DIM / Math.max(sw, sh));
      const mw = Math.max(32, Math.round(sw * medScale));
      const mh = Math.max(32, Math.round(sh * medScale));
      const medCanvas = document.createElement("canvas");
      medCanvas.width = mw;
      medCanvas.height = mh;
      const medCtx = medCanvas.getContext("2d", { willReadFrequently: true });

      const hiScale = Math.min(1, KEYFRAME_DIM / Math.max(sw, sh));
      const hw = Math.max(48, Math.round(sw * hiScale));
      const hh = Math.max(48, Math.round(sh * hiScale));
    const hiCanvas = document.createElement("canvas");
    hiCanvas.width = hw;
    hiCanvas.height = hh;
    const hiCtx = hiCanvas.getContext("2d", { willReadFrequently: true });

    const extractedLayers: ExtractedLayer[] = [];
    const mediaSlots: ReferenceMediaSlot[] = [];
    const detectedObjects = new Set<ProceduralObjectType>();
    const frameStyle: LayerFrameStyle =
      layoutPattern === "polaroid" ? "polaroid" : "none";

    const scenes: ReferenceSceneSegment[] = [];

    for (let sIdx = 0; sIdx < boundaries.length; sIdx++) {
      if (options?.signal?.aborted) {
        throw new DOMException("Analysis cancelled", "AbortError");
      }

      const b = boundaries[sIdx];
      const segDur = Math.max(0.4, b.endTimeSec - b.startTimeSec);
      const subTimes = [
        b.startTimeSec + 0.03,
        b.startTimeSec + segDur * 0.45,
        Math.max(b.startTimeSec + 0.08, b.endTimeSec - 0.05),
      ];

      const medFrames: ImageData[] = [];
      const motionVectors: MotionVectorEstimate[] = [];

      if (medCtx) {
        for (let k = 0; k < subTimes.length; k++) {
          await this.seekVideo(
            video,
            Math.min(Math.max(0, refDuration - 0.03), subTimes[k]),
            options?.signal
          );
          medCtx.drawImage(video, sx, sy, sw, sh, 0, 0, mw, mh);
          const mf = medCtx.getImageData(0, 0, mw, mh);
          if (medFrames.length > 0) {
            motionVectors.push(
              trackBlockMotion(medFrames[medFrames.length - 1], mf, subTimes[k])
            );
          }
          medFrames.push(mf);
        }
      }

      const maskGeometry = extractMaskProgression(medFrames, subTimes);
      const traj = summarizeSegmentTrajectory(motionVectors);

      // High-res keyframe extraction at scene midpoint
      let hiFrame: ImageData | null = null;
      if (hiCtx) {
        await this.seekVideo(
          video,
          Math.min(Math.max(0, refDuration - 0.03), b.startTimeSec + segDur * 0.5),
          options?.signal
        );
        hiCtx.drawImage(video, sx, sy, sw, sh, 0, 0, hw, hh);
        hiFrame = hiCtx.getImageData(0, 0, hw, hh);
      }

      let sceneLayoutPattern = layoutPattern;
      if (hiFrame) {
        const ex = extractSceneLayers({
          frame: hiFrame,
          sceneId: `ref-s-${sIdx + 1}`,
          startTimeSec: b.startTimeSec,
          endTimeSec: b.endTimeSec,
          maskGeometry,
          slotOffset: mediaSlots.length,
          frameStyle,
          isOpening: sIdx === 0,
          isClosing: sIdx === boundaries.length - 1,
        });
        sceneLayoutPattern =
          ex.layoutPattern !== "fullscreen" ? ex.layoutPattern : layoutPattern;
        ex.layers.forEach((l) => {
          l.keyframes = buildLayerKeyframes(
            l,
            traj.totalTx,
            traj.totalTy,
            traj.netScale,
            traj.totalRotationDeg,
            traj.easing
          );
          extractedLayers.push(l);
        });
        mediaSlots.push(...ex.slots);
        ex.objects.forEach((o) => detectedObjects.add(o));
      }

      const segDeltas = deltas.filter(
        (d) => d.timestampSec >= b.startTimeSec && d.timestampSec <= b.endTimeSec
      );
      let { motionType, intensity } = estimateSegmentMotion(segDeltas);
      if (maskGeometry.maskType === "horizontal-window") {
        motionType = "horizontal-strip-expand";
      } else if (maskGeometry.maskType === "vertical-window") {
        motionType = "vertical-strip-expand";
      } else if (traj.netScale > 1.06) {
        motionType = "slow-zoom-in";
      } else if (traj.netScale < 0.94) {
        motionType = "slow-zoom-out";
      } else if (Math.abs(traj.totalTx) > 0.06 && Math.abs(traj.totalTx) >= Math.abs(traj.totalTy)) {
        motionType = traj.totalTx > 0 ? "pan-right" : "pan-left";
      } else if (Math.abs(traj.totalTy) > 0.06 && Math.abs(traj.totalTy) > Math.abs(traj.totalTx)) {
        motionType = traj.totalTy > 0 ? "pan-down" : "pan-up";
      }

      scenes.push({
        id: `ref-s-${sIdx + 1}`,
        startTimeSec: b.startTimeSec,
        endTimeSec: b.endTimeSec,
        durationSec: Number(segDur.toFixed(2)),
        transitionIn: b.transitionIn,
        transitionConfidence: b.confidence,
        motionType,
        motionIntensity: intensity,
        layoutPattern: sceneLayoutPattern,
        dominantColors: stylePalette.dominantColors,
        isOpening: sIdx === 0,
        isClosing: sIdx === boundaries.length - 1,
      });

      options?.onProgress?.({
        message: "Recreating the animation...",
        progress: 0.45 + ((sIdx + 1) / Math.max(1, boundaries.length)) * 0.4,
      });
    }

    const audioRes = await analyzeLocalAudioUrl(
      url,
      `ref-audio-${attachment.id}`,
      98
    ).catch(() => null);
    const suggestedBpm = audioRes?.tempoBpm ?? 98;
    const beatMarkersSec = audioRes?.beatTimestampsSec ?? [];

    const avgSceneDur = refDuration / Math.max(1, scenes.length);
    const durationExceedsLimit = refDuration > 30;
    const outputDuration = Math.max(5, Math.min(30, Number(refDuration.toFixed(2))));

    const layoutResult = extractLayoutLockedTemplate({
      frames: croppedFrames,
      timestamps,
      durationSec: refDuration,
      scenes,
      extractedLayers,
      progressivePanels: collageAnalysis.panels,
      isProgressiveCollageCandidate: collageAnalysis.isProgressiveCollage,
    });

    const unsupportedCharacteristics: string[] = [];
    const recommendedApproximations: string[] = [];
    if (durationExceedsLimit) {
      unsupportedCharacteristics.push(
        `Reference is ${refDuration.toFixed(1)}s long (supported limit is 30s). Select a 5–30s segment or use proportional pacing.`
      );
      recommendedApproximations.push("Segment selection or proportional 30s pacing");
    }
    if (layoutResult.uncertainExtraction.isUncertain) {
      unsupportedCharacteristics.push(...layoutResult.uncertainExtraction.unsupportedEffects);
    }
    const unknownCount = scenes.filter((s) => s.transitionIn === "unknown").length;
    if (unknownCount > 0) {
      unsupportedCharacteristics.push(
        "Some complex optical transitions were approximated with smooth fade or zoom curves."
      );
      recommendedApproximations.push("Smooth fade & zoom curves");
    }

    const avgTransConf =
      scenes.reduce((a, s) => a + s.transitionConfidence, 0) /
      Math.max(1, scenes.length);

    const effectiveStylePalette = collageAnalysis.isDarkOpening
      ? {
          ...stylePalette,
          backgroundColor: collageAnalysis.backgroundColor,
          textColor: collageAnalysis.persistentTitle?.color ?? "#E8CFA0",
          isDarkCinematic: true,
        }
      : stylePalette;

    const bp: CreativeStyleBlueprint = {
      blueprintId: `bp-${attachment.id}`,
      sourceType: contentRegion.isScreenRecording
        ? "screen_recording"
        : attachment.sourceType,
      recreationMode: "match_reference",
      referenceDurationSec: Number(refDuration.toFixed(2)),
      recommendedOutputDurationSec: outputDuration,
      aspectRatio: effectiveAspect,
      visualMood: inferMood(
        suggestedBpm,
        avgSceneDur,
        effectiveStylePalette.isDarkCinematic,
        effectiveStylePalette.isVintage
      ),
      stylePalette: effectiveStylePalette,
      scenes,
      layoutPatterns: layoutResult.isTrueProgressiveCollage
        ? ["collage", "layered"]
        : layoutResult.detectedLayoutPattern !== "fullscreen"
          ? [layoutResult.detectedLayoutPattern]
          : Array.from(new Set(scenes.map((s) => s.layoutPattern))),
      motionPrimitives: Array.from(new Set(scenes.map((s) => s.motionType))),
      transitionSequence: scenes.map((s) => mapTransitionToEngine(s.transitionIn)),
      beatMarkersSec,
      suggestedBpm,
      typography: {
        hasOpeningTitle: layoutResult.isTrueProgressiveCollage
          ? true
          : layoutResult.extractedTextOverlays.length > 0,
        hasClosingMessage: false,
        position: layoutResult.isTrueProgressiveCollage ? "center" : textPosition,
        fontCategory:
          effectiveStylePalette.isDarkCinematic || effectiveStylePalette.isVintage
            ? "serif"
            : "sans",
        textColor: effectiveStylePalette.textColor,
        entranceTimingSec: 0.35,
      },
      openingStructure: layoutResult.isTrueProgressiveCollage
        ? "Dark editorial title reveal with persistent foreground typography"
        : layoutResult.layoutLockedSlots.length >= 2
          ? `Layout-locked ${layoutResult.layoutLockedSlots.length}-region structure`
          : scenes[0]?.transitionIn === "flash"
            ? "Dynamic flash opening"
            : "Smooth reference opening",
      closingStructure: collageAnalysis.closingClipStartSec
        ? "Full-width highlight clip"
        : "Original reference ending",
      recommendedMediaCount: layoutResult.isTrueProgressiveCollage
        ? Math.max(
            4,
            collageAnalysis.panels.length +
              (collageAnalysis.closingClipStartSec ? 1 : 0)
          )
        : Math.max(
            layoutResult.layoutLockedSlots.length,
            layoutResult.layoutLockedSlots.reduce(
              (acc, s) => acc + s.mediaAssignments.length,
              0
            ),
            mediaSlots.length || scenes.length
          ),
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.84,
        transitionClassification: Number(avgTransConf.toFixed(2)),
        motionAnalysis: 0.78,
        layoutAnalysis: contentRegion.isScreenRecording ? 0.9 : 0.86,
        overall: Number(((0.84 + avgTransConf + 0.78 + 0.86) / 4).toFixed(2)),
      },
      unsupportedCharacteristics,
      recommendedApproximations,
      proceduralObjects: Array.from(detectedObjects),
      extractedLayers,
      mediaSlots,
      detectedContentRegion: contentRegion,
      isProgressiveCollage: layoutResult.isTrueProgressiveCollage,
      persistentTitle: layoutResult.isTrueProgressiveCollage
        ? collageAnalysis.persistentTitle
        : undefined,
      progressivePanels: layoutResult.isTrueProgressiveCollage
        ? collageAnalysis.panels
        : [],
      closingClipStartSec: collageAnalysis.closingClipStartSec,
      layoutLockedSlots: layoutResult.layoutLockedSlots,
      layoutTimelineSamples: layoutResult.layoutTimelineSamples,
      extractedTextOverlays: layoutResult.extractedTextOverlays,
      durationExceedsLimit,
      supportedMaxDurationSec: 30,
      uncertainExtraction: layoutResult.uncertainExtraction,
      summaryText: "",
    };
      const semanticHints = options?.consentForMultimodalAnalysis
        ? await requestOptionalReferenceUnderstanding(
            consentKeyframesBase64,
            options.userPrompt ?? "",
            true
          )
        : null;
      const fusedBp = validateAndFuseSemanticHints(bp, semanticHints);
      fusedBp.summaryText = buildHumanSummary(fusedBp);
      return fusedBp;
    } finally {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }

  private async seekVideo(
    video: HTMLVideoElement,
    targetSec: number,
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted) {
      throw new DOMException("Analysis cancelled", "AbortError");
    }
    const maxSec = Number.isFinite(video.duration) && video.duration > 0
      ? Math.max(0, video.duration - 0.02)
      : targetSec;
    const clamped = Math.max(0, Math.min(maxSec, targetSec));

    if (Math.abs(video.currentTime - clamped) < 0.02 && video.readyState >= 2) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener("seeked", onSeeked);
        video.removeEventListener("error", onError);
        signal?.removeEventListener("abort", onAbort);
      };
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 1800);
      const onSeeked = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Video seek failed while reading frames."));
      };
      const onAbort = () => {
        cleanup();
        reject(new DOMException("Analysis cancelled", "AbortError"));
      };
      video.addEventListener("seeked", onSeeked);
      video.addEventListener("error", onError);
      signal?.addEventListener("abort", onAbort);
      video.currentTime = clamped;
    });
  }

  private async decodeImageToFrame(
    url: string,
    maxDim: number
  ): Promise<{ frame: ImageData; origW: number; origH: number } | null> {
    if (typeof document === "undefined") return null;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = url;
      });
      const origW = img.naturalWidth || 720;
      const origH = img.naturalHeight || 1280;
      const scale = Math.min(1, maxDim / Math.max(origW, origH));
      const dw = Math.max(24, Math.round(origW * scale));
      const dh = Math.max(24, Math.round(origH * scale));
      const canvas = document.createElement("canvas");
      canvas.width = dw;
      canvas.height = dh;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, dw, dh);
      return { frame: ctx.getImageData(0, 0, dw, dh), origW, origH };
    } catch {
      return null;
    }
  }

  private buildFallbackBlueprint(
    attachment: ReferenceAttachment
  ): CreativeStyleBlueprint {
    return {
      blueprintId: `bp-${attachment.id}`,
      sourceType: attachment.sourceType,
      recreationMode: "match_reference",
      referenceDurationSec: 15,
      recommendedOutputDurationSec: 15,
      aspectRatio: "9:16",
      visualMood: "cinematic",
      stylePalette: {
        dominantColors: ["#FAF6EF", "#692D50", "#302536"],
        backgroundColor: "#FAF6EF",
        textColor: "#302536",
        temperature: "warm",
        brightness: 60,
        contrast: 55,
        saturation: 52,
        isMonochrome: false,
        isPastel: false,
        isVintage: false,
        isDarkCinematic: false,
      },
      scenes: [
        {
          id: "ref-s-1",
          startTimeSec: 0,
          endTimeSec: 5,
          durationSec: 5,
          transitionIn: "fade-in",
          transitionConfidence: 0.5,
          motionType: "soft-focus-reveal",
          motionIntensity: 1.0,
          layoutPattern: "fullscreen",
          dominantColors: ["#FAF6EF", "#692D50"],
          isOpening: true,
        },
        {
          id: "ref-s-2",
          startTimeSec: 5,
          endTimeSec: 10,
          durationSec: 5,
          transitionIn: "cross-dissolve",
          transitionConfidence: 0.5,
          motionType: "ken-burns",
          motionIntensity: 1.0,
          layoutPattern: "fullscreen",
          dominantColors: ["#FAF6EF", "#692D50"],
        },
        {
          id: "ref-s-3",
          startTimeSec: 10,
          endTimeSec: 15,
          durationSec: 5,
          transitionIn: "fade-out",
          transitionConfidence: 0.5,
          motionType: "slow-zoom-out",
          motionIntensity: 1.0,
          layoutPattern: "fullscreen",
          dominantColors: ["#FAF6EF", "#692D50"],
          isClosing: true,
        },
      ],
      layoutPatterns: ["fullscreen"],
      motionPrimitives: ["soft-focus-reveal", "ken-burns", "slow-zoom-out"],
      transitionSequence: ["fade", "cross-dissolve", "fade"],
      beatMarkersSec: [],
      suggestedBpm: 96,
      typography: {
        hasOpeningTitle: true,
        hasClosingMessage: true,
        position: "bottom",
        fontCategory: "serif",
        textColor: "#302536",
        entranceTimingSec: 0.4,
      },
      openingStructure: "Title reveal",
      closingStructure: "Closing wish",
      recommendedMediaCount: 6,
      compatibleMediaTypes: ["image", "video"],
      confidenceScores: {
        sceneDetection: 0.5,
        transitionClassification: 0.5,
        motionAnalysis: 0.5,
        layoutAnalysis: 0.5,
        overall: 0.5,
      },
      unsupportedCharacteristics: [
        "Could not decode reference frames directly; using a balanced cinematic approximation.",
      ],
      recommendedApproximations: ["Balanced cinematic pacing"],
      summaryText:
        "I can recreate a clean cinematic look with gentle transitions. Let's add your memories.",
    };
  }
}

export const sharedReferenceAnalysisEngine = new ReferenceAnalysisEngine();
