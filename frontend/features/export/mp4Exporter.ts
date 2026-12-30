import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { VideoProjectTimeline } from "@/types/timeline";
import {
  preloadTimelineImages,
  renderTimelineFrame,
  seekVideosForTime,
  type MediaElement,
} from "@/features/video-engine/canvasRenderer";

export interface ExportResult {
  blob: Blob;
  url: string;
  fileName: string;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  mimeType: string;
  elapsedMs: number;
  hasAudio: boolean;
}

export interface ExportCapabilities {
  webCodecsMp4Supported: boolean;
  mediaRecorderWebmSupported: boolean;
}

export async function selectSupportedH264Config(
  width: number,
  height: number,
  fps: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;

  // Higher bitrates keep photos crisp at both 720p and 1080p.
  const bitrate = width * height > 1280 * 720 ? 14_000_000 : 8_000_000;
  // Level 4.2/4.0 codecs are required for 1080x1920; Level 3.1 (avc1.42001f) caps out at 720p.
  const candidates = [
    "avc1.64002a", // High Profile @ Level 4.2
    "avc1.4d002a", // Main Profile @ Level 4.2
    "avc1.420028", // Baseline @ Level 4.0
    "avc1.64001f", // High Profile @ Level 3.1
    "avc1.42001f", // Baseline @ Level 3.1
  ];

  for (const codec of candidates) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
    };
    try {
      const check = await VideoEncoder.isConfigSupported(config);
      if (check.supported) {
        return config;
      }
    } catch {
      // Try next H.264 profile/level
    }
  }
  return null;
}

export async function checkExportCapabilities(): Promise<ExportCapabilities> {
  let webCodecsMp4Supported = false;
  if (typeof VideoEncoder !== "undefined") {
    const selected = await selectSupportedH264Config(720, 1280, 30);
    webCodecsMp4Supported = Boolean(selected);
  }

  const mediaRecorderWebmSupported =
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined";

  return { webCodecsMp4Supported, mediaRecorderWebmSupported };
}

async function prepareMixedAudioPcm(
  sourceUrl: string,
  durationSec: number,
  volume: number,
  fadeOutSec: number,
  startOffsetSec = 0,
  fadeInSec = 0.6
): Promise<{ left: Float32Array; right: Float32Array; sampleRate: number } | null> {
  try {
    const response = await fetch(sourceUrl);
    if (!response.ok) return null;
    const rawBuffer = await response.arrayBuffer();

    const sampleRate = 44100;
    const totalFrames = Math.ceil(durationSec * sampleRate);
    const audioCtx = new OfflineAudioContext(2, totalFrames, sampleRate);
    const decoded = await audioCtx.decodeAudioData(rawBuffer.slice(0));

    const safeOffset = Math.min(
      Math.max(0, startOffsetSec),
      Math.max(0, decoded.duration - 0.5)
    );
    const remaining = decoded.duration - safeOffset;

    const source = audioCtx.createBufferSource();
    source.buffer = decoded;
    source.loop = remaining < durationSec;

    const gain = audioCtx.createGain();
    const safeVol = Math.max(0, Math.min(1, volume));
    const fadeInEnd = Math.min(Math.max(0.25, fadeInSec), durationSec * 0.2);
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.linearRampToValueAtTime(safeVol, fadeInEnd);

    const fadeStart = Math.max(fadeInEnd, durationSec - Math.max(0.8, fadeOutSec));
    gain.gain.setValueAtTime(safeVol, fadeStart);
    gain.gain.linearRampToValueAtTime(0.0001, durationSec);

    source.connect(gain);
    gain.connect(audioCtx.destination);
    source.start(0, safeOffset);

    const rendered = await audioCtx.startRendering();
    return {
      left: rendered.getChannelData(0),
      right: rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : rendered.getChannelData(0),
      sampleRate,
    };
  } catch {
    return null;
  }
}

