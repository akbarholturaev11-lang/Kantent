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
    lanes.map(async (lane) => {
      const base = "studio/factory/v1/" + lane + "/";
      const state = (status) => ({ lane, week, language, status });
      try {
        const file = await bucket.get(
          base + (await hash(issueKey(lane, week, language))) + "/script",
        );
        if (!file) return state("waiting");
        const job = await file.json();
        if (
          job.week !== week ||
          job.story.direction !== lane ||
          job.story.language !== language ||
          (language !== "ru" && !job.profileId) ||
          job.publication !== false ||
          job.story.scriptHash !== (await hash(job.narration))
        )
          return state("invalid-script");
        const voice = await hash(
          speechKey(
            job,
            job.profileId ??
              (lane === "professional" ? expert : primary).profileId,
          ),
        );
        const packet = await bucket.head(
          base + (await hash(packetKey(job, voice))) + "/packet",
        );
        if (!packet) {
          if (await bucket.head(base + voice + "/words"))
            return state("direction");
          if (await bucket.head(base + voice + "/voice"))
            return state("alignment");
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
          !/^[a-f0-9]{64}$/.test(row.sha256) ||
          row.sha256 !==
            (await bucket.head(base + id + "/master"))?.customMetadata?.sha256
        )
          return state("invalid-master");
        const { frames, parts, sha256, elapsed, run } = row;
        return {
          ...state("technical-review"),
          frames,
          parts,
          sha256,
          elapsed,
          run,
        };
      } catch {
        return state("unavailable");
      }
    }),
  );
}
