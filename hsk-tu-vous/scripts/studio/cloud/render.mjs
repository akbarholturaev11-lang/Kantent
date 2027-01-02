// Reviewed input only. The public log contains no story, speech, or signed links.
import { gunzipSync } from "node:zlib";
import { bundle } from "@remotion/bundler";
import {
  openBrowser,
  selectComposition,
  renderMedia,
} from "@remotion/renderer";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const hash = (data) => createHash("sha256").update(data).digest("hex");
const dir = mkdtempSync(path.join(tmpdir(), "studio-"));
const ff = (...args) =>
  execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-xerror", "-nostdin", ...args],
    { cwd: dir, stdio: "pipe", maxBuffer: 32 * 1024 * 1024 },
  );
const check = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const slot = process.env.SLOT;
const base =
  "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/" + slot + "/";
let step = "identity",
  browser;
let token,
  refresh = 0;
const factory = process.env.STUDIO_FACTORY_PACKET;
const storage = factory
  ? (await import("./factory-store.mjs")).store(process.env.STUDIO_FACTORY_LANE)
  : null;
async function access(name, bytes) {
  if (storage)
    return storage(name === "input" ? factory + "/packet" : name, bytes);
  if (Date.now() >= refresh) {
    const oidc = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    oidc.searchParams.set("audience", "kantent-private-review");
    const auth = await fetch(oidc, {
      headers: {
        authorization: "Bearer " + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    check(auth.ok, "identity");
    token = (await auth.json()).value;
    refresh = Date.now() + 150000;
  }
  const r = await fetch(base + name, {
    method: bytes ? "PUT" : "GET",
    headers: {
      authorization: "Bearer " + token,
      ...(bytes ? { "x-sha256": hash(bytes) } : {}),
    },
    body: bytes,
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  });
  if (r.status === 404 && !bytes) return null;
  check(r.ok, "transport " + r.status);
  const body = Buffer.from(await r.arrayBuffer());
  if (!bytes) check(hash(body) === r.headers.get("x-sha256"), "digest");
  return body;
}
async function render() {
  check(/^[0-9]$/.test(slot), "slot");
  step = "input";
  const packet = await access("input");
  if (!packet) {
    console.log("No work for this slot");
    return;
  }
  if (factory) check(hash(packet) === factory, "factory packet");
  const prefix = hash(packet) + "/";
  if (await access(prefix + "receipt")) {
    console.log("Already verified");
    return;
  }
  const { plan, mix, asset } = JSON.parse(packet);
  if (plan.rendererRevision) {
    const { rendererRevision } = await import("../renderer-revision.mjs");
    check(
      plan.rendererRevision === rendererRevision(),
      "renderer source changed",
    );
  }
  check(
    plan.fps === 30 &&
      plan.frames > 0 &&
      plan.frames <= 10800 &&
      plan.track.at(-1).to === plan.frames,
    "duration",
  );
  const media = path.join(dir, "public");
  const logo = "branding/hsk-ai-logo-1024.png";
  mkdirSync(path.join(media, "branding"), { recursive: true });
  writeFileSync(
    path.join(media, logo),
    readFileSync(path.resolve("public", logo)),
  );
  if (slot === "9") {
    check(plan.ownerFrames === true && !plan.image, "owner");
    const vectors = JSON.parse(
      gunzipSync(Buffer.from(asset, "base64"), {
        maxOutputLength: 64 * 1024 * 1024,
      }),
    );
    check(
      Array.isArray(vectors) && vectors.length === plan.frames,
      "owner frames",
    );
    mkdirSync(path.join(media, "owner"));
    for (const [i, vector] of vectors.entries()) {
      check(
        typeof vector === "string" &&
          vector.startsWith("<svg ") &&
          !/<(?:script|foreignObject|image|iframe|animate)|(?:href|src)\s*=\s*["'](?!#)|<!DOCTYPE|@import|url\((?!#)/i.test(
            vector,
          ),
        "owner vector",
      );
      writeFileSync(path.join(media, "owner", i + ".svg"), vector);
    }
  } else check(!plan.ownerFrames, "unexpected owner");
  if (plan.image) {
    check(!!asset, "product");
    plan.image = "item.webp";
    writeFileSync(path.join(media, plan.image), Buffer.from(asset, "base64"));
  }
  writeFileSync(path.join(dir, "voice.m4a"), Buffer.from(mix, "base64"));
  step = "bundle";
  const serveUrl = await bundle({
    entryPoint: path.resolve("src/studio/entry.tsx"),
    publicDir: media,
  });
  browser = await openBrowser("chrome");
  const shared = {
    serveUrl,
    puppeteerInstance: browser,
    inputProps: plan,
    logLevel: "error",
  };
  const composition = await selectComposition({ ...shared, id: "StoryReview" });
  const list = [];
  let reused = 0;
  for (const [i, shot] of plan.track.entries()) {
    step = "part " + i;
    const filename = "v" + i + ".mp4",
      file = path.join(dir, filename);
    const key = prefix + "part-" + i;
    const cached = await access(key);
    if (cached) {
      writeFileSync(file, cached);
      reused++;
    } else {
      await renderMedia({
        ...shared,
        composition,
        codec: "h264",
        muted: true,
        crf: 16,
        x264Preset: "veryfast",
        pixelFormat: "yuv420p",
        imageFormat: "png",
        colorSpace: "bt709",
        concurrency: 3,
        frameRange: [shot.from, shot.to - 1],
        outputLocation: file,
      });
      await access(key, readFileSync(file));
    }
    list.push("file " + filename);
    if (process.argv.includes("--one")) {
      console.log("First checkpoint durable");
      return;
    }
  }
  step = "mux";
  writeFileSync(path.join(dir, "list"), list.join("\n") + "\n");
  ff(
    "-f",
    "concat",
    "-safe",
    "1",
    "-i",
    "list",
    "-i",
    "voice.m4a",
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    "video.mp4",
  );
  step = "verify";
  const streams = JSON.parse(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-show_streams", "-of", "json", "video.mp4"],
      { cwd: dir },
    ),
  ).streams;
  const [v, a] = streams;
  check(
    streams.length === 2 &&
      v.codec_name === "h264" &&
      v.width === 1080 &&
      v.height === 1920 &&
      Number(v.nb_frames) === plan.frames &&
      a.codec_name === "aac" &&
      Math.abs(v.duration - a.duration) < 0.12,
    "format",
  );
  ff("-i", "video.mp4", "-f", "null", "-");
  const sound = (file) =>
    hash(ff("-i", file, "-map", "0:a", "-c", "copy", "-f", "adts", "-"));
  check(sound("video.mp4") === sound("voice.m4a"), "mix");
  step = "store";
  const data = readFileSync(path.join(dir, "video.mp4"));
  await access(prefix + "master", data);
  await access(
    prefix + "receipt",
    Buffer.from(
      JSON.stringify({
        sha256: hash(data),
        input: hash(packet),
        frames: plan.frames,
        parts: list.length,
        reused,
        audio: sound("video.mp4"),
        run: process.env.GITHUB_RUN_ID,
        elapsed: Math.ceil(process.uptime()),
        sha: process.env.GITHUB_SHA,
      }),
    ),
  );
  console.log(
    "Remote decode and unchanged audio verified. Reused parts",
    reused,
  );
}
try {
  await render();
} catch (error) {
  console.error(
    "Job failed at",
    step,
    /^transport \d+$/.test(error.message) ? error.message : error.name,
  );
  process.exitCode = 1;
} finally {
  await browser?.close({ silent: true });
  rmSync(dir, { recursive: true, force: true });
}
