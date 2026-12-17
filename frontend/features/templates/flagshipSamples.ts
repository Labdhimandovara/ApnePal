import type { LocalMediaItem } from "@/types/template";

export interface FlagshipSampleSet {
  templateId: string;
  photos: { id: string; url: string; label: string }[];
}

export const FLAGSHIP_SAMPLE_MEDIA: Record<string, FlagshipSampleSet> = {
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
    photos: [
      { id: "btf-1", url: "/templates/beyond-the-frame/assets/grow-childhood.jpg", label: "Childhood" },
      { id: "btf-2", url: "/templates/beyond-the-frame/assets/grow-teen.jpg", label: "Teenage" },
      { id: "btf-3", url: "/templates/beyond-the-frame/assets/grow-grad.jpg", label: "Graduation" },
    ],
  },
  "press-play": {
    templateId: "press-play",
    photos: [
      { id: "pp-1", url: "/templates/press-play/assets/life-vintage.jpg", label: "Vintage years" },
      { id: "pp-2", url: "/templates/press-play/assets/life-everyday.jpg", label: "Morning chai" },
      { id: "pp-3", url: "/templates/press-play/assets/life-portrait.jpg", label: "Portrait" },
    ],
  },
  "counting-memories": {
    templateId: "counting-memories",
    photos: [
      { id: "cm-1", url: "/templates/counting-memories/assets/life-family.jpg", label: "Family" },
      { id: "cm-2", url: "/templates/counting-memories/assets/life-vintage.jpg", label: "Early years" },
      { id: "cm-3", url: "/templates/counting-memories/assets/life-portrait.jpg", label: "Together" },
    ],
  },
  "a-letter-for-you": {
    templateId: "a-letter-for-you",
    photos: [
      { id: "alfy-1", url: "/templates/a-letter-for-you/assets/love-hands.jpg", label: "Hands" },
      { id: "alfy-2", url: "/templates/a-letter-for-you/assets/love-portrait.jpg", label: "Portrait" },
    ],
  },
  "heart-full-of-memories": {
    templateId: "heart-full-of-memories",
    photos: [
      { id: "hf-1", url: "/templates/heart-full-of-memories/assets/love-portrait.jpg", label: "Main portrait" },
      { id: "hf-2", url: "/templates/heart-full-of-memories/assets/love-hands.jpg", label: "Together" },
    ],
  },
  "fast-film-roll": {
    templateId: "fast-film-roll",
    photos: [
      { id: "ffr-1", url: "/templates/fast-film-roll/assets/grow-teen.jpg", label: "Friends" },
      { id: "ffr-2", url: "/templates/fast-film-roll/assets/bday-sparklers.jpg", label: "Night lights" },
      { id: "ffr-3", url: "/templates/fast-film-roll/assets/grow-grad.jpg", label: "Milestone" },
    ],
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
