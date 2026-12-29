// Owner OAuth smoke for the existing MCP. No model turn, media upload, TTS or publishing.
// From hsk-tu-vous: node cloud/auth-worker/scripts/check-studio.mjs <private-index.json> [cue-timeline.json]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import fs from "node:fs";
import assert from "node:assert/strict";
const [indexPath, cuePath] = process.argv.slice(2);
assert(indexPath, "Supply the local expected review index");
const bytes = fs.readFileSync(indexPath);
const index = JSON.parse(bytes);
const config = JSON.parse(
  execFileSync("codex", ["mcp", "get", "kantent-cloud", "--json"], {
    encoding: "utf8",
  }),
);
assert(
  config.enabled &&
    config.transport.url ===
      "https://kantent-cloud.hsk-ai-shop.workers.dev/mcp",
  "Check the configured Kantent endpoint",
);
const proc = spawn("codex", ["app-server"], {
  stdio: ["pipe", "pipe", "ignore"],
});
const send = (msg) =>
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
let n = 0;
const pending = new Map();
createInterface({ input: proc.stdout }).on("line", (line) => {
  const m = JSON.parse(line);
  if (pending.has(m.id)) pending.get(m.id)(m);
});
const rpc = async (method, params) => {
  const id = ++n;
  const m = await new Promise((ok) => {
    pending.set(id, ok);
    send({ id, method, params });
  });
  pending.delete(id);
  if (m.error) throw Error(method + " " + m.error.code);
  return m.result;
};
const timer = setTimeout(() => {
  proc.kill();
  process.exit(2);
}, 180000);
try {
  await rpc("initialize", {
    clientInfo: { name: "kantent-mcp-qa", title: "MCP QA", version: "1.0.0" },
    capabilities: { experimentalApi: true },
  });
  send({ method: "initialized" });
  const t = await rpc("thread/start", {
    cwd: process.cwd(),
    ephemeral: true,
    approvalPolicy: "never",
    sandbox: "read-only",
  });
  const threadId = t.thread.id;
  const call = async (tool, args = {}) => {
    const r = await rpc("mcpServer/tool/call", {
      threadId,
      server: "kantent-cloud",
      tool,
      arguments: args,
    });
    if (r.isError) throw Error("MCP failed " + tool);
    return JSON.parse(r.content[0].text);
  };
  const status = await rpc("mcpServerStatus/list", { threadId, limit: 100 });
  const s = status.data.find((x) => x.name === "kantent-cloud");
  console.log(s?.authStatus, Object.keys(s?.tools ?? {}));
  const health = await call("health.get");
  console.log("health", health.ok, health.studio?.packages);
  assert.equal(
    health.studio.index,
    createHash("sha256").update(bytes).digest("hex"),
  );
  assert.equal(health.studio.packages, index.entries.length);
  assert.equal(
    (
      await call("recommend_skills", {
        task: "HSK lesson video with captions",
        language: "uz",
      })
    ).engine,
    "remotion",
  );
  for (const entry of index.entries) {
    const r = await call("studio.review", {
      story: entry.story,
      revision: entry.revision,
    });
    assert.deepEqual(r.entries[0], { ...entry, shotCount: entry.shots.length });
    assert.equal(r.dispatchAuthorized, false);
    console.log("R2", entry.story, r.entries[0].shotCount);
  }
  for (const id of ["cafe.uz", "notebook.ru", "speech.ru"]) {
    const { direction, language, location, cast, props, ideas, shots } =
      JSON.parse(fs.readFileSync("content/studio/" + id + ".json"));
    const check = await call("studio.check", {
      direction,
      language,
      location,
      cast,
      props,
      ideas,
      shots,
    });
    assert.equal(check.status, "structure-valid");
    console.log(id, check.status, check.reasons.length);
  }
  if (cuePath) {
    const { wordCues, episodeId, languageCode } = JSON.parse(
      fs.readFileSync(cuePath),
    );
    const words = wordCues.map(({ text, startMs, endMs }) => ({
      text,
      startMs,
      endMs,
    }));
    const draft = await call("studio.draft", {
      id: episodeId,
      language: languageCode.slice(0, 2),
      direction: "hsk-ai",
      words,
      narration: words.map((w) => w.text).join(" "),
    });
    console.log("draft", words.length, draft.status, draft.coverage);
    assert.equal(draft.status, "author-required");
    assert.ok(draft.coverage.shots > 0);
  }
} finally {
  clearTimeout(timer);
  proc.stdin.end();
  proc.kill();
}
