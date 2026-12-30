import { hash, check } from "../base.mjs";
import { identities } from "./production-input.mjs";
import { reserveSpeech } from "./local-voice.mjs";
import { longLesson, longId } from "./long-story.mjs";

export async function loadLesson(io, week, create = false) {
  const key = longId(week) + "/script";
  const bytes = await io(key);
  const job = longLesson(week);
  if (!bytes) {
    check(create, "missing lesson");
    await io(key, Buffer.from(JSON.stringify(job)));
  } else check(hash(JSON.parse(bytes)) === hash(job), "lesson changed");
  return job;
}

export async function recordLesson(io, week, record = reserveSpeech) {
  const job = await loadLesson(io, week, true);
  for (const [i, chapter] of job.chapters.entries()) {
    const { profile, voiceId } = identities(chapter);
    check(
      profile.status === "approved" &&
        profile.ttsModel === "fish-audio/s3-pro:free" &&
        profile.locale === "uz-UZ",
      "free profile required",
    );
    if (await io(voiceId + "/voice")) continue;
    check(
      !(await io(voiceId + "/claim")),
      "pending speech reconciliation " + i,
    );
    const audio = await record(profile, chapter.narration, (proof) =>
      io(
        voiceId + "/claim",
        Buffer.from(
          JSON.stringify({
            proof,
            profile: profile.profileId,
            run: process.env.GITHUB_RUN_ID,
            at: new Date().toISOString(),
            maximumAdditionalCostMicros: 0,
          }),
        ),
      ),
    );
    await io(voiceId + "/voice", audio);
    console.log("Saved free voice", i);
  }
  console.log("Private lesson", job.chapters.length, job.story.scriptHash);
}

export async function chapterInput(io, week, index) {
  const lesson = await loadLesson(io, week);
  const job = lesson.chapters[index];
  check(job && Number.isInteger(index), "invalid chapter");
  const keys = identities(job);
  check(await io(keys.voiceId + "/voice"), "chapter source required");
  return { job, id: hash(job), ...keys };
}

// Offsets come from the exact rendered frame count. Never round a chapter
// duration and carry that error across the rest of a long narration.
export function joinPlans(job, plans, replies = new Map()) {
  check(plans.length === job.chapters.length, "missing chapter");
  const track = [];
  let frames = 0;
  for (const [i, p] of plans.entries()) {
    const chapter = job.chapters[i];
    check(
      p.fps === 30 &&
        p.scriptHash === chapter.story.scriptHash &&
        p.id === chapter.story.id &&
        p.language === job.story.language &&
        p.direction === job.story.direction &&
        p.track[0].from === 0 &&
        p.track.at(-1).to === p.frames,
      "chapter identity",
    );
    const question = job.practice?.find((q) => q.after === i);
    const reply = replies.get(i);
    check(
      question
        ? reply?.track?.[0]?.words?.[0]?.text === question.hanzi + "！"
        : !reply,
      "reply identity",
    );
    for (const section of reply ? [p, reply] : [p]) {
      const ms = (t) => Math.round(t + (frames * 1000) / 30);
      const range = (r) => ({ ...r, from: r.from + frames, to: r.to + frames });
      for (const s of section.track) {
        check(
          s.from + frames === (track.at(-1)?.to ?? 0) && s.to > s.from,
          "shot gap",
        );
        track.push({
          ...range(s),
          id: i + "." + s.id,
          at: s.at + frames,
          review: s.review.map((t) => t + frames),
          pages: s.pages.map(range),
          words: s.words.map((w) => ({
            ...w,
            frame: w.frame + frames,
            startMs: ms(w.startMs),
            endMs: ms(w.endMs),
          })),
        });
      }
      frames += section.frames;
    }
  }
  return { ...job.story, track, frames, fps: 30 };
}
