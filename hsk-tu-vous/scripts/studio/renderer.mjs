import { shotSections } from "./director.mjs";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { bundle } from "@remotion/bundler";
import {
  openBrowser,
  renderMedia,
  selectComposition,
  renderStill,
} from "@remotion/renderer";
import {
  atomicJson,
  optionalJson,
  withPublicationLock,
} from "../publication-control.mjs";
import { renderInputHash } from "../ai-render-cache.mjs";
import { assertActive } from "../ai-operations.mjs";
import {
  root,
  hash,
  check,
  clipOverlaps,
  fileHash,
  publicFile,
  shotKey,
} from "./source.mjs";
import { checkMix } from "../mix-check.mjs";
import { verifyPlatformVideo } from "../render-platform-videos.mjs";
import { captionsToSrt } from "../lib.mjs";
import { soundArgs } from "./sound.mjs";

const ff = (...args) =>
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { timeout: 180000 });
const probe = (file) =>
  JSON.parse(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-show_streams", "-of", "json", file],
      { encoding: "utf8" },
    ),
  ).streams;
// Remotion reads calculated composition props as well as inputProps. Reusing
// the original resolved track here silently renders the same angle twice.
export function shotSettings(settings, shared, shot) {
  const inputProps = { ...shared, track: [shot] };
  return {
    ...settings,
    composition: { ...settings.composition, props: inputProps },
    inputProps,
  };
}
// The caller owns the browser and bundle even if composition selection fails.
export async function setupStoryReview(settings, plan, publicDir) {
  if (settings.composition) return;
  if (plan.serial)
    check(
      publicDir && plan.direction === "professional",
      "private editorial assets required",
    );
  settings.serveUrl = await bundle({
    entryPoint: path.join(root, "src/studio/entry.tsx"),
    ...(publicDir && { publicDir }),
  });
  settings.puppeteerInstance = await openBrowser("chrome", {
    browserExecutable: process.env.HSK_REMOTION_BROWSER_EXECUTABLE || null,
  });
  settings.composition = await selectComposition({
    id: "StoryReview",
    serveUrl: settings.serveUrl,
    puppeteerInstance: settings.puppeteerInstance,
    inputProps: plan,
  });
}
export async function closeStoryReview(settings) {
  try {
    await settings.puppeteerInstance?.close({ silent: true });
  } finally {
    if (settings.serveUrl)
      fs.rmSync(settings.serveUrl, { recursive: true, force: true });
  }
}
export function checkChoices(hashes, id) {
  check(
    hashes.length >= 2 && new Set(hashes).size === hashes.length,
    "duplicate or missing camera view for shot " + id,
  );
}
export function intact(file, key) {
  const receipt = optionalJson(file + ".json");
  return (
    receipt?.key === key &&
    fs.existsSync(file) &&
    receipt.sha === fileHash(file)
  );
}
export function verify(file, frames, fps, audio) {
  const streams = probe(file),
    v = streams.find((s) => s.codec_type === "video"),
    a = streams.find((s) => s.codec_type === "audio");
  check(
    v?.codec_name === "h264" &&
      v.width === 1080 &&
      v.height === 1920 &&
      Number(v.nb_frames) === frames &&
      v.avg_frame_rate === fps + "/1",
    "video stream failed: " + file,
  );
  if (audio)
    check(
      a?.codec_name === "aac" &&
        Math.abs(Number(a.duration) - frames / fps) < 0.12,
      "audio sync failed",
    );
  return {
    frames,
    videoSeconds: Number(v.duration),
    audioSeconds: Number(a?.duration),
    width: v.width,
    height: v.height,
    bytes: fs.statSync(file).size,
  };
}
export async function render(name, { plan, take }, options = {}) {
  check(/^[a-z0-9.-]+$/.test(name) && !name.includes(".."), "bad review key");
  const folder = path.join(root, "review/studio", name);
  return withPublicationLock(
    folder,
    async () => {
      const start = Date.now(),
        { track, ...shared } = plan;
      const source = publicFile(take.audioSrc);
      const base = await renderInputHash(
        root,
        [
          {
            motionVersion: 3,
            liveEvents: {
              set: plan.set,
              cast: plan.cast,
              image: plan.image,
              direction: plan.direction,
            },
          },
        ],
        { fps: plan.fps, codec: "h264" },
      );
      check(base, "cannot identify renderer");
      const cache = folder + "/clips";
      fs.mkdirSync(cache, { recursive: true });
      const revision = hash([base, plan, take.offer]);
      const out = folder + "/" + revision.slice(0, 16);
      fs.mkdirSync(out, { recursive: true });
      const record = {
        revision,
        name,
        startedAt: new Date(start).toISOString(),
        providerCostUsd: 0,
        costScope: "local render only",
        published: false,
        targetDurationSec: plan.durationTarget,
        outsideDurationTarget: plan.durationTarget
          ? plan.frames / plan.fps < plan.durationTarget[0] ||
            plan.frames / plan.fps > plan.durationTarget[1]
          : null,
        offerRevision: take.offer ? hash(take.offer) : null,
        approval: null,
        shots: [],
        remaining: track.length,
      };
      const journal = () =>
        atomicJson(
          folder + (options.framesOnly ? "/cameras.json" : "/job.json"),
          record,
        );
      atomicJson(out + "/direction.json", plan);
      atomicJson(out + "/inputs.json", {
        narration: take.narration,
        offer: take.offer ?? null,
        sourceAudio: plan.audioSha256,
        sourcePlan: plan.source,
      });
      const settings = {
        serveUrl: null,
        puppeteerInstance: null,
        composition: null,
      };
      async function setup() {
        await setupStoryReview(settings, plan);
      }
      try {
        journal();
        const files = [];
        for (const shot of track) {
          assertActive(root, plan.language);
          const key = shotKey(base, shot),
            file = cache + "/" + key + ".mp4";
          const reused = intact(file, key);
          const started = Date.now();
          if (!reused || options.framesOnly) {
            await setup();
            if (options.framesOnly) {
              const hashes = [];
              for (const angle of shot.choices) {
                const still = out + "/" + shot.id + "-" + angle + ".jpg";
                await renderStill({
                  ...shotSettings(settings, shared, { ...shot, angle }),
                  frame: shot.review[2],
                  output: still,
                  imageFormat: "jpeg",
                  overwrite: true,
                  scale: 0.5,
                });
                hashes.push(fileHash(still));
              }
              checkChoices(hashes, shot.id);
              record.shots.push({
                id: shot.id,
                choices: shot.choices,
                hashes,
                ms: Date.now() - started,
              });
              record.remaining--;
              journal();
              continue;
            }
            const tmp = file + ".tmp.mp4";
            await renderMedia({
              ...shotSettings(settings, shared, shot),
              codec: "h264",
              muted: true,
              outputLocation: tmp,
              frameRange: [shot.from, shot.to - 1],
              concurrency: 3,
              overwrite: true,
              pixelFormat: "yuv420p",
              imageFormat: "png",
              colorSpace: "bt709",
              crf: 16,
              x264Preset: "veryfast",
            });
            verify(tmp, shot.to - shot.from, plan.fps, false);
            fs.renameSync(tmp, file);
            atomicJson(file + ".json", { key, sha: fileHash(file) });
          }
          files.push(file);
          record.shots.push({
            key,
            id: shot.id,
            reused,
            ms: Date.now() - started,
          });
          record.remaining--;
          journal();
        }
        if (options.framesOnly) {
          record.stage = "camera-review";
          return { out, stage: record.stage };
        }
        check(
          fileHash(source) === plan.audioSha256,
          "audio changed while rendering",
        );
        const list = out + "/concat.txt";
        fs.writeFileSync(
          list,
          files
            .map((file) => "file '../clips/" + path.basename(file) + "'")
            .join("\n") + "\n",
        );
        const master = out + "/video.mp4",
          tmp = out + "/mix.tmp.mp4";
        const ceiling = JSON.parse(
          fs.readFileSync(path.join(root, "content/visual-system.json")),
        ).proMotion.sound.maxTruePeakDbtp;
        // Foley goes under the untouched voice first, then one gain sets the peak.
        const audio = plan.sound ? out + "/stage.wav" : source;
        if (plan.sound)
          ff(
            ...soundArgs(source, plan.sound, plan.frames, plan.fps),
            "-c:a",
            "pcm_s24le",
            audio,
          );
        const input = checkMix(audio, ceiling);
        const gain = Math.min(0, ceiling - input.truePeakDbtp - 0.9);
        if (!intact(master, revision)) {
          ff(
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            list,
            "-i",
            audio,
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-c:v",
            "copy",
            "-af",
            "volume=" + gain + "dB",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            tmp,
          );
          verify(tmp, plan.frames, plan.fps, true);
          await verifyPlatformVideo(tmp, plan.frames);
          fs.renameSync(tmp, master);
          atomicJson(master + ".json", {
            key: revision,
            sha: fileHash(master),
          });
        }
        await verifyPlatformVideo(master, plan.frames);
        const stats = verify(master, plan.frames, plan.fps, true);
        ff(
          "-xerror",
          "-i",
          master,
          "-map",
          "0:v",
          "-map",
          "0:a",
          "-f",
          "null",
          "-",
        );
        const mix = checkMix(master, ceiling);
        record.mix = {
          integratedLufs: mix.integratedLufs,
          truePeakDbtp: mix.truePeakDbtp,
          gainDb: gain,
        };
        check(mix.ok, "final mix exceeds approved ceiling");
        const frames = [...new Set(track.flatMap((s) => s.review))].sort(
          (a, b) => a - b,
        );
        const columns = 6;
        ff(
          "-i",
          master,
          "-vf",
          "select='" +
            frames.map((n) => "eq(n," + n + ")").join("+") +
            "',scale=270:480,tile=" +
            columns +
            "x" +
            Math.ceil(frames.length / columns),
          "-frames:v",
          "1",
          "-q:v",
          "2",
          out + "/contact.jpg",
        );
        ff(
          "-i",
          master,
          "-vf",
          "select='" +
            track.map((s) => "eq(n," + s.review[2] + ")").join("+") +
            "',scale=270:480,tile=6x" +
            Math.ceil(track.length / 6),
          "-frames:v",
          "1",
          "-q:v",
          "2",
          out + "/story.jpg",
        );
        ff(
          "-i",
          master,
          "-vf",
          "select=eq(n\\," + track[0].review[2] + ")",
          "-frames:v",
          "1",
          out + "/cover.jpg",
        );
        const srt = captionsToSrt(
          clipOverlaps(take.words),
          readStyle(),
          shotSections(track, plan.frames, plan.fps),
        );
        check(srt.trim(), "empty captions");
        fs.writeFileSync(out + "/captions.srt", srt);

        Object.assign(record, {
          stage: "private-review",
          master,
          sha256: fileHash(master),
          stats,
          frames,
          sourceAudio: plan.audioSha256,
        });
        return {
          out,
          ...stats,
          reused: record.shots.filter((s) => s.reused).length,
        };
      } catch (e) {
        record.stage = "blocked";
        record.reason = e.message.slice(0, 150);
        throw e;
      } finally {
        record.elapsedMs = Date.now() - start;
        journal();
        atomicJson(out + "/run-" + start + ".json", record);
        await closeStoryReview(settings);
      }
    },
    { recover: true },
  );
}
function readStyle() {
  return JSON.parse(
    fs.readFileSync(path.join(root, "content/visual-system.json")),
  ).captions;
}
