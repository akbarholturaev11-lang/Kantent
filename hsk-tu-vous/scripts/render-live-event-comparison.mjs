#!/usr/bin/env node
/**
 * Live-event motion comparison: render one episode in live-event motion
 * (owner-approved 2026-12-07) from the SAME saved, already-verified props that
 * the old look was rendered from, and stack old | new. It uses the production
 * loader, checks and compiler (scripts/live-event-render.mjs).
 *
 *   node scripts/render-live-event-comparison.mjs <saved-dir> [--stills 30,120,...] [--out review/.live-event-motion]
 *
 * <saved-dir> is a review/.professional-motion-v2/<name> folder holding
 * v1-props.json (episode + imported cue timeline) and v1.mp4 (old look).
 * The voice is never regenerated: its SHA-256 must equal the episode's and the
 * cue timeline's recorded hash. Output stays in the ignored review folder; it
 * is a private comparison, not a production package or a publication.
 */
import fs from "node:fs/promises";
import {existsSync} from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {liveEventRenderProps, liveEventTrackPath, LIVE_POLICY} from "./live-event-render.mjs";
import {checkMix} from "./mix-check.mjs";
import {verifyPlatformVideo} from "./render-platform-videos.mjs";
import {PROJECT_ROOT, FPS} from "./lib.mjs";

function sh(binary, args, opts = {}) {
  const result = spawnSync(binary, args, {cwd: PROJECT_ROOT, encoding: opts.encoding ?? "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"]});
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${binary} failed (${result.status}): ${String(result.stderr || result.stdout).slice(-4000)}`);
  return result.stdout;
}
const execute = (args) => args[0] === "ffmpeg" || args[0] === "ffprobe" ? sh(args[0], args.slice(1))
  : sh(path.join(PROJECT_ROOT, "node_modules", ".bin", "remotion"), args);
const sha256 = async (file) => crypto.createHash("sha256").update(await fs.readFile(file)).digest("hex");

function labelPng(file, text, color) {
  // Review-only header label; PIL keeps ffmpeg free of a drawtext dependency.
  const py = `from PIL import Image, ImageDraw, ImageFont
import sys
im = Image.new("RGB", (540, 96), "${color}")
d = ImageDraw.Draw(im)
f = None
for p in ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]:
    try:
        f = ImageFont.truetype(p, 40); break
    except Exception: pass
f = f or ImageFont.load_default()
t = sys.argv[2]
w = d.textlength(t, font=f)
d.text(((540 - w) / 2, 24), t, fill="white", font=f)
im.save(sys.argv[1])`;
  const result = spawnSync("python3", ["-c", py, file, text], {encoding: "utf8"});
  return result.status === 0 && existsSync(file);
}

async function main() {
  const args = process.argv.slice(2);
  const savedDir = path.resolve(PROJECT_ROOT, args.find((a) => !a.startsWith("--")) ?? "");
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const props = JSON.parse(await fs.readFile(path.join(savedDir, "v1-props.json"), "utf8"));
  const {episode, cueTimeline} = props;
  if (props.motionVersion !== 1) throw Error("Saved props must be the old (motionVersion 1) render input");
  const audio = path.join(PROJECT_ROOT, "public", episode.audioSrc);
  const audioHash = await sha256(audio);
  if (audioHash !== episode.audioSha256 || audioHash !== cueTimeline.audioSha256)
    throw Error(`Voice file hash ${audioHash} does not match the episode/cue timeline; refusing to compare a different voice`);
  const policy = LIVE_POLICY;
  const trackFile = liveEventTrackPath(episode);
  const frames = Math.max(episode.scenes.reduce((n, s) => n + s.durationFrames, 0), Math.ceil(episode.audioDurationMs * FPS / 1000));
  // Same loader, checks and compiler as production; force: the saved episodes predate the switch date.
  const live = await liveEventRenderProps({episode, cueTimeline, frames, force: true});
  const {liveEvents} = live;
  const out = path.resolve(PROJECT_ROOT, opt("--out") ?? "review/.live-event-motion", path.basename(savedDir));
  await fs.mkdir(out, {recursive: true});
  const v3Props = path.join(out, "v3-props.json");
  await fs.writeFile(v3Props, JSON.stringify({...props, ...live}));
  console.log(`${episode.id}: ${liveEvents.coverage.events} events, ${liveEvents.coverage.steps} steps, longest unchanged picture ${liveEvents.coverage.maxHoldMs} ms`);

  const stills = opt("--stills");
  if (stills) {
    const {bundle} = await import("@remotion/bundler");
    const {renderStill, selectComposition} = await import("@remotion/renderer");
    const inputProps = JSON.parse(await fs.readFile(v3Props, "utf8"));
    const serveUrl = await bundle({entryPoint: path.join(PROJECT_ROOT, "src/index.ts")});
    const composition = await selectComposition({serveUrl, id: "HSKAI-Episode", inputProps});
    for (const frame of stills.split(",").map(Number)) {
      const output = path.join(out, `still-${String(frame).padStart(4, "0")}.png`);
      await renderStill({serveUrl, composition, frame, output, inputProps, scale: .5});
      console.log(output);
    }
    return;
  }

  const video = path.join(out, "v3.mp4");
  execute(["render", "src/index.ts", "HSKAI-Episode", video, "--props", v3Props, "--codec", "h264", "--image-format", "png",
    "--pixel-format", "yuv420p", "--color-space", "bt709", "--audio-codec", "aac"]);
  await verifyPlatformVideo(video, frames, execute);
  execute(["ffmpeg", "-v", "error", "-xerror", "-i", video, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"]);
  const mix = checkMix(video, policy.sound.maxTruePeakDbtp);

  // Old | new, same voice; audio taken from the new render (its sound effects follow the new events).
  const old = path.join(savedDir, "v1.mp4"), compare = path.join(out, "compare-old-vs-new.mp4");
  const left = path.join(out, "label-old.png"), right = path.join(out, "label-new.png");
  const labels = labelPng(left, "ESKI USLUB", "#3A3F4B") && labelPng(right, "YANGI: JONLI VOQEA", "#E04A40");
  const filter = labels
    ? "[0:v]scale=540:960[a];[1:v]scale=540:960[b];[2:v][a]vstack[a2];[3:v][b]vstack[b2];[a2][b2]hstack=inputs=2[v]"
    : "[0:v]scale=540:960[a];[1:v]scale=540:960[b];[a][b]hstack=inputs=2[v]";
  execute(["ffmpeg", "-y", "-v", "error", "-i", old, "-i", video, ...(labels ? ["-i", left, "-i", right] : []),
    "-filter_complex", filter,
    "-map", "[v]", "-map", "1:a:0", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", compare]);
  const report = {episodeId: episode.id, language: episode.languageCode, audioSha256: audioHash, track: path.relative(PROJECT_ROOT, trackFile),
    coverage: liveEvents.coverage, sfx: liveEvents.sfx.length, frames, mix, new: {file: "v3.mp4", sha256: await sha256(video)},
    old: {file: path.relative(PROJECT_ROOT, old), sha256: await sha256(old)}, compare: {file: "compare-old-vs-new.mp4", sha256: await sha256(compare)},
    status: "private-review"};
  await fs.writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => { console.error(error.message); process.exit(1); });
