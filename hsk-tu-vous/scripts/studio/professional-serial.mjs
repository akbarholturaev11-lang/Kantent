// Private editorial review through the same StoryReview entry and professional
// lane as Studio. Only protected stills and the brand mark enter the bundle.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setupStoryReview, closeStoryReview, verify } from "./renderer.mjs";
import { renderMedia, renderStill } from "@remotion/renderer";
import { root, check, sha, read } from "./base.mjs";
import { privateStill } from "./face-privacy.mjs";

const dir = fs.realpathSync(process.argv[2]);
check(
  dir.startsWith(fs.realpathSync(path.join(root, "review")) + path.sep),
  "use a private review directory",
);
const load = (name) => fs.readFileSync(path.join(dir, name));
const editBytes = load("edit.json");
const edit = JSON.parse(editBytes);
const pcm = load("mix.pcm");
check(
  edit.publication === false &&
    edit.direction === "professional" &&
    edit.fps === 30 &&
    edit.frames > 0 &&
    Number.isInteger(edit.frames) &&
    edit.frames * 3200 === pcm.length &&
    pcm.some((byte) => byte !== 0) &&
    sha(pcm) === edit.audio,
  "invalid private mix",
);
const media = fs.mkdtempSync(path.join(os.tmpdir(), "studio-editorial-"));
const settings = {};
const out = path.join(dir, "professional.mp4");
const ff = (...args) =>
  execFileSync(
    "ffmpeg",
    ["-nostdin", "-y", "-v", "error", "-xerror", ...args],
    { cwd: dir },
  );
try {
  const logo = read("content/visual-system.json").expertPresentation.brandAsset;
  fs.mkdirSync(path.join(media, "protected"));
  fs.mkdirSync(path.join(media, "branding"));
  fs.copyFileSync(path.join(root, "public", logo), path.join(media, logo));
  const assets = new Map();
  const shots = edit.shots.map(({ id, startFrame, asset, headline }, i) => {
    check(
      Number.isInteger(startFrame) &&
        startFrame < edit.frames &&
        (i ? startFrame > edit.shots[i - 1].startFrame : startFrame === 0),
      "non-contiguous shot plan",
    );
    if (!assets.has(asset)) {
      const spec = edit.assets[asset];
      check(
        spec && /^[a-zA-Z0-9-]+\.png$/.test(spec.file),
        "missing audited asset",
      );
      const data = privateStill(load(spec.file), spec);
      const rel = "protected/" + sha(data) + ".png";
      fs.writeFileSync(path.join(media, rel), data);
      assets.set(asset, rel);
    }
    return { id, startFrame, assetPath: assets.get(asset), headline };
  });
  const track = shots.map(({ id, startFrame: from }, i) => ({
    id,
    from,
    to: shots[i + 1]?.startFrame ?? edit.frames,
  }));
  check(
    track.length >= 2 &&
      new Set(track.map((s) => s.id)).size === track.length &&
      edit.captions.length &&
      edit.captions.every(
        (s, i) =>
          s.text?.trim() &&
          Number.isInteger(s.from) &&
          Number.isInteger(s.to) &&
          s.from >= (edit.captions[i - 1]?.to ?? 0) &&
          s.from < s.to &&
          s.to <= edit.frames,
      ),
    "invalid caption coverage",
  );
  const plan = {
    track,
    cast: [],
    set: "editorial",
    image: null,
    direction: "professional",
    frames: edit.frames,
    serial: {
      shots,
      captions: edit.captions,
      title: edit.title,
      episode: edit.episode,
      genre: edit.genre,
      note: edit.note,
    },
  };
  await setupStoryReview(settings, plan, media);
  const opts = { ...settings, inputProps: plan, logLevel: "error" };
  const cover = Math.floor(track[1].from + (track[1].to - track[1].from) / 2);
  await renderStill({
    ...opts,
    frame: cover,
    output: path.join(media, "cover.png"),
  });
  const temp = path.join(media, "silent.mp4");
  await renderMedia({
    ...opts,
    codec: "h264",
    muted: true,
    crf: 16,
    x264Preset: "veryfast",
    pixelFormat: "yuv420p",
    imageFormat: "jpeg",
    jpegQuality: 95,
    colorSpace: "bt709",
    concurrency: 4,
    outputLocation: temp,
  });
  const final = path.join(media, "final.mp4");
  fs.writeFileSync(path.join(media, "mix.pcm"), pcm);
  ff(
    "-i",
    temp,
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "1",
    "-i",
    path.join(media, "mix.pcm"),
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-c:v",
    "copy",
    "-af",
    "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ar",
    "48000",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    final,
  );
  const result = verify(final, edit.frames, edit.fps, true);
  check(
    [result.videoSeconds, result.audioSeconds].every(
      (s) => Math.abs(s - edit.frames / edit.fps) < 0.06,
    ),
    "editorial master timing",
  );
  ff("-i", final, "-f", "null", "-");
  fs.copyFileSync(final, out);
  fs.copyFileSync(path.join(media, "cover.png"), path.join(dir, "cover.png"));
  const receipt = {
    composition: settings.composition.id,
    direction: plan.direction,
    publication: false,
    frames: edit.frames,
    shots: shots.length,
    assets: assets.size,
    edit: sha(editBytes),
    privacy: read("content/visual-system.json").humanFacePrivacy.version,
    master: sha(load("professional.mp4")),
    cover: sha(load("cover.png")),
    elapsed: Math.ceil(process.uptime()),
  };
  fs.writeFileSync(
    path.join(dir, "receipt.json"),
    JSON.stringify(receipt, null, 2),
  );
  console.log(receipt);
} finally {
  try {
    await closeStoryReview(settings);
  } finally {
    fs.rmSync(media, { recursive: true, force: true });
  }
}
