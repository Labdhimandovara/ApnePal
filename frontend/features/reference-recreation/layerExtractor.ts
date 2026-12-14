import type {
  ExtractedLayer,
  ExtractedMaskGeometry,
  ProceduralObjectType,
  ReferenceMediaSlot,
} from "@/types/referenceBlueprint";
import type { LayerFrameStyle } from "@/types/timeline";

interface ActiveBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  widthNorm: number;
  heightNorm: number;
  coverageRatio: number;
}

/**
 * Estimates the active foreground region compared to the outer-corner background colour.
 */
export function measureActiveForegroundBounds(frame: ImageData): ActiveBounds {
  const { width, height, data } = frame;
  if (width === 0 || height === 0) {
    return {
      minX: 0,
      maxX: 1,
      minY: 0,
      maxY: 1,
      widthNorm: 1,
      heightNorm: 1,
      coverageRatio: 1,
    };
  }

  // Sample 4 outer corners to estimate background colour
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const c of corners) {
    bgR += data[c];
    bgG += data[c + 1];
    bgB += data[c + 2];
  }
  bgR /= 4;
  bgG /= 4;
  bgB /= 4;

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let activeCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dist =
        Math.abs(data[idx] - bgR) +
        Math.abs(data[idx + 1] - bgG) +
        Math.abs(data[idx + 2] - bgB);
      if (dist > 34) {
        activeCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (activeCount < width * height * 0.02) {
    return {
      minX: 0,
      maxX: 1,
      minY: 0,
      maxY: 1,
      widthNorm: 1,
      heightNorm: 1,
      coverageRatio: 1,
    };
  }

  const nMinX = minX / width;
  const nMaxX = (maxX + 1) / width;
  const nMinY = minY / height;
  const nMaxY = (maxY + 1) / height;

  return {
    minX: Number(nMinX.toFixed(3)),
    maxX: Number(nMaxX.toFixed(3)),
    minY: Number(nMinY.toFixed(3)),
    maxY: Number(nMaxY.toFixed(3)),
    widthNorm: Number(Math.max(0.05, nMaxX - nMinX).toFixed(3)),
    heightNorm: Number(Math.max(0.05, nMaxY - nMinY).toFixed(3)),
    coverageRatio: Number((activeCount / (width * height)).toFixed(3)),
  };
}

/**
 * Tracks mask geometry progression across a segment's sampled frames
 * (e.g. horizontal strip 10% -> 35% -> 100%, or vertical strip reveal).
 */
export function extractMaskProgression(
  frames: ImageData[],
  timestampsSec: number[]
): ExtractedMaskGeometry {
  if (frames.length === 0) {
    return {
      maskType: "none",
      progression: [
        { timeSec: 0, widthNorm: 1, heightNorm: 1, clipProgress: 1 },
      ],
    };
  }

  const boundsList = frames.map((f) => measureActiveForegroundBounds(f));
  const progression = boundsList.map((b, i) => ({
    timeSec: Number((timestampsSec[i] ?? i * 0.5).toFixed(2)),
    widthNorm: b.widthNorm,
    heightNorm: b.heightNorm,
    clipProgress: Number(Math.max(b.widthNorm, b.heightNorm).toFixed(3)),
  }));

  const first = boundsList[0];
  const last = boundsList[boundsList.length - 1];

  // Horizontal strip expanding vertically: wide early, short height early -> taller later
  if (
    first.widthNorm >= 0.65 &&
    first.heightNorm <= 0.45 &&
    last.heightNorm > first.heightNorm + 0.25
  ) {
    return { maskType: "horizontal-window", progression };
  }

  // Vertical strip expanding horizontally: tall early, narrow width early -> wider later
  if (
    first.heightNorm >= 0.65 &&
    first.widthNorm <= 0.45 &&
    last.widthNorm > first.widthNorm + 0.25
  ) {
    return { maskType: "vertical-window", progression };
  }

  // Circular / centered expand: both width and height start small and expand together
  if (
    first.widthNorm <= 0.55 &&
    first.heightNorm <= 0.55 &&
    last.widthNorm > first.widthNorm + 0.2 &&
    last.heightNorm > first.heightNorm + 0.2
  ) {
    return { maskType: "circle", progression };
  }

  return { maskType: "none", progression };
}

/**
 * Detects multi-photo panels (split-screen, 2x2 grid, Polaroid stack) and
 * likely procedural objects from a higher-resolution keyframe.
 */
