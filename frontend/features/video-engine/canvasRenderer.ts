import type {
  ColorGradePreset,
  CompositionKeyframe,
  CompositionLayer,
  EasingFunctionName,
  PhotoAnimationType,
  TextAnimationType,
  TimelineScene,
  VideoProjectTimeline,
} from "@/types/timeline";
import {
  buildCanvasFilterString,
  resolveFilterForTime,
} from "@/features/video-engine/filters";
import {
  buildTornPaperPath,
  drawCassettePlayerLayer,
  drawFilmStripSprockets,
  drawInstantCameraLayer,
  drawJournalPageLayer,
  drawLightLeakLayer,
  drawLuxuryEnvelopeLayer,
  drawNewspaperMastheadLayer,
  drawViewfinderLayer,
  drawWashiTapeLayer,
} from "@/features/video-engine/proceduralOverlays";

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export type MediaElement = HTMLImageElement | HTMLVideoElement;

function isVideoElement(el: MediaElement): el is HTMLVideoElement {
  return typeof HTMLVideoElement !== "undefined" && el instanceof HTMLVideoElement;
}

export async function preloadTimelineImages(
  sources: Record<string, string>,
  mediaTypes?: Record<string, "image" | "video">
): Promise<Map<string, MediaElement>> {
  const map = new Map<string, MediaElement>();
  const entries = Object.entries(sources);

  await Promise.all(
    entries.map(
      ([id, url]) =>
        new Promise<void>((resolve) => {
          const isVideo =
            mediaTypes?.[id] === "video" ||
            /\.(mp4|webm|mov)(\?|$)/i.test(url);

          if (isVideo) {
            const video = document.createElement("video");
            video.crossOrigin = "anonymous";
            video.muted = true;
            video.playsInline = true;
            video.preload = "auto";
            video.onloadeddata = () => {
              map.set(id, video);
              resolve();
            };
            video.onerror = () => resolve();
            video.src = url;
            video.load();
          } else {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              map.set(id, img);
              resolve();
            };
            img.onerror = () => {
              resolve();
            };
            img.src = url;
          }
        })
    )
  );

  return map;
}

function computeActiveVideoTargets(
  timeline: VideoProjectTimeline,
  timeSec: number,
  mediaMap: Map<string, MediaElement>
): Map<string, { targetTime: number; playbackRate: number }> {
  const targets = new Map<string, { targetTime: number; playbackRate: number }>();
  const clampedTime = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));

  if (timeline.compositionLayers && timeline.compositionLayers.length > 0) {
    for (const layer of timeline.compositionLayers) {
      if (
        layer.kind !== "media" ||
        !layer.mediaId ||
        clampedTime < layer.startTimeSec ||
        clampedTime > layer.endTimeSec
      ) {
        continue;
      }
      const el = mediaMap.get(layer.mediaId);
      if (!el || !isVideoElement(el)) continue;

      const localTime = Math.max(0, clampedTime - layer.startTimeSec);
      const trimStart = layer.sourceTrimStartSec ?? 0;
      const rate = layer.playbackRate ?? 1.0;
      const layerDur = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
      const rawClipDur =
        el.duration && isFinite(el.duration) ? el.duration : layerDur;
      const trimEnd =
        layer.sourceTrimEndSec && layer.sourceTrimEndSec > trimStart
          ? Math.min(rawClipDur, layer.sourceTrimEndSec)
          : rawClipDur;
      const span = Math.max(0.2, trimEnd - trimStart);
      const targetTime = trimStart + ((localTime * rate) % span);
      if (!targets.has(layer.mediaId)) {
        targets.set(layer.mediaId, { targetTime, playbackRate: rate });
      }
    }
  }

  const scenes = timeline.scenes;
  if (scenes.length > 0) {
    let activeIndex = scenes.findIndex(
      (s) => clampedTime >= s.startTimeSec && clampedTime < s.endTimeSec
    );
    if (activeIndex === -1) activeIndex = scenes.length - 1;

    const activeScene = scenes[activeIndex];
    const localTime = Math.max(0, clampedTime - activeScene.startTimeSec);

    for (const mediaId of activeScene.mediaIds) {
      if (targets.has(mediaId)) continue;
      const el = mediaMap.get(mediaId);
      if (!el || !isVideoElement(el)) continue;

      const trimStart = activeScene.trimStartSec ?? 0;
      const rate = activeScene.playbackRate ?? 1.0;
      const rawClipDur =
        el.duration && isFinite(el.duration) ? el.duration : activeScene.durationSec;
      const trimEnd =
        activeScene.trimEndSec && activeScene.trimEndSec > trimStart
          ? Math.min(rawClipDur, activeScene.trimEndSec)
          : rawClipDur;
      const span = Math.max(0.2, trimEnd - trimStart);
      const targetTime = trimStart + ((localTime * rate) % span);
      targets.set(mediaId, { targetTime, playbackRate: rate });
    }
  }

  return targets;
}

export function syncVideosForPlayback(
  timeline: VideoProjectTimeline,
  timeSec: number,
  mediaMap: Map<string, MediaElement>,
  isPlaying: boolean
): void {
  const activeTargets = isPlaying
    ? computeActiveVideoTargets(timeline, timeSec, mediaMap)
    : new Map<string, { targetTime: number; playbackRate: number }>();

  for (const [mediaId, el] of mediaMap.entries()) {
    if (!isVideoElement(el)) continue;
    const target = activeTargets.get(mediaId);
    if (!target || !isPlaying) {
      if (!el.paused) {
        el.pause();
      }
      continue;
    }

    el.muted = true;
    el.playsInline = true;
    if (Math.abs(el.playbackRate - target.playbackRate) > 0.05) {
      el.playbackRate = target.playbackRate;
    }
    if (Math.abs(el.currentTime - target.targetTime) > 0.35) {
      try {
        el.currentTime = target.targetTime;
      } catch {
        // Ignore seek errors before metadata is ready
      }
    }
    if (el.paused) {
      void el.play().catch(() => {});
    }
  }
}

export async function seekVideosForTime(
  timeline: VideoProjectTimeline,
  timeSec: number,
  mediaMap: Map<string, MediaElement>
): Promise<void> {
  const targets = computeActiveVideoTargets(timeline, timeSec, mediaMap);
  if (targets.size === 0) return;

  const seeks: Promise<void>[] = [];
  for (const [mediaId, { targetTime }] of targets.entries()) {
    const el = mediaMap.get(mediaId);
    if (!el || !isVideoElement(el)) continue;

    if (Math.abs(el.currentTime - targetTime) < 0.015) continue;

    seeks.push(
      new Promise<void>((resolve) => {
        const onSeeked = () => {
          el.removeEventListener("seeked", onSeeked);
          resolve();
        };
        el.addEventListener("seeked", onSeeked);
        el.currentTime = targetTime;
        // Safety fallback timeout so export never hangs on a stalled codec
        setTimeout(() => {
          el.removeEventListener("seeked", onSeeked);
          resolve();
        }, 250);
      })
    );
  }

  if (seeks.length > 0) {
    await Promise.all(seeks);
  }
}

function drawPlaceholderSlot(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  boxW: number,
  boxH: number,
  mediaId: string
): void {
  const isVideo = mediaId.includes("video");
  const numMatch = mediaId.match(/(\d+)$/);
  const slotNum = numMatch ? numMatch[1] : "1";
  const label = isVideo ? `Clip ${slotNum}` : `Photo ${slotNum}`;

  ctx.save();
  const grad = ctx.createLinearGradient(left, top, left + boxW, top + boxH);
  grad.addColorStop(0, "#E8DFF3");
  grad.addColorStop(1, "#FAF6EF");
  ctx.fillStyle = grad;
  ctx.fillRect(left, top, boxW, boxH);

  const inset = Math.max(4, Math.min(boxW, boxH) * 0.04);
  ctx.strokeStyle = "rgba(112, 81, 143, 0.45)";
  ctx.lineWidth = Math.max(1.5, Math.min(boxW, boxH) * 0.008);
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(
    left + inset,
    top + inset,
    Math.max(8, boxW - inset * 2),
    Math.max(8, boxH - inset * 2)
  );
  ctx.setLineDash([]);

  const fontSize = Math.max(14, Math.min(28, Math.round(Math.min(boxW, boxH) * 0.11)));
  ctx.fillStyle = "#392C49";
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, left + boxW * 0.5, top + boxH * 0.5);
  ctx.restore();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: MediaElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  focalX = 0.5,
  focalY = 0.5,
  extraScale = 1.0,
  offsetX = 0,
  offsetY = 0,
  rotationRad = 0
): void {
  const iw = isVideoElement(img)
    ? img.videoWidth || 1
    : img.naturalWidth || img.width || 1;
  const ih = isVideoElement(img)
    ? img.videoHeight || 1
    : img.naturalHeight || img.height || 1;
  const coverScale = Math.max(dw / iw, dh / ih) * extraScale;
  const sw = iw * coverScale;
  const sh = ih * coverScale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();

  const cx = dx + dw * 0.5 + offsetX;
  const cy = dy + dh * 0.5 + offsetY;
  ctx.translate(cx, cy);
  if (rotationRad !== 0) {
    ctx.rotate(rotationRad);
  }

  const drawX = Math.max(dw * 0.5 - sw, Math.min(-dw * 0.5, -sw * focalX));
  const drawY = Math.max(dh * 0.5 - sh, Math.min(-dh * 0.5, -sh * focalY));
  ctx.drawImage(img, drawX, drawY, sw, sh);
  ctx.restore();
}

