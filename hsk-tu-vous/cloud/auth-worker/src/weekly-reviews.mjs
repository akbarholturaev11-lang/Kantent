import {
  lanes,
  weekOf,
  issueKey,
  packetKey,
  speechKey,
} from "../../../scripts/studio/cloud/keys.mjs";
import primary from "../../../content/voice-profile.json" with { type: "json" };
import expert from "../../../content/expert-voice-profile.json" with { type: "json" };
const hash = async (obj) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(obj)),
      ),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
export async function weeklyReviews(bucket, now = new Date(), language = "ru") {
  const week = weekOf(now);
  return Promise.all(
    lanes.map((lane) => orderReview(bucket, { lane, week, language })),
  );
}

// Only metadata leaves R2. The independent Linux verifier reads actual media.
export async function orderReview(
  bucket,
  { lane, week, language, source = "weekly", decision },
) {
  const weekly = await hash(issueKey(lane, week, language));
  const order = source === "weekly" ? weekly : await hash([weekly, source]);
  const base = "studio/factory/v1/" + lane + "/";
  const state = (status) => ({ lane, week, language, status, order });
  try {
    const file = await bucket.get(base + order + "/script");
    if (!file) return state("waiting");
    const job = await file.json();
    if (
      job.week !== week ||
      (job.selection ?? "weekly") !== source ||
      job.story.direction !== lane ||
      job.story.language !== language ||
      (language !== "ru" && !job.profileId) ||
      job.publication !== false ||
      job.story.scriptHash !== (await hash(job.narration))
    )
      return state("invalid-script");
    const profile =
      job.profileId ?? (lane === "professional" ? expert : primary).profileId;
    if (
      decision &&
      decision !== (await hash([order, job.story, profile, job.route ?? null]))
    )
      return state("decision-changed");
    const voice = await hash(speechKey(job, profile));
    const packet = await bucket.head(
      base + (await hash(packetKey(job, voice))) + "/packet",
    );
    if (!packet) {
      if (await bucket.head(base + voice + "/words")) return state("direction");
      if (await bucket.head(base + voice + "/voice")) return state("alignment");
      return state(
        (await bucket.head(base + voice + "/claim"))
          ? "voice-requested"
          : "script",
      );
    }
    const id = packet.customMetadata?.sha256;
    if (!/^[a-f0-9]{64}$/.test(id)) return state("invalid-packet");
    const receipt = await bucket.get(base + id + "/receipt");
    if (!receipt) return state("rendering");
    const row = await receipt.json();
    if (
      row.input !== id ||
      !Number.isInteger(row.frames) ||
      row.frames < 1 ||
      !Number.isInteger(row.parts) ||
      row.parts < 1 ||
      (job.story.shots && row.parts !== job.story.shots.length) ||
      !/^[a-f0-9]{64}$/.test(row.sha256) ||
      row.sha256 !==
        (await bucket.head(base + id + "/master"))?.customMetadata?.sha256
    )
      return state("invalid-master");
    const { frames, parts, sha256, elapsed, run } = row;
    return {
      ...state("technical-review"),
      verification: "receipt-metadata",
      frames,
      parts,
      sha256,
      elapsed,
      run,
    };
  } catch {
    return state("unavailable");
  }
}
