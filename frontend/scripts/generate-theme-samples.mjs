import fs from "node:fs";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";

const OUT_ROOT = path.resolve(process.cwd(), "public", "samples", "themes");

const THEMES = {
  "noir-editorial": {
    count: 9,
    palettes: [
      ["#121215", "#2B2B30", "#D9B87A"],
      ["#0D0D0F", "#38383E", "#EFECE6"],
      ["#1A1815", "#443B2E", "#E6C78A"],
      ["#141418", "#32323A", "#C8C8D0"],
    ],
    motifs: ["champagne", "skyline", "silhouette", "spotlight", "glitter", "arch", "glass", "balcony", "toast"],
  },
  "travel-dump": {
    count: 9,
    palettes: [
      ["#F2A65A", "#D96B43", "#2A4D69"],
      ["#1C5D7A", "#4BA3C3", "#EAE7DC"],
      ["#3A6B35", "#86A873", "#88CCF1"],
      ["#2E5E73", "#64A6BD", "#F4E8C1"],
    ],
    motifs: ["sunset-sea", "ferry-birds", "water-sparkle", "archway", "chalet", "meadow", "peaks", "garden-lake", "kayak"],
  },
  "beige-minimal": {
    count: 8,
    palettes: [
      ["#EFEAE1", "#D8CBB8", "#7A6A58"],
      ["#E8DFD1", "#C6B69F", "#5E5042"],
      ["#F4F0E8", "#D4C4B0", "#8C7B6B"],
      ["#EAE2D6", "#BFA98E", "#4A3F35"],
    ],
    motifs: ["linen", "espresso", "window-shadow", "ceramic", "botanical", "arch-light", "travertine", "book"],
  },
  "storybook": {
    count: 8,
    palettes: [
      ["#3B2645", "#9B5B78", "#F3B678"],
      ["#2B3A4A", "#C97D5D", "#F6D59B"],
      ["#46334B", "#D18D6B", "#F9DFB5"],
      ["#2D2538", "#8B5E75", "#E8B47E"],
    ],
    motifs: ["bonfire", "sunset-ridge", "lanterns", "temple", "friends-horizon", "golden-field", "meadow-walk", "twilight"],
  },
  "rolling-stack": {
    count: 9,
    palettes: [
      ["#241C33", "#6C4D82", "#E8B98D"],
      ["#1F2A3A", "#506D84", "#F2C69C"],
      ["#2E222F", "#87556F", "#F5D0A9"],
      ["#1D262B", "#4B6A78", "#E6B88A"],
    ],
    motifs: ["rooftop", "cafe-glow", "street-lamp", "ocean-dusk", "neon-rain", "concert", "bridge", "window", "spark"],
  },
  "nocturne": {
    count: 8,
    palettes: [
      ["#0F111A", "#2A324B", "#E2B17A"],
      ["#14101B", "#3A2648", "#D99B82"],
      ["#0E171F", "#253D4B", "#E5C185"],
      ["#16121A", "#3D2B3D", "#C89D7C"],
    ],
    motifs: ["moonlight", "vinyl", "candle", "rain-glass", "night-drive", "stars", "alley-glow", "midnight"],
  },
  "flash-recap": {
    count: 9,
    palettes: [
      ["#0D0B0A", "#5A3825", "#C87E4F"],
      ["#141110", "#3A4535", "#E6C78A"],
      ["#1A1412", "#7C4A2D", "#F4EFE6"],
      ["#110F0E", "#4A3A30", "#D99B66"],
    ],
    motifs: ["dinner-toast", "mirror-flash", "sofa-laugh", "pizza-night", "candle-cake", "polaroid-flash", "rooftop-party", "champagne-pour", "afterparty"],
  },
  "sunlit-days": {
    count: 9,
    palettes: [
      ["#89A8A1", "#B9C9C3", "#EAE5DC"],
      ["#9DB7B0", "#D8D0C3", "#FAF8F4"],
      ["#7A9891", "#C6BEB2", "#E6DEC8"],
      ["#4A433B", "#8D8377", "#EAE5DC"],
    ],
    motifs: ["seafoam-hand", "coastal-book", "ocean-cliff", "linen-coffee", "cathedral-arch", "palm-shadow", "sunlit-waves", "white-blossoms", "terrace-sun"],
  },
};

