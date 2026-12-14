import type { LocalMediaItem } from "@/types/template";

export interface FlagshipSampleSet {
  templateId: string;
  photos: { id: string; url: string; label: string }[];
}

export const FLAGSHIP_SAMPLE_MEDIA: Record<string, FlagshipSampleSet> = {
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
      { id: "mc-1", url: "/templates/memory-carousel/assets/love-portrait.jpg", label: "Couple" },
      { id: "mc-2", url: "/templates/memory-carousel/assets/life-portrait.jpg", label: "Elders" },
      { id: "mc-3", url: "/templates/memory-carousel/assets/love-hands.jpg", label: "Hands" },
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
