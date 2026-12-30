import { hash, read, check, root } from "../base.mjs";
import { issue, issueId, reference } from "./issue.mjs";

// Resolve the script exactly once per issue, including retries days later.
// Only master generation needs the current catalog and product image.
export function identities(job) {
  const { story, narration, product } = job;
  const profile = read(
    "content/" +
      (story.direction === "professional" ? "expert-" : "") +
      "voice-profile.json",
  );
  const voiceId = hash([narration, profile.profileId]);
  return {
    profile,
    voiceId,
    key: hash([story, voiceId, product?.image, "v1"]),
  };
}
export async function prepare(io, lane, week, now) {
  const id = issueId(lane, week);
  const cached = await io(id + "/script");
  let job = cached && JSON.parse(cached);
  if (!job) {
    const { summary } = await import("../learning-sync.mjs");
    const data = summary(root, now);
    const product =
      lane === "shop" ? await reference(await io("product")) : null;
    job = {
      ...issue(lane, week, data),
      created: now.toISOString(),
      source: process.env.GITHUB_SHA,
      feedbackAt: data.coverage?.asOf,
      product,
    };
    await io(id + "/script", Buffer.from(JSON.stringify(job)));
  }
  const { story, narration } = job;
  check(
    job.publication === false &&
      story.direction === lane &&
      story.language === "ru" &&
      story.scriptHash === hash(narration) &&
      job.week === week,
    "script identity",
  );
  return { id, job, ...identities(job) };
}