export function extractSceneLayers(params: {
  frame: ImageData;
  sceneId: string;
  startTimeSec: number;
  endTimeSec: number;
  maskGeometry: ExtractedMaskGeometry;
  slotOffset: number;
  frameStyle: LayerFrameStyle;
  isOpening?: boolean;
  isClosing?: boolean;
}): {
  layers: ExtractedLayer[];
  slots: ReferenceMediaSlot[];
  objects: ProceduralObjectType[];
} {
  const {
    frame,
    sceneId,
    startTimeSec,
    endTimeSec,
    maskGeometry,
    slotOffset,
    frameStyle,
    isOpening,
    isClosing,
  } = params;

  const { width, height, data } = frame;
  const objects: ProceduralObjectType[] = [];
  if (frameStyle === "polaroid") objects.push("polaroid_frame");
  if (frameStyle === "film-strip") objects.push("film_strip");

  // Detect strong horizontal or vertical background gutter splitting the frame into panels
  let midColGapScore = 0;
  let midRowGapScore = 0;
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);

  if (width > 10 && height > 10) {
    // Check colour uniformity along midX column and midY row (gutter/seam lines have low variance)
    const refColR = data[(0 * width + midX) * 4];
    const refColG = data[(0 * width + midX) * 4 + 1];
    const refColB = data[(0 * width + midX) * 4 + 2];
    const refRowR = data[(midY * width + 0) * 4];
    const refRowG = data[(midY * width + 0) * 4 + 1];
    const refRowB = data[(midY * width + 0) * 4 + 2];

    for (let y = 0; y < height; y += 2) {
      const idx = (y * width + midX) * 4;
      const diff =
        Math.abs(data[idx] - refColR) +
        Math.abs(data[idx + 1] - refColG) +
        Math.abs(data[idx + 2] - refColB);
      if (diff < 24) midColGapScore += 1;
    }
    for (let x = 0; x < width; x += 2) {
      const idx = (midY * width + x) * 4;
      const diff =
        Math.abs(data[idx] - refRowR) +
        Math.abs(data[idx + 1] - refRowG) +
        Math.abs(data[idx + 2] - refRowB);
      if (diff < 24) midRowGapScore += 1;
    }
  }

  const hasVerticalGutter = midColGapScore / Math.max(1, height / 2) > 0.72;
  const hasHorizontalGutter = midRowGapScore / Math.max(1, width / 2) > 0.72;

  const layers: ExtractedLayer[] = [];
  const slots: ReferenceMediaSlot[] = [];

  if (hasVerticalGutter && hasHorizontalGutter) {
    // 2x2 Photo Grid (4 independent simultaneous layers)
    const centers = [
      { x: 0.27, y: 0.27 },
      { x: 0.73, y: 0.27 },
      { x: 0.27, y: 0.73 },
      { x: 0.73, y: 0.73 },
    ];
    centers.forEach((pos, i) => {
      const slotIdx = slotOffset + i;
      layers.push({
        id: `${sceneId}-grid-${i}`,
        slotIndex: slotIdx,
        layerType: "media",
        x: pos.x,
        y: pos.y,
        widthNorm: 0.42,
        heightNorm: 0.42,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2 + i,
        startTimeSec: Number((startTimeSec + i * 0.12).toFixed(2)),
        endTimeSec,
        frameStyle,
        mask: {
          maskType: "rounded",
          progression: [
            { timeSec: startTimeSec, widthNorm: 0.42, heightNorm: 0.42, clipProgress: 1 },
          ],
        },
        keyframes: [],
        confidence: 0.78,
      });
      slots.push({
        slotIndex: slotIdx,
        role: "collage_tile",
        startTimeSec,
        endTimeSec,
        preferredOrientation: "square",
        label: `Grid tile ${i + 1}`,
      });
    });
    return { layers, slots, objects };
  }

  if (hasHorizontalGutter) {
    // Top / Bottom Split Screen
    [0.27, 0.73].forEach((cy, i) => {
      const slotIdx = slotOffset + i;
      layers.push({
        id: `${sceneId}-split-${i}`,
        slotIndex: slotIdx,
        layerType: "media",
        x: 0.5,
        y: cy,
        widthNorm: 0.92,
        heightNorm: 0.43,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2 + i,
        startTimeSec: Number((startTimeSec + i * 0.15).toFixed(2)),
        endTimeSec,
        frameStyle,
        mask: {
          maskType: "rounded",
          progression: [
            { timeSec: startTimeSec, widthNorm: 0.92, heightNorm: 0.43, clipProgress: 1 },
          ],
        },
        keyframes: [],
        confidence: 0.8,
      });
      slots.push({
        slotIndex: slotIdx,
        role: "panel",
        startTimeSec,
        endTimeSec,
        preferredOrientation: "landscape",
        label: `Split panel ${i + 1}`,
      });
    });
    return { layers, slots, objects };
  }

  // Single primary layer (with exact mask progression preserved!)
  const bounds = measureActiveForegroundBounds(frame);
  const wNorm =
    maskGeometry.maskType !== "none" ? 1 : Math.max(0.55, bounds.widthNorm);
  const hNorm =
    maskGeometry.maskType !== "none" ? 1 : Math.max(0.55, bounds.heightNorm);

  layers.push({
    id: `${sceneId}-main`,
    slotIndex: slotOffset,
    layerType: "media",
    x: 0.5,
    y: 0.5,
    widthNorm: wNorm,
    heightNorm: hNorm,
    rotationDeg: frameStyle === "polaroid" ? (slotOffset % 2 === 0 ? -3 : 3) : 0,
    opacity: 1,
    zIndex: 2,
    startTimeSec,
    endTimeSec,
    frameStyle,
    mask: maskGeometry,
    keyframes: [],
    confidence: 0.82,
  });

  slots.push({
    slotIndex: slotOffset,
    role: isOpening ? "opening" : isClosing ? "closing" : "standard",
    startTimeSec,
    endTimeSec,
    preferredOrientation: width > height ? "landscape" : "portrait",
    label: isOpening
      ? "Opening memory"
      : isClosing
        ? "Closing memory"
        : `Memory ${slotOffset + 1}`,
  });

  return { layers, slots, objects };
}
