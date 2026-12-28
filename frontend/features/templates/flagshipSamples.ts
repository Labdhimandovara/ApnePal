import type { LocalMediaItem } from "@/types/template";

export interface FlagshipSampleSet {
  templateId: string;
  photos: { id: string; url: string; label: string }[];
}

export const FLAGSHIP_SAMPLE_MEDIA: Record<string, FlagshipSampleSet> = {
  "year-in-grid": {
    templateId: "year-in-grid",
    photos: Array.from({ length: 12 }, (_, i) => ({
      id: `yig-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 1).padStart(2, "0")}.jpg`,
      label: `Month ${i + 1}`,
    })),
  },
  "camera-rewind": {
    templateId: "camera-rewind",
    photos: [
      { id: "cr-1", url: "/samples/themes/sunlit-days/sunlit-days-01.jpg", label: "Morning Light" },
      { id: "cr-2", url: "/samples/themes/travel-dump/travel-dump-01.jpg", label: "Golden Coast" },
      { id: "cr-3", url: "/samples/themes/flash-recap/flash-recap-01.jpg", label: "Dinner Laughs" },
      { id: "cr-4", url: "/samples/themes/rolling-stack/rolling-stack-01.jpg", label: "City Walk" },
      { id: "cr-5", url: "/samples/themes/storybook/storybook-01.jpg", label: "Journal Day" },
      { id: "cr-6", url: "/samples/themes/sunlit-days/sunlit-days-02.jpg", label: "Cliff Breeze" },
      { id: "cr-7", url: "/samples/themes/travel-dump/travel-dump-02.jpg", label: "Alpine Lake" },
      { id: "cr-8", url: "/samples/themes/flash-recap/flash-recap-03.jpg", label: "Beach Sunset" },
      { id: "cr-9", url: "/samples/themes/rolling-stack/rolling-stack-02.jpg", label: "Weekend Coffee" },
      { id: "cr-10", url: "/samples/themes/storybook/storybook-02.jpg", label: "Warm Afternoon" },
      { id: "cr-11", url: "/samples/themes/beige-minimal/beige-minimal-01.jpg", label: "Cafe Table" },
      { id: "cr-12", url: "/samples/themes/sunlit-days/sunlit-days-03.jpg", label: "Palm Shadows" },
      { id: "cr-13", url: "/samples/themes/travel-dump/travel-dump-03.jpg", label: "Garden Arch" },
      { id: "cr-14", url: "/samples/themes/flash-recap/flash-recap-04.jpg", label: "Ocean Horizon" },
      { id: "cr-15", url: "/samples/themes/rolling-stack/rolling-stack-03.jpg", label: "Evening Glow" },
      { id: "cr-16", url: "/samples/themes/storybook/storybook-03.jpg", label: "Field Notes" },
      { id: "cr-17", url: "/samples/themes/sunlit-days/sunlit-days-04.jpg", label: "Sea Breeze" },
      { id: "cr-18", url: "/samples/themes/flash-recap/flash-recap-05.jpg", label: "Boat Ride" },
      { id: "cr-19", url: "/samples/themes/rolling-stack/rolling-stack-04.jpg", label: "Street Corner" },
      { id: "cr-20", url: "/samples/themes/storybook/storybook-04.jpg", label: "Quiet Moment" },
      { id: "cr-21", url: "/samples/themes/beige-minimal/beige-minimal-02.jpg", label: "Analog Flatlay" },
      { id: "cr-22", url: "/samples/themes/flash-recap/flash-recap-06.jpg", label: "Courtyard" },
      { id: "cr-23", url: "/samples/themes/flash-recap/flash-recap-07.jpg", label: "Espresso" },
      { id: "cr-24", url: "/samples/themes/flash-recap/flash-recap-08.jpg", label: "Night Lights" },
      { id: "cr-25", url: "/samples/themes/flash-recap/flash-recap-09.jpg", label: "Sunlit Glass" },
    ],
  },
  "now-streaming": {
    templateId: "now-streaming",
    photos: [
      { id: "ns-1", url: "/samples/curated/curated-49.jpg", label: "Chapter 2023" },
      { id: "ns-2", url: "/samples/curated/curated-50.jpg", label: "Chapter 2024" },
      { id: "ns-3", url: "/samples/curated/curated-51.jpg", label: "Chapter 2025" },
      { id: "ns-4", url: "/samples/curated/curated-52.jpg", label: "Chapter 2026" },
      { id: "ns-5", url: "/samples/curated/curated-53.jpg", label: "Hero Feature" },
      { id: "ns-6", url: "/samples/curated/curated-54.jpg", label: "Highlight 1" },
      { id: "ns-7", url: "/samples/curated/curated-55.jpg", label: "Highlight 2" },
      { id: "ns-8", url: "/samples/curated/curated-56.jpg", label: "Highlight 3" },
      { id: "ns-9", url: "/samples/curated/curated-57.jpg", label: "Highlight 4" },
      { id: "ns-10", url: "/samples/curated/curated-58.jpg", label: "Highlight 5" },
      { id: "ns-11", url: "/samples/curated/curated-59.jpg", label: "Highlight 6" },
      { id: "ns-12", url: "/samples/curated/curated-60.jpg", label: "Highlight 7" },
    ],
  },
  "flash-recap": {
    templateId: "flash-recap",
    photos: [
      { id: "fr-1", url: "/samples/themes/flash-recap/flash-recap-01.jpg", label: "Dinner Flash" },
      { id: "fr-2", url: "/samples/themes/flash-recap/flash-recap-02.jpg", label: "Champagne" },
      { id: "fr-3", url: "/samples/themes/flash-recap/flash-recap-03.jpg", label: "Beach Bonfire" },
      { id: "fr-4", url: "/samples/themes/flash-recap/flash-recap-04.jpg", label: "Ocean Horizon" },
      { id: "fr-5", url: "/samples/themes/flash-recap/flash-recap-05.jpg", label: "Alpine Boat" },
      { id: "fr-6", url: "/samples/themes/flash-recap/flash-recap-06.jpg", label: "Garden Arch" },
      { id: "fr-7", url: "/samples/themes/flash-recap/flash-recap-07.jpg", label: "Cafe Morning" },
      { id: "fr-8", url: "/samples/themes/flash-recap/flash-recap-08.jpg", label: "Night Lights" },
      { id: "fr-9", url: "/samples/themes/flash-recap/flash-recap-09.jpg", label: "Sunlit Glass" },
    ],
  },
  "vows-trio": {
    templateId: "vows-trio",
    photos: [
      { id: "vt-1", url: "/samples/themes/vows-trio/vows-trio-01.jpg", label: "Groom" },
      { id: "vt-2", url: "/samples/themes/vows-trio/vows-trio-02.jpg", label: "Bride" },
      { id: "vt-3", url: "/samples/themes/vows-trio/vows-trio-03.jpg", label: "Together" },
    ],
  },
  "sunlit-days": {
    templateId: "sunlit-days",
    photos: [
      { id: "sd-1", url: "/samples/themes/sunlit-days/sunlit-days-01.jpg", label: "Linen Morning" },
      { id: "sd-2", url: "/samples/themes/sunlit-days/sunlit-days-02.jpg", label: "Coastal Cliff" },
      { id: "sd-3", url: "/samples/themes/sunlit-days/sunlit-days-03.jpg", label: "Palm Shadows" },
      { id: "sd-4", url: "/samples/themes/sunlit-days/sunlit-days-04.jpg", label: "Ocean Table" },
    ],
  },
  "polaroid-dump": {
    templateId: "polaroid-dump",
    photos: [
      { id: "pd-1", url: "/samples/themes/travel-dump/travel-dump-01.jpg", label: "Beach Sunset" },
      { id: "pd-2", url: "/samples/themes/travel-dump/travel-dump-02.jpg", label: "Alpine Lake" },
      { id: "pd-3", url: "/samples/themes/travel-dump/travel-dump-03.jpg", label: "Garden Arch" },
    ],
  },
  "beige-grid": {
    templateId: "beige-grid",
    photos: [
      { id: "bg-1", url: "/samples/themes/beige-minimal/beige-minimal-01.jpg", label: "Linen Cafe" },
      { id: "bg-2", url: "/samples/themes/beige-minimal/beige-minimal-02.jpg", label: "Analog Flatlay" },
    ],
  },
  "nocturne-collage": {
    templateId: "nocturne-collage",
    photos: [
      { id: "nc-1", url: "/samples/themes/nocturne/nocturne-01.jpg", label: "Rainy Neon" },
      { id: "nc-2", url: "/samples/themes/nocturne/nocturne-02.jpg", label: "Sparklers" },
      { id: "nc-3", url: "/samples/themes/nocturne/nocturne-03.jpg", label: "Vintage Dusk" },
    ],
  },
  "rolling-stack": {
    templateId: "rolling-stack",
    photos: [
      { id: "rs-1", url: "/samples/themes/rolling-stack/rolling-stack-01.jpg", label: "Milestone" },
      { id: "rs-2", url: "/samples/themes/rolling-stack/rolling-stack-02.jpg", label: "Friends" },
      { id: "rs-3", url: "/samples/themes/rolling-stack/rolling-stack-03.jpg", label: "Everyday" },
    ],
  },
  "storybook-scrapbook": {
    templateId: "storybook-scrapbook",
    photos: [
      { id: "sb-1", url: "/samples/themes/storybook/storybook-01.jpg", label: "Hands" },
      { id: "sb-2", url: "/samples/themes/storybook/storybook-02.jpg", label: "Golden Hour" },
      { id: "sb-3", url: "/samples/themes/storybook/storybook-03.jpg", label: "Chapter" },
    ],
  },
  "noir-editorial": {
    templateId: "noir-editorial",
    photos: [
      { id: "ne-1", url: "/samples/themes/noir-editorial/noir-editorial-01.jpg", label: "Portrait" },
      { id: "ne-2", url: "/samples/themes/noir-editorial/noir-editorial-02.jpg", label: "Celebration" },
      { id: "ne-3", url: "/samples/themes/noir-editorial/noir-editorial-03.jpg", label: "Gathering" },
    ],
  },
  "beyond-the-frame": {
    templateId: "beyond-the-frame",
    photos: [32, 33, 34, 35, 36, 37].map((n) => ({
      id: `btf-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Scene ${n}`,
    })),
  },
  "memoir": {
    templateId: "memoir",
    photos: [38, 39, 40, 41, 42, 43].map((n) => ({
      id: `mem-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Page ${n}`,
    })),
  },
  "press-play": {
    templateId: "press-play",
    photos: [44, 45, 46, 47].map((n) => ({
      id: `pp-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Tape ${n}`,
    })),
  },
  "counting-memories": {
    templateId: "counting-memories",
    photos: [48, 49, 50, 51, 52, 53, 54, 55, 56, 57].map((n) => ({
      id: `cm-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Moment ${n}`,
    })),
  },
  "a-letter-for-you": {
    templateId: "a-letter-for-you",
    photos: [
      { id: "alfy-1", url: "/samples/themes/beige-minimal/beige-minimal-02.jpg", label: "Letter" },
      { id: "alfy-2", url: "/samples/curated/curated-58.jpg", label: "Memory 1" },
      { id: "alfy-3", url: "/samples/curated/curated-59.jpg", label: "Memory 2" },
    ],
  },
  "heart-full-of-memories": {
    templateId: "heart-full-of-memories",
    photos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({
      id: `hf-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Heart ${n}`,
    })),
  },
  "fast-film-roll": {
    templateId: "fast-film-roll",
    photos: [60, 61, 62, 63, 64, 13, 14, 15].map((n) => ({
      id: `ffr-${n}`,
      url: `/samples/curated/curated-${String(n).padStart(2, "0")}.jpg`,
      label: `Frame ${n}`,
    })),
  },
  "digital-camera": {
    templateId: "digital-camera",
    photos: [
      { id: "dc-1", url: "/templates/digital-camera/assets/bday-cake.jpg", label: "Cake" },
      { id: "dc-2", url: "/templates/digital-camera/assets/bday-sparklers.jpg", label: "Sparklers" },
      { id: "dc-3", url: "/templates/digital-camera/assets/bday-childhood.jpg", label: "Throwback" },
    ],
  },
  "torn-memories": {
    templateId: "torn-memories",
    photos: [
      { id: "tm-1", url: "/templates/torn-memories/assets/grow-childhood.jpg", label: "Childhood" },
      { id: "tm-2", url: "/templates/torn-memories/assets/life-family.jpg", label: "Family" },
      { id: "tm-3", url: "/templates/torn-memories/assets/bday-childhood.jpg", label: "Birthday" },
    ],
  },
  "breaking-news": {
    templateId: "breaking-news",
    photos: [
      { id: "bn-1", url: "/templates/breaking-news/assets/grow-grad.jpg", label: "Headline photo" },
      { id: "bn-2", url: "/templates/breaking-news/assets/life-family.jpg", label: "Family" },
      { id: "bn-3", url: "/templates/breaking-news/assets/grow-teen.jpg", label: "Friends" },
    ],
  },
  "memory-carousel": {
    templateId: "memory-carousel",
    photos: [
      { id: "mc-1", url: "/templates/memory-carousel/assets/life-portrait.jpg", label: "Elders" },
      { id: "mc-2", url: "/templates/memory-carousel/assets/love-hands.jpg", label: "Hands" },
      { id: "mc-3", url: "/templates/memory-carousel/assets/love-portrait.jpg", label: "Couple" },
    ],
  },
  "polaroid-memories": {
    templateId: "polaroid-memories",
    photos: [
      { id: "pm-1", url: "/templates/polaroid-memories/assets/bday-sparklers.jpg", label: "Sparklers" },
      { id: "pm-2", url: "/templates/polaroid-memories/assets/bday-cake.jpg", label: "Cake" },
      { id: "pm-3", url: "/templates/polaroid-memories/assets/bday-childhood.jpg", label: "Childhood" },
    ],
  },
  "birthday-collage-reveal": {
    templateId: "birthday-collage-reveal",
    photos: [
      { id: "bcr-1", url: "/templates/birthday-collage-reveal/assets/bday-childhood.jpg", label: "Childhood" },
      { id: "bcr-2", url: "/templates/birthday-collage-reveal/assets/bday-sparklers.jpg", label: "Sparklers" },
      { id: "bcr-3", url: "/templates/birthday-collage-reveal/assets/bday-cake.jpg", label: "Cake" },
    ],
  },
  "this-is-your-sign": {
    templateId: "this-is-your-sign",
    photos: Array.from({ length: 12 }, (_, i) => ({
      id: `sign-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 1).padStart(2, "0")}.jpg`,
      label: `Stop ${i + 1}`,
    })),
  },
  "life-in-slices": {
    templateId: "life-in-slices",
    photos: Array.from({ length: 12 }, (_, i) => ({
      id: `slice-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 13).padStart(2, "0")}.jpg`,
      label: `Slice ${i + 1}`,
    })),
  },
  "lyric-story": {
    templateId: "lyric-story",
    photos: Array.from({ length: 14 }, (_, i) => ({
      id: `lyric-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 25).padStart(2, "0")}.jpg`,
      label: `Moment ${i + 1}`,
    })),
  },
  "bw-to-color-grid": {
    templateId: "bw-to-color-grid",
    photos: Array.from({ length: 16 }, (_, i) => ({
      id: `bwc-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 1).padStart(2, "0")}.jpg`,
      label: `Frame ${i + 1}`,
    })),
  },
  "life-in-365": {
    templateId: "life-in-365",
    photos: Array.from({ length: 16 }, (_, i) => ({
      id: `l365-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 30).padStart(2, "0")}.jpg`,
      label: `Day ${i + 1}`,
    })),
  },
  "memory-orbit": {
    templateId: "memory-orbit",
    photos: Array.from({ length: 15 }, (_, i) => ({
      id: `mo-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 45).padStart(2, "0")}.jpg`,
      label: `Memory ${i + 1}`,
    })),
  },
  "summer-evening": {
    templateId: "summer-evening",
    photos: [
      { id: "se-1", url: "/samples/themes/sunlit-days/sunlit-days-01.jpg", label: "Golden Hour" },
      { id: "se-2", url: "/samples/themes/sunlit-days/sunlit-days-02.jpg", label: "Coastline" },
      { id: "se-3", url: "/samples/themes/sunlit-days/sunlit-days-03.jpg", label: "Palm Shade" },
      { id: "se-4", url: "/samples/themes/sunlit-days/sunlit-days-04.jpg", label: "Sea Breeze" },
      { id: "se-5", url: "/samples/themes/travel-dump/travel-dump-01.jpg", label: "Beach Sunset" },
      { id: "se-6", url: "/samples/themes/travel-dump/travel-dump-02.jpg", label: "Lake View" },
      { id: "se-7", url: "/samples/themes/beige-minimal/beige-minimal-01.jpg", label: "Cafe Table" },
      { id: "se-8", url: "/samples/themes/storybook/storybook-01.jpg", label: "Evening Notes" },
    ],
  },
  "tunnel-2026": {
    templateId: "tunnel-2026",
    photos: Array.from({ length: 24 }, (_, i) => ({
      id: `t26-${i + 1}`,
      url: `/samples/curated/curated-${String(i + 1).padStart(2, "0")}.jpg`,
      label: `Highlight ${i + 1}`,
    })),
  },
  "date-calendar": {
    templateId: "date-calendar",
    photos: [
      { id: "dc-1", url: "/samples/themes/sunlit-days/sunlit-days-01.jpg", label: "Golden Coast" },
      { id: "dc-2", url: "/samples/themes/sunlit-days/sunlit-days-02.jpg", label: "Sunset Cliffs" },
      { id: "dc-3", url: "/samples/themes/flash-recap/flash-recap-01.jpg", label: "Dinner Laughs" },
      { id: "dc-4", url: "/samples/themes/flash-recap/flash-recap-02.jpg", label: "Celebration" },
      { id: "dc-5", url: "/samples/themes/rolling-stack/rolling-stack-01.jpg", label: "Evening Walk" },
      { id: "dc-6", url: "/samples/themes/storybook/storybook-01.jpg", label: "Travel Note" },
      { id: "dc-7", url: "/samples/themes/travel-dump/travel-dump-01.jpg", label: "Ocean View" },
      { id: "dc-8", url: "/samples/themes/travel-dump/travel-dump-02.jpg", label: "Alpine Boat" },
      { id: "dc-9", url: "/samples/themes/beige-minimal/beige-minimal-01.jpg", label: "Morning Coffee" },
      { id: "dc-10", url: "/samples/themes/sunlit-days/sunlit-days-04.jpg", label: "Sea Breeze" },
    ],
  },
  "polaroid-flip": {
    templateId: "polaroid-flip",
    photos: [
      { id: "pf-1", url: "/samples/themes/travel-dump/travel-dump-01.jpg", label: "Sunset" },
      { id: "pf-2", url: "/samples/themes/sunlit-days/sunlit-days-01.jpg", label: "January" },
      { id: "pf-3", url: "/samples/themes/flash-recap/flash-recap-01.jpg", label: "February" },
      { id: "pf-4", url: "/samples/themes/rolling-stack/rolling-stack-01.jpg", label: "March" },
      { id: "pf-5", url: "/samples/themes/storybook/storybook-01.jpg", label: "April" },
      { id: "pf-6", url: "/samples/themes/sunlit-days/sunlit-days-02.jpg", label: "May" },
      { id: "pf-7", url: "/samples/themes/travel-dump/travel-dump-02.jpg", label: "June" },
      { id: "pf-8", url: "/samples/themes/flash-recap/flash-recap-03.jpg", label: "July" },
      { id: "pf-9", url: "/samples/themes/rolling-stack/rolling-stack-02.jpg", label: "August" },
      { id: "pf-10", url: "/samples/themes/beige-minimal/beige-minimal-01.jpg", label: "September" },
      { id: "pf-11", url: "/samples/themes/storybook/storybook-02.jpg", label: "October" },
      { id: "pf-12", url: "/samples/themes/sunlit-days/sunlit-days-03.jpg", label: "November" },
      { id: "pf-13", url: "/samples/themes/flash-recap/flash-recap-04.jpg", label: "December" },
    ],
  },
};

export function getSampleMediaForTemplate(
  templateId: string,
  fallbackThumbnail: string
): { items: LocalMediaItem[]; imageSources: Record<string, string> } {
  const sampleSet = FLAGSHIP_SAMPLE_MEDIA[templateId];
  const entries = sampleSet
    ? sampleSet.photos
    : [{ id: "sample-a", url: fallbackThumbnail, label: "Moment 1" }];

  const items: LocalMediaItem[] = entries.map((entry) => ({
    id: entry.id,
    file: new File([], `${entry.id}.jpg`, { type: "image/jpeg" }),
    name: entry.label,
    sizeBytes: 1024,
    mimeType: "image/jpeg",
    previewUrl: entry.url,
    mediaType: "image",
  }));

  const imageSources: Record<string, string> = {};
  for (const entry of entries) {
    imageSources[entry.id] = entry.url;
  }

  return { items, imageSources };
}
