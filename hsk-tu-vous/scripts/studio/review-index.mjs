// Only compact, technically checked private receipts cross the edge boundary.
// Media, local paths, account ids and approvals never enter this index.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { inspectStudioPackage } from "./mcp-bridge.mjs";

export function reviewIndex(root, stories) {
  if (
    !stories.length ||
    new Set(stories).size !== stories.length ||
    stories.length > 64
  )
    throw Error("invalid_review_selection");
  const entries = [...stories].sort().map((story) => {
    const proof = inspectStudioPackage(root, { story });
    const dir = path.join(
      root,
      "review/studio",
      story,
      proof.revision.slice(0, 16),
    );
    const data = fs.readFileSync(path.join(dir, "direction.json"));
    if (
      createHash("sha256").update(data).digest("hex") !==
      proof.files["direction.json"].sha256
    )
      throw Error("direction_changed");
    const { track, frames, fps, direction, language, audioSha256, scriptHash } =
      JSON.parse(data);
    if (
      direction !== proof.direction ||
      language !== proof.language ||
      audioSha256 !== proof.sourceAudioSha256 ||
      !/^[a-f0-9]{64}$/.test(scriptHash) ||
      !Number.isInteger(frames) ||
      frames <= 0 ||
      fps !== 30 ||
      !track.length
    )
      throw Error("direction_mismatch");
    const shots = track.map(({ at, from, cue, action, angle }, i) => {
      if (
        ![from, at].every(Number.isInteger) ||
        from < 0 ||
        from > at ||
        at >= frames ||
        (i ? from <= track[i - 1].from : from !== 0) ||
        ![cue, action, angle].every(
          (s) => typeof s === "string" && s.length && s.length <= 180,
        )
      )
        throw Error("invalid_shot_timing");
      return { at, from, cue, action, angle };
    });
    return {
      story,
      direction,
      language,
      revision: proof.revision,
      scriptHash,
      master: proof.masterSha256,
      voice: audioSha256,
      frames,
      fps,
      shots,
    };
  });
  const bytes = JSON.stringify({ version: 1, entries });
  if (Buffer.byteLength(bytes) > 192 * 1024)
    throw Error("review_index_too_large");
  return bytes;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.stdout.write(reviewIndex(process.cwd(), process.argv.slice(2)));
}
