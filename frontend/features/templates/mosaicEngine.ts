import type { MosaicShape } from "@/types/timeline";

export interface MosaicTileSlot {
  x: number;
  y: number;
  widthNorm: number;
  heightNorm: number;
  entryFromX: number;
  entryFromY: number;
  zIndex: number;
}

/**
 * High-resolution 10x14 rounded typography masks for digits 0-9 & key letters
 * so Milestory renders smooth, crisp milestone silhouettes instead of blocky 5x7 pixels.
 */
const FONT_HIGHRES: Record<string, string[]> = {
  "0": [
    "0011111100",
    "0111111110",
    "1110000111",
    "1100000011",
    "1100000011",
    "1100000011",
    "1100000011",
    "1100000011",
    "1100000011",
    "1100000011",
    "1100000011",
    "1110000111",
    "0111111110",
    "0011111100",
  ],
  "1": [
    "0000111000",
    "0001111000",
    "0011111000",
    "0111011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0000011000",
    "0111111110",
    "0111111110",
  ],
  "2": [
    "0111111100",
    "1111111110",
    "1100000111",
    "0000000111",
    "0000000110",
    "0000001100",
    "0000111000",
    "0011110000",
    "0111000000",
    "1110000000",
    "1100000000",
    "1100000000",
    "1111111111",
    "1111111111",
  ],
  "3": [
    "0111111100",
    "1111111110",
    "0000000111",
    "0000000111",
    "0000001110",
    "0011111100",
    "0011111100",
    "0000001110",
    "0000000111",
    "0000000111",
    "0000000111",
    "1100000111",
    "1111111110",
    "0111111100",
  ],
  "4": [
    "0000011100",
    "0000111100",
    "0001111100",
    "0011101100",
    "0111001100",
    "1110001100",
    "1100001100",
    "1111111111",
    "1111111111",
    "0000001100",
    "0000001100",
    "0000001100",
    "0000001100",
    "0000001100",
  ],
  "5": [
    "1111111110",
    "1111111110",
    "1100000000",
    "1100000000",
    "1111111000",
    "1111111110",
    "0000000111",
    "0000000111",
    "0000000111",
    "0000000111",
    "0000000111",
    "1100000111",
    "1111111110",
    "0111111100",
  ],
  "6": [
    "0011111100",
    "0111111110",
    "1110000000",
    "1100000000",
    "1100000000",
    "1111111100",
    "1111111110",
    "1100000111",
    "1100000111",
    "1100000111",
    "1100000111",
    "1110000111",
    "0111111110",
    "0011111100",
  ],
  "7": [
    "1111111111",
    "1111111111",
    "0000000111",
    "0000001110",
    "0000011100",
    "0000111000",
    "0000110000",
    "0001110000",
    "0001100000",
    "0011100000",
    "0011000000",
    "0011000000",
    "0011000000",
    "0011000000",
  ],
  "8": [
    "0011111100",
    "0111111110",
    "1100000111",
    "1100000111",
    "1110001110",
    "0111111100",
    "0111111100",
    "1110001110",
    "1100000111",
    "1100000111",
    "1100000111",
    "1100000111",
    "0111111110",
    "0011111100",
  ],
  "9": [
    "0011111100",
    "0111111110",
    "1110000111",
    "1100000111",
    "1100000111",
    "1100000111",
    "1111111111",
    "0111111111",
    "0000000111",
    "0000000111",
    "0000000111",
    "0000001110",
    "0111111100",
    "0011111000",
  ],
};

const FONT_5X7: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
};

/**
 * Generates a dynamic photographic mosaic layout for arbitrary milestone numbers
 * (e.g., 25, 50, 1, 18, 2026) or short words ("LOVE", "HOME").
 * Adapts density to available photo count; falls back to an elegant framed
 * composition if fewer than 5 photos are provided.
 */
