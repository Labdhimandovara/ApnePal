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

const FONT_5X7: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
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
  const glyphW = 5;
  const glyphH = 7;
  const gapCols = 1;
  const totalCols = chars.length * glyphW + Math.max(0, chars.length - 1) * gapCols;

  const activeCells: Array<{ cx: number; cy: number }> = [];
  chars.forEach((ch, cIdx) => {
    const bm = FONT_5X7[ch] ?? FONT_5X7["0"];
    const xOff = cIdx * (glyphW + gapCols);
    for (let r = 0; r < glyphH; r++) {
      for (let c = 0; c < glyphW; c++) {
        if (bm[r][c] === "1") {
          activeCells.push({ cx: xOff + c, cy: r });
        }
      }
    }
  });

  // Adapt tile count to available photos (avoid excessive repetition when photos are 6..12,
  // or fill dense mosaic when 20..50 photos are available)
  const targetTiles = Math.min(
    activeCells.length,
    Math.max(14, Math.min(52, photoCount >= 18 ? activeCells.length : Math.max(18, photoCount * 2)))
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

  const areaW = 0.78;
  const areaH = 0.44;
  const startX = (1 - areaW) * 0.5;
  const startY = 0.27;
  const cellW = areaW / Math.max(1, totalCols);
  const cellH = areaH / glyphH;
  const tileW = Number(Math.max(0.055, Math.min(0.11, cellW * 1.18)).toFixed(3));
  const tileH = Number(Math.max(0.045, Math.min(0.085, cellH * 1.15)).toFixed(3));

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
  const desiredCount = Math.max(18, Math.min(52, Math.max(photoCount, 24)));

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

  // Sample symmetric grid inside implicit heart boundary: (hx^2 + hy^2 - 1)^3 - hx^2 * hy^3 <= 0
  const candidates: Array<{ x: number; y: number; distCenter: number }> = [];
  const step = desiredCount >= 36 ? 0.22 : 0.26;
  const xs: number[] = [0];
  for (let kx = step; kx <= 1.2; kx += step) {
    xs.push(-kx, kx);
  }
  for (let hy = -1.05; hy <= 1.25; hy += step) {
    for (const hx of xs) {
      const a = hx * hx + hy * hy - 1;
      const val = a * a * a - hx * hx * hy * hy * hy;
      if (val <= 0.02) {
        const sx = 0.5 + hx * 0.305;
        const sy = 0.49 - hy * 0.195;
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
  const count = Math.min(candidates.length, Math.max(24, desiredCount));
  const slots: MosaicTileSlot[] = [];
  for (let i = 0; i < count; i++) {
    const pt = candidates[i];
    const angle = Math.atan2(pt.y - 0.49, pt.x - 0.5);
    const isHero = pt.distCenter < 0.3;
    slots.push({
      x: pt.x,
      y: pt.y,
      widthNorm: isHero ? 0.145 : count >= 34 ? 0.105 : 0.12,
      heightNorm: isHero ? 0.105 : count >= 34 ? 0.078 : 0.09,
      entryFromX: Number((0.5 + Math.cos(angle) * 0.85).toFixed(3)),
      entryFromY: Number((0.49 + Math.sin(angle) * 0.85).toFixed(3)),
      zIndex: isHero ? 42 : 22 + Math.round((1.5 - pt.distCenter) * 10),
    });
  }

  return slots;
}
