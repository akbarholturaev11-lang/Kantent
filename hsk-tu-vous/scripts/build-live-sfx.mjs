/**
 * Original live-event effects (cursor click, phone ring), synthesized here
 * from sine partials and seeded noise: no third-party audio, download or AI
 * API. Same code → byte-identical WAVs; public/sfx/live/manifest.json keeps
 * each file's SHA-256 and the test rebuilds them to prove it.
 *
 *   node scripts/build-live-sfx.mjs            # (re)write public/sfx/live
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const SAMPLE_RATE = 48000;
const TAU = Math.PI * 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/** A short UI tap: a bright 2.4 kHz tick over a damped low body. */
function click() {
  const noise = rng(41);
  let lp = 0;
  return (t) => {
    lp += 0.35 * (noise() - lp);
    const tick = Math.sin(TAU * 2400 * t) * Math.exp(-t / 0.006);
    const body = Math.sin(TAU * 180 * t) * Math.exp(-t / 0.018) * 0.7;
    return (tick * 0.55 + body + lp * Math.exp(-t / 0.004) * 0.6);
  };
}

/** Two short bursts of a classic two-tone ring, tremolo at 20 Hz. */
function ring() {
  return (t) => {
    const burst = (start, length) => {
      const x = t - start;
      if (x < 0 || x > length) return 0;
      const edge = Math.min(1, x / 0.015, (length - x) / 0.04);
      return edge;
    };
    const env = burst(0, 0.62) + burst(0.82, 0.62);
    const tremolo = 0.55 + 0.45 * Math.sin(TAU * 20 * t);
    const tone = Math.sin(TAU * 440 * t) + Math.sin(TAU * 480 * t) + 0.25 * Math.sin(TAU * 960 * t);
    return env * tremolo * tone * 0.42;
  };
}

const VOICES = {
  click: { seconds: 0.12, peak: 0.55, voice: click() },
  ring: { seconds: 1.5, peak: 0.5, voice: ring() },
};

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((value, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24); header.writeUInt32LE(SAMPLE_RATE * 2, 28); header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export function renderLiveSfx(id) {
  const spec = VOICES[id];
  if (!spec) throw Error(`Unknown live effect ${id}`);
  const count = Math.round(spec.seconds * SAMPLE_RATE);
  const raw = Array.from({ length: count }, (_, i) => spec.voice(i / SAMPLE_RATE));
  const max = Math.max(...raw.map(Math.abs)) || 1;
  const fade = Math.round(0.004 * SAMPLE_RATE);
  return wav(raw.map((v, i) => (v / max) * spec.peak * Math.min(1, (count - 1 - i) / fade)));
}

export const LIVE_SFX_IDS = Object.keys(VOICES);

export async function buildLiveSfx(dir) {
  await fs.mkdir(dir, { recursive: true });
  const manifest = { $comment: "Original effects from scripts/build-live-sfx.mjs (no third-party audio). Rebuild: node scripts/build-live-sfx.mjs", files: {} };
  for (const id of LIVE_SFX_IDS) {
    const bytes = renderLiveSfx(id);
    await fs.writeFile(path.join(dir, `${id}.wav`), bytes);
    manifest.files[`${id}.wav`] = crypto.createHash("sha256").update(bytes).digest("hex");
  }
  await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "sfx", "live");
  buildLiveSfx(dir).then((m) => console.log(JSON.stringify(m, null, 2)));
}