export function computeNumberMosaicLayout(
  label: string | number,
  photoCount: number
): {
  mode: "mosaic" | "elegant-framed";
  slots: MosaicTileSlot[];
} {
  if (photoCount < 5) {
    const fallbackSpots = [
      { x: 0.3, y: 0.34, w: 0.36, h: 0.24 },
      { x: 0.7, y: 0.34, w: 0.36, h: 0.24 },
      { x: 0.3, y: 0.64, w: 0.36, h: 0.24 },
      { x: 0.7, y: 0.64, w: 0.36, h: 0.24 },
    ];
    return {
      mode: "elegant-framed",
      slots: fallbackSpots.slice(0, Math.max(1, photoCount)).map((sp, i) => ({
        x: sp.x,
        y: sp.y,
        widthNorm: sp.w,
        heightNorm: sp.h,
        entryFromX: i % 2 === 0 ? -0.2 : 1.2,
        entryFromY: sp.y,
        zIndex: 20 + i,
      })),
    };
  }

  const raw = String(label).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "25";
  const chars = raw.split("");
  const useHighRes = chars.every((ch) => Boolean(FONT_HIGHRES[ch]));
  const glyphW = useHighRes ? 10 : 5;
  const glyphH = useHighRes ? 14 : 7;
  const gapCols = useHighRes ? 2 : 1;
  const totalCols = chars.length * glyphW + Math.max(0, chars.length - 1) * gapCols;

  const activeCells: Array<{ cx: number; cy: number }> = [];
  chars.forEach((ch, cIdx) => {
    const bm = useHighRes
      ? FONT_HIGHRES[ch]
      : (FONT_5X7[ch] ?? FONT_HIGHRES["0"]);
    const xOff = cIdx * (glyphW + gapCols);
    for (let r = 0; r < glyphH; r++) {
      for (let c = 0; c < glyphW; c++) {
        if (bm[r][c] === "1") {
          activeCells.push({ cx: xOff + c, cy: r });
        }
      }
    }
  });

  // High tile density for smooth digit boundaries and rich photo diversity
  const targetTiles = Math.min(
    activeCells.length,
    Math.max(36, Math.min(72, Math.max(photoCount * 3, 48)))
  );

  // Uniformly stride-sample activeCells so the number silhouette stays intact
  const selected: Array<{ cx: number; cy: number }> = [];
  if (targetTiles >= activeCells.length) {
    selected.push(...activeCells);
  } else {
    for (let i = 0; i < targetTiles; i++) {
      const idx = Math.min(
        activeCells.length - 1,
        Math.floor((i * activeCells.length) / targetTiles)
      );
      selected.push(activeCells[idx]);
    }
  }

  const areaW = 0.84;
  const areaH = 0.46;
  const startX = (1 - areaW) * 0.5;
  const startY = 0.26;
  const cellW = areaW / Math.max(1, totalCols);
  const cellH = areaH / glyphH;
  const tileW = Number(Math.max(0.052, Math.min(0.105, cellW * 1.65)).toFixed(3));
  const tileH = Number(Math.max(0.044, Math.min(0.085, cellH * 1.65)).toFixed(3));

  return {
    mode: "mosaic",
    slots: selected.map((cell, i) => {
      const x = Number((startX + (cell.cx + 0.5) * cellW).toFixed(3));
      const y = Number((startY + (cell.cy + 0.5) * cellH).toFixed(3));
      const angle = (i / Math.max(1, selected.length)) * Math.PI * 2;
      return {
        x,
        y,
        widthNorm: tileW,
        heightNorm: tileH,
        entryFromX: Number((0.5 + Math.cos(angle) * 0.8).toFixed(3)),
        entryFromY: Number((0.5 + Math.sin(angle) * 0.8).toFixed(3)),
        zIndex: 22 + (i % 25),
      };
    }),
  };
}

/**
 * Generates a mathematically accurate heart (or circle/star) photo mosaic
 * using the implicit heart curve (x^2 + y^2 - 1)^3 - x^2*y^3 <= 0.
 * Dynamically adapts tile count and density to 5..50+ user photographs.
 */
export function computeHeartMosaicLayout(
  photoCount: number,
  shape: MosaicShape = "heart"
): MosaicTileSlot[] {
  const desiredCount = Math.max(36, Math.min(64, Math.max(photoCount * 2, 44)));

  if (shape === "circle") {
    const slots: MosaicTileSlot[] = [];
    const rings = desiredCount > 30 ? [1, 6, 12, 18] : [1, 6, 12];
    const radii = [0, 0.11, 0.22, 0.33];
    rings.forEach((n, rIdx) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        const r = radii[rIdx];
        const x = Number((0.5 + Math.cos(a) * r).toFixed(3));
        const y = Number((0.48 + Math.sin(a) * (r * 0.72)).toFixed(3));
        slots.push({
          x,
          y,
          widthNorm: rIdx === 0 ? 0.18 : 0.13,
          heightNorm: rIdx === 0 ? 0.13 : 0.095,
          entryFromX: Number((0.5 + Math.cos(a) * 0.85).toFixed(3)),
          entryFromY: Number((0.48 + Math.sin(a) * 0.85).toFixed(3)),
          zIndex: 25 + (rings.length - rIdx) * 4 + i,
        });
      }
    });
    return slots;
  }

  // Sample high-density symmetric grid inside implicit heart boundary: (hx^2 + hy^2 - 1)^3 - hx^2 * hy^3 <= 0
  const candidates: Array<{ x: number; y: number; distCenter: number }> = [];
  const step = 0.14;
  const xs: number[] = [0];
  for (let kx = step; kx <= 1.25; kx += step) {
    xs.push(-kx, kx);
  }
  for (let hy = -1.15; hy <= 1.25; hy += step) {
    for (const hx of xs) {
      const a = hx * hx + hy * hy - 1;
      const val = a * a * a - hx * hx * hy * hy * hy;
      if (val <= 0.12) {
        const sx = 0.5 + hx * 0.36;
        const sy = 0.49 - hy * 0.23;
        candidates.push({
          x: Number(sx.toFixed(3)),
          y: Number(sy.toFixed(3)),
          distCenter: Math.hypot(hx, hy - 0.15),
        });
      }
    }
  }

  // Sort center-outward so symmetric pairs stay balanced regardless of count
  candidates.sort((a, b) => a.distCenter - b.distCenter);
  const count = Math.min(candidates.length, Math.max(48, desiredCount + 16));
  const slots: MosaicTileSlot[] = [];
  for (let i = 0; i < count; i++) {
    const pt = candidates[i];
    const angle = Math.atan2(pt.y - 0.49, pt.x - 0.5);
    const isHero = pt.distCenter < 0.32;
    slots.push({
      x: pt.x,
      y: pt.y,
      widthNorm: isHero ? 0.15 : 0.135,
      heightNorm: isHero ? 0.115 : 0.105,
      entryFromX: Number((0.5 + Math.cos(angle) * 0.85).toFixed(3)),
      entryFromY: Number((0.49 + Math.sin(angle) * 0.85).toFixed(3)),
      zIndex: isHero ? 42 : 22 + Math.round((1.5 - pt.distCenter) * 10),
    });
  }

  return slots;
}