export async function exportTimelineVideo(params: {
  timeline: VideoProjectTimeline;
  imageSources: Record<string, string>;
  mediaTypes?: Record<string, "image" | "video">;
  resolutionOverride?: { width: number; height: number };
  onProgress: (percent: number, stage: string) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  const { timeline, imageSources, mediaTypes, resolutionOverride, onProgress, signal } = params;
  const startedAt = performance.now();
  const { width, height } = resolutionOverride ?? timeline.resolution;
  const effectiveTimeline: VideoProjectTimeline =
    width !== timeline.resolution.width || height !== timeline.resolution.height
      ? { ...timeline, resolution: { width, height } }
      : timeline;
  const fps = effectiveTimeline.fps;
  const totalFrames = Math.max(1, Math.round(effectiveTimeline.totalDurationSec * fps));

  if (signal.aborted) {
    throw new DOMException("Export canceled", "AbortError");
  }

  onProgress(2, "Preparing your photos & clips...");
  const images = await preloadTimelineImages(imageSources, mediaTypes);

  if (signal.aborted) {
    throw new DOMException("Export canceled", "AbortError");
  }

  const caps = await checkExportCapabilities();

  if (caps.webCodecsMp4Supported) {
    return exportWithWebCodecsMp4({
      timeline: effectiveTimeline,
      images,
      width,
      height,
      fps,
      totalFrames,
      startedAt,
      onProgress,
      signal,
    });
  }

  if (caps.mediaRecorderWebmSupported) {
    return exportWithMediaRecorderWebm({
      timeline: effectiveTimeline,
      images,
      width,
      height,
      fps,
      totalFrames,
      startedAt,
      onProgress,
      signal,
    });
  }

  throw new Error(
    "Your browser does not support local video encoding (WebCodecs or MediaRecorder). Please try Chrome or Edge."
  );
}

async function exportWithWebCodecsMp4(params: {
  timeline: VideoProjectTimeline;
  images: Map<string, MediaElement>;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  startedAt: number;
  onProgress: (percent: number, stage: string) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  const {
    timeline,
    images,
    width,
    height,
    fps,
    totalFrames,
    startedAt,
    onProgress,
    signal,
  } = params;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize 2D canvas for export.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  let audioPcm: {
    left: Float32Array;
    right: Float32Array;
    sampleRate: number;
  } | null = null;

  if (timeline.music.sourceUrl && timeline.music.volume > 0) {
    onProgress(6, "Preparing background music...");
    audioPcm = await prepareMixedAudioPcm(
      timeline.music.sourceUrl,
      timeline.totalDurationSec,
      timeline.music.volume,
      timeline.music.fadeOutSec,
      timeline.music.startOffsetSec ?? 0,
      timeline.music.fadeInSec ?? 0.6
    );
  }

  let audioEncoderSupported = false;
  if (audioPcm && typeof AudioEncoder !== "undefined") {
    try {
      const audioCheck = await AudioEncoder.isConfigSupported({
        codec: "mp4a.40.2",
        numberOfChannels: 2,
        sampleRate: audioPcm.sampleRate,
        bitrate: 128_000,
      });
      audioEncoderSupported = Boolean(audioCheck.supported);
    } catch {
      audioEncoderSupported = false;
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
    },
    ...(audioEncoderSupported && audioPcm
      ? {
          audio: {
            codec: "aac",
            numberOfChannels: 2,
            sampleRate: audioPcm.sampleRate,
          },
        }
      : {}),
    fastStart: "in-memory",
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = new Error(err.message || "Video encoder failed");
    },
  });

  const encoderConfig = await selectSupportedH264Config(width, height, fps);
  if (!encoderConfig) {
    throw new Error(
      `Your browser does not support ${width}x${height} H.264 MP4 encoding. Try 720p instead.`
    );
  }

  videoEncoder.configure(encoderConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (audioEncoderSupported && audioPcm) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = new Error(err.message || "Audio encoder failed");
      },
    });
    audioEncoder.configure({
      codec: "mp4a.40.2",
      numberOfChannels: 2,
      sampleRate: audioPcm.sampleRate,
      bitrate: 128_000,
    });
  }

  const frameDurationUs = Math.round(1_000_000 / fps);

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal.aborted) {
        throw new DOMException("Export canceled", "AbortError");
      }
      if (encoderError) throw encoderError;

      const timeSec = frameIdx / fps;
      await seekVideosForTime(timeline, timeSec, images);
      renderTimelineFrame(ctx, timeline, timeSec, images);

      const videoFrame = new VideoFrame(canvas, {
        timestamp: frameIdx * frameDurationUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, { keyFrame: frameIdx % (fps * 2) === 0 });
      videoFrame.close();

      // Backpressure & UI responsiveness yield
      if (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      } else if (frameIdx % 6 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }

      if (frameIdx % 5 === 0 || frameIdx === totalFrames - 1) {
        const pct = 10 + Math.round(((frameIdx + 1) / totalFrames) * 78);
        onProgress(pct, `Rendering video frames (${frameIdx + 1}/${totalFrames})...`);
      }
    }

    if (audioEncoder && audioPcm) {
      onProgress(90, "Adding background music...");
      const chunkSize = 1024;
      const totalSamples = audioPcm.left.length;
      for (let offset = 0; offset < totalSamples; offset += chunkSize) {
        if (signal.aborted) {
          throw new DOMException("Export canceled", "AbortError");
        }
        const len = Math.min(chunkSize, totalSamples - offset);
        const planar = new Float32Array(len * 2);
        planar.set(audioPcm.left.subarray(offset, offset + len), 0);
        planar.set(audioPcm.right.subarray(offset, offset + len), len);

        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate: audioPcm.sampleRate,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: Math.round((offset / audioPcm.sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    onProgress(96, "Finalizing MP4 file...");
    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();

    const buffer = target.buffer;
    const blob = new Blob([buffer], { type: "video/mp4" });
    const url = URL.createObjectURL(blob);
    const safeTitle =
      timeline.videoTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "apne-pal-memory";

    onProgress(100, "Your video is ready!");

    return {
      blob,
      url,
      fileName: `${safeTitle}.mp4`,
      sizeBytes: blob.size,
      durationSec: timeline.totalDurationSec,
      width,
      height,
      mimeType: "video/mp4",
      elapsedMs: Math.round(performance.now() - startedAt),
      hasAudio: Boolean(audioEncoderSupported && audioPcm),
    };
  } catch (err) {
    try {
      videoEncoder.close();
    } catch {}
    try {
      audioEncoder?.close();
    } catch {}
    throw err;
  }
}

async function exportWithMediaRecorderWebm(params: {
  timeline: VideoProjectTimeline;
  images: Map<string, MediaElement>;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  startedAt: number;
  onProgress: (percent: number, stage: string) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  const {
    timeline,
    images,
    width,
    height,
    fps,
    totalFrames,
    startedAt,
    onProgress,
    signal,
  } = params;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize 2D canvas.");

  const stream = canvas.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";

  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
    recorder.onerror = () => reject(new Error("WebM recording failed."));
  });

  recorder.start();
  const intervalMs = 1000 / fps;

  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      recorder.stop();
      throw new DOMException("Export canceled", "AbortError");
    }
    const timeSec = i / fps;
    await seekVideosForTime(timeline, timeSec, images);
    renderTimelineFrame(ctx, timeline, timeSec, images);
    onProgress(10 + Math.round(((i + 1) / totalFrames) * 85), "Recording video...");
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  recorder.stop();
  const blob = await donePromise;
  const url = URL.createObjectURL(blob);

  return {
    blob,
    url,
    fileName: "apne-pal-memory.webm",
    sizeBytes: blob.size,
    durationSec: timeline.totalDurationSec,
    width,
    height,
    mimeType: "video/webm",
    elapsedMs: Math.round(performance.now() - startedAt),
    hasAudio: false,
  };
}
