import type { MusicTrackOption } from "@/types/timeline";

function computeBeats(bpm: number, durationSec: number): number[] {
  const interval = 60 / bpm;
  const beats: number[] = [];
  for (let t = 0; t < durationSec; t += interval) {
    beats.push(Number(t.toFixed(2)));
  }
  return beats;
}

export const BUNDLED_MUSIC_TRACKS: MusicTrackOption[] = [
  {
    id: "emotional-piano",
    title: "Emotional Piano",
    mood: "Emotional",
    durationSec: 30,
    tempoBpm: 72,
    fileUrl: "/audio/emotional-piano.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(72, 30),
  },
  {
    id: "romantic-instrumental",
    title: "Romantic Instrumental",
    mood: "Romantic",
    durationSec: 30,
    tempoBpm: 78,
    fileUrl: "/audio/romantic-instrumental.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(78, 30),
  },
  {
    id: "upbeat-celebration",
    title: "Upbeat Celebration",
    mood: "Upbeat",
    durationSec: 30,
    tempoBpm: 116,
    fileUrl: "/audio/upbeat-celebration.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(116, 30),
  },
  {
    id: "cinematic-instrumental",
    title: "Cinematic Instrumental",
    mood: "Cinematic",
    durationSec: 30,
    tempoBpm: 84,
    fileUrl: "/audio/cinematic-instrumental.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(84, 30),
  },
  {
    id: "nostalgic-acoustic",
    title: "Nostalgic Acoustic",
    mood: "Nostalgic",
    durationSec: 30,
    tempoBpm: 80,
    fileUrl: "/audio/nostalgic-acoustic.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(80, 30),
  },
  {
    id: "calm-elegant",
    title: "Calm & Elegant",
    mood: "Calm",
    durationSec: 30,
    tempoBpm: 74,
    fileUrl: "/audio/calm-elegant.wav",
    licenseNote: "Original Apne Pal instrumental",
    beatMarkersSec: computeBeats(74, 30),
  },
];

export function findMusicTrackByMood(moodText: string): MusicTrackOption {
  const m = moodText.toLowerCase();
  if (m.includes("upbeat") || m.includes("energetic") || m.includes("fun")) {
    return BUNDLED_MUSIC_TRACKS[2];
  }
  if (m.includes("romantic") || m.includes("love")) {
    return BUNDLED_MUSIC_TRACKS[1];
  }
  if (m.includes("cinematic") || m.includes("grand")) {
    return BUNDLED_MUSIC_TRACKS[3];
  }
  if (m.includes("nostalgic") || m.includes("vintage")) {
    return BUNDLED_MUSIC_TRACKS[4];
  }
  if (m.includes("calm") || m.includes("elegant")) {
    return BUNDLED_MUSIC_TRACKS[5];
  }
  return BUNDLED_MUSIC_TRACKS[0];
}
