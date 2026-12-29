// Compile an original, trusted local storyboard to a private, non-executable
// vector sequence. The renderer receives no external code, credentials or URLs.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
const [action, dir, source] = process.argv.slice(2);
const location = (name) => path.join(dir, name);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const read = (name) => fs.readFileSync(location(name));
const save = (name, data) =>
  fs.writeFileSync(location(name), data, { mode: 0o600 });
const audio = (...args) =>
  execFileSync("ffmpeg", ["-v", "error", "-nostdin", ...args], {
    maxBuffer: 8 * 1024 * 1024,
  });
const endpoint =
  "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/9/";
async function access(name, body) {
  const token = read(".transfer").toString().trim();
  const r = await fetch(endpoint + name, {
    method: body ? "PUT" : "GET",
    body,
    headers: {
      authorization: "Bearer " + token,
      ...(body ? { "x-sha256": hash(body) } : {}),
      ...(body && process.env.REPLACE_INPUT_SHA256
        ? { "if-match": process.env.REPLACE_INPUT_SHA256 }
        : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(450000),
  });
  assert(r.ok, "Owner transfer HTTP " + r.status);
  if (body) return;
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(hash(bytes), r.headers.get("x-sha256"));
  return bytes;
}
if (action === "compile") {
  const { frame, cuts, brief, narration } = await import(
    pathToFileURL(path.resolve(source))
  );
  assert(brief?.topic && brief?.style && brief.language);
  assert(
    cuts[0] === 0 &&
      cuts.every((v, i) => Number.isInteger(v) && (!i || v > cuts[i - 1])),
  );
  const frames = cuts.at(-1);
  assert(frames > 0 && frames <= 10800);
  const track = cuts.slice(1).map((to, i) => ({ from: cuts[i], to }));
  const vectors = Array.from({ length: frames }, (_, i) => frame(i, 30));
  const data = Buffer.from(JSON.stringify(vectors));
  assert(data.length <= 64 * 1024 * 1024);
  const asset = gzipSync(data).toString("base64");
  // Preserve a supplied AAC take, or supply a silent track for a silent film.
  const mix = audio(
    ...(narration
      ? ["-i", narration, "-vn", "-c:a", "copy"]
      : [
          "-f",
          "lavfi",
          "-i",
          "anullsrc=r=48000:cl=stereo",
          "-t",
          String(frames / 30),
          "-c:a",
          "aac",
        ]),
    "-movflags",
    "empty_moov+frag_keyframe",
    "-f",
    "mp4",
    "-",
  );
  const body = Buffer.from(
    JSON.stringify({
      plan: { frames, ownerFrames: true, track, fps: 30 },
      mix: mix.toString("base64"),
      asset,
    }),
  );
  assert(body.length <= 8 * 1024 * 1024);
  save("owner.input", body);
  save(
    "owner.brief.json",
    JSON.stringify(
      { ...brief, frames, cuts, hash: hash(body), publication: false },
      null,
      2,
    ),
  );
  console.log("Owner package", frames, body.length);
} else if (action === "send") {
  const packet = read("owner.input");
  await access("input", packet);
  assert.equal(hash(await access("input")), hash(packet));
  save("owner.input.sha", hash(packet));
  console.log("Input verified");
} else if (action === "fetch") {
  const input = read("owner.input.sha").toString();
  const receipt = JSON.parse(await access(input + "/receipt"));
  assert.equal(receipt.input, input);
  const master = await access(input + "/master");
  assert.equal(hash(master), receipt.sha256);
  const output = location("owner.remote.mp4");
  save("owner.remote.mp4", master);
  audio("-xerror", "-i", output, "-f", "null", "-");
  assert.equal(
    hash(audio("-i", output, "-map", "0:a", "-c", "copy", "-f", "adts", "-")),
    receipt.audio,
  );
  save("owner.remote.json", JSON.stringify(receipt));
  console.log("Owner verified", receipt.frames, receipt.parts, receipt.elapsed);
} else
  throw Error("Use compile <dir> <storyboard.mjs>, send <dir> or fetch <dir>");
