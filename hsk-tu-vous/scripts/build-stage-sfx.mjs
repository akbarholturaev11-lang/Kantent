/**
 * Original foley for the staged studio stories, synthesized here from sine
 * partials and seeded noise: no third-party audio, download or AI API. Same
 * code gives byte-identical WAVs, and the test rebuilds them against the
 * manifest. Kept apart from public/sfx/live, whose exact file list is bound
 * to the cloud preview package.
 *
 *   node scripts/build-stage-sfx.mjs        # (re)write public/sfx/stage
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
const low = (k) => {
  let y = 0;
  return (x) => (y += k * (x - y));
};
const env = (t, start, attack, decay) =>
  t < start
    ? 0
    : Math.min(1, (t - start) / attack) * Math.exp(-(t - start) / decay);

/** One soft shoe on a floor: heel body, then a lighter toe. */
function step(seed, pitch) {
  const noise = rng(seed),
    a = low(0.09);
  return (t) =>
    Math.sin(TAU * pitch * t * (1 - t)) * env(t, 0, 0.002, 0.026) +
    a(noise()) *
      (1.6 * env(t, 0, 0.002, 0.017) + 0.8 * env(t, 0.048, 0.004, 0.02));
}
/** Paper moved quickly between two fingers. */
function paper(seed, flicks) {
  const noise = rng(seed),
    a = low(0.55),
    b = low(0.12);
  return (t) => {
    const n = noise(),
      band = a(n) - b(n);
    return (
      band *
      flicks.reduce(
        (sum, at, i) => sum + env(t, at, 0.012, 0.035 - i * 0.003),
        0,
      )
    );
  };
}
/** A leather bag set down: a low thud and the metal handle settling. */
function bag() {
  const noise = rng(91),
    a = low(0.045);
  return (t) =>
    Math.sin(TAU * 78 * t * (1 - 0.8 * t)) * env(t, 0, 0.003, 0.06) +
    a(noise()) * 2.4 * env(t, 0, 0.003, 0.045) +
    0.09 * Math.sin(TAU * 1870 * t) * env(t, 0.055, 0.002, 0.03);
}
/** The carriage door sliding on its rail and reaching the stop. */
function door() {
  const noise = rng(17),
    a = low(0.13),
    b = low(0.018);
  return (t) => {
    const n = noise(),
      roll = (a(n) - b(n)) * Math.min(1, t / 0.08) * (t < 0.6 ? 1 : 0);
    return (
      roll * (0.8 + 0.2 * Math.sin(TAU * 23 * t)) +
      1.2 * Math.sin(TAU * 95 * t) * env(t, 0.6, 0.002, 0.045)
    );
  };
}
/** A seat cushion taking weight. */
function cushion() {
  const noise = rng(57),
    a = low(0.05);
  return (t) =>
    a(noise()) * 2 * Math.min(1, t / 0.03) * Math.exp(-t / 0.11) +
    0.35 * Math.sin(TAU * 120 * t * (1 - 0.5 * t)) * env(t, 0, 0.012, 0.07);
}
/** Two seconds of rolling carriage with a pair of rail joints. It loops. */
function rolling() {
  const noise = rng(203),
    a = low(0.012),
    b = low(0.06);
  const joints = [0.18, 0.3, 1.18, 1.3];
  return (t) => {
    const n = noise();
    return (
      a(n) * 3.1 +
      b(n) * 0.16 +
      0.13 * Math.sin(TAU * 52 * t) +
      joints.reduce(
        (sum, at) =>
          sum +
          0.42 * Math.sin(TAU * 108 * (t - at)) * env(t, at, 0.002, 0.034),
        0,
      )
    );
  };
}
/** Two seconds of a quiet room. It loops. */
function room() {
  const noise = rng(311),
    a = low(0.01),
    b = low(0.035);
  return (t) => {
    const n = noise();
    return a(n) * 2.4 + b(n) * 0.5 + 0.04 * Math.sin(TAU * 100 * t);
  };
}
/** A small car at town speed. It loops. */
function engine() {
  const noise = rng(419),
    a = low(0.02);
  return (t) =>
    a(noise()) * 2.6 +
    0.2 * Math.sin(TAU * 61 * t) * (1 + 0.25 * Math.sin(TAU * 7 * t)) +
    0.1 * Math.sin(TAU * 122 * t);
}
const VOICES = {
  "step-a": { seconds: 0.16, peak: 0.6, voice: () => step(5, 118) },
  "step-b": { seconds: 0.16, peak: 0.55, voice: () => step(23, 104) },
  "paper-draw": {
    seconds: 0.34,
    peak: 0.5,
    voice: () => paper(71, [0.01, 0.09, 0.19]),
  },
  "paper-wave": {
    seconds: 0.2,
    peak: 0.42,
    voice: () => paper(79, [0.01, 0.07]),
  },
  bag: { seconds: 0.3, peak: 0.7, voice: bag },
  door: { seconds: 0.8, peak: 0.55, voice: door },
  cushion: { seconds: 0.42, peak: 0.55, voice: cushion },
  engine: { seconds: 2, peak: 0.6, voice: engine, loop: true },
  room: { seconds: 2, peak: 0.6, voice: room, loop: true },
  rolling: { seconds: 2, peak: 0.6, voice: rolling, loop: true },
};

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2),
  );
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SAMPLE_RATE, 24);
  h.writeUInt32LE(SAMPLE_RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
export const STAGE_SFX_IDS = Object.keys(VOICES);
export function renderStageSfx(id) {
  const spec = VOICES[id];
  if (!spec) throw Error("Unknown stage effect " + id);
  const count = Math.round(spec.seconds * SAMPLE_RATE);
  const voice = spec.voice();
  // A loop borrows its own continuation for the crossfade, so it has no seam.
  const seam = spec.loop ? Math.round(0.12 * SAMPLE_RATE) : 0;
  const raw = Array.from({ length: count + seam }, (_, i) =>
    voice(i / SAMPLE_RATE),
  );
  for (let i = 0; i < seam; i++)
    raw[i] = raw[i] * (i / seam) + raw[count + i] * (1 - i / seam);
  raw.length = count;
  const max = raw.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const fade = spec.loop ? 0 : Math.round(0.006 * SAMPLE_RATE);
  return wav(
    raw.map(
      (v, i) =>
        (v / max) *
        spec.peak *
        (fade ? Math.min(1, (count - 1 - i) / fade) : 1),
    ),
  );
}
export async function buildStageSfx(dir) {
  await fs.mkdir(dir, { recursive: true });
  const manifest = {
    $comment:
      "Original effects from scripts/build-stage-sfx.mjs (no third-party audio). Rebuild: node scripts/build-stage-sfx.mjs",
    files: {},
  };
  for (const id of STAGE_SFX_IDS) {
    const bytes = renderStageSfx(id);
    await fs.writeFile(path.join(dir, id + ".wav"), bytes);
    manifest.files[id + ".wav"] = crypto
      .createHash("sha256")
      .update(bytes)
      .digest("hex");
  }
  await fs.writeFile(
    path.join(dir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  return manifest;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log(
    await buildStageSfx(
      fileURLToPath(new URL("../public/sfx/stage/", import.meta.url)),
    ),
  );
