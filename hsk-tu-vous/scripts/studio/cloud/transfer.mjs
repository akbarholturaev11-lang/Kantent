// Supply the local transfer key via a file in ignored storage. No raw secrets
// in logs, Git, command arguments or repository variables.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const [mode, destination, root, filter] = process.argv.slice(2);
const hash = (b) => createHash("sha256").update(b).digest("hex");
const read = (file) => fs.readFileSync(path.join(destination, file));
const rows = JSON.parse(read("catalog.json")).entries;
assert(rows.length <= 9 && ["send", "fetch", "status"].includes(mode));
const token = read(".transfer").toString().trim();
const reject = () => {
  throw Error("Private store unavailable");
};
async function api(i, part, body) {
  const r = await fetch(
    "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/" +
      i +
      "/" +
      part,
    {
      method: body ? "PUT" : "GET",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(150000),
      headers: {
        authorization: "Bearer " + token,
        ...(body ? { "x-sha256": hash(body) } : {}),
        ...(body && filter === String(i) && process.env.REPLACE_INPUT_SHA256
          ? { "if-match": process.env.REPLACE_INPUT_SHA256 }
          : {}),
      },
    },
  );
  if (!r.ok) {
    if (!body && r.status === 404) return null;
    throw Error("store " + r.status);
  }
  if (body) return;
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(hash(bytes), r.headers.get("x-sha256"));
  return bytes;
}
async function processItem(r, i) {
  if (filter && !filter.split(",").includes(String(i))) return;
  const save = (name, bytes) =>
    fs.writeFileSync(path.join(destination, r.story + name), bytes, {
      mode: 0o600,
    });
  if (mode === "send") {
    const dir = path.join(
      root,
      "review/studio",
      r.story,
      r.revision.slice(0, 16),
    );
    const plan = JSON.parse(fs.readFileSync(path.join(dir, "direction.json")));
    const file = path.join(dir, "video.mp4");
    assert.equal(hash(fs.readFileSync(file)), r.master);
    assert.equal(plan.scriptHash, r.scriptHash);
    assert.equal(plan.audioSha256, r.voice);
    assert.equal(plan.frames, r.frames);
    assert.equal(plan.language, r.language);
    assert.equal(plan.direction, r.direction);
    if (plan.image)
      assert(
        /^generated\/shop\/[a-zA-Z0-9_-]+\/product\.webp$/.test(plan.image),
      );
    const asset = plan.image
      ? fs
          .readFileSync(path.join(root, "public", plan.image))
          .toString("base64")
      : null;
    const mix = execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        file,
        "-vn",
        "-c:a",
        "copy",
        "-movflags",
        "empty_moov+frag_keyframe",
        "-f",
        "mp4",
        "-",
      ],
      { maxBuffer: 8000000 },
    ).toString("base64");
    const bytes = Buffer.from(JSON.stringify({ plan, mix, asset }));
    await api(i, "input", bytes);
    assert.equal(hash((await api(i, "input")) ?? reject()), hash(bytes));
    save(".input.sha", hash(bytes));
    console.log(i, r.story, bytes.length, "input verified");
    return;
  }
  const dir = read(r.story + ".input.sha").toString() + "/";
  const body = await api(i, dir + "receipt");
  if (!body) {
    console.log(i, "waiting");
    return;
  }
  const row = JSON.parse(body);
  assert.equal(row.input + "/", dir);
  assert.equal(row.frames, r.frames);
  if (mode === "fetch") {
    const data = (await api(i, dir + "master")) ?? reject();
    assert.equal(hash(data), row.sha256);
    const local = path.join(destination, r.story + ".remote.mp4");
    save(".remote.mp4", data);
    const audio = (f) =>
      hash(
        execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-i",
            f,
            "-map",
            "0:a",
            "-c:a",
            "copy",
            "-f",
            "adts",
            "-",
          ],
          { maxBuffer: 8000000 },
        ),
      );
    assert.equal(audio(local), row.audio);
    assert.equal(
      audio(
        path.join(
          root,
          "review/studio",
          r.story,
          r.revision.slice(0, 16),
          "video.mp4",
        ),
      ),
      row.audio,
    );
    execFileSync("ffmpeg", [
      "-nostdin",
      "-v",
      "error",
      "-xerror",
      "-i",
      local,
      "-f",
      "null",
      "-",
    ]);
    save(".remote.json", body);
  }
  console.log(i, r.story, row.frames, row.elapsed, row.reused);
}
for (let i = 0; i < rows.length; i += 3)
  await Promise.all(rows.slice(i, i + 3).map((r, j) => processItem(r, i + j)));
