import fs from "node:fs";
import path from "node:path";

const AUDIO_DIR = path.resolve(process.cwd(), "public", "audio");
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const SAMPLE_RATE = 22050;
const DURATION_SEC = 24;

function writeWav(filePath, samples) {
  const numSamples = samples.length;
  const buf = Buffer.alloc(44 + numSamples * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + numSamples * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-0.98, Math.min(0.98, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function synthSong({ bpm, scaleFreqs, chords, hasGroove, droneFreq }) {
  const total = SAMPLE_RATE * DURATION_SEC;
  const out = new Float32Array(total);
  const beatSec = 60 / bpm;

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const beat = t / beatSec;
    const bar = Math.floor(beat / 4) % chords.length;
    const chord = chords[bar];

    // Warm chord pad
    let pad = 0;
    for (const f of chord) {
      pad += Math.sin(2 * Math.PI * f * t) * 0.14;
      pad += Math.sin(2 * Math.PI * f * 2 * t) * 0.04;
    }

    // Gentle arpeggiated / lyrical melody note per half-beat
    const step = Math.floor(beat * 2);
    const stepPos = (beat * 2) - step;
    const noteFreq = scaleFreqs[(step * 3 + bar * 2) % scaleFreqs.length];
    const env = Math.exp(-stepPos * 3.4) * Math.min(1, stepPos * 22);
    const melody =
      (Math.sin(2 * Math.PI * noteFreq * t) * 0.24 +
        Math.sin(2 * Math.PI * noteFreq * 2 * t) * 0.06) *
      env;

    // Optional warm drone (for Indian / ambient tracks)
    const drone = droneFreq
      ? (Math.sin(2 * Math.PI * droneFreq * t) * 0.12 +
          Math.sin(2 * Math.PI * droneFreq * 1.5 * t) * 0.07)
      : 0;

    // Optional soft rhythmic pulse (for upbeat / groove tracks)
    let pulse = 0;
    if (hasGroove) {
      const bPos = beat - Math.floor(beat);
      const kickEnv = Math.exp(-bPos * 14);
      pulse = Math.sin(2 * Math.PI * (65 - bPos * 30) * t) * kickEnv * 0.22;
    }

    // Smooth fade in / fade out
    const fadeIn = Math.min(1, t / 1.2);
    const fadeOut = Math.min(1, (DURATION_SEC - t) / 1.5);
    out[i] = (pad + melody + drone + pulse) * fadeIn * fadeOut;
  }
  return out;
}

const SONGS = [
  {
    file: "gentle-indian.wav",
    bpm: 74,
    scaleFreqs: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
    chords: [[130.81, 196.0, 261.63], [146.83, 220.0, 293.66]],
    hasGroove: false,
    droneFreq: 130.81,
  },
  {
    file: "vintage-flash-groove.wav",
    bpm: 112,
    scaleFreqs: [293.66, 349.23, 392.0, 440.0, 523.25, 587.33],
    chords: [[146.83, 220.0, 261.63], [174.61, 220.0, 293.66], [196.0, 246.94, 293.66]],
    hasGroove: true,
    droneFreq: 0,
  },
  {
    file: "sunlit-breeze-guitar.wav",
    bpm: 78,
    scaleFreqs: [261.63, 329.63, 392.0, 493.88, 523.25, 659.25],
    chords: [[130.81, 196.0, 246.94], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66]],
    hasGroove: false,
    droneFreq: 0,
  },
  {
    file: "golden-hour-strings.wav",
    bpm: 76,
    scaleFreqs: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33],
    chords: [[146.83, 220.0, 293.66], [123.47, 185.0, 246.94], [196.0, 246.94, 293.66]],
    hasGroove: false,
    droneFreq: 0,
  },
  {
    file: "midnight-velvet-lofi.wav",
    bpm: 82,
    scaleFreqs: [220.0, 261.63, 329.63, 392.0, 440.0, 493.88],
    chords: [[110.0, 164.81, 196.0], [146.83, 174.61, 220.0]],
    hasGroove: true,
    droneFreq: 0,
  },
  {
    file: "confetti-pop-synth.wav",
    bpm: 118,
    scaleFreqs: [329.63, 392.0, 440.0, 523.25, 587.33, 659.25],
    chords: [[130.81, 164.81, 196.0], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66]],
    hasGroove: true,
    droneFreq: 0,
  },
  {
    file: "royal-flute-ballad.wav",
    bpm: 70,
    scaleFreqs: [293.66, 329.63, 392.0, 440.0, 493.88, 587.33],
    chords: [[146.83, 220.0, 293.66], [164.81, 246.94, 329.63]],
    hasGroove: false,
    droneFreq: 146.83,
  },
];

for (const song of SONGS) {
  const samples = synthSong(song);
  writeWav(path.join(AUDIO_DIR, song.file), samples);
}

console.log(`Generated ${SONGS.length} melodic WAV tracks in ${AUDIO_DIR}`);
