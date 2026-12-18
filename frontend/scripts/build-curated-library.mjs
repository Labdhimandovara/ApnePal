import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const CURATED_DIR = path.join(PUBLIC_DIR, "samples", "curated");
const THEMES_DIR = path.join(PUBLIC_DIR, "samples", "themes");
const FLAGSHIP_DIR = path.join(PUBLIC_DIR, "samples", "flagship");
const MANIFEST_PATH = path.join(PUBLIC_DIR, "samples", "LICENSING_MANIFEST.json");

fs.mkdirSync(CURATED_DIR, { recursive: true });

// Curated Unsplash/Picsum photo IDs across beach, mountains, city, coffee, friends, film, flowers, monochrome
const CURATED_IDS = [
  10, 11, 13, 14, 15, 16, 17, 18, 19, 20,
  24, 25, 26, 27, 28, 29, 30, 36, 37, 39,
  42, 43, 48, 49, 54, 56, 57, 58, 60, 63,
  64, 65, 74, 75, 76, 78, 82, 84, 88, 91,
  96, 100, 101, 103, 104, 106, 110, 111, 112, 113,
  116, 119, 120, 122, 124, 128, 129, 130, 133, 134,
  136, 137, 139, 141, 142, 143, 145, 146, 147, 149,
  152, 155, 158, 160, 162, 163, 164, 165, 167, 169,
];

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000) throw new Error("Too small");
  fs.writeFileSync(outPath, buf);
  return buf.length;
}

async function main() {
  const manifest = {
    generatedAt: new Date().toISOString(),
    licenseSummary: "Unsplash License (via Picsum.photos) & Original Apne Pal Contemporary Assets",
    assets: [],
  };

  let downloaded = 0;
  for (let i = 0; i < CURATED_IDS.length && downloaded < 64; i++) {
    const id = CURATED_IDS[i];
    try {
      const info = await fetchJson(`https://picsum.photos/id/${id}/info`);
      const isLandscape = downloaded % 4 === 3;
      const w = isLandscape ? 960 : 720;
      const h = isLandscape ? 720 : 960;
      const filename = `curated-${String(downloaded + 1).padStart(2, "0")}.jpg`;
      const outPath = path.join(CURATED_DIR, filename);
      const sizeBytes = await downloadFile(`https://picsum.photos/id/${id}/${w}/${h}.jpg`, outPath);

      manifest.assets.push({
        id: `curated-${downloaded + 1}`,
        file: `/samples/curated/${filename}`,
        picsumId: id,
        author: info.author,
        sourceUrl: info.url,
        license: "Unsplash License (Free commercial & personal use)",
        orientation: isLandscape ? "landscape" : "portrait",
        bytes: sizeBytes,
      });
      downloaded++;
    } catch {
      // Skip unavailable IDs cleanly
    }
  }

  // Replace the old AI-generated flagship photos with fresh curated real photographs
  const flagshipNames = [
    "bday-cake.jpg",
    "bday-childhood.jpg",
    "bday-sparklers.jpg",
    "grow-childhood.jpg",
    "grow-grad.jpg",
    "grow-teen.jpg",
    "life-everyday.jpg",
    "life-family.jpg",
    "life-portrait.jpg",
    "life-vintage.jpg",
    "love-hands.jpg",
    "love-portrait.jpg",
  ];
  flagshipNames.forEach((name, idx) => {
    const src = path.join(CURATED_DIR, `curated-${String((idx % downloaded) + 1).padStart(2, "0")}.jpg`);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(FLAGSHIP_DIR, name));
    }
  });

  // Replace old AI portraits in nocturne, rolling-stack, storybook, noir-editorial, vows-trio with unique curated photos
  const themeAssignments = {
    nocturne: [13, 14, 15, 16],
    "rolling-stack": [17, 18, 19, 20],
    storybook: [21, 22, 23, 24],
    "noir-editorial": [25, 26, 27, 28],
    "vows-trio": [29, 30, 31],
  };

  for (const [folder, indices] of Object.entries(themeAssignments)) {
    const dir = path.join(THEMES_DIR, folder);
    fs.mkdirSync(dir, { recursive: true });
    // Keep any already-existing generated contemporary images (e.g. nocturne-01 rainy street)
    indices.forEach((curIdx, pos) => {
      const targetName = `${folder}-${String(pos + 1).padStart(2, "0")}.jpg`;
      if (folder === "nocturne" && pos === 0) return; // keep nocturne-01 rainy neon street
      const src = path.join(CURATED_DIR, `curated-${String(((curIdx - 1) % downloaded) + 1).padStart(2, "0")}.jpg`);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(dir, targetName));
      }
    });
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Downloaded ${downloaded} curated real photographs and wrote ${MANIFEST_PATH}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
