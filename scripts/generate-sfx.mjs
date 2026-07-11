// Generates QuestForge's battle SFX as small mono WAV files — synthesized
// chiptune-style blips (fully original, no third-party audio). Run with:
//   node scripts/generate-sfx.mjs
// Output: public/sfx/*.wav (~10-40KB each)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SAMPLE_RATE = 22050;

/** samples: Float32-ish array in [-1, 1] → 16-bit PCM WAV buffer. */
function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const seconds = (s) => Math.floor(s * SAMPLE_RATE);

/** Simple deterministic noise (no Math.random — reproducible builds). */
function noise(i) {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function envelope(i, total, attack = 0.01) {
  const t = i / SAMPLE_RATE;
  const attackGain = Math.min(1, t / attack);
  const release = 1 - i / total;
  return attackGain * release * release;
}

function square(phase) {
  return Math.sin(phase) >= 0 ? 1 : -1;
}

// charge: rising arpeggio (C5 E5 G5 C6), sparkly
function charge() {
  const total = seconds(0.55);
  const out = new Array(total).fill(0);
  const notes = [523, 659, 784, 1046];
  const step = total / notes.length;
  let phase = 0;
  for (let i = 0; i < total; i += 1) {
    const note = notes[Math.min(notes.length - 1, Math.floor(i / step))];
    phase += (2 * Math.PI * note) / SAMPLE_RATE;
    out[i] = square(phase) * 0.22 * envelope(i % step, step, 0.005);
  }
  return out;
}

// attack: fast swoosh (filtered noise sweeping down)
function attack() {
  const total = seconds(0.28);
  const out = new Array(total).fill(0);
  let last = 0;
  for (let i = 0; i < total; i += 1) {
    const cutoff = 0.9 - (i / total) * 0.7; // brighter → duller
    last = last * (1 - cutoff) + noise(i) * cutoff;
    out[i] = last * 0.5 * envelope(i, total, 0.005);
  }
  return out;
}

// impact: low thud + click
function impact() {
  const total = seconds(0.3);
  const out = new Array(total).fill(0);
  let phase = 0;
  for (let i = 0; i < total; i += 1) {
    const freq = 160 * Math.pow(0.3, i / total); // pitch drop
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const thump = Math.sin(phase) * 0.8;
    const click = i < seconds(0.02) ? noise(i) * 0.5 : 0;
    out[i] = (thump + click) * envelope(i, total, 0.002);
  }
  return out;
}

// crit: bright zap — impact + high sparkle
function crit() {
  const total = seconds(0.45);
  const out = impact();
  out.length = total;
  let phase = 0;
  for (let i = 0; i < total; i += 1) {
    const freq = 1568 + Math.sin(i / 90) * 300;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    out[i] = (out[i] ?? 0) * 0.7 + square(phase) * 0.18 * envelope(i, total, 0.01);
  }
  return out;
}

// counter: low descending buzz (enemy pushes back — never harsh)
function counter() {
  const total = seconds(0.35);
  const out = new Array(total).fill(0);
  let phase = 0;
  for (let i = 0; i < total; i += 1) {
    const freq = 220 - (i / total) * 90;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    out[i] = square(phase) * 0.16 * envelope(i, total, 0.02);
  }
  return out;
}

// victory: little fanfare (C5 G5 C6 held)
function victory() {
  const total = seconds(0.9);
  const out = new Array(total).fill(0);
  const notes = [
    { f: 523, start: 0, len: 0.18 },
    { f: 784, start: 0.18, len: 0.18 },
    { f: 1046, start: 0.36, len: 0.5 },
  ];
  for (const { f, start, len } of notes) {
    const from = seconds(start);
    const count = seconds(len);
    let phase = 0;
    for (let i = 0; i < count && from + i < total; i += 1) {
      phase += (2 * Math.PI * f) / SAMPLE_RATE;
      out[from + i] +=
        (square(phase) * 0.5 + Math.sin(phase) * 0.5) *
        0.24 *
        envelope(i, count, 0.01);
    }
  }
  return out;
}

const SOUNDS = { charge, attack, impact, crit, counter, victory };

const outDir = join(process.cwd(), "public", "sfx");
mkdirSync(outDir, { recursive: true });
for (const [name, make] of Object.entries(SOUNDS)) {
  const buffer = wav(make());
  writeFileSync(join(outDir, `${name}.wav`), buffer);
  console.log(`${name}.wav ${(buffer.length / 1024).toFixed(1)}KB`);
}
