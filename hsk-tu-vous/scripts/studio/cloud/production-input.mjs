import { voiceFor } from "./local-voice.mjs";
import { packetKey, speechKey } from "./keys.mjs";
import { hash, check, root } from "../base.mjs";
import { reference } from "./issue.mjs";
import { decisionFor, orderId, selectJob } from "./selection.mjs";

// Resolve the script exactly once per issue, including retries days later.
// Only master generation needs the current catalog and product image.
export function identities(job) {
  const { story } = job;
  const profile = voiceFor(story.direction, story.language);
  const voiceId = hash(speechKey(job, profile.profileId));
  return {
    profile,
    voiceId,
    key: hash(packetKey(job, voiceId)),
  };
}
export async function prepare(
  io,
  lane,
  week,
  now,
  language = "ru",
  request = {},
) {
  const source = request.source || "weekly";
  const id = orderId(lane, week, language, source);
  const verify = (job) => {
    if (source !== "weekly" || request.decision)
      check(
        request.decision === decisionFor(job, source),
        "decision changed, inspect again",
      );
  };
  const cached = await io(id + "/script");
  let job = cached && JSON.parse(cached);
  if (!job || source !== "weekly") {
    const { summary } = await import("../learning-sync.mjs");
    const data = source.startsWith("story:") ? {} : summary(root, now);
    const selected = selectJob({ lane, week, language, source }, data);
    verify(selected);
    if (job)
      check(
        job.story.scriptHash === selected.story.scriptHash,
        "stored source changed",
      );
    else {
      const product =
        lane === "shop" ? await reference(await io("product")) : null;
      job = {
        ...selected,
        selection: source,
        created: now.toISOString(),
        source: process.env.GITHUB_SHA,
        feedbackAt: data.coverage?.asOf,
        product,
      };
      // This entry is immutable. Replaying the same weekly request is safe,
      // but an exhausted topic rotation must not masquerade as a new script.
      const priorKey = hash(["written", job.story.scriptHash]) + "/script";
      const prior = await io(priorKey);
      check(
        !prior || JSON.parse(prior).week === week,
        "new source example required",
      );
      await io(priorKey, Buffer.from(JSON.stringify({ week })));
      job.profileId = identities(job).profile.profileId;
      await io(id + "/script", Buffer.from(JSON.stringify(job)));
    }
  }
  verify(job);
  check((job.selection ?? "weekly") === source, "source changed");
  const { story, narration } = job;
  check(
    job.publication === false &&
      story.direction === lane &&
      story.language === language &&
      story.scriptHash === hash(narration) &&
      job.week === week,
    "script identity",
  );
  const keys = identities(job);
  check(
    !job.profileId || keys.profile.profileId === job.profileId,
    "review profile changed",
  );
  return { id, job, ...keys };
}
