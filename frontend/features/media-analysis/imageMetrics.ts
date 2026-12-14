import type {
  ColorAdjustment,
  DuplicateGroup,
  ExposureStatus,
  MediaAnalysisResult,
  QualityWarningCode,
} from "@/types/mediaAnalysis";

export interface ImageMetricsOutput {
  sharpnessScore: number;
  brightnessScore: number;
  contrastScore: number;
  exposureStatus: ExposureStatus;
  colorPalette: string[];
  similarityFingerprint: string;
  qualityWarnings: QualityWarningCode[];
  recommendedColorAdjustment: ColorAdjustment;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.round(clamp(n, 0, 255))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Computes a 64-bit dHash (difference hash) hex string from a downscaled 9x8
 * grayscale grid extracted from ImageData.
 */
export function computeDHashFromImageData(imageData: ImageData): string {
  const { data, width, height } = imageData;
  if (width < 9 || height < 8) return "0000000000000000";

  const grid: number[] = [];
  for (let gy = 0; gy < 8; gy++) {
    const sy = Math.min(height - 1, Math.floor(((gy + 0.5) / 8) * height));
    for (let gx = 0; gx < 9; gx++) {
      const sx = Math.min(width - 1, Math.floor(((gx + 0.5) / 9) * width));
      const idx = (sy * width + sx) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      grid.push(lum);
    }
  }

  let hex = "";
  let nibble = 0;
  let bitCount = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = grid[y * 9 + x];
      const right = grid[y * 9 + x + 1];
      nibble = (nibble << 1) | (left > right ? 1 : 0);
      bitCount += 1;
      if (bitCount === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitCount = 0;
      }
    }
  }
  return hex;
}

