// Joins verified parts of one story into a single private review film. The
// parts keep their own voice and shots; nothing is synthesized or retimed.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { atomicJson } from "../publication-control.mjs";
import { checkMix } from "../mix-check.mjs";
import { verifyPlatformVideo } from "../render-platform-videos.mjs";
import { check, fileHash, hash, publicFile, read, root } from "./source.mjs";
import { intact, verify } from "./renderer.mjs";
import { correlation, pcm } from "./qa.mjs";

const ff = (...args) =>
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { timeout: 180000 });
const clock = (ms) => {
  const t = Math.round(ms),
    pad = (n, size = 2) => String(n).padStart(size, "0");
  return `${pad(Math.floor(t / 3600000))}:${pad(Math.floor(t / 60000) % 60)}:${pad(Math.floor(t / 1000) % 60)},${pad(t % 1000, 3)}`;
};
export function joinSrt(parts) {
  let n = 0;
  return (
    parts
      .flatMap(({ text, offsetMs }) =>
        text
          .trim()
          .split(/\r?\n\r?\n/)
          .map((block) => {
            const [, time, ...copy] = block.split(/\r?\n/);
            const [a, b] = time.split(" --> ").map((t) => {
              const [h, m, s, z] = t.split(/[:,]/).map(Number);
              return clock((h * 3600 + m * 60 + s) * 1000 + z + offsetMs);
            });
            return [++n, a + " --> " + b, ...copy].join("\n");
          }),
      )
      .join("\n\n") + "\n"
  );
}
/** One place, one language and one direction, told by parts in this order. */
export function checkContinuity(plans) {
  check(plans.length > 1, "a film needs at least two parts");
  const [first] = plans;
  for (const plan of plans)
    check(
      plan.set === first.set &&
        plan.language === first.language &&
        plan.direction === first.direction &&
        plan.fps === first.fps &&
        hash(plan.props) === hash(first.props) &&
        plan.cast.every((id) => first.cast.includes(id)),
      "parts do not belong to one story: " + plan.id,
    );
}
export async function film(name, parts) {
  checkContinuity(parts.map((p) => p.plan));
  const { fps } = parts[0].plan;
  const { title } = read("content/studio/films.json")[name];
  const sources = parts.map(({ name: part, plan, take }) => {
    const job = read("review/studio/" + part + "/job.json");
    const dir = path.join(
      root,
      "review/studio",
      part,
      job.revision.slice(0, 16),
    );
    const receipt = JSON.parse(
      fs.readFileSync(path.join(dir, "verification.json")),
    );
    check(
      receipt.files["video.mp4"] === job.sha256 &&
        intact(job.master, job.revision) &&
        hash(JSON.parse(fs.readFileSync(path.join(dir, "direction.json")))) ===
          hash(plan),
      "render and verify the part again: " + part,
    );
    const stage = path.join(dir, "stage.wav");
    return {
      part,
      plan,
      dir,
      master: job.master,
      sha256: job.sha256,
      audio: fs.existsSync(stage) ? stage : publicFile(take.audioSrc),
    };
  });
  const frames = sources.reduce((n, s) => n + s.plan.frames, 0);
  const revision = hash([title, fps, sources.map((s) => s.sha256)]);
  const out = path.join(
    root,
    "review/studio/films",
    name,
    revision.slice(0, 16),
  );
  fs.mkdirSync(out, { recursive: true });
  const list = out + "/concat.txt",
    sound = out + "/stage.wav",
    tmp = out + "/video.tmp.mp4",
    master = out + "/video.mp4";
  fs.writeFileSync(
    list,
    sources.map((s) => `file '${s.master}'`).join("\n") + "\n",
  );
  const lay = (key, file) =>
    ff(
      ...sources.flatMap((s) => ["-i", s[key]]),
      "-filter_complex",
      sources
        .map(
          (s, i) =>
            `[${i}:a]aresample=48000,aformat=channel_layouts=mono,apad,atrim=0:${(s.plan.frames / fps).toFixed(4)}[a${i}]`,
        )
        .join(";") +
        ";" +
        sources.map((_, i) => `[a${i}]`).join("") +
        `concat=n=${sources.length}:v=0:a=1[a]`,
      "-map",
      "[a]",
      "-c:a",
      "pcm_s24le",
      file,
    );
  lay("audio", sound);
  const ceiling = read("content/visual-system.json").proMotion.sound
    .maxTruePeakDbtp;
  const gain = Math.min(
    0,
    ceiling - checkMix(sound, ceiling).truePeakDbtp - 0.9,
  );
  ff(
    ...["-f", "concat", "-safe", "0", "-i", list, "-i", sound],
    ...["-map", "0:v", "-map", "1:a", "-c:v", "copy"],
    ...["-af", "volume=" + gain + "dB", "-c:a", "aac", "-b:a", "192k"],
    ...["-movflags", "+faststart", tmp],
  );
  const video = verify(tmp, frames, fps, true);
  await verifyPlatformVideo(tmp, frames);
  const mix = checkMix(tmp, ceiling);
  check(mix.ok, "film mix exceeds approved ceiling");
  // Each part already proved its own voice, so the join must equal their sum.
  const similarity = correlation(pcm(sound), pcm(tmp));
  check(similarity > 0.99, "narration changed while joining");
  fs.renameSync(tmp, master);
  let offset = 0;
  const srt = joinSrt(
    sources.map((s) => {
      const row = {
        text: fs.readFileSync(s.dir + "/captions.srt", "utf8"),
        offsetMs: offset,
      };
      offset += (s.plan.frames * 1000) / fps;
      return row;
    }),
  );
  fs.writeFileSync(out + "/captions.srt", srt);
  const receipt = {
    name,
    title,
    revision,
    parts: sources.map(({ part, sha256 }) => ({ part, sha256 })),
    video,
    mix: {
      integratedLufs: mix.integratedLufs,
      truePeakDbtp: mix.truePeakDbtp,
      gainDb: gain,
    },
    similarity,
    sha256: fileHash(master),
    providerCostUsd: 0,
    approval: null,
    published: false,
    dispatchAuthorized: false,
  };
  atomicJson(out + "/film.json", receipt);
  return { out, ...receipt };
}
