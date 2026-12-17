import type { MusicTrackOption } from "@/types/timeline";

function computePhraseMarkers(bpm: number, durationSec: number): number[] {
  // Place musical phrase markers on 4-beat bar boundaries rather than every beat
  const barSec = (60 / bpm) * 4;
  const markers: number[] = [];
  for (let t = barSec; t < durationSec; t += barSec) {
    markers.push(Number(t.toFixed(2)));
  }
  return markers;
}

export const BUNDLED_MUSIC_TRACKS: MusicTrackOption[] = [
  {
    id: "emotional-piano",
    title: "Emotional Piano & Strings",
    mood: "Emotional",
    durationSec: 24,
    tempoBpm: 72,
    fileUrl: "/audio/emotional-piano.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(72, 24),
  },
  {
    id: "romantic-instrumental",
    title: "Romantic Acoustic Guitar",
    mood: "Romantic",
    durationSec: 24,
    tempoBpm: 78,
    fileUrl: "/audio/romantic-instrumental.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(78, 24),
  },
  {
    id: "upbeat-celebration",
    title: "Cheerful Celebration",
    mood: "Upbeat",
    durationSec: 24,
    tempoBpm: 112,
    fileUrl: "/audio/upbeat-celebration.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(112, 24),
  },
  {
    id: "cinematic-instrumental",
    title: "Cinematic Instrumental",
    mood: "Cinematic",
    durationSec: 24,
    tempoBpm: 84,
    fileUrl: "/audio/cinematic-instrumental.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(84, 24),
  },
  {
    id: "nostalgic-acoustic",
    title: "Nostalgic Acoustic",
    mood: "Nostalgic",
    durationSec: 24,
    tempoBpm: 80,
    fileUrl: "/audio/nostalgic-acoustic.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(80, 24),
  },
  {
    id: "calm-elegant",
    title: "Calm & Elegant",
    mood: "Calm",
    durationSec: 24,
    tempoBpm: 74,
    fileUrl: "/audio/calm-elegant.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(74, 24),
  },
  {
    id: "nostalgic-indie",
    title: "Nostalgic Indie",
    mood: "Travel & Indie",
    durationSec: 24,
    tempoBpm: 104,
    fileUrl: "/audio/nostalgic-indie.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(104, 24),
  },
  {
    id: "soft-lofi",
    title: "Soft Lo-Fi Melodies",
    mood: "Lo-Fi",
    durationSec: 24,
    tempoBpm: 76,
    fileUrl: "/audio/soft-lofi.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(76, 24),
  },
  {
    id: "retro-instrumental",
    title: "Retro Instrumental",
    mood: "Retro",
    durationSec: 24,
    tempoBpm: 92,
    fileUrl: "/audio/retro-instrumental.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(92, 24),
  },
  {
    id: "elegant-jazz",
    title: "Elegant Jazz",
    mood: "Jazz",
    durationSec: 24,
    tempoBpm: 88,
    fileUrl: "/audio/elegant-jazz.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(88, 24),
  },
  {
    id: "dreamy-ambient",
    title: "Dreamy Ambient",
    mood: "Ambient",
    durationSec: 24,
    tempoBpm: 68,
    fileUrl: "/audio/dreamy-ambient.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(68, 24),
  },
  {
    id: "family-warmth",
    title: "Sentimental Family",
    mood: "Family",
    durationSec: 24,
    tempoBpm: 76,
    fileUrl: "/audio/family-warmth.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(76, 24),
  },
  {
    id: "gentle-indian",
    title: "Gentle Indian Instrumental",
    mood: "Indian Instrumental",
    durationSec: 24,
    tempoBpm: 74,
    fileUrl: "/audio/gentle-indian.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(74, 24),
  },
  {
    id: "vintage-flash-groove",
    title: "Vintage Flash Groove",
    mood: "Party & Retro",
    durationSec: 24,
    tempoBpm: 112,
    fileUrl: "/audio/vintage-flash-groove.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(112, 24),
  },
  {
    id: "sunlit-breeze-guitar",
    title: "Sunlit Breeze Guitar",
    mood: "Coastal & Acoustic",
    durationSec: 24,
    tempoBpm: 78,
    fileUrl: "/audio/sunlit-breeze-guitar.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(78, 24),
  },
  {
    id: "golden-hour-strings",
    title: "Golden Hour Strings",
    mood: "Warm & Emotional",
    durationSec: 24,
    tempoBpm: 76,
    fileUrl: "/audio/golden-hour-strings.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(76, 24),
  },
  {
    id: "midnight-velvet-lofi",
    title: "Midnight Velvet Lo-Fi",
    mood: "Nocturne & Lo-Fi",
    durationSec: 24,
    tempoBpm: 82,
    fileUrl: "/audio/midnight-velvet-lofi.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(82, 24),
  },
  {
    id: "confetti-pop-synth",
    title: "Confetti Pop Synth",
    mood: "Celebration & Energetic",
    durationSec: 24,
    tempoBpm: 118,
    fileUrl: "/audio/confetti-pop-synth.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(118, 24),
  },
  {
    id: "royal-flute-ballad",
    title: "Royal Flute Ballad",
    mood: "Soulful & Indian",
    durationSec: 24,
    tempoBpm: 70,
    fileUrl: "/audio/royal-flute-ballad.wav",
    licenseNote: "Original Apne Pal composition · CC0 / Royalty-Free",
    beatMarkersSec: computePhraseMarkers(70, 24),
  },
];

export function findMusicTrackById(id: string): MusicTrackOption | undefined {
  return BUNDLED_MUSIC_TRACKS.find((t) => t.id === id);
}

export function findMusicTrackByMood(moodText: string): MusicTrackOption {
  const m = moodText.toLowerCase();
  if (m.includes("upbeat") || m.includes("energetic") || m.includes("fun") || m.includes("cheerful")) {
    return findMusicTrackById("upbeat-celebration")!;
  }
  if (m.includes("romantic") || m.includes("love")) {
    return findMusicTrackById("romantic-instrumental")!;
  }
  if (m.includes("cinematic") || m.includes("grand")) {
    return findMusicTrackById("cinematic-instrumental")!;
  }
  if (m.includes("indie") || m.includes("travel")) {
    return findMusicTrackById("nostalgic-indie")!;
  }
  if (m.includes("retro") || m.includes("cassette")) {
    return findMusicTrackById("retro-instrumental")!;
  }
  if (m.includes("jazz")) {
    return findMusicTrackById("elegant-jazz")!;
  }
  if (m.includes("lofi") || m.includes("lo-fi")) {
    return findMusicTrackById("soft-lofi")!;
  }
  if (m.includes("ambient") || m.includes("dreamy")) {
    return findMusicTrackById("dreamy-ambient")!;
  }
  if (m.includes("indian") || m.includes("flute") || m.includes("sitar")) {
    return findMusicTrackById("gentle-indian")!;
  }
  if (m.includes("family")) {
    return findMusicTrackById("family-warmth")!;
  }
  if (m.includes("nostalgic") || m.includes("vintage")) {
    return findMusicTrackById("nostalgic-acoustic")!;
  }
  if (m.includes("calm") || m.includes("elegant")) {
    return findMusicTrackById("calm-elegant")!;
  }
  return BUNDLED_MUSIC_TRACKS[0];
}