export function hammingDistanceHex(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let dist = Math.abs(a.length - b.length) * 4;
  for (let i = 0; i < len; i++) {
    let xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

/**
 * Groups near-identical / burst photographs using perceptual dHash Hamming distance.
 * Never deletes originals; picks the sharpest, well-exposed photo as representative.
 */
export function groupSimilarPhotos(
  analyses: MediaAnalysisResult[],
  maxHammingDistance = 8
): DuplicateGroup[] {
  const images = analyses.filter((a) => a.mediaType === "image");
  const visited = new Set<string>();
  const groups: DuplicateGroup[] = [];

  for (let i = 0; i < images.length; i++) {
    const seed = images[i];
    if (visited.has(seed.mediaId)) continue;

    const cluster: MediaAnalysisResult[] = [seed];
    for (let j = i + 1; j < images.length; j++) {
      const cand = images[j];
      if (visited.has(cand.mediaId)) continue;
      const dist = hammingDistanceHex(
        seed.similarityFingerprint,
        cand.similarityFingerprint
      );
      if (dist <= maxHammingDistance) {
        cluster.push(cand);
      }
    }

    if (cluster.length > 1) {
      cluster.forEach((m) => visited.add(m.mediaId));
      // Pick highest quality representative (favourites first, then sharpness + normal exposure)
      const sorted = [...cluster].sort((a, b) => {
        const impA = a.importance === "must_include" ? 2 : a.importance === "favourite" ? 1 : 0;
        const impB = b.importance === "must_include" ? 2 : b.importance === "favourite" ? 1 : 0;
        if (impA !== impB) return impB - impA;
        const scoreA = a.sharpnessScore + (a.exposureStatus === "normal" ? 15 : 0);
        const scoreB = b.sharpnessScore + (b.exposureStatus === "normal" ? 15 : 0);
        return scoreB - scoreA;
      });

      const avgSim =
        1 -
        cluster
          .slice(1)
          .reduce(
            (acc, m) =>
              acc +
              hammingDistanceHex(seed.similarityFingerprint, m.similarityFingerprint) /
                64,
            0
          ) /
          (cluster.length - 1);

      groups.push({
        id: `dup-${sorted[0].mediaId}`,
        representativeId: sorted[0].mediaId,
        memberIds: cluster.map((m) => m.mediaId),
        similarity: Number(clamp(avgSim, 0, 1).toFixed(2)),
      });
    }
  }

  return groups;
}

/**
 * Computes sharpness (variance of Laplacian), brightness, contrast, dominant
 * palette, dHash fingerprint, quality warnings, and non-destructive colour
 * enhancement parameters from downscaled ImageData.
 */
export function analyzeImageDataMetrics(
  imageData: ImageData,
  originalWidth: number,
  originalHeight: number
): ImageMetricsOutput {
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  if (pixelCount === 0) {
    return {
      sharpnessScore: 50,
      brightnessScore: 50,
      contrastScore: 50,
      exposureStatus: "normal",
      colorPalette: ["#FAF6EF", "#692D50"],
      similarityFingerprint: "0000000000000000",
      qualityWarnings: [],
      recommendedColorAdjustment: {
        brightness: 1,
        contrast: 1,
        saturation: 1,
        warmth: 0,
      },
    };
  }

  const lum = new Float32Array(pixelCount);
  let sumLum = 0;
  let darkPixels = 0;
  let brightPixels = 0;
  let sumChroma = 0;

  // Coarse 3x3 bucket palette
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = y;
    sumLum += y;
    if (y < 28) darkPixels += 1;
    if (y > 235) brightPixels += 1;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    sumChroma += maxC - minC;

    if (i % 4 === 0) {
      const br = Math.floor(r / 64);
      const bg = Math.floor(g / 64);
      const bb = Math.floor(b / 64);
      const key = `${br}-${bg}-${bb}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
        existing.r += r;
        existing.g += g;
        existing.b += b;
      } else {
        buckets.set(key, { count: 1, r, g, b });
      }
    }
  }

  const meanLum = sumLum / pixelCount;
  let varianceLum = 0;
  for (let i = 0; i < pixelCount; i++) {
    const diff = lum[i] - meanLum;
    varianceLum += diff * diff;
  }
  const stdLum = Math.sqrt(varianceLum / pixelCount);

  // Variance of Laplacian on interior pixels
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = y * width + x;
      const lap =
        lum[c - width] + lum[c + width] + lum[c - 1] + lum[c + 1] - 4 * lum[c];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const lapVar = lapCount > 0 ? lapSqSum / lapCount - lapMean * lapMean : 0;

  const sharpnessScore = Math.round(clamp((lapVar / 450) * 100, 5, 100));
  const brightnessScore = Math.round(clamp((meanLum / 255) * 100, 0, 100));
  const contrastScore = Math.round(clamp((stdLum / 72) * 100, 0, 100));

  let exposureStatus: ExposureStatus = "normal";
  if (meanLum < 68 || darkPixels / pixelCount > 0.55) {
    exposureStatus = "underexposed";
  } else if (meanLum > 205 || brightPixels / pixelCount > 0.45) {
    exposureStatus = "overexposed";
  }

  const warnings: QualityWarningCode[] = [];
  if (sharpnessScore < 22) warnings.push("blurry");
  if (exposureStatus === "underexposed") warnings.push("underexposed");
  if (exposureStatus === "overexposed") warnings.push("overexposed");
  if (contrastScore < 24) warnings.push("low_contrast");
  if (originalWidth < 480 || originalHeight < 480) {
    warnings.push("low_resolution");
  }

  const colorPalette = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));

  const meanChroma = sumChroma / pixelCount;
  const isMonochromeSource = meanChroma < 8;

  // Non-destructive, skin-safe colour enhancement
  let adjBrightness = 1.0;
  let adjContrast = 1.0;
  let adjSaturation = isMonochromeSource ? 0 : 1.04;
  let adjWarmth = isMonochromeSource ? 0 : 0.03;

  if (exposureStatus === "underexposed") {
    adjBrightness = clamp(1 + (115 - meanLum) / 280, 1.04, 1.24);
  } else if (exposureStatus === "overexposed") {
    adjBrightness = clamp(1 - (meanLum - 185) / 320, 0.85, 0.96);
  }
  if (contrastScore < 35) {
    adjContrast = 1.12;
  }
  if (isMonochromeSource) {
    adjSaturation = 0;
    adjWarmth = 0;
  }

  return {
    sharpnessScore,
    brightnessScore,
    contrastScore,
    exposureStatus,
    colorPalette: colorPalette.length > 0 ? colorPalette : ["#FAF6EF"],
    similarityFingerprint: computeDHashFromImageData(imageData),
    qualityWarnings: warnings,
    recommendedColorAdjustment: {
      brightness: Number(adjBrightness.toFixed(2)),
      contrast: Number(adjContrast.toFixed(2)),
      saturation: Number(adjSaturation.toFixed(2)),
      warmth: Number(adjWarmth.toFixed(2)),
      isMonochromeSource,
    },
  };
}
