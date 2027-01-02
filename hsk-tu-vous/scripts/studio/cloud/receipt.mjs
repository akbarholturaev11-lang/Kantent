// A status query never calls prepare() or acquires a voice claim. All object
// names derive from the exact route and stored script, never from a file path.
import { execFileSync } from "node:child_process";
import { check, checkWords, hash, sha } from "../base.mjs";
import { decisionFor, orderId } from "./selection.mjs";
import { identities } from "./production-input.mjs";

export function verifyMaster(packet, receipt, bytes, job) {
  const { plan } = JSON.parse(packet);
  const r = JSON.parse(receipt);
  check(
    r.input === sha(packet) &&
      bytes?.length &&
      r.sha256 === sha(bytes) &&
      Number.isInteger(plan.frames) &&
      plan.frames > 0 &&
      plan.fps === 30 &&
      r.frames === plan.frames &&
      r.parts === plan.track.length &&
      plan.track.length > 0 &&
      plan.track.every(
        (s, i) => s.from === (plan.track[i - 1]?.to ?? 0) && s.to > s.from,
      ) &&
      plan.track.at(-1).to === plan.frames,
    "completed review mismatch",
  );
  if (job) {
    const { story, narration } = job;
    check(
      plan.direction === story.direction &&
        plan.language === story.language &&
        plan.id === story.id &&
        plan.scriptHash === story.scriptHash &&
        (!story.rendererRevision ||
          plan.rendererRevision === story.rendererRevision) &&
        hash(narration) === story.scriptHash &&
        plan.track.length === story.shots.length &&
        hash(plan.cast) === hash(story.cast),
      "wrong storyboard",
    );
    checkWords(
      narration,
      plan.track.flatMap((s) => s.words),
      (plan.frames * 1000) / plan.fps,
    );
  }
  return r;
}

function checkMix(packet, master, r) {
  const mix = Buffer.from(JSON.parse(packet).mix, "base64");
  for (const input of [mix, master]) {
    const audio = execFileSync(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-i",
        "pipe:0",
        "-map",
        "0:a:0",
        "-c",
        "copy",
        "-f",
        "adts",
        "-",
      ],
      {
        input,
        timeout: 45000,
        maxBuffer: 16 * 1024 * 1024,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    check(audio.length > 0 && sha(audio) === r.audio, "audio mismatch");
  }
}

export async function inspectProduction(
  io,
  { lane, language, week, source = "weekly", decision },
  verifyAudio = checkMix,
) {
  const id = orderId(lane, week, language, source);
  const state = (status, next, details = {}) => ({
    id,
    lane,
    language,
    week,
    status,
    next,
    publication: false,
    ...details,
  });
  const raw = await io(id + "/script");
  if (!raw) return state("waiting", "check-dispatch");
  const job = JSON.parse(raw);
  const { story } = job;
  check(
    job.week === week &&
      job.publication === false &&
      story.direction === lane &&
      story.language === language &&
      story.scriptHash === hash(job.narration) &&
      (job.selection ?? "weekly") === source,
    "stored script mismatch",
  );
  const { voiceId, key, profile } = identities(job);
  check(
    (!job.profileId || job.profileId === profile.profileId) &&
      (!decision || decision === decisionFor(job, source)),
    "stored decision mismatch",
  );
  const packet = await io(key + "/packet");
  if (!packet) {
    if (await io(voiceId + "/words"))
      return state("measured", "resume-direction");
    if (await io(voiceId + "/voice")) return state("recorded", "verify-speech");
    if (await io(voiceId + "/claim"))
      return state("voice-requested", "reconcile-before-retry");
    return state("script", "check-voice-job");
  }
  const digest = sha(packet);
  const receipt = await io(digest + "/receipt");
  if (!receipt) return state("rendering", "check-run-before-resume");
  const master = await io(digest + "/master");
  const r = verifyMaster(packet, receipt, master, job);
  check(
    /^[a-f0-9]{64}$/.test(r.audio) &&
      /^\d+$/.test(r.run) &&
      Number.isInteger(r.reused) &&
      r.reused >= 0 &&
      r.reused <= r.parts &&
      Number.isFinite(r.elapsed) &&
      r.elapsed >= 0,
    "invalid render receipt",
  );
  verifyAudio(packet, master, r);
  return state("technical-review", "review-picture-and-speech", {
    scriptHash: story.scriptHash,
    sha256: r.sha256,
    frames: r.frames,
    parts: r.parts,
    reused: r.reused,
    elapsedSeconds: r.elapsed,
    renderRun: String(r.run),
    durationSeconds: r.frames / 30,
    receiptAudioHash: r.audio,
  });
}