function drawImageContainWithBlur(
  ctx: CanvasRenderingContext2D,
  img: MediaElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  extraScale = 1.0,
  filterStr = "none"
): void {
  const iw = isVideoElement(img)
    ? img.videoWidth || 1
    : img.naturalWidth || img.width || 1;
  const ih = isVideoElement(img)
    ? img.videoHeight || 1
    : img.naturalHeight || img.height || 1;

  // 1. Blurred cover backdrop so there are no harsh black bars
  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();
  const bgScale = Math.max(dw / iw, dh / ih) * 1.12;
  const bgW = iw * bgScale;
  const bgH = ih * bgScale;
  if ("filter" in ctx) {
    ctx.filter = `${filterStr !== "none" ? filterStr + " " : ""}blur(18px) brightness(0.68)`;
  }
  ctx.drawImage(img, dx + (dw - bgW) * 0.5, dy + (dh - bgH) * 0.5, bgW, bgH);

  // 2. Sharp, uncropped foreground photo preserving all faces & composition
  const fitScale = Math.min(dw / iw, dh / ih) * Math.max(0.75, Math.min(1.15, extraScale));
  const fw = iw * fitScale;
  const fh = ih * fitScale;
  if ("filter" in ctx) {
    ctx.filter = filterStr;
  }
  ctx.shadowColor = "rgba(0, 0, 0, 0.32)";
  ctx.shadowBlur = 16;
  ctx.drawImage(img, dx + (dw - fw) * 0.5, dy + (dh - fh) * 0.5, fw, fh);
  ctx.restore();
}

function easeSpringPop(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function applyEasing(name: EasingFunctionName, t: number): number {
  if (name === "linear") return clamp01(t);
  if (name === "ease-out-cubic") return easeOutCubic(t);
  if (name === "spring-pop") return easeSpringPop(t);
  return easeInOutSine(t);
}

function interpolateKeyframes(
  keyframes: CompositionKeyframe[],
  localTime: number
): CompositionKeyframe {
  if (keyframes.length === 0) {
    return {
      timeOffsetSec: 0,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      clipProgress: 1,
      easing: "linear",
    };
  }
  if (keyframes.length === 1 || localTime <= keyframes[0].timeOffsetSec) {
    return keyframes[0];
  }
  const last = keyframes[keyframes.length - 1];
  if (localTime >= last.timeOffsetSec) {
    return last;
  }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (localTime >= a.timeOffsetSec && localTime <= b.timeOffsetSec) {
      const span = Math.max(0.001, b.timeOffsetSec - a.timeOffsetSec);
      const rawT = (localTime - a.timeOffsetSec) / span;
      const t = applyEasing(b.easing, rawT);
      return {
        timeOffsetSec: localTime,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        scale: a.scale + (b.scale - a.scale) * t,
        rotationDeg: a.rotationDeg + (b.rotationDeg - a.rotationDeg) * t,
        opacity: clamp01(a.opacity + (b.opacity - a.opacity) * t),
        clipProgress: clamp01(a.clipProgress + (b.clipProgress - a.clipProgress) * t),
        maskWidthNorm:
          a.maskWidthNorm !== undefined && b.maskWidthNorm !== undefined
            ? a.maskWidthNorm + (b.maskWidthNorm - a.maskWidthNorm) * t
            : b.maskWidthNorm ?? a.maskWidthNorm,
        maskHeightNorm:
          a.maskHeightNorm !== undefined && b.maskHeightNorm !== undefined
            ? a.maskHeightNorm + (b.maskHeightNorm - a.maskHeightNorm) * t
            : b.maskHeightNorm ?? a.maskHeightNorm,
        skewYDeg:
          a.skewYDeg !== undefined && b.skewYDeg !== undefined
            ? a.skewYDeg + (b.skewYDeg - a.skewYDeg) * t
            : b.skewYDeg ?? a.skewYDeg,
        easing: b.easing,
      };
    }
  }
  return last;
}

/**
 * High-resolution parametric vector heart silhouette with two distinct upper lobes,
 * central indentation, smooth outer curves, and a tapered pointed bottom.
 */
function buildVectorHeartSilhouettePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfWidth: number,
  halfHeight: number
): void {
  const steps = 120;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t)
    );
    // Normalize parametric heart (x in [-16, 16], y in [-17, 12]) centered at (0, 0)
    const px = cx + (hx / 16) * halfWidth;
    const py = cy + ((hy + 2.2) / 14.8) * halfHeight;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function renderCompositionLayers(
  ctx: CanvasRenderingContext2D,
  timeline: VideoProjectTimeline,
  timeSec: number,
  images: Map<string, MediaElement>
): void {
  const { width, height } = timeline.resolution;
  const layers = timeline.compositionLayers ?? [];
  const clampedTime = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));

  const activeLayers = layers
    .filter((l) => {
      if (clampedTime >= timeline.totalDurationSec - 0.001) {
        return l.endTimeSec >= timeline.totalDurationSec - 0.05;
      }
      return clampedTime >= l.startTimeSec && clampedTime < l.endTimeSec;
    })
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const layer of activeLayers) {
    const localTime = clampedTime - layer.startTimeSec;
    const kf = interpolateKeyframes(layer.keyframes, localTime);

    ctx.save();
    ctx.globalAlpha = clamp01(kf.opacity);

    // Heartscape: clip all heart-tile-* layers to the authoritative vector heart
    // silhouette and apply unified composition pulse around the heart center.
    if (layer.id.startsWith("heart-tile-")) {
      const hCx = width * 0.5;
      const hCy = height * 0.5;
      const pulseStart = timeline.totalDurationSec * 0.62;
      const unifiedPulse =
        clampedTime >= pulseStart
          ? 1 + 0.045 * Math.max(0, Math.sin(((clampedTime - pulseStart) / 0.85) * Math.PI))
          : 1;
      buildVectorHeartSilhouettePath(
        ctx,
        hCx,
        hCy,
        width * 0.42 * unifiedPulse,
        height * 0.27 * unifiedPulse
      );
      ctx.clip();
      ctx.translate(hCx, hCy);
      ctx.scale(unifiedPulse, unifiedPulse);
      ctx.translate(-hCx, -hCy);
    }

    if (layer.kind === "background") {
      ctx.fillStyle = layer.backgroundColor || "#16111B";
      ctx.fillRect(0, 0, width, height);
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        width * 0.05,
        width * 0.5,
        height * 0.45,
        Math.max(width, height) * 0.72
      );
      glow.addColorStop(0, "rgba(105, 45, 80, 0.24)");
      glow.addColorStop(1, "rgba(22, 17, 27, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      continue;
    }

    if (layer.kind === "grain") {
      ctx.globalAlpha *= 0.045;
      const step = 16;
      const shift = Math.floor(clampedTime * 18) % 7;
      ctx.fillStyle = "#FAF6EF";
      for (let y = shift; y < height; y += step) {
        for (let x = (y * 3 + shift) % step; x < width; x += step) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.restore();
      continue;
    }

    if (layer.kind === "flash") {
      const flashDur = Math.max(0.05, layer.endTimeSec - layer.startTimeSec);
      const fp = 1 - clamp01(localTime / flashDur);
      ctx.fillStyle = `rgba(255, 248, 240, ${(fp * 0.62).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      continue;
    }

    if (layer.id === "lyric-camcorder-hud") {
      drawCamcorderHudLayer(ctx, width, height, layer.text || "NOV 3, 2026");
      ctx.restore();
      continue;
    }

    if (layer.kind === "shape") {
      const cx = kf.x * width;
      const cy = kf.y * height;
      const w = layer.widthNorm * width * kf.scale;
      const h = layer.heightNorm * height * kf.scale;
      ctx.translate(cx, cy);
      ctx.rotate((kf.rotationDeg * Math.PI) / 180);
      ctx.fillStyle = layer.backgroundColor || "#EBC6D4";
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.restore();
      continue;
    }

    if (layer.kind === "cassette") {
      drawCassettePlayerLayer(
        ctx,
        width,
        height,
        localTime,
        layer.text || timeline.videoTitle
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "envelope") {
      drawLuxuryEnvelopeLayer(
        ctx,
        width,
        height,
        localTime,
        layer.stationeryTheme ?? timeline.stationeryTheme ?? "ivory",
        layer.text || timeline.videoTitle,
        layer.secondaryText || timeline.recipientName || ""
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "viewfinder") {
      drawViewfinderLayer(
        ctx,
        width,
        height,
        clampedTime,
        layer.text || timeline.dateLabel || "2026 · 12 · 14"
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "newspaper") {
      drawNewspaperMastheadLayer(
        ctx,
        width,
        height,
        layer.text || timeline.videoTitle,
        layer.secondaryText || timeline.dateLabel || "SPECIAL EDITION · 2026"
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "film-strip-frame") {
      drawFilmStripSprockets(ctx, width, height, clampedTime);
      ctx.restore();
      continue;
    }

    if (layer.kind === "instant-camera") {
      drawInstantCameraLayer(ctx, width, height);
      ctx.restore();
      continue;
    }

    if (layer.kind === "light-leak") {
      drawLightLeakLayer(ctx, width, height, localTime);
      ctx.restore();
      continue;
    }

    if (layer.kind === "journal-page") {
      drawJournalPageLayer(ctx, width, height, layer.text || timeline.videoTitle);
      ctx.restore();
      continue;
    }

    if (layer.kind === "washi-tape") {
      drawWashiTapeLayer(
        ctx,
        width,
        height,
        kf.x,
        kf.y,
        layer.widthNorm,
        layer.heightNorm,
        kf.rotationDeg,
        layer.backgroundColor || "#D8C9ED"
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "streaming-intro") {
      const span = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
      drawStreamingIntroLayer(ctx, width, height, Math.max(0, Math.min(1, localTime / span)));
      ctx.restore();
      continue;
    }

    if (layer.kind === "streaming-profile-hud") {
      const span = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
      drawStreamingProfileHudLayer(ctx, width, height, localTime, span, layer.text || "");
      ctx.restore();
      continue;
    }

    if (layer.kind === "streaming-hero-hud") {
      const span = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
      drawStreamingHeroHudLayer(ctx, width, height, localTime, span, layer.text || "2026 RECAP");
      ctx.restore();
      continue;
    }

    if (layer.kind === "streaming-player-hud") {
      const span = Math.max(0.2, layer.endTimeSec - layer.startTimeSec);
      drawStreamingPlayerHudLayer(
        ctx,
        width,
        height,
        Math.max(0, Math.min(1, localTime / span)),
        layer.text || "2026 RECAP"
      );
      ctx.restore();
      continue;
    }

    if (layer.kind === "date-calendar-hud") {
      drawDateCalendarHudLayer(ctx, width, height, layer.text || "11");
      ctx.restore();
      continue;
    }

    if (layer.id === "lyric-camcorder-hud") {
      drawCamcorderHudLayer(ctx, width, height, layer.text || "NOV 3, 2026");
      ctx.restore();
      continue;
    }

    if ((layer.kind === "media" || layer.kind === "double-exposure") && layer.mediaId) {
      if (layer.kind === "double-exposure" && layer.blendMode) {
        ctx.globalCompositeOperation =
          layer.blendMode === "normal" ? "source-over" : layer.blendMode;
      }
      const el = images.get(layer.mediaId);
      const isPlaceholder = !el && layer.mediaId.startsWith("placeholder-");
      if (!el && !isPlaceholder) {
        ctx.restore();
        continue;
      }

      let cx = kf.x * width;
      let cy = kf.y * height;
      let boxW = layer.widthNorm * width;
      let boxH = layer.heightNorm * height;
      let dynScale = kf.scale;
      let dynSkewYDeg = kf.skewYDeg ?? 0;

      if (layer.id.startsWith("cr-wall-")) {
        const rest = layer.id.replace("cr-wall-", "");
        let wCols = 5;
        let idx = 0;
        const multiMatch = rest.match(/^(\d+)x-(\d+)$/);
        if (multiMatch) {
          wCols = Math.max(5, Number(multiMatch[1]));
          idx = Math.max(0, Number(multiMatch[2]) - 1);
        } else {
          idx = Math.max(0, Number(rest) - 1);
        }
        const r = Math.floor(idx / wCols);
        const c = idx % wCols;
        const halfCols = wCols * 0.5;
        const rawU = c - halfCols + 0.5 - timeSec * 0.45;
        const u = (((rawU + halfCols) % wCols) + wCols) % wCols - halfCols;
        if (Math.abs(u) > 2.55) {
          ctx.restore();
          continue;
        }
        const colStagger = c % 2 === 0 ? -0.18 : 0.18;
        const v = r - 2.0 + colStagger;
        const nx = u / 2.5;
        const ny = v / 2.3;
        const r2 = nx * nx + ny * ny;
        const globeScale = Math.max(0.65, 1.0 - 0.14 * r2);
        const seamFade = Math.abs(u) > 2.2 ? clamp01((2.5 - Math.abs(u)) / 0.3) : 1;
        ctx.globalAlpha *= seamFade;
        cx = (0.5 + u * 0.222 * (1 - 0.065 * ny * ny)) * width;
        cy = (0.5 + v * 0.215 * (1 - 0.085 * nx * nx)) * height;
        dynScale *= globeScale;
        dynSkewYDeg = -nx * ny * 11.5;
      }

      if (layer.id.startsWith("corridor-w-")) {
        const parts = layer.id.split("-");
        const wall = Number(parts[2] ?? 0); // 0=top, 1=right, 2=bottom, 3=left
        const slot = Number(parts[3] ?? 0); // 0..5
        const zDepth = 5.4 - ((slot + timeSec * 1.15) % 6);
        const persp = Math.pow(0.68, Math.max(0, zDepth));
        const depthFade = zDepth > 4.6 ? clamp01((5.4 - zDepth) / 0.8) : zDepth < 0.35 ? clamp01(zDepth / 0.35) : 1;
        ctx.globalAlpha *= depthFade;
        const spreadX = 0.44 * persp;
        const spreadY = 0.40 * persp;
        if (wall === 0) {
          cx = (0.5 + ((slot % 2 === 0 ? -0.35 : 0.35) * spreadX)) * width;
          cy = (0.5 - spreadY) * height;
        } else if (wall === 1) {
          cx = (0.5 + spreadX) * width;
          cy = (0.5 + ((slot % 2 === 0 ? -0.32 : 0.32) * spreadY)) * height;
          dynSkewYDeg = slot % 2 === 0 ? -12 : 12;
        } else if (wall === 2) {
          cx = (0.5 + ((slot % 2 === 0 ? 0.35 : -0.35) * spreadX)) * width;
          cy = (0.5 + spreadY) * height;
        } else {
          cx = (0.5 - spreadX) * width;
          cy = (0.5 + ((slot % 2 === 0 ? 0.32 : -0.32) * spreadY)) * height;
          dynSkewYDeg = slot % 2 === 0 ? 12 : -12;
        }
        dynScale *= Math.max(0.18, persp);
      }

      ctx.translate(cx, cy);
      ctx.rotate((kf.rotationDeg * Math.PI) / 180);
      if (dynSkewYDeg) {
        ctx.transform(1, Math.tan((dynSkewYDeg * Math.PI) / 180), 0, 1, 0, 0);
      }
      ctx.scale(dynScale, dynScale);

      // Frame behind photo
      if (layer.frameStyle === "polaroid") {
        const pad = Math.round(Math.min(boxW, boxH) * 0.055);
        const bottomExtra = Math.round(boxH * 0.11);
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = "#FAF6EF";
        ctx.fillRect(
          -boxW * 0.5 - pad,
          -boxH * 0.5 - pad,
          boxW + pad * 2,
          boxH + pad + bottomExtra
        );
        ctx.restore();
      } else if (layer.frameStyle === "editorial-border") {
        const b = 5;
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
        ctx.shadowBlur = 18;
        ctx.fillStyle = "#FAF6EF";
        ctx.fillRect(-boxW * 0.5 - b, -boxH * 0.5 - b, boxW + b * 2, boxH + b * 2);
        ctx.restore();
      }

      if (layer.id.startsWith("tunnel-w-")) {
        const parts = layer.id.split("-");
        const rIdx = Number(parts[2] ?? 0); // 0..5 (inner to outer)
        const cIdx = Number(parts[3] ?? 0); // 0..15 (16 sectors around 360 deg)
        const totalSectors = 16;
        const stepRad = (Math.PI * 2) / totalSectors;
        const a0 = cIdx * stepRad - Math.PI * 0.5;
        const a1 = (cIdx + 1) * stepRad - Math.PI * 0.5;
        const vanX = 0;
        const vanY = height * 0.54 - height * 0.5;
        // Exponential 1/z perspective ring compression from deep center (0.038*w) to full-bleed edges
        const baseInner = width * 0.038 * Math.pow(1.66, rIdx) * Math.max(0.5, kf.scale);
        const baseOuter = width * 0.038 * Math.pow(1.66, rIdx + 1) * Math.max(0.5, kf.scale);
        const buildSector = () => {
          ctx.beginPath();
          ctx.arc(vanX, vanY, baseOuter, a0, a1, false);
          ctx.arc(vanX, vanY, baseInner, a1, a0, true);
          ctx.closePath();
        };
        buildSector();
        ctx.save();
        ctx.clip();
        const midA = (a0 + a1) * 0.5;
        const midR = (baseInner + baseOuter) * 0.5;
        const sCx = vanX + Math.cos(midA) * midR;
        const sCy = vanY + Math.sin(midA) * midR;
        const patch = Math.max(baseOuter - baseInner, midR * stepRad) * 1.25;
        if (el) {
          drawImageCover(
            ctx,
            el,
            sCx - patch * 0.5,
            sCy - patch * 0.5,
            patch,
            patch,
            layer.crop?.focalX ?? 0.5,
            layer.crop?.focalY ?? 0.42,
            1.0
          );
        }
        // Strong 3D tunnel depth darkening receding into the center vanishing point
        const depthShade = [0.74, 0.54, 0.36, 0.20, 0.08, 0][rIdx] ?? 0;
        if (depthShade > 0) {
          ctx.fillStyle = `rgba(0,0,0,${depthShade})`;
          ctx.fillRect(sCx - patch, sCy - patch, patch * 2, patch * 2);
        }
        ctx.restore();
        buildSector();
        ctx.strokeStyle = "#08080A";
        ctx.lineWidth = Math.max(1.8, width * 0.004);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (layer.id.startsWith("dc-wedge-")) {
        const wIdx = Math.max(0, Math.min(4, Number(layer.id.replace("dc-wedge-", "")) - 1));
        const arcCx = width * 0.11 - width * 0.5;
        const arcCy = height * 0.44 - height * 0.5;
        const rInner = width * 0.28;
        const rOuter = width * 0.96;
        const totalDeg = 104;
        const stepDeg = totalDeg / 5;
        const a0 = ((-96 + wIdx * stepDeg) * Math.PI) / 180;
        const a1 = ((-96 + (wIdx + 1) * stepDeg) * Math.PI) / 180;
        const buildWedge = () => {
          ctx.beginPath();
          ctx.arc(arcCx, arcCy, rOuter, a0, a1, false);
          ctx.arc(arcCx, arcCy, rInner, a1, a0, true);
          ctx.closePath();
        };
        buildWedge();
        ctx.save();
        ctx.clip();
        const midA = (a0 + a1) * 0.5;
        const midR = (rInner + rOuter) * 0.5;
        const wCx = arcCx + Math.cos(midA) * midR;
        const wCy = arcCy + Math.sin(midA) * midR;
        const patchSize = (rOuter - rInner) * 1.18;
        if (el) {
          drawImageCover(
            ctx,
            el,
            wCx - patchSize * 0.5,
            wCy - patchSize * 0.5,
            patchSize,
            patchSize,
            layer.crop?.focalX ?? 0.5,
            layer.crop?.focalY ?? 0.38,
            layer.crop?.scale ?? 1.0
          );
        }
        ctx.restore();
        buildWedge();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = Math.max(2, width * 0.0045);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Clipping mask & wipe reveal
      ctx.beginPath();
      const left = -boxW * 0.5;
      const top = -boxH * 0.5;
      const cp = clamp01(kf.clipProgress);

      if (layer.mask === "circle") {
        const r = Math.min(boxW, boxH) * 0.5 * cp;
        ctx.arc(0, 0, Math.max(1, r), 0, Math.PI * 2);
      } else if (layer.mask === "horizontal-window") {
        const mw = (kf.maskWidthNorm ?? 1) * boxW;
        const mh = (kf.maskHeightNorm ?? cp) * boxH;
        ctx.rect(-mw * 0.5, -mh * 0.5, mw, mh);
      } else if (layer.mask === "vertical-window") {
        const mw = (kf.maskWidthNorm ?? cp) * boxW;
        const mh = (kf.maskHeightNorm ?? 1) * boxH;
        ctx.rect(-mw * 0.5, -mh * 0.5, mw, mh);
      } else if (layer.mask === "heart") {
        const s = Math.max(0.15, cp);
        buildVectorHeartSilhouettePath(ctx, 0, 0, boxW * 0.48 * s, boxH * 0.46 * s);
      } else if (layer.mask === "torn-paper") {
        const seed = layer.id.charCodeAt(layer.id.length - 1) || 7;
        buildTornPaperPath(ctx, left, top, boxW, boxH, seed, cp);
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
        ctx.shadowBlur = 14;
        ctx.strokeStyle = "#F7F1E5";
        ctx.lineWidth = Math.max(5, Math.min(12, boxW * 0.018));
        ctx.stroke();
        ctx.restore();
        buildTornPaperPath(ctx, left, top, boxW, boxH, seed, cp);
      } else if (layer.mask === "wipe-up") {
        const visH = boxH * cp;
        ctx.rect(left, top + (boxH - visH), boxW, visH);
      } else if (layer.mask === "wipe-left") {
        ctx.rect(left, top, boxW * cp, boxH);
      } else if (layer.mask === "pill") {
        const r = Math.min(boxW, boxH) * 0.5;
        ctx.roundRect(left, top, boxW, boxH, r);
      } else if (layer.mask === "rounded") {
        const r = Math.min(24, Math.min(boxW, boxH) * 0.06);
        ctx.roundRect(left, top, boxW, boxH, r);
      } else {
        ctx.rect(left, top, boxW, boxH);
      }
      ctx.clip();

      // Automatic Filter Engine
      const activeFilter = resolveFilterForTime(
        layer.filterPreset ?? timeline.filterPreset ?? "natural",
        layer.filterIntensity ?? timeline.filterIntensity ?? 1.0,
        layer.filterTransitionTo,
        clampedTime
      );
      const filterStr = buildCanvasFilterString(activeFilter);
      if ("filter" in ctx) {
        ctx.filter = filterStr;
      }

      if (!el) {
        drawPlaceholderSlot(ctx, left, top, boxW, boxH, layer.mediaId);
      } else if (layer.crop?.mode === "contain" && !layer.id.startsWith("stream-")) {
        drawImageContainWithBlur(
          ctx,
          el,
          left,
          top,
          boxW,
          boxH,
          layer.crop.scale ?? 1.0,
          filterStr
        );
      } else {
        drawImageCover(
          ctx,
          el,
          left,
          top,
          boxW,
          boxH,
          layer.crop?.focalX ?? 0.5,
          layer.crop?.focalY ?? 0.38,
          layer.crop?.scale ?? 1.0
        );
      }

      if ("filter" in ctx) {
        ctx.filter = "none";
      }

      if (activeFilter.overlayAlpha > 0.005) {
        ctx.fillStyle = activeFilter.overlayColor;
        ctx.globalAlpha *= activeFilter.overlayAlpha;
        ctx.fillRect(left, top, boxW, boxH);
      }

      if (layer.id.startsWith("orbit-card-") && layer.text) {
        const grad = ctx.createLinearGradient(0, top + boxH * 0.65, 0, top + boxH);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(0,0,0,0.72)");
        ctx.fillStyle = grad;
        ctx.fillRect(left, top + boxH * 0.65, boxW, boxH * 0.35);
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.font = `500 ${Math.round(boxW * 0.09)}px system-ui, sans-serif`;
        ctx.fillText(layer.text, left + boxW * 0.08, top + boxH * 0.93);
      }

      if (layer.id.startsWith("orbit-hero-")) {
        const r = Math.min(24, Math.min(boxW, boxH) * 0.06);
        const grad = ctx.createLinearGradient(0, top + boxH * 0.68, 0, top + boxH);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(0,0,0,0.72)");
        ctx.fillStyle = grad;
        ctx.fillRect(left, top + boxH * 0.68, boxW, boxH * 0.32);

        if (layer.text) {
          const [dateStr, dayStr] = layer.text.split("|");
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.font = `600 ${Math.round(boxW * 0.062)}px system-ui, -apple-system, sans-serif`;
          ctx.fillText(dateStr || "Dec 6, 2026", left + boxW * 0.06, top + boxH * 0.91);
          if (dayStr) {
            ctx.fillStyle = "rgba(255,255,255,0.72)";
            ctx.font = `400 ${Math.round(boxW * 0.044)}px system-ui, -apple-system, sans-serif`;
            ctx.fillText(dayStr, left + boxW * 0.06, top + boxH * 0.96);
          }
        }

        ctx.strokeStyle = "rgba(255, 204, 145, 0.85)";
        ctx.lineWidth = Math.max(2, boxW * 0.007);
        ctx.beginPath();
        ctx.roundRect(left, top, boxW, boxH, r);
        ctx.stroke();
      }

      ctx.restore();
      continue;
    }

    if (layer.kind === "text" && layer.text) {
      const style = layer.textStyle ?? {
        fontFamily: "serif",
        color: "#FAF6EF",
        position: "center",
        animation: "fade-in",
        sizeScale: 1,
      };
      const baseFontPx = Math.round(
        Math.min(width, height) * 0.06 * (style.sizeScale || 1)
      );
      const fontFamily =
        style.fontFamily === "serif"
          ? '"Playfair Display", Georgia, serif'
          : '"DM Sans", system-ui, sans-serif';

      const cx = kf.x * width;
      const cy = kf.y * height;

      let displayText = layer.text;
      if (style.animation === "typewriter") {
        const p = clamp01(localTime / 0.85);
        displayText = layer.text.slice(0, Math.max(1, Math.floor(layer.text.length * p)));
      }

      ctx.translate(cx, cy);
      ctx.rotate((kf.rotationDeg * Math.PI) / 180);
      ctx.scale(kf.scale, kf.scale);

      const cp = clamp01(kf.clipProgress);
      if (cp < 0.999) {
        const clipW = Math.max(4, layer.widthNorm * width * cp);
        ctx.beginPath();
        if (layer.id === "l365-sub") {
          const fullW = layer.widthNorm * width;
          ctx.rect(-fullW * 0.5, -height * 0.4, clipW, height * 0.8);
        } else {
          ctx.rect(-clipW * 0.5, -height * 0.4, clipW, height * 0.8);
        }
        ctx.clip();
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = style.color || "#FAF6EF";
      ctx.shadowColor = "rgba(18, 12, 22, 0.78)";
      ctx.shadowBlur = 18;

      if (layer.id === "l365-num") {
        ctx.font = `600 ${baseFontPx}px ${fontFamily}`;
        const textW = Math.max(40, ctx.measureText(displayText).width);
        const sp = clamp01((localTime - 0.35) / 1.0);
        const scanP = localTime < 0.35 ? 0 : sp * sp * (3 - 2 * sp);

        // Base translucent white 365
        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
        ctx.shadowColor = "rgba(18, 12, 22, 0.35)";
        ctx.shadowBlur = 10;
        ctx.fillText(displayText, 0, 0);
        ctx.restore();

        // Gold swept portion left of scanner bar
        if (scanP > 0.005) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-textW * 0.54, -baseFontPx * 0.75, textW * 1.08 * scanP, baseFontPx * 1.5);
          ctx.clip();
          ctx.fillStyle = style.color || "#F4C84A";
          ctx.shadowColor = "rgba(244, 200, 74, 0.45)";
          ctx.shadowBlur = 14;
          ctx.fillText(displayText, 0, 0);
          ctx.restore();
        }

        // Glowing vertical white scanner bar
        if (scanP > 0.01 && scanP < 0.992) {
          const barX = -textW * 0.5 + textW * scanP;
          const barW = Math.max(3, Math.round(width * 0.0055));
          const barH = baseFontPx * 1.18;
          ctx.save();
          ctx.fillStyle = "#FFFFFF";
          ctx.shadowColor = "rgba(255, 255, 255, 0.95)";
          ctx.shadowBlur = 16;
          ctx.fillRect(barX - barW * 0.5, -barH * 0.5, barW, barH);
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      if (
        layer.id === "l365-sub" ||
        layer.id === "cr-rewind-title" ||
        layer.id === "slices-title" ||
        layer.id === "lyric-line-1" ||
        layer.id === "lyric-line-2" ||
        layer.id === "dc-header" ||
        layer.id === "dc-ending" ||
        layer.id.startsWith("lyric-script-")
      ) {
        ctx.font = `italic 500 ${baseFontPx}px "Segoe Script", "Brush Script MT", "Playfair Display", Georgia, cursive`;
        ctx.fillStyle = style.color || "#FFFFFF";
        ctx.shadowColor = layer.id === "cr-rewind-title" ? "rgba(0, 0, 0, 0.9)" : "rgba(18, 12, 22, 0.55)";
        ctx.shadowBlur = layer.id === "cr-rewind-title" ? 22 : 12;
        const lines = displayText.split("\n").filter(Boolean);
        const lh = baseFontPx * 1.08;
        const startY = -((lines.length - 1) * lh) * 0.5;
        lines.forEach((line, idx) => {
          ctx.fillText(line, 0, startY + idx * lh);
        });
        ctx.restore();
        continue;
      }

      if (layer.id.startsWith("l365-month-")) {
        ctx.font = `800 ${baseFontPx}px "DM Sans", system-ui, sans-serif`;
        ctx.fillStyle = style.color || "#FFFFFF";
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 14;
        const chars = displayText.split("");
        const tracking = baseFontPx * 0.14;
        const widths = chars.map((ch) => ctx.measureText(ch).width);
        const totalW =
          widths.reduce((acc, w) => acc + w, 0) +
          Math.max(0, chars.length - 1) * tracking;
        let curX = -totalW * 0.5;
        for (let ci = 0; ci < chars.length; ci++) {
          const cw = widths[ci];
          ctx.fillText(chars[ci], curX + cw * 0.5, 0);
          curX += cw + tracking;
        }
        ctx.restore();
        continue;
      }

      const maxW = layer.widthNorm * width;
      const explicitLines = displayText.split("\n").filter(Boolean);

      if (explicitLines.length >= 2) {
        const topSize = Math.round(baseFontPx * 0.52);
        const mainSize = Math.round(baseFontPx * 1.18);
        ctx.font = `600 ${topSize}px ${fontFamily}`;
        ctx.fillText(explicitLines[0], 0, -mainSize * 0.56);
        ctx.font = `700 ${mainSize}px ${fontFamily}`;
        ctx.fillText(explicitLines.slice(1).join(" "), 0, mainSize * 0.1);

        if (layer.secondaryText) {
          const subSize = Math.max(14, Math.round(baseFontPx * 0.42));
          ctx.font = `italic 500 ${subSize}px "Playfair Display", Georgia, serif`;
          ctx.fillText(layer.secondaryText, 0, mainSize * 0.78);
        }
      } else {
        ctx.font = `600 ${baseFontPx}px ${fontFamily}`;
        const words = displayText.split(/\s+/);
        const lines: string[] = [];
        let current = "";
        for (const w of words) {
          const cand = current ? `${current} ${w}` : w;
          if (ctx.measureText(cand).width > maxW && current) {
            lines.push(current);
            current = w;
          } else {
            current = cand;
          }
        }
        if (current) lines.push(current);

        const lh = baseFontPx * 1.24;
        const startY = -((lines.length - 1) * lh) * 0.5;
        lines.forEach((line, idx) => {
          ctx.fillText(line, 0, startY + idx * lh);
        });

        if (layer.secondaryText) {
          const subSize = Math.max(14, Math.round(baseFontPx * 0.42));
          ctx.font = `italic 500 ${subSize}px "Playfair Display", Georgia, serif`;
          ctx.fillText(
            layer.secondaryText,
            0,
            startY + lines.length * lh + subSize * 0.35
          );
        }
      }

      ctx.restore();
      continue;
    }

    ctx.restore();
  }
}

export function getAnimationTransform(
  anim: PhotoAnimationType,
  rawProgress: number,
  speed: number,
  width: number,
  height: number
): { scale: number; ox: number; oy: number; rot: number; alpha: number } {
  const p = clamp01(rawProgress * speed);
  const eased = easeInOutSine(p);

  switch (anim) {
    case "slow-zoom-in":
      return { scale: 1.0 + 0.14 * eased, ox: 0, oy: 0, rot: 0, alpha: 1 };
    case "slow-zoom-out":
      return { scale: 1.15 - 0.14 * eased, ox: 0, oy: 0, rot: 0, alpha: 1 };
    case "pan-left":
      return {
        scale: 1.12,
        ox: (0.5 - eased) * width * 0.08,
        oy: 0,
        rot: 0,
        alpha: 1,
      };
    case "pan-right":
      return {
        scale: 1.12,
        ox: (eased - 0.5) * width * 0.08,
        oy: 0,
        rot: 0,
        alpha: 1,
      };
    case "pan-up":
      return {
        scale: 1.12,
        ox: 0,
        oy: (0.5 - eased) * height * 0.07,
        rot: 0,
        alpha: 1,
      };
    case "pan-down":
      return {
        scale: 1.12,
        ox: 0,
        oy: (eased - 0.5) * height * 0.07,
        rot: 0,
        alpha: 1,
      };
    case "gentle-rotate":
      return {
        scale: 1.1,
        ox: 0,
        oy: 0,
        rot: (eased - 0.5) * 0.035,
        alpha: 1,
      };
    case "pop-in": {
      const pop = easeOutCubic(Math.min(1, p * 2.4));
      return {
        scale: 0.9 + 0.14 * pop,
        ox: 0,
        oy: 0,
        rot: 0,
        alpha: Math.min(1, p * 4.0),
      };
    }
    case "slide-in": {
      const slide = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 1.06,
        ox: (1 - slide) * width * 0.12,
        oy: 0,
        rot: 0,
        alpha: 1,
      };
    }
    case "soft-focus-reveal": {
      const reveal = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 1.08 - 0.06 * reveal,
        ox: 0,
        oy: (1 - reveal) * height * 0.02,
        rot: 0,
        alpha: reveal,
      };
    }
    case "floating":
      return {
        scale: 1.04 + Math.sin(p * Math.PI) * 0.03,
        ox: Math.sin(p * Math.PI * 2) * width * 0.015,
        oy: Math.cos(p * Math.PI * 2) * height * 0.015,
        rot: Math.sin(p * Math.PI * 2) * 0.015,
        alpha: 1,
      };
    case "film-shutter": {
      const snap = easeOutCubic(Math.min(1, p * 4.0));
      return {
        scale: 1.05 - 0.03 * snap,
        ox: 0,
        oy: (1 - snap) * height * 0.06,
        rot: 0,
        alpha: snap,
      };
    }
    case "paper-unfold": {
      const unfold = easeOutCubic(Math.min(1, p * 2.2));
      return {
        scale: 0.92 + 0.1 * unfold,
        ox: 0,
        oy: (1 - unfold) * height * 0.04,
        rot: (1 - unfold) * -0.04,
        alpha: unfold,
      };
    }
    case "photo-stack": {
      const drop = easeOutCubic(Math.min(1, p * 2.5));
      return {
        scale: 1.08 - 0.08 * drop,
        ox: (1 - drop) * width * 0.04,
        oy: (1 - drop) * -height * 0.05,
        rot: (1 - drop) * 0.06,
        alpha: Math.min(1, p * 3.5),
      };
    }
    case "sliding-panel": {
      const slide = easeInOutSine(Math.min(1, p * 1.8));
      return {
        scale: 1.05,
        ox: (1 - slide) * -width * 0.14,
        oy: 0,
        rot: 0,
        alpha: 1,
      };
    }
    case "curtain-reveal":
    case "mask-expand":
    case "circular-reveal": {
      const open = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 0.94 + 0.1 * open,
        ox: 0,
        oy: 0,
        rot: 0,
        alpha: Math.min(1, p * 3.0),
      };
    }
    case "photo-scatter": {
      const out = easeInOutSine(p);
      return {
        scale: 1.04 - 0.06 * out,
        ox: out * width * 0.04,
        oy: out * height * 0.03,
        rot: out * 0.04,
        alpha: 1,
      };
    }
    case "photo-gather": {
      const gather = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 1.1 - 0.08 * gather,
        ox: (1 - gather) * width * 0.06,
        oy: (1 - gather) * height * 0.05,
        rot: (1 - gather) * -0.05,
        alpha: Math.min(1, p * 3.0),
      };
    }
    case "page-turn": {
      const turn = easeInOutSine(Math.min(1, p * 2.0));
      return {
        scale: 1.02 + 0.04 * Math.sin(turn * Math.PI),
        ox: (1 - turn) * width * 0.08,
        oy: 0,
        rot: (1 - turn) * 0.03,
        alpha: Math.min(1, p * 3.0),
      };
    }
    case "smooth-parallax":
      return {
        scale: 1.1,
        ox: (eased - 0.5) * width * 0.06,
        oy: (0.5 - eased) * height * 0.04,
        rot: 0,
        alpha: 1,
      };
    case "gentle-spring": {
      const t = Math.min(1, p * 2.2);
      const spring = 1 - Math.exp(-5 * t) * Math.cos(t * Math.PI * 2.5);
      return {
        scale: 0.94 + 0.08 * spring,
        ox: 0,
        oy: (1 - spring) * height * 0.025,
        rot: 0,
        alpha: Math.min(1, p * 3.5),
      };
    }
    case "horizontal-strip-expand": {
      const expand = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 0.9 + 0.14 * expand,
        ox: (1 - expand) * -width * 0.06,
        oy: 0,
        rot: 0,
        alpha: Math.min(1, p * 3.0),
      };
    }
    case "vertical-strip-expand": {
      const expand = easeOutCubic(Math.min(1, p * 2.0));
      return {
        scale: 0.92 + 0.12 * expand,
        ox: 0,
        oy: (1 - expand) * height * 0.05,
        rot: 0,
        alpha: Math.min(1, p * 3.0),
      };
    }
    case "ken-burns":
    default:
      return {
        scale: 1.02 + 0.12 * eased,
        ox: (eased - 0.5) * width * 0.05,
        oy: (0.5 - eased) * height * 0.03,
        rot: 0,
        alpha: 1,
      };
  }
}

function applyColorGrade(
  ctx: CanvasRenderingContext2D,
  grade: ColorGradePreset | undefined,
  width: number,
  height: number
): void {
  if (!grade || grade === "none") return;

  ctx.save();
  if (grade === "warm-golden") {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.4,
      width * 0.15,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75
    );
    grad.addColorStop(0, "rgba(255, 214, 153, 0.10)");
    grad.addColorStop(1, "rgba(62, 34, 48, 0.24)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "direct-flash") {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.22,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.7
    );
    grad.addColorStop(0, "rgba(255, 255, 255, 0.08)");
    grad.addColorStop(1, "rgba(18, 12, 22, 0.36)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "nostalgic-film") {
    ctx.fillStyle = "rgba(218, 182, 130, 0.14)";
    ctx.fillRect(0, 0, width, height);
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.25,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(48, 37, 54, 0.28)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "soft-ivory") {
    ctx.fillStyle = "rgba(250, 246, 239, 0.08)";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

function drawFilmGrainAndLeaks(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  width: number,
  height: number
): void {
  if (scene.lightLeak) {
    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(localTime * 1.4);
    const leak = ctx.createRadialGradient(
      width * 0.1,
      height * 0.15,
      10,
      width * 0.15,
      height * 0.2,
      Math.max(width, height) * 0.55
    );
    leak.addColorStop(0, `rgba(255, 198, 138, ${0.22 * pulse + 0.08})`);
    leak.addColorStop(0.5, `rgba(235, 198, 212, ${0.1 * pulse})`);
    leak.addColorStop(1, "rgba(255, 198, 138, 0)");
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (scene.filmGrain) {
    ctx.save();
    ctx.globalAlpha = 0.045;
    const step = 18;
    const shift = Math.floor(localTime * 12) % 7;
    ctx.fillStyle = "#302536";
    for (let y = shift; y < height; y += step) {
      for (let x = (y * 3 + shift) % step; x < width; x += step) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.restore();
  }

  if (scene.flashOnEntry && localTime < 0.22) {
    const flashAlpha = (1 - localTime / 0.22) * 0.65;
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (scene.letterbox) {
    const barH = Math.round(height * 0.055);
    ctx.save();
    ctx.fillStyle = "#1B1420";
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
    ctx.restore();
  }
}

function drawSceneText(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  width: number,
  height: number
): void {
  const text = scene.textOverlay?.trim();
  if (!text) return;

  const anim: TextAnimationType = scene.textStyle.animation;
  const speed = scene.animationSpeed || 1;
  const revealWindow = Math.max(0.35, 1.0 / speed);
  const tp = clamp01(localTime / revealWindow);
  const eased = easeOutCubic(tp);

  let displayText = text;
  let alpha = 1;
  let offsetY = 0;
  let scale = 1;

  switch (anim) {
    case "typewriter": {
      const count = Math.max(1, Math.floor(text.length * eased));
      displayText = text.slice(0, count);
      break;
    }
    case "letter-reveal":
      alpha = eased;
      scale = 0.96 + 0.04 * eased;
      break;
    case "slide-up":
      alpha = eased;
      offsetY = (1 - eased) * height * 0.04;
      break;
    case "gentle-scale":
      alpha = eased;
      scale = 0.86 + 0.14 * eased;
      break;
    case "cinematic-reveal":
      alpha = eased;
      scale = 1.07 - 0.07 * eased;
      break;
    case "fade-in":
    default:
      alpha = eased;
      break;
  }

  const hasPhoto = scene.mediaIds.length > 0;
  const isScrapbook = scene.layout === "scrapbook";
  const baseFontPx = Math.round(
    Math.min(width, height) * 0.054 * (scene.textStyle.sizeScale || 1)
  );
  const fontFamily =
    scene.textStyle.fontFamily === "serif"
      ? '"Playfair Display", Georgia, serif'
      : '"DM Sans", system-ui, sans-serif';

  ctx.save();
  ctx.globalAlpha *= alpha;

  let textY = height * 0.5;
  if (scene.textStyle.position === "top") textY = height * 0.14;
  else if (scene.textStyle.position === "bottom") textY = height * 0.84;

  if (hasPhoto && !isScrapbook) {
    const grad = ctx.createLinearGradient(
      0,
      textY - baseFontPx * 2.4,
      0,
      textY + baseFontPx * 2.4
    );
    grad.addColorStop(0, "rgba(27, 20, 32, 0)");
    grad.addColorStop(0.5, "rgba(27, 20, 32, 0.62)");
    grad.addColorStop(1, "rgba(27, 20, 32, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, textY - baseFontPx * 2.4, width, baseFontPx * 4.8);
  }

  ctx.translate(width * 0.5, textY + offsetY);
  ctx.scale(scale, scale);

  ctx.font = `600 ${baseFontPx}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    hasPhoto && !isScrapbook ? "#FFFFFF" : scene.textStyle.color || "#302536";

  if (hasPhoto && !isScrapbook) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 14;
  }

  const maxWidth = width * 0.82;
  const words = displayText.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const lineHeight = baseFontPx * 1.28;
  const startY = -((lines.length - 1) * lineHeight) * 0.5;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, startY + idx * lineHeight);
  });

  // Subtle decorative divider line on intro/outro cards
  if (scene.role === "intro" || scene.role === "outro") {
    const ruleY = startY + lines.length * lineHeight + baseFontPx * 0.35;
    ctx.strokeStyle = hasPhoto ? "rgba(255,255,255,0.65)" : "#692D50";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-width * 0.08, ruleY);
    ctx.lineTo(width * 0.08, ruleY);
    ctx.stroke();
  }

  ctx.restore();
}

function drawSingleScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  width: number,
  height: number,
  images: Map<string, MediaElement>
): void {
  const progress = clamp01(localTime / Math.max(0.1, scene.durationSec));
  const { scale, ox, oy, rot, alpha } = getAnimationTransform(
    scene.animation,
    progress,
    scene.animationSpeed,
    width,
    height
  );

  // Base warm ivory canvas
  ctx.fillStyle = "#FAF6EF";
  ctx.fillRect(0, 0, width, height);

  if (scene.backgroundColor) {
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = scene.backgroundColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha *= alpha;

  if (scene.colorAdjustment && "filter" in ctx) {
    const ca = scene.colorAdjustment;
    const warmPct = Math.max(0, Math.round((ca.warmth || 0) * 40));
    ctx.filter = `brightness(${ca.brightness}) contrast(${ca.contrast}) saturate(${ca.saturation})${warmPct > 0 ? ` sepia(${warmPct}%)` : ""}`;
  }

  const effFocalX = scene.focalX ?? scene.crop.focalX;
  const effFocalY = scene.focalY ?? scene.crop.focalY;
  const layout =
    scene.containBlur && scene.layout !== "collage" && scene.layout !== "split-screen"
      ? "framed-blur"
      : (scene.layout ?? (scene.role === "collage" ? "collage" : "fullscreen"));

  if ((layout === "collage" || layout === "split-screen") && scene.mediaIds.length >= 2) {
    const imgA = images.get(scene.mediaIds[0]);
    const imgB = images.get(scene.mediaIds[1]);
    const pad = Math.round(Math.min(width, height) * 0.035);
    const gap = Math.round(pad * 0.65);

    if (height >= width) {
      const slotW = width - pad * 2;
      const slotH = (height - pad * 2 - gap) / 2;
      if (imgA) {
        drawImageCover(ctx, imgA, pad, pad, slotW, slotH, 0.5, 0.45, scale, ox * 0.4, oy * 0.4);
      }
      if (imgB) {
        drawImageCover(ctx, imgB, pad, pad + slotH + gap, slotW, slotH, 0.5, 0.45, scale, -ox * 0.4, -oy * 0.4);
      }
    } else {
      const slotW = (width - pad * 2 - gap) / 2;
      const slotH = height - pad * 2;
      if (imgA) {
        drawImageCover(ctx, imgA, pad, pad, slotW, slotH, 0.5, 0.45, scale, ox * 0.4, oy * 0.4);
      }
      if (imgB) {
        drawImageCover(ctx, imgB, pad + slotW + gap, pad, slotW, slotH, 0.5, 0.45, scale, -ox * 0.4, -oy * 0.4);
      }
    }
  } else if (layout === "framed-blur" && scene.mediaIds.length > 0) {
    const img = images.get(scene.mediaIds[0]);
    if (img) {
      // Softly blurred darkened background
      ctx.save();
      if ("filter" in ctx) {
        ctx.filter = "blur(18px) brightness(0.65)";
      }
      drawImageCover(ctx, img, -20, -20, width + 40, height + 40, 0.5, 0.5, 1.15);
      ctx.restore();

      // Crisp inner framed portrait
      const padX = Math.round(width * 0.08);
      const padY = Math.round(height * 0.14);
      const fw = width - padX * 2;
      const fh = height - padY * 2;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 24;
      ctx.fillStyle = "#FAF6EF";
      ctx.fillRect(padX - 8, padY - 8, fw + 16, fh + 16);
      ctx.restore();

      drawImageCover(
        ctx,
        img,
        padX,
        padY,
        fw,
        fh,
        scene.crop.focalX,
        scene.crop.focalY,
        scale,
        ox * 0.5,
        oy * 0.5
      );
    }
  } else if (layout === "scrapbook" && scene.mediaIds.length > 0) {
    const img = images.get(scene.mediaIds[0]);
    if (img) {
      const cardW = Math.round(width * 0.8);
      const cardH = Math.round(height * 0.62);
      const cx = width * 0.5;
      const cy = height * 0.46;
      const tilt = ((scene.id.charCodeAt(scene.id.length - 1) % 3) - 1) * 0.025;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt + rot);
      ctx.shadowColor = "rgba(48, 37, 54, 0.2)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH + Math.round(height * 0.06));
      ctx.restore();

      const innerPad = Math.round(cardW * 0.05);
      drawImageCover(
        ctx,
        img,
        cx - cardW * 0.5 + innerPad,
        cy - cardH * 0.5 + innerPad,
        cardW - innerPad * 2,
        cardH - innerPad * 2,
        scene.crop.focalX,
        scene.crop.focalY,
        scale * 0.98,
        ox * 0.3,
        oy * 0.3,
        tilt + rot
      );
    }
  } else if (scene.mediaIds.length > 0) {
    const img = images.get(scene.mediaIds[0]);
    if (img) {
      drawImageCover(
        ctx,
        img,
        0,
        0,
        width,
        height,
        effFocalX,
        effFocalY,
        scale * (scene.crop.scale || 1),
        ox,
        oy,
        rot
      );
      if (scene.role === "intro" || scene.role === "outro") {
        ctx.fillStyle = "rgba(27, 20, 32, 0.36)";
        ctx.fillRect(0, 0, width, height);
      }
    }
  } else {
    const pad = Math.round(Math.min(width, height) * 0.06);
    ctx.strokeStyle = "#692D50";
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
  }

  ctx.restore();

  applyColorGrade(ctx, scene.colorGrade, width, height);
  drawFilmGrainAndLeaks(ctx, scene, localTime, width, height);
  drawSceneText(ctx, scene, localTime, width, height);
}