function drawThemeArt(ctx, w, h, palette, motif, seed) {
  const [c1, c2, c3] = palette;
  const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.58, c2);
  grad.addColorStop(1, c3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft atmospheric glow
  const gx = w * (0.3 + ((seed * 37) % 40) / 100);
  const gy = h * (0.25 + ((seed * 53) % 40) / 100);
  const rad = ctx.createRadialGradient(gx, gy, 10, gx, gy, w * 0.65);
  rad.addColorStop(0, `${c3}AA`);
  rad.addColorStop(0.5, `${c2}44`);
  rad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Distinct geometric/landscape composition per motif
  ctx.save();
  if (motif.includes("arch") || motif.includes("window")) {
    ctx.fillStyle = `${c1}CC`;
    ctx.beginPath();
    ctx.roundRect(w * 0.18, h * 0.16, w * 0.64, h * 0.7, [w * 0.32, w * 0.32, 12, 12]);
    ctx.fill();
    ctx.fillStyle = `${c3}99`;
    ctx.beginPath();
    ctx.roundRect(w * 0.24, h * 0.22, w * 0.52, h * 0.58, [w * 0.26, w * 0.26, 8, 8]);
    ctx.fill();
  } else if (motif.includes("sea") || motif.includes("lake") || motif.includes("water") || motif.includes("sunset")) {
    // Horizon + sun + water ripples
    ctx.fillStyle = c3;
    ctx.beginPath();
    ctx.arc(w * (0.35 + (seed % 3) * 0.15), h * 0.42, w * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `${c1}BB`;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);
    ctx.strokeStyle = `${c3}99`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const y = h * 0.58 + i * (h * 0.032);
      const span = w * (0.45 - i * 0.025);
      ctx.beginPath();
      ctx.moveTo(w / 2 - span / 2, y);
      ctx.lineTo(w / 2 + span / 2, y);
      ctx.stroke();
    }
  } else if (motif.includes("peaks") || motif.includes("ridge") || motif.includes("chalet") || motif.includes("meadow")) {
    ctx.fillStyle = `${c1}AA`;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w * 0.28, h * 0.42);
    ctx.lineTo(w * 0.55, h * 0.62);
    ctx.lineTo(w * 0.82, h * 0.36);
    ctx.lineTo(w, h * 0.65);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else if (motif.includes("skyline") || motif.includes("bridge") || motif.includes("rooftop")) {
    ctx.fillStyle = `${c1}DD`;
    for (let b = 0; b < 7; b++) {
      const bw = w / 7;
      const bh = h * (0.28 + ((seed + b * 3) % 5) * 0.09);
      ctx.fillRect(b * bw + 4, h - bh, bw - 8, bh);
    }
    ctx.fillStyle = `${c3}BB`;
    for (let l = 0; l < 18; l++) {
      ctx.fillRect(
        ((l * 73 + seed * 19) % (w - 30)) + 15,
        h * 0.55 + ((l * 41) % Math.round(h * 0.38)),
        6,
        6
      );
    }
  } else {
    // Editorial portrait / lifestyle silhouette & bokeh
    ctx.fillStyle = `${c1}CC`;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.42, w * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.78, w * 0.26, h * 0.24, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = `${c3}${k % 2 === 0 ? "55" : "2E"}`;
      ctx.beginPath();
      ctx.arc(
        ((k * 97 + seed * 31) % w),
        ((k * 67 + seed * 23) % h),
        8 + (k % 5) * 7,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }
  ctx.restore();

  // Subtle film grain texture
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 16) {
    const n = (((i * 17 + seed * 31) % 15) - 7);
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

let totalGenerated = 0;
for (const [theme, cfg] of Object.entries(THEMES)) {
  const dir = path.join(OUT_ROOT, theme);
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < cfg.count; i++) {
    const w = i % 3 === 0 ? 720 : 640;
    const h = i % 3 === 0 ? 960 : 800;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext("2d");
    const pal = cfg.palettes[i % cfg.palettes.length];
    const motif = cfg.motifs[i % cfg.motifs.length];
    drawThemeArt(ctx, w, h, pal, motif, i + 1 + theme.length * 7);
    const outPath = path.join(dir, `${theme}-${String(i + 1).padStart(2, "0")}.jpg`);
    fs.writeFileSync(outPath, canvas.toBuffer("image/jpeg", 90));
    totalGenerated++;
  }
}

console.log(`Generated ${totalGenerated} distinct themed sample images across ${Object.keys(THEMES).length} themes.`);
