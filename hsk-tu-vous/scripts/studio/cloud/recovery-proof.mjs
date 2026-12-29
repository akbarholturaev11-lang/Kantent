// Isolated drill. Only this synthetic filesystem stands in for R2 and OIDC.
// Two fresh processes run the same renderer used by the private workflow.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import {
  pendingReviews,
  reviewStatus,
} from "../../../cloud/auth-worker/src/render-store.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const root = "review/synthetic-recovery/";
const prefix = "a".repeat(40);
const base = "studio/render/" + prefix + "/9/";
const phase = process.argv[2];
assert.ok(["checkpoint", "resume", "repeat"].includes(phase));
if (phase === "checkpoint") {
  mkdirSync("review", { recursive: true });
  mkdirSync(root);
  const silence = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=48000:cl=mono",
    "-t",
    "1",
    "-c:a",
    "aac",
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov",
    "pipe:1",
  ]);
  const frames = Array.from(
    { length: 30 },
    (_, i) =>
      '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#121b42"/><circle cx="' +
      (120 + i * 28) +
      '" cy="950" r="90" fill="#f89d41"/></svg>',
  );
  const plan = {
    ownerFrames: true,
    frames: 30,
    fps: 30,
    track: [
      { from: 0, to: 15 },
      { from: 15, to: 30 },
    ],
  };
  writeFileSync(
    root + "input",
    JSON.stringify({
      plan,
      mix: silence.toString("base64"),
      asset: gzipSync(JSON.stringify(frames)).toString("base64"),
    }),
    { flag: "wx" },
  );
}
const hash = sha(readFileSync(root + "input"));
const file = (key) => {
  if (!key.startsWith(base)) return null;
  const id = key.slice(base.length);
  if (id === "input") return root + "input";
  assert.ok(id.startsWith(hash + "/"));
  const part = id.slice(65);
  assert.match(part, /^(part-[01]|master|receipt)$/);
  return root + part;
};
const read = (key) => {
  const path = file(key);
  return path && existsSync(path) ? readFileSync(path) : null;
};
const bucket = {
  head: async (key) => {
    const bytes = read(key);
    return bytes ? { customMetadata: { sha256: sha(bytes) } } : null;
  },
  get: async (key) => {
    const bytes = read(key);
    return bytes ? { json: async () => JSON.parse(bytes) } : null;
  },
};
const scan = () =>
  pendingReviews(bucket, prefix, new Date("2026-12-29T00:08Z"));
assert.deepEqual((await scan()).slots, phase === "repeat" ? [] : [9]);
const writes = [];
const url = "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/9/";
Object.assign(process.env, {
  SLOT: "9",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://identity.invalid/",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "synthetic",
  GITHUB_SHA: prefix,
  GITHUB_RUN_ID: "synthetic",
});
globalThis.fetch = async (target, options) => {
  const address = String(target);
  if (address === "https://identity.invalid/?audience=kantent-private-review")
    return Response.json({ value: "synthetic" });
  assert.ok(address.startsWith(url), "Unexpected external call");
  const key = base + address.slice(url.length);
  if (options.method === "PUT") {
    const path = file(key);
    assert.equal(options.headers["x-sha256"], sha(options.body));
    writeFileSync(path, options.body, { flag: "wx" });
    writes.push(path.slice(root.length));
    return new Response(null, { status: 204 });
  }
  const bytes = read(key);
  return bytes
    ? new Response(bytes, { headers: { "x-sha256": sha(bytes) } })
    : new Response(null, { status: 404 });
};
if (phase === "checkpoint") process.argv.push("--one");
await import("./render.mjs");
assert.ok(!process.exitCode);
if (phase === "checkpoint") {
  assert.deepEqual(writes, ["part-0"]);
  assert.deepEqual((await scan()).slots, [9]);
  writeFileSync(root + "part-0.sha256", sha(readFileSync(root + "part-0")));
} else {
  assert.deepEqual(
    writes,
    phase === "resume" ? ["part-1", "master", "receipt"] : [],
  );
  assert.equal(
    sha(readFileSync(root + "part-0")),
    readFileSync(root + "part-0.sha256", "utf8"),
  );
  assert.deepEqual((await scan()).slots, []);
  const result = await reviewStatus(bucket, prefix, 9);
  assert.equal(result.status, "technical-review");
  assert.equal(result.frames, 30);
  assert.equal(result.reused, 1);
  assert.equal(result.parts, 2);
}
console.log("Synthetic recovery", phase, "verified. Writes", writes.length);
