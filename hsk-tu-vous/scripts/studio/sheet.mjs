// One picture of a whole story: every Nth frame side by side, made in seconds.
// It is for looking at the acting. It proves nothing and is never published.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { bundle } from "@remotion/bundler";
import { renderFrames, selectComposition } from "@remotion/renderer";
import { root } from "./base.mjs";

export async function sheet(name, plan, { every = 12, columns = 10 } = {}) {
  const out = path.join(root, "review/studio/sheets"),
    frames = path.join(out, name);
  fs.rmSync(frames, { recursive: true, force: true });
  fs.mkdirSync(frames, { recursive: true });
  const serveUrl = await bundle({
    entryPoint: path.join(root, "src/studio/entry.tsx"),
  });
  try {
    const composition = await selectComposition({
      id: "StoryReview",
      serveUrl,
      inputProps: plan,
    });
    await renderFrames({
      composition,
      serveUrl,
      inputProps: plan,
      everyNthFrame: every,
      outputDir: frames,
      imageFormat: "jpeg",
      scale: 0.3,
      concurrency: 3,
      muted: true,
      onStart: () => {},
      onFrameUpdate: () => {},
    });
  } finally {
    fs.rmSync(serveUrl, { recursive: true, force: true });
  }
  const files = fs.readdirSync(frames).sort();
  files.forEach((f, i) =>
    fs.renameSync(
      path.join(frames, f),
      path.join(frames, String(i).padStart(4, "0") + ".jpg"),
    ),
  );
  const file = path.join(out, name + ".jpg");
  execFileSync("ffmpeg", [
    ...["-v", "error", "-y", "-framerate", "1"],
    ...["-i", path.join(frames, "%04d.jpg")],
    "-vf",
    `scale=190:-1,tile=${columns}x${Math.ceil(files.length / columns)}:padding=3`,
    ...["-frames:v", "1", "-q:v", "3", file],
  ]);
  fs.rmSync(frames, { recursive: true, force: true });
  return file;
}