export function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  timeline: VideoProjectTimeline,
  timeSec: number,
  images: Map<string, MediaElement>
): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (timeline.compositionLayers && timeline.compositionLayers.length > 0) {
    renderCompositionLayers(ctx, timeline, timeSec, images);
    return;
  }

  const { width, height } = timeline.resolution;
  const scenes = timeline.scenes;
  if (scenes.length === 0) {
    ctx.fillStyle = "#FAF6EF";
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const clampedTime = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));
  let activeIndex = scenes.findIndex(
    (s) => clampedTime >= s.startTimeSec && clampedTime < s.endTimeSec
  );
  if (activeIndex === -1) {
    activeIndex = scenes.length - 1;
  }

  const activeScene = scenes[activeIndex];
  const localTime = clampedTime - activeScene.startTimeSec;
  const prevScene = activeIndex > 0 ? scenes[activeIndex - 1] : null;
  const transDur = Math.min(
    activeScene.transitionDurationSec || 0.4,
    activeScene.durationSec * 0.45
  );

  if (
    prevScene &&
    localTime < transDur &&
    activeScene.transition !== "hard-cut"
  ) {
    const tp = easeInOutSine(localTime / transDur);

    if (activeScene.transition === "film-cut") {
      drawSingleScene(
        ctx,
        tp < 0.35 ? prevScene : activeScene,
        tp < 0.35 ? prevScene.durationSec : localTime,
        width,
        height,
        images
      );
      ctx.save();
      ctx.globalAlpha = Math.sin(tp * Math.PI) * 0.65;
      ctx.fillStyle = "#FAF6EF";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }

    if (activeScene.transition === "slide") {
      drawSingleScene(ctx, prevScene, prevScene.durationSec, width, height, images);
      ctx.save();
      ctx.translate((1 - tp) * width, 0);
      drawSingleScene(ctx, activeScene, localTime, width, height, images);
      ctx.restore();
      return;
    }

    if (activeScene.transition === "wipe") {
      drawSingleScene(ctx, prevScene, prevScene.durationSec, width, height, images);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width * tp, height);
      ctx.clip();
      drawSingleScene(ctx, activeScene, localTime, width, height, images);
      ctx.restore();
      return;
    }

    if (activeScene.transition === "zoom") {
      drawSingleScene(ctx, prevScene, prevScene.durationSec, width, height, images);
      ctx.save();
      ctx.globalAlpha = tp;
      ctx.translate(width * 0.5, height * 0.5);
      const s = 0.88 + 0.12 * tp;
      ctx.scale(s, s);
      ctx.translate(-width * 0.5, -height * 0.5);
      drawSingleScene(ctx, activeScene, localTime, width, height, images);
      ctx.restore();
      return;
    }

    drawSingleScene(ctx, prevScene, prevScene.durationSec, width, height, images);
    ctx.save();
    ctx.globalAlpha = tp;
    drawSingleScene(ctx, activeScene, localTime, width, height, images);
    ctx.restore();
    return;
  }

  drawSingleScene(ctx, activeScene, localTime, width, height, images);
}

