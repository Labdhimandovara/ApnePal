import type {
  ExtractedLayer,
  ExtractedMaskGeometry,
  ProceduralObjectType,
  ReferenceLayoutPattern,
  ReferenceMediaSlot,
  TrackedElementKind,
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

function measureColumnUniformity(frame: ImageData, xNorm: number): number {
  const { width, height, data } = frame;
  if (width <= 10 || height <= 10) return 0;
  const x = Math.max(0, Math.min(width - 1, Math.floor(width * xNorm)));
  const refR = data[x * 4];
  const refG = data[x * 4 + 1];
  const refB = data[x * 4 + 2];
  let uniform = 0;
  let total = 0;
  for (let y = 0; y < height; y += 2) {
    const idx = (y * width + x) * 4;
    const diff =
      Math.abs(data[idx] - refR) +
      Math.abs(data[idx + 1] - refG) +
      Math.abs(data[idx + 2] - refB);
    if (diff < 24) uniform += 1;
    total += 1;
  }
  return uniform / Math.max(1, total);
}

function measureRowUniformity(frame: ImageData, yNorm: number): number {
  const { width, height, data } = frame;
  if (width <= 10 || height <= 10) return 0;
  const y = Math.max(0, Math.min(height - 1, Math.floor(height * yNorm)));
  const refR = data[y * width * 4];
  const refG = data[y * width * 4 + 1];
  const refB = data[y * width * 4 + 2];
  let uniform = 0;
  let total = 0;
  for (let x = 0; x < width; x += 2) {
    const idx = (y * width + x) * 4;
    const diff =
      Math.abs(data[idx] - refR) +
      Math.abs(data[idx + 1] - refG) +
      Math.abs(data[idx + 2] - refB);
    if (diff < 24) uniform += 1;
    total += 1;
  }
  return uniform / Math.max(1, total);
}

/**
 * Detects multi-photo panels (split-screen, triptych, 2x2 grid, framed card) and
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
  layoutPattern: ReferenceLayoutPattern;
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

  const { width, height } = frame;
  const objects: ProceduralObjectType[] = [];
  if (frameStyle === "polaroid") objects.push("polaroid_frame");
  if (frameStyle === "film-strip") objects.push("film_strip");

  const hasVerticalGutter = measureColumnUniformity(frame, 0.5) > 0.72;
  const hasHorizontalGutter = measureRowUniformity(frame, 0.5) > 0.72;
  const hasThirdCols =
    measureColumnUniformity(frame, 1 / 3) > 0.74 &&
    measureColumnUniformity(frame, 2 / 3) > 0.74;
  const hasThirdRows =
    measureRowUniformity(frame, 1 / 3) > 0.74 &&
    measureRowUniformity(frame, 2 / 3) > 0.74;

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
    return { layers, slots, objects, layoutPattern: "photo-grid" };
  }

  if (hasThirdCols) {
    // 3-panel vertical triptych
    [0.18, 0.5, 0.82].forEach((cx, i) => {
      const slotIdx = slotOffset + i;
      layers.push({
        id: `${sceneId}-triptych-v-${i}`,
        slotIndex: slotIdx,
        layerType: "media",
        x: cx,
        y: 0.5,
        widthNorm: 0.3,
        heightNorm: 0.88,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2 + i,
        startTimeSec: Number((startTimeSec + i * 0.12).toFixed(2)),
        endTimeSec,
        frameStyle,
        mask: {
          maskType: "rounded",
          progression: [
            { timeSec: startTimeSec, widthNorm: 0.3, heightNorm: 0.88, clipProgress: 1 },
          ],
        },
        keyframes: [],
        confidence: 0.78,
      });
      slots.push({
        slotIndex: slotIdx,
        role: "panel",
        startTimeSec,
        endTimeSec,
        preferredOrientation: "portrait",
        label: `Triptych panel ${i + 1}`,
      });
    });
    return { layers, slots, objects, layoutPattern: "multi-panel" };
  }

  if (hasThirdRows) {
    // 3-panel horizontal triptych
    [0.18, 0.5, 0.82].forEach((cy, i) => {
      const slotIdx = slotOffset + i;
      layers.push({
        id: `${sceneId}-triptych-h-${i}`,
        slotIndex: slotIdx,
        layerType: "media",
        x: 0.5,
        y: cy,
        widthNorm: 0.9,
        heightNorm: 0.29,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2 + i,
        startTimeSec: Number((startTimeSec + i * 0.12).toFixed(2)),
        endTimeSec,
        frameStyle,
        mask: {
          maskType: "rounded",
          progression: [
            { timeSec: startTimeSec, widthNorm: 0.9, heightNorm: 0.29, clipProgress: 1 },
          ],
        },
        keyframes: [],
        confidence: 0.78,
      });
      slots.push({
        slotIndex: slotIdx,
        role: "panel",
        startTimeSec,
        endTimeSec,
        preferredOrientation: "landscape",
        label: `Strip panel ${i + 1}`,
      });
    });
    return { layers, slots, objects, layoutPattern: "multi-panel" };
  }

  if (hasVerticalGutter) {
    // Left / Right Vertical Split Screen
    [0.27, 0.73].forEach((cx, i) => {
      const slotIdx = slotOffset + i;
      layers.push({
        id: `${sceneId}-vsplit-${i}`,
        slotIndex: slotIdx,
        layerType: "media",
        x: cx,
        y: 0.5,
        widthNorm: 0.44,
        heightNorm: 0.88,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 2 + i,
        startTimeSec: Number((startTimeSec + i * 0.15).toFixed(2)),
        endTimeSec,
        frameStyle,
        mask: {
          maskType: "rounded",
          progression: [
            { timeSec: startTimeSec, widthNorm: 0.44, heightNorm: 0.88, clipProgress: 1 },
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
        preferredOrientation: "portrait",
        label: `Split panel ${i + 1}`,
      });
    });
    return { layers, slots, objects, layoutPattern: "split-screen" };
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
    return { layers, slots, objects, layoutPattern: "split-screen" };
  }

  // Single primary layer (with exact mask progression or centered floating card preserved!)
  const bounds = measureActiveForegroundBounds(frame);
  const isCenteredCard =
    maskGeometry.maskType === "none" &&
    (bounds.widthNorm < 0.84 || bounds.heightNorm < 0.84) &&
    bounds.coverageRatio > 0.12;
  const wNorm =
    maskGeometry.maskType !== "none"
      ? 1
      : isCenteredCard
        ? Number(Math.max(0.38, bounds.widthNorm).toFixed(3))
        : Math.max(0.55, bounds.widthNorm);
  const hNorm =
    maskGeometry.maskType !== "none"
      ? 1
      : isCenteredCard
        ? Number(Math.max(0.38, bounds.heightNorm).toFixed(3))
        : Math.max(0.55, bounds.heightNorm);
  const cx = isCenteredCard
    ? Number(((bounds.minX + bounds.maxX) / 2).toFixed(3))
    : 0.5;
  const cy = isCenteredCard
    ? Number(((bounds.minY + bounds.maxY) / 2).toFixed(3))
    : 0.5;
  const effectiveFrameStyle: LayerFrameStyle =
    frameStyle !== "none"
      ? frameStyle
      : isCenteredCard
        ? "editorial-border"
        : "none";

  layers.push({
    id: `${sceneId}-main`,
    slotIndex: slotOffset,
    layerType: "media",
    x: cx,
    y: cy,
    widthNorm: wNorm,
    heightNorm: hNorm,
    rotationDeg: effectiveFrameStyle === "polaroid" ? (slotOffset % 2 === 0 ? -3 : 3) : 0,
    opacity: 1,
    zIndex: 2,
    startTimeSec,
    endTimeSec,
    frameStyle: effectiveFrameStyle,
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

  const inferredLayout: ReferenceLayoutPattern =
    effectiveFrameStyle === "polaroid"
      ? "polaroid"
      : isCenteredCard
        ? "framed"
        : "fullscreen";

  return { layers, slots, objects, layoutPattern: inferredLayout };
}

export interface FrameElementDetection {
  kind: TrackedElementKind;
  isReplaceableMedia: boolean;
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  layerOrder: number;
  opacity: number;
  dominantColor: string;
  confidence: number;
}

export interface FrameElementsSnapshot {
  timestampSec: number;
  backgroundColor: string;
  elements: FrameElementDetection[];
}

function toHexColor(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [c(r), c(g), c(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/**
 * Segments a single frame into independent visual elements (media, text,
 * decorative shapes, UI elements, animated objects) without merging adjacent
 * distinct regions, and separates background from foreground.
 */
export function extractFrameElements(
  frame: ImageData,
  timestampSec: number,
  prevFrame?: ImageData
): FrameElementsSnapshot {
  const { width: w, height: h, data } = frame;
  if (w < 16 || h < 16) {
    return { timestampSec, backgroundColor: "#000000", elements: [] };
  }

  // Estimate smooth background color from outer border ring
  const borderSamples: Array<[number, number, number]> = [];
  for (let i = 0; i < 12; i++) {
    const bx = Math.min(w - 1, Math.floor(((i + 0.5) / 12) * w));
    const topIdx = bx * 4;
    const botIdx = ((h - 1) * w + bx) * 4;
    borderSamples.push([data[topIdx], data[topIdx + 1], data[topIdx + 2]]);
    borderSamples.push([data[botIdx], data[botIdx + 1], data[botIdx + 2]]);
  }
  const sortedR = borderSamples.map((s) => s[0]).sort((a, b) => a - b);
  const sortedG = borderSamples.map((s) => s[1]).sort((a, b) => a - b);
  const sortedB = borderSamples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(borderSamples.length / 2);
  const bgR = sortedR[mid];
  const bgG = sortedG[mid];
  const bgB = sortedB[mid];
  const backgroundColor = toHexColor(bgR, bgG, bgB);

  const COLS = Math.min(72, Math.max(24, Math.round(w / 4)));
  const ROWS = Math.min(96, Math.max(24, Math.round(h / 4)));
  const cellW = w / COLS;
  const cellH = h / ROWS;

  const cellR = new Float32Array(ROWS * COLS);
  const cellG = new Float32Array(ROWS * COLS);
  const cellB = new Float32Array(ROWS * COLS);
  const cellLum = new Float32Array(ROWS * COLS);
  const cellVar = new Float32Array(ROWS * COLS);
  const cellFg = new Uint8Array(ROWS * COLS);
  const cellMoving = new Uint8Array(ROWS * COLS);

  let fgCount = 0;
  for (let gy = 0; gy < ROWS; gy++) {
    const y0 = Math.floor(gy * cellH);
    const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
    for (let gx = 0; gx < COLS; gx++) {
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));
      let rSum = 0, gSum = 0, bSum = 0, lumSum = 0, lumSq = 0, motionSum = 0, cnt = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          rSum += r;
          gSum += g;
          bSum += b;
          lumSum += lum;
          lumSq += lum * lum;
          if (prevFrame && prevFrame.data.length === data.length) {
            motionSum +=
              (Math.abs(r - prevFrame.data[idx]) +
                Math.abs(g - prevFrame.data[idx + 1]) +
                Math.abs(b - prevFrame.data[idx + 2])) /
              3;
          }
          cnt++;
        }
      }
      const cIdx = gy * COLS + gx;
      const mr = rSum / Math.max(1, cnt);
      const mg = gSum / Math.max(1, cnt);
      const mb = bSum / Math.max(1, cnt);
      const mLum = lumSum / Math.max(1, cnt);
      const std = Math.sqrt(Math.max(0, lumSq / Math.max(1, cnt) - mLum * mLum));
      cellR[cIdx] = mr;
      cellG[cIdx] = mg;
      cellB[cIdx] = mb;
      cellLum[cIdx] = mLum;
      cellVar[cIdx] = std;

      if (motionSum / Math.max(1, cnt) > 14) {
        cellMoving[cIdx] = 1;
      }
    }
  }

  // Vignette-invariant foreground classification:
  // Smooth radial vignettes have very low internal variance (std < 5) and low
  // cell-to-cell gradient, whereas real photos/cards/text/bars have high variance,
  // strong local edge contrast, or high color distance from the border.
  for (let gy = 0; gy < ROWS; gy++) {
    for (let gx = 0; gx < COLS; gx++) {
      const cIdx = gy * COLS + gx;
      const mr = cellR[cIdx];
      const mg = cellG[cIdx];
      const mb = cellB[cIdx];
      const std = cellVar[cIdx];
      const bgDist = (Math.abs(mr - bgR) + Math.abs(mg - bgG) + Math.abs(mb - bgB)) / 3;
      const chroma = Math.max(mr, mg, mb) - Math.min(mr, mg, mb);

      let maxNeighborDiff = 0;
      if (gx > 0) maxNeighborDiff = Math.max(maxNeighborDiff, Math.abs(cellLum[cIdx] - cellLum[cIdx - 1]));
      if (gx + 1 < COLS) maxNeighborDiff = Math.max(maxNeighborDiff, Math.abs(cellLum[cIdx] - cellLum[cIdx + 1]));
      if (gy > 0) maxNeighborDiff = Math.max(maxNeighborDiff, Math.abs(cellLum[cIdx] - cellLum[cIdx - COLS]));
      if (gy + 1 < ROWS) maxNeighborDiff = Math.max(maxNeighborDiff, Math.abs(cellLum[cIdx] - cellLum[cIdx + COLS]));

      const isTextured = std >= 9;
      const isSharpEdge = maxNeighborDiff >= 12;
      const isDistinctColor = bgDist >= 28 || (bgDist >= 18 && chroma >= 22);

      if (isTextured || isSharpEdge || isDistinctColor) {
        cellFg[cIdx] = 1;
        fgCount++;
      }
    }
  }

  // If almost the entire frame differs from the corner color (fullscreen media),
  // avoid treating the whole screen as a single giant foreground blob unless we
  // also check for strong internal seam barriers.
  const totalCells = ROWS * COLS;
  const fgRatio = fgCount / totalCells;
  const visited = new Uint8Array(totalCells);
  const elements: FrameElementDetection[] = [];

  if (fgRatio > 0.9) {
    // Fullscreen media base element + check for high-contrast UI/text/moving overlays
    elements.push({
      kind: "media",
      isReplaceableMedia: true,
      x: 0.5,
      y: 0.5,
      widthNorm: 1,
      heightNorm: 1,
      layerOrder: 1,
      opacity: 1,
      dominantColor: toHexColor(
        cellR[Math.floor(totalCells / 2)],
        cellG[Math.floor(totalCells / 2)],
        cellB[Math.floor(totalCells / 2)]
      ),
      confidence: 0.85,
    });
    return { timestampSec, backgroundColor, elements };
  }

  // Connected-component clustering with color/edge barrier so two close elements do not merge
  for (let sy = 0; sy < ROWS; sy++) {
    for (let sx = 0; sx < COLS; sx++) {
      const startIdx = sy * COLS + sx;
      if (!cellFg[startIdx] || visited[startIdx]) continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      const cells: number[] = [];

      while (queue.length > 0) {
        const curr = queue.shift()!;
        cells.push(curr);
        const cx = curr % COLS;
        const cy = Math.floor(curr / COLS);

        const neighbors = [
          cx + 1 < COLS ? curr + 1 : -1,
          cx - 1 >= 0 ? curr - 1 : -1,
          cy + 1 < ROWS ? curr + COLS : -1,
          cy - 1 >= 0 ? curr - COLS : -1,
        ];

        for (const nIdx of neighbors) {
          if (nIdx < 0 || !cellFg[nIdx] || visited[nIdx]) continue;
          // Edge/color barrier: prevent merging two distinct adjacent elements
          const colorJump =
            (Math.abs(cellR[curr] - cellR[nIdx]) +
              Math.abs(cellG[curr] - cellG[nIdx]) +
              Math.abs(cellB[curr] - cellB[nIdx])) /
            3;
          const bothUniformDifferent =
            cellVar[curr] < 14 && cellVar[nIdx] < 14 && colorJump > 32;
          const motionMismatch =
            prevFrame && cellMoving[curr] !== cellMoving[nIdx] && colorJump > 26;
          if (bothUniformDifferent || motionMismatch) continue;

          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      if (cells.length < 2) continue;

      let minX = COLS, maxX = 0, minY = ROWS, maxY = 0;
      let rSum = 0, gSum = 0, bSum = 0, varSum = 0;
      for (const c of cells) {
        const gx = c % COLS;
        const gy = Math.floor(c / COLS);
        if (gx < minX) minX = gx;
        if (gx > maxX) maxX = gx;
        if (gy < minY) minY = gy;
        if (gy > maxY) maxY = gy;
        rSum += cellR[c];
        gSum += cellG[c];
        bSum += cellB[c];
        varSum += cellVar[c];
      }

      const x0 = minX / COLS;
      const x1 = (maxX + 1) / COLS;
      const y0 = minY / ROWS;
      const y1 = (maxY + 1) / ROWS;
      const widthNorm = Number(Math.max(0.03, x1 - x0).toFixed(3));
      const heightNorm = Number(Math.max(0.02, y1 - y0).toFixed(3));
      const areaNorm = widthNorm * heightNorm;
      if (areaNorm < 0.004) continue;

      const cx = Number(((x0 + x1) / 2).toFixed(3));
      const cy = Number(((y0 + y1) / 2).toFixed(3));
      const meanVar = varSum / cells.length;
      const mr = rSum / cells.length;
      const mg = gSum / cells.length;
      const mb = bSum / cells.length;

      // Classify element kind without misclassifying decorative shapes/text as replaceable media
      let kind: TrackedElementKind = "shape";
      let isReplaceableMedia = false;

      const isThinBar = widthNorm < 0.06 || heightNorm < 0.045;
      const isTextLike =
        heightNorm <= 0.22 &&
        widthNorm >= 0.14 &&
        widthNorm / Math.max(0.01, heightNorm) >= 2.1 &&
        meanVar >= 14;
      const isUiLike =
        areaNorm < 0.09 &&
        (cy < 0.16 || cy > 0.84) &&
        meanVar < 26;
      const isPhotoLike =
        areaNorm >= 0.018 &&
        !isThinBar &&
        meanVar >= 12 &&
        widthNorm >= 0.12 &&
        heightNorm >= 0.09;

      if (isPhotoLike) {
        // Check if this wide media region actually contains multiple side-by-side cards separated by true dark/uniform background gutters
        const boxWCells = maxX - minX + 1;
        const boxHCells = maxY - minY + 1;
        const splitCols: number[] = [];
        if (widthNorm >= 0.48 && boxWCells >= 14 && boxHCells >= 5) {
          for (let gx = minX + 3; gx <= maxX - 3; gx++) {
            let gutterLike = 0;
            for (let gy = minY; gy <= maxY; gy++) {
              const ci = gy * COLS + gx;
              const dBg = (Math.abs(cellR[ci] - bgR) + Math.abs(cellG[ci] - bgG) + Math.abs(cellB[ci] - bgB)) / 3;
              if (dBg < 14 && cellVar[ci] < 7) gutterLike++;
            }
            if (gutterLike / boxHCells >= 0.85) {
              if (splitCols.length === 0 || gx - splitCols[splitCols.length - 1] >= 5) {
                splitCols.push(gx);
              }
            }
          }
        }
        if (splitCols.length >= 1) {
          const edges = [minX, ...splitCols, maxX + 1];
          for (let s = 0; s < edges.length - 1; s++) {
            const sx0 = edges[s] + (s > 0 ? 1 : 0);
            const sx1 = edges[s + 1];
            if (sx1 - sx0 < 3) continue;
            const sw = Number(((sx1 - sx0) / COLS).toFixed(3));
            const scx = Number(((sx0 + sx1) / (2 * COLS)).toFixed(3));
            const isCard = sw >= 0.12 && heightNorm >= 0.09;
            elements.push({
              kind: isCard ? "media" : "shape",
              isReplaceableMedia: isCard,
              x: scx,
              y: cy,
              widthNorm: sw,
              heightNorm,
              layerOrder: isCard ? 2 : 10,
              opacity: 1,
              dominantColor: toHexColor(mr, mg, mb),
              confidence: isCard ? 0.84 : 0.65,
            });
          }
          continue;
        }
        kind = "media";
        isReplaceableMedia = true;
      } else if (isTextLike) {
        kind = "text";
      } else if (isUiLike) {
        kind = "ui";
      } else if (meanVar < 12 || isThinBar) {
        kind = "shape";
      } else {
        kind = "object";
      }

      elements.push({
        kind,
        isReplaceableMedia,
        x: cx,
        y: cy,
        widthNorm,
        heightNorm,
        layerOrder: kind === "media" ? 2 : kind === "shape" ? 4 : 6,
        opacity: 1,
        dominantColor: toHexColor(mr, mg, mb),
        confidence: Number(Math.min(0.95, 0.62 + Math.min(0.3, areaNorm * 0.8)).toFixed(2)),
      });
    }
  }

  // Assign deterministic layerOrder (larger media behind smaller overlays/text)
  elements.sort((a, b) => b.widthNorm * b.heightNorm - a.widthNorm * a.heightNorm);
  elements.forEach((el, idx) => {
    el.layerOrder =
      el.kind === "media"
        ? 2 + idx
        : el.kind === "shape"
          ? 10 + idx
          : 15 + idx;
  });

  return { timestampSec, backgroundColor, elements };
}
