import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { replyClip } from "./practice-reply.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { check, checkWords, sha } from "../base.mjs";
import { identities } from "./production-input.mjs";
import { loadLesson, joinPlans } from "./long-input.mjs";
import { store } from "./factory-store.mjs";

const io = store("hsk-ai");
const job = await loadLesson(io, process.argv[2]);
const { key } = identities(job);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lesson-"));
const ff = (...args) =>
  execFileSync("ffmpeg", ["-v", "error", "-xerror", "-nostdin", ...args], {
    cwd: dir,
    maxBuffer: 16 * 1024 ** 2,
  });
const audioDigest = (f) =>
  sha(ff("-i", f, "-map", "0:a", "-c", "copy", "-f", "adts", "-"));
try {
  const replies = new Map(),
    recordings = new Map();
  const plans = [],
    sources = [],
    list = [];
  const pcm = path.join(dir, "joined.pcm");
  for (const [i, c] of job.chapters.entries()) {
    const bytes = await io(identities(c).key + "/packet");
    check(bytes, "missing chapter packet");
    const id = sha(bytes),
      plan = JSON.parse(bytes).plan;
    const receipt = JSON.parse(await io(id + "/receipt"));
    const video = await io(id + "/master");
    check(
      receipt?.input === id &&
        receipt.frames === plan.frames &&
        receipt.parts === plan.track.length &&
        receipt.sha256 === sha(video),
      "chapter receipt",
    );
    const file = i + ".mp4";
    fs.writeFileSync(path.join(dir, file), video);
    check(audioDigest(file) === receipt.audio, "chapter audio");
    checkWords(
      c.narration,
      plan.track.flatMap((s) => s.words),
      (plan.frames * 1000) / 30,
    );
    plans.push(plan);
    sources.push(id);
    list.push(file);
    // AAC priming and end padding must not accumulate at joins.
    const samples = plan.frames * 1600;
    const audio = ff(
      "-i",
      file,
      "-map",
      "0:a",
      "-af",
      "aresample=48000,apad,atrim=end_sample=" + samples,
      "-ac",
      "1",
      "-f",
      "s16le",
      "-",
    );
    check(audio.length === samples * 2, "chapter sample count");
    fs.appendFileSync(pcm, audio);
    if (job.practice.some((q) => q.source === i)) recordings.set(i, audio);
    const question = job.practice.find((q) => q.after === i);
    if (question) {
      const clip = replyClip(
        question,
        plans[question.source],
        recordings.get(question.source),
      );
      const still = i + ".png",
        response = "reply" + i + ".mp4";
      ff(
        "-i",
        file,
        "-vf",
        "select=eq(n\\," + (plan.frames - 1) + ")",
        "-frames:v",
        "1",
        still,
      );
      const script = fileURLToPath(
        new URL("./practice-card.py", import.meta.url),
      );
      const payload = JSON.stringify({
        ...question,
        frames: clip.frames,
        reveal: clip.reveal,
      });
      execFileSync(
        process.platform === "linux" ? "/usr/bin/python3" : "python3",
        [script, still, response, payload],
        { cwd: dir },
      );
      list.push(response);
      replies.set(i, clip);
      fs.appendFileSync(pcm, clip.audio);
    }
  }
  const plan = joinPlans(job, plans, replies);
  console.log("Measured frames", plan.frames);
  check(
    plan.frames >= 5400 && plan.frames <= 7200,
    "lesson outside 180–240 seconds",
  );
  checkWords(
    job.narration,
    plan.track.flatMap((s) => s.words),
    (plan.frames * 1000) / 30,
  );
  // The private object store accepts up to 80 MiB. Encode once from
  // the verified masters, with headroom for AAC and the MP4 index at 240 s.
  const inputs = list.flatMap((f) => ["-threads", "1", "-i", f]);
  const concat =
    list.map((_, i) => "[" + i + ":v]").join("") +
    "concat=n=" +
    list.length +
    ":v=1:a=0,setpts=N/(30*TB)[out]";
  ff(
    ...inputs,
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "1",
    "-i",
    pcm,
    "-filter_complex",
    concat,
    "-map",
    "[out]",
    "-map",
    list.length + ":a",
    "-c:v",
    "libx264",
    "-r",
    "30",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-maxrate",
    "2300k",
    "-bufsize",
    "4600k",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    "final.mp4",
  );
  const {
    streams: [v, a],
  } = JSON.parse(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-show_streams", "-of", "json", "final.mp4"],
      { cwd: dir },
    ),
  );
  check(
    v.codec_name === "h264" &&
      v.width === 1080 &&
      v.height === 1920 &&
      +v.nb_frames === plan.frames &&
      a.codec_name === "aac" &&
      [v, a].every((s) => Math.abs(+s.duration - plan.frames / 30) < 0.06),
    "master timing",
  );
  ff("-i", "final.mp4", "-f", "null", "-");
  const packet = Buffer.from(JSON.stringify({ plan, sources })),
    digest = sha(packet),
    video = fs.readFileSync(path.join(dir, "final.mp4"));
  const receipt = {
    input: digest,
    sha256: sha(video),
    sha: process.env.GITHUB_SHA,
    audio: audioDigest("final.mp4"),
    frames: plan.frames,
    parts: plan.track.length,
    run: process.env.GITHUB_RUN_ID,
    elapsed: Math.ceil(process.uptime()),
  };
  check(video.length <= 80 * 1024 ** 2, "master too large");
  if (!(await io(digest + "/receipt"))) {
    await io(digest + "/packet", packet);
    await io(digest + "/master", video);
    await io(digest + "/receipt", Buffer.from(JSON.stringify(receipt)));
  }
  const saved = JSON.parse(await io(digest + "/receipt"));
  check(
    saved?.input === digest &&
      saved.sha256 === sha(await io(digest + "/master")),
    "readback failed",
  );
  await io(key + "/packet", packet);
  console.log(
    "Verified private lesson",
    plan.frames,
    plan.track.length,
    saved.sha256,
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