function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 1,
  clickRing = 0
) {
  ctx.save();
  ctx.translate(x, y);
  if (clickRing > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 1 - clickRing)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 8 + clickRing * 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(6, 17);
  ctx.lineTo(11, 26);
  ctx.lineTo(14.5, 24.5);
  ctx.lineTo(9.5, 15.5);
  ctx.lineTo(16.5, 15);
  ctx.closePath();
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = "#0B0B0E";
  ctx.lineWidth = 1.8;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawStreamingIntroLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number
) {
  const bandTop = 0;
  const bandH = height;

  // Pure black theatrical backdrop during the "N" and red-bar zoom phases
  if (progress < 0.85) {
    const bgAlpha = progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.20);
    ctx.save();
    ctx.globalAlpha *= bgAlpha;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Phase 1 (0..0.38): Iconic Netflix "N" with deep dark-crimson legs (#7A0000 -> #9E0308) and bright scarlet ribbon (#FF0007)
  if (progress < 0.40) {
    const nAlpha =
      progress < 0.30
        ? Math.min(1, progress / 0.08)
        : Math.max(0, 1 - (progress - 0.30) / 0.10);
    const nScale = 0.92 + Math.pow(progress / 0.38, 1.8) * 1.15;
    const nw = width * 0.22;
    const nh = height * 0.20;
    const legW = nw * 0.30;

    ctx.save();
    ctx.globalAlpha *= nAlpha;
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(nScale, nScale);

    // Deep dark-crimson vertical legs with subtle vertical shading
    const legGrad = ctx.createLinearGradient(0, -nh * 0.5, 0, nh * 0.5);
    legGrad.addColorStop(0, "#A30308");
    legGrad.addColorStop(0.5, "#850004");
    legGrad.addColorStop(1, "#6E0003");
    ctx.fillStyle = legGrad;
    ctx.fillRect(-nw * 0.5, -nh * 0.5, legW, nh);
    ctx.fillRect(nw * 0.5 - legW, -nh * 0.5, legW, nh);

    // Vivid pure Netflix scarlet diagonal ribbon with sharp 3D shadow
    ctx.shadowColor = "rgba(0,0,0,0.82)";
    ctx.shadowBlur = 14;
    const diagGrad = ctx.createLinearGradient(-nw * 0.3, -nh * 0.5, nw * 0.3, nh * 0.5);
    diagGrad.addColorStop(0, "#FF0008");
    diagGrad.addColorStop(0.5, "#E50914");
    diagGrad.addColorStop(1, "#DC040E");
    ctx.fillStyle = diagGrad;
    ctx.beginPath();
    ctx.moveTo(-nw * 0.5, -nh * 0.5);
    ctx.lineTo(-nw * 0.5 + legW, -nh * 0.5);
    ctx.lineTo(nw * 0.5, nh * 0.5);
    ctx.lineTo(nw * 0.5 - legW, nh * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Phase 2 (0.32..0.60): Tall vertical multi-shade Netflix red ribbon bar (exact frame 2 match)
  if (progress >= 0.32 && progress < 0.62) {
    const barP = (progress - 0.32) / 0.28;
    const barAlpha =
      barP < 0.2
        ? barP / 0.2
        : barP > 0.72
          ? Math.max(0, 1 - (barP - 0.72) / 0.28)
          : 1;
    const barW = width * (0.14 + barP * 0.16);
    const barH = height * (0.68 + barP * 0.32);
    const barX = width * 0.5 - barW * 0.5;
    const barY = height * 0.5 - barH * 0.5;
    const redShades = [
      "#8A0004",
      "#C4040C",
      "#780003",
      "#E50914",
      "#FF1A22",
      "#9E0207",
      "#FF0A14",
      "#6B0002",
      "#D90710",
    ];
    ctx.save();
    ctx.globalAlpha *= barAlpha;
    const sw = barW / redShades.length;
    for (let i = 0; i < redShades.length; i++) {
      ctx.fillStyle = redShades[i];
      ctx.fillRect(barX + i * sw, barY, sw + 0.8, barH);
    }
    ctx.restore();
  }

  // Phase 3 (0.52..1.0): Vertical Netflix red-shade splash ribbons (deep crimson -> scarlet -> bright red highlights)
  if (progress >= 0.52) {
    const streakP = (progress - 0.52) / 0.48;
    const alpha =
      streakP < 0.15
        ? streakP / 0.15
        : streakP > 0.75
          ? Math.max(0, 1 - (streakP - 0.75) / 0.25)
          : 1;

    const bands: Array<{ pos: number; w: number; color: string }> = [
      { pos: 0.04, w: 0.024, color: "#6E0003" },
      { pos: 0.09, w: 0.020, color: "#B20710" },
      { pos: 0.14, w: 0.016, color: "#E50914" },
      { pos: 0.19, w: 0.022, color: "#850004" },
      { pos: 0.24, w: 0.014, color: "#FF1A22" },
      { pos: 0.29, w: 0.026, color: "#A30308" },
      { pos: 0.35, w: 0.020, color: "#DC040E" },
      { pos: 0.40, w: 0.015, color: "#FF3B42" },
      { pos: 0.46, w: 0.024, color: "#780003" },
      { pos: 0.52, w: 0.028, color: "#E50914" },
      { pos: 0.58, w: 0.016, color: "#FF6B70" },
      { pos: 0.64, w: 0.022, color: "#9E0207" },
      { pos: 0.70, w: 0.026, color: "#E50914" },
      { pos: 0.76, w: 0.018, color: "#6E0003" },
      { pos: 0.82, w: 0.024, color: "#FF1A22" },
      { pos: 0.88, w: 0.020, color: "#B20710" },
      { pos: 0.94, w: 0.022, color: "#850004" },
    ];

    const drift = (streakP - 0.35) * 0.08;
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const sx = (b.pos + (i % 2 === 0 ? drift : -drift * 0.6)) * width;
      const sw = Math.max(3, b.w * width * (0.9 + streakP * 0.35));
      const grad = ctx.createLinearGradient(sx, bandTop, sx, bandTop + bandH);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.12, b.color);
      grad.addColorStop(0.88, b.color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(sx - sw * 0.5, bandTop, sw, bandH);
    }
    ctx.restore();
  }
}

function drawStreamingProfileHudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
  span: number,
  subtitle: string
) {
  const selectStart = span * 0.52;
  const preAlpha = localTime < selectStart ? 1 : Math.max(0, 1 - (localTime - selectStart) / 0.35);
  const postAlpha = localTime >= selectStart + 0.15 ? Math.min(1, (localTime - (selectStart + 0.15)) / 0.25) : 0;

  ctx.save();
  // "Who's watching?" heading + 4 year labels
  if (preAlpha > 0.01) {
    ctx.globalAlpha = preAlpha;
    ctx.fillStyle = "#F5F5F7";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(width * 0.048)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText("Who's watching?", width * 0.5, height * 0.37);

    const years = ["2023", "2024", "2025", "2026"];
    const xs = [0.16, 0.386, 0.613, 0.84];
    ctx.fillStyle = "rgba(245,245,247,0.72)";
    ctx.font = `500 ${Math.round(width * 0.024)}px system-ui, -apple-system, sans-serif`;
    for (let i = 0; i < 4; i++) {
      ctx.fillText(years[i], width * xs[i], height * 0.555);
    }

    ctx.fillStyle = "rgba(245,245,247,0.48)";
    ctx.font = `600 ${Math.round(width * 0.02)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(subtitle || "MEMORIES FAVORITE", width * 0.5, height * 0.62);

    // Animated white pointer cursor gliding onto tile #4 (2026) and clicking it
    const moveP = Math.max(0, Math.min(1, (localTime - 0.35) / Math.max(0.4, selectStart - 0.45)));
    const curX = width * (0.55 + (0.84 - 0.55) * moveP);
    const curY = height * (0.63 + (0.49 - 0.63) * moveP);
    const clickP = localTime >= selectStart - 0.15 ? Math.min(1, (localTime - (selectStart - 0.15)) / 0.25) : 0;
    const curScale = (width / 540) * (clickP > 0 && clickP < 0.5 ? 0.85 : 1);
    drawPointerCursor(ctx, curX, curY, curScale, clickP);
  }

  // Loading spinner under zoomed profile tile
  if (postAlpha > 0.01) {
    ctx.globalAlpha = postAlpha;
    const cx = width * 0.5;
    const cy = height * 0.57;
    const r = width * 0.032;
    const angle = (localTime - selectStart) * Math.PI * 3.5;
    ctx.strokeStyle = "#E50914";
    ctx.lineWidth = Math.max(2.5, width * 0.005);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, r, angle, angle + Math.PI * 1.35);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStreamingHeroHudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
  span: number,
  title: string
) {
  const frameTop = height * 0.35;
  const frameH = height * 0.30;
  const frameLeft = width * 0.03;
  const frameW = width * 0.94;

  ctx.save();
  // Top streaming nav bar above hero frame
  ctx.fillStyle = "#E50914";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${Math.round(width * 0.036)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText("MEMORIES", frameLeft + width * 0.02, frameTop - height * 0.025);

  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.textAlign = "right";
  ctx.font = `500 ${Math.round(width * 0.023)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText("Vlogs   Series   Films", frameLeft + frameW - width * 0.02, frameTop - height * 0.025);

  // Subtle edge scrim only on far left for title legibility
  const scrim = ctx.createLinearGradient(frameLeft, frameTop, frameLeft + frameW * 0.55, frameTop);
  scrim.addColorStop(0, "rgba(11,11,14,0.52)");
  scrim.addColorStop(1, "rgba(11,11,14,0)");
  ctx.fillStyle = scrim;
  ctx.fillRect(frameLeft, frameTop, frameW, frameH);

  // "#1 in Memories" badge
  const padX = frameLeft + width * 0.04;
  ctx.fillStyle = "#E50914";
  ctx.fillRect(padX, frameTop + frameH * 0.22, width * 0.045, width * 0.035);
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.font = `700 ${Math.round(width * 0.019)}px system-ui, sans-serif`;
  ctx.fillText("#1", padX + width * 0.0225, frameTop + frameH * 0.22 + width * 0.018);

  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `600 ${Math.round(width * 0.022)}px system-ui, sans-serif`;
  ctx.fillText("Top Memories", padX + width * 0.06, frameTop + frameH * 0.22 + width * 0.018);

  // Hero Title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `italic 800 ${Math.round(width * 0.064)}px Georgia, serif`;
  ctx.fillText((title || "2026 RECAP").toUpperCase(), padX, frameTop + frameH * 0.45);

  // Metadata line
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `500 ${Math.round(width * 0.02)}px system-ui, sans-serif`;
  ctx.fillText("RECAP MEMORY  ·  HD  ·  ALL MOMENTS", padX, frameTop + frameH * 0.59);

  // Play + Download buttons (Play pulses near the end of hero scene)
  const btnY = frameTop + frameH * 0.70;
  const btnH = height * 0.038;
  const playW = width * 0.22;
  const dlW = width * 0.26;
  const clickPulse = localTime > span * 0.78 ? 0.94 : 1;

  ctx.save();
  ctx.translate(padX + playW * 0.5, btnY + btnH * 0.5);
  ctx.scale(clickPulse, clickPulse);
  ctx.fillStyle = "#E50914";
  ctx.beginPath();
  ctx.roundRect(-playW * 0.5, -btnH * 0.5, playW, btnH, 6);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.font = `700 ${Math.round(width * 0.026)}px system-ui, sans-serif`;
  ctx.fillText("▶  Play", 0, 1);
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.roundRect(padX + playW + width * 0.025, btnY, dlW, btnH, 6);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.font = `600 ${Math.round(width * 0.024)}px system-ui, sans-serif`;
  ctx.fillText("↓  Download", padX + playW + width * 0.025 + dlW * 0.5, btnY + btnH * 0.5 + 1);

  // Pointer cursor hovering & clicking Play button
  const heroCurP = Math.max(0, Math.min(1, (localTime - span * 0.35) / Math.max(0.4, span * 0.42)));
  const hCurX = padX + playW * (1.5 - 0.95 * heroCurP);
  const hCurY = btnY + btnH * (1.9 - 1.35 * heroCurP);
  const hClickP = localTime > span * 0.78 ? Math.min(1, (localTime - span * 0.78) / 0.22) : 0;
  drawPointerCursor(ctx, hCurX, hCurY, (width / 540) * (hClickP > 0 && hClickP < 0.5 ? 0.85 : 1), hClickP);

  ctx.restore();
}

function drawStreamingPlayerHudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  title: string
) {
  const frameLeft = width * 0.03;
  const frameW = width * 0.94;
  const frameTop = height * 0.30;
  const frameH = height * 0.36;

  ctx.save();
  // Minimal edge-only gradient for HUD text contrast without hazing the photo
  const topVig = ctx.createLinearGradient(0, frameTop, 0, frameTop + frameH * 0.14);
  topVig.addColorStop(0, "rgba(0,0,0,0.24)");
  topVig.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topVig;
  ctx.fillRect(frameLeft, frameTop, frameW, frameH * 0.14);

  const botVig = ctx.createLinearGradient(0, frameTop + frameH * 0.84, 0, frameTop + frameH);
  botVig.addColorStop(0, "rgba(0,0,0,0)");
  botVig.addColorStop(1, "rgba(0,0,0,0.34)");
  ctx.fillStyle = botVig;
  ctx.fillRect(frameLeft, frameTop + frameH * 0.84, frameW, frameH * 0.16);

  // Top-left red accent bar + title
  ctx.fillStyle = "#E50914";
  ctx.fillRect(frameLeft + width * 0.03, frameTop + height * 0.018, 3, height * 0.02);
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round(width * 0.026)}px system-ui, sans-serif`;
  ctx.fillText((title || "2026 RECAP").toUpperCase(), frameLeft + width * 0.048, frameTop + height * 0.028);

  // Bottom red streaming progress bar
  const barLeft = frameLeft + width * 0.03;
  const barW = frameW - width * 0.06;
  const barY = frameTop + frameH - height * 0.042;
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(barLeft, barY, barW, 3);
  ctx.fillStyle = "#E50914";
  ctx.fillRect(barLeft, barY, barW * progress, 3);
  ctx.beginPath();
  ctx.arc(barLeft + barW * progress, barY + 1.5, 5, 0, Math.PI * 2);
  ctx.fill();

  // Player controls row
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.textAlign = "center";
  ctx.font = `500 ${Math.round(width * 0.021)}px system-ui, sans-serif`;
  ctx.fillText("Episodes     ·     Audio & Subtitles     ·     Next Episode", width * 0.5, frameTop + frameH - height * 0.018);
  ctx.restore();
}

function drawDateCalendarHudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  highlightDay: string
) {
  ctx.save();
  const daysHeader = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(highlightDay.trim());
  let rows: string[][];
  let targetDay: string;
  if (isoMatch) {
    const yr = Number(isoMatch[1]);
    const mo = Number(isoMatch[2]) - 1;
    targetDay = String(Number(isoMatch[3]));
    const firstDow = new Date(yr, mo, 1).getDay(); // 0=Su..6=Sa
    const totalDays = new Date(yr, mo + 1, 0).getDate();
    rows = [];
    let currentRow = Array<string>(7).fill("");
    for (let d = 1; d <= totalDays; d++) {
      const col = (firstDow + d - 1) % 7;
      currentRow[col] = String(d);
      if (col === 6 || d === totalDays) {
        rows.push(currentRow);
        currentRow = Array<string>(7).fill("");
      }
    }
  } else {
    targetDay = highlightDay.trim() || "11";
    rows = [
      ["", "", "1", "2", "3", "4", "5"],
      ["6", "7", "8", "9", "10", "11", "12"],
      ["13", "14", "15", "16", "17", "18", "19"],
      ["20", "21", "22", "23", "24", "25", "26"],
      ["27", "28", "29", "30", "31", "", ""],
    ];
  }

  const startX = width * 0.068;
  const colStep = width * 0.061;
  const startY = height * 0.595;
  const rowStep = height * 0.031;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${Math.round(width * 0.028)}px Georgia, serif`;
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  for (let c = 0; c < daysHeader.length; c++) {
    ctx.fillText(daysHeader[c], startX + c * colStep, startY);
  }

  ctx.font = `500 ${Math.round(width * 0.026)}px Georgia, serif`;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const val = rows[r][c];
      if (!val) continue;
      const dx = startX + c * colStep;
      const dy = startY + (r + 1) * rowStep;
      if (val === targetDay) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(dx, dy, width * 0.024, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(val, dx, dy);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.72)";
        ctx.fillText(val, dx, dy);
      }
    }
  }
  ctx.restore();
}

function drawCamcorderHudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dateText: string
) {
  ctx.save();
  // Soft rounded camcorder edge vignette
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.34,
    width * 0.5,
    height * 0.5,
    Math.hypot(width, height) * 0.56
  );
  grad.addColorStop(0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(0.72, "rgba(0, 0, 0, 0.14)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0.88)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.shadowColor = "rgba(0, 0, 0, 0.7)";
  ctx.shadowBlur = 6;

  // Top-right PLAY + timestamp
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.font = `700 ${Math.round(width * 0.045)}px "Courier New", monospace`;
  ctx.fillText("PLAY ▶", width * 0.91, height * 0.11);
  ctx.font = `600 ${Math.round(width * 0.025)}px "Courier New", monospace`;
  ctx.fillText("11:11 AM", width * 0.90, height * 0.145);

  // Bottom-left STOP & bottom-right SLP
  ctx.textBaseline = "bottom";
  ctx.textAlign = "left";
  ctx.font = `600 ${Math.round(width * 0.032)}px "Courier New", monospace`;
  ctx.fillText("STOP  --:--", width * 0.09, height * 0.84);
  ctx.textAlign = "right";
  ctx.fillText("SLP", width * 0.91, height * 0.84);

  // Vertical date stamp on left edge
  ctx.save();
  ctx.translate(width * 0.055, height * 0.34);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${Math.round(width * 0.024)}px "Courier New", monospace`;
  ctx.fillText(dateText, 0, 0);
  ctx.restore();

  ctx.restore();
}
