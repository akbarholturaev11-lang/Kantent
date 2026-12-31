import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  assertSafeStudioArtifact,
  inspectStudioCapabilities,
  inspectStudioPackage,
  executeFencedStudioJob,
  createStudioLifecycleAdapters,
  buildRoleHandoffRecord,
} from "./mcp-bridge.mjs";
import { claim, checkpoint } from "../ai-operations.mjs";
import { dispatchLifecycle } from "../cloud-lifecycle-registry.mjs";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

function studioFixture(t) {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "kantent-studio-bridge-")),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "content"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "content/calendar.json"),
    '{"timezone":"Asia/Shanghai"}',
  );
  const story = "cafe.ru";
  const rev = "a".repeat(64);
  const revDir = path.join(root, "review/studio", story, rev.slice(0, 16));
  fs.mkdirSync(revDir, { recursive: true });

  const files = {};
  for (const name of [
    "video.mp4",
    "cover.jpg",
    "story.jpg",
    "contact.jpg",
    "captions.srt",
    "direction.json",
    "inputs.json",
  ]) {
    const content = Buffer.from(`fixture-${name}`);
    fs.writeFileSync(path.join(revDir, name), content);
    files[name] = sha(content);
  }
  const sourceAudio = "b".repeat(64);
  fs.writeFileSync(
    path.join(root, "review/studio", story, "job.json"),
    JSON.stringify({
      stage: "private-review",
      revision: rev,
      sha256: files["video.mp4"],
      sourceAudio,
      approval: null,
      published: false,
    }),
  );
  fs.writeFileSync(
    path.join(revDir, "verification.json"),
    JSON.stringify({
      name: story,
      direction: "hsk-ai",
      language: "ru",
      revision: rev,
      sourceAudio,
      files,
      decoded: { technicalVerdict: "PASS", fullDecode: true, revision: rev },
      approval: null,
      dispatchAuthorized: false,
    }),
  );
  return { root, story, rev, revDir, files };
}

test("Task 3.4: inspectStudioCapabilities reports working, blocked, and approval-pending states truthfully", () => {
  const live = inspectStudioCapabilities(REPO_ROOT, {
    voiceProbe: () => ({
      executable: "/opt/homebrew/bin/whisper-cli",
      model: "/tmp/model.bin",
    }),
    binaryProbe: () => true,
    remoteBillingFree: false,
    remoteExecutionEnabled: false,
  });
  assert.equal(live.stages.source_freshness.state, "working");
  assert.equal(live.stages.real_screen_capture.state, "working");
  assert.equal(live.stages.whisper_stt.state, "working");
  assert.equal(live.stages.voice_profiles.state, "approval-pending");
  assert.equal(
    live.stages.voice_profiles.reason,
    "tg-expert-audition-pending-owner-approval",
  );
  assert.equal(live.stages.studio_montage_and_qa.state, "working");
  assert.equal(live.stages.remote_runner_execution.state, "approval-pending");
  assert.equal(live.stages.publication_dispatch.state, "approval-pending");
  assert.equal(live.publicationAuthorized, false);

  const degraded = inspectStudioCapabilities(REPO_ROOT, {
    voiceProbe: () => ({ executable: null, model: null }),
    binaryProbe: () => false,
  });
  assert.equal(degraded.stages.whisper_stt.state, "blocked");
  assert.equal(degraded.stages.studio_montage_and_qa.state, "blocked");
});

test("Task 3.4: rejects foreign files, path traversal, symlink escapes, hash tampering, stale revision and stale worker", async (t) => {
  const { root, story, rev, revDir } = studioFixture(t);

  // Valid package readback works
  const ok = inspectStudioPackage(root, { story, expectedRevision: rev });
  assert.equal(ok.technicalVerdict, "PASS");
  assert.equal(ok.dispatchAuthorized, false);
  assert.equal(ok.revision, rev);

  // Foreign files & traversal rejected
  assert.throws(
    () => assertSafeStudioArtifact(root, "../etc/passwd"),
    /foreign_file_rejected/,
  );
  assert.throws(
    () => assertSafeStudioArtifact(root, "/etc/passwd"),
    /foreign_file_rejected/,
  );
  assert.throws(
    () => assertSafeStudioArtifact(root, "review/studio/.env"),
    /foreign_file_rejected/,
  );
  assert.throws(
    () => assertSafeStudioArtifact(root, "scripts/mcp-server.mjs"),
    /foreign_file_rejected/,
  );
  assert.throws(
    () => inspectStudioPackage(root, { story: "../other" }),
    /foreign_file_rejected/,
  );

  // Symlink escape rejected
  const outside = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "kantent-outside-")),
  );
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, "secret.txt"), "foreign-bytes");
  fs.symlinkSync(
    path.join(outside, "secret.txt"),
    path.join(revDir, "escape.txt"),
  );
  assert.throws(
    () =>
      assertSafeStudioArtifact(
        root,
        `review/studio/${story}/${rev.slice(0, 16)}/escape.txt`,
      ),
    /symlink-escape/,
  );

  // Stale revision rejected
  assert.throws(
    () =>
      inspectStudioPackage(root, { story, expectedRevision: "c".repeat(64) }),
    /stale_revision_rejected/,
  );

  // Stale worker lease rejected
  const lease1 = await claim(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 1000,
    ttl: 500,
  });
  const lease2 = await claim(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 2000,
    ttl: 5000,
  });
  assert.notEqual(lease1.generation, lease2.generation);
  assert.throws(
    () =>
      inspectStudioPackage(root, {
        story,
        expectedLease: { ...lease1, now: 2100 },
      }),
    /stale_worker_rejected/,
  );
  assert.equal(
    inspectStudioPackage(root, {
      story,
      expectedLease: { ...lease2, now: 2100 },
    }).revision,
    rev,
  );

  // Tampered MP4 bytes rejected
  fs.writeFileSync(
    path.join(revDir, "video.mp4"),
    Buffer.from("tampered-video"),
  );
  assert.throws(() => inspectStudioPackage(root, { story }), /hash-mismatch/);
});

test("Task 3.4 & 3.5: interrupted worker resumes on successor with single package, 0 duplicate voice/cost/post, and integrates with lifecycle registry", async (t) => {
  const { root, story, rev } = studioFixture(t);
  let voiceCalls = 0;
  let renderCalls = 0;

  // Worker 1 starts, saves voice checkpoint, then dies before finishing
  const w1 = await claim(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 1000,
    ttl: 500,
  });
  assert.equal(w1.status, "claimed");
  voiceCalls += 1;
  await checkpoint(root, w1, "voice-verified", null, 1100);

  // Competing worker while w1 lease is active is blocked (busy)
  const competing = await executeFencedStudioJob(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 1200,
    ttl: 500,
    runStage: async () => {
      voiceCalls += 1;
      return {};
    },
  });
  assert.equal(competing.status, "busy");
  assert.equal(voiceCalls, 1);

  // After w1 TTL expires, Worker 2 takes over from checkpoint without regenerating voice!
  const w2 = await executeFencedStudioJob(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 2000,
    ttl: 5000,
    clock: () => 2100,
    runStage: async (lease, save) => {
      assert.equal(lease.checkpoint, "voice-verified");
      renderCalls += 1;
      return save(
        "package-verified",
        { revision: rev, voiceCalls, renderCalls, published: false },
      );
    },
  });
  assert.equal(w2.status, "completed");
  assert.equal(voiceCalls, 1);
  assert.equal(renderCalls, 1);

  // Late write from dead Worker 1 fails closed
  await assert.rejects(
    () => checkpoint(root, w1, "late-write", { rogue: true }, 2200),
    /Stale/,
  );

  // Duplicate identical request reuses exact verified result without running again
  const duplicate = await executeFencedStudioJob(root, {
    id: story,
    language: "ru",
    input: { rev },
    now: 2300,
    ttl: 5000,
    runStage: async () => {
      renderCalls += 1;
      return {};
    },
  });
  assert.equal(duplicate.status, "reused");
  assert.equal(voiceCalls, 1);
  assert.equal(renderCalls, 1);

  // Cloud lifecycle registry dispatch works through studio adapters with exact owner gate
  const adapters = createStudioLifecycleAdapters(root, {
    now: new Date("2026-12-28T16:15:00Z"),
  });
  const dispatched = await dispatchLifecycle(
    {
      capability: "recover_existing_job",
      payload: { story, expectedRevision: rev },
    },
    {
      actor: {
        transportVerified: true,
        ownerId: "kantent_owner",
        scopes: ["kantent.recovery.write"],
      },
      adapters,
      verifyGate: async (ctx) => ({
        allowed: true,
        ownerId: ctx.ownerId,
        digest: ctx.digest,
        capability: ctx.capability,
        evidenceId: "verified-recovery-gate",
      }),
    },
  );
  assert.equal(dispatched.state, "completed");
});

test("MCP evidence requires every checked file, matched master, voice, language and decoded review", t => {
  const {root,story,revDir}=studioFixture(t);
  const target=path.join(revDir,"verification.json");
  const base=JSON.parse(fs.readFileSync(target,"utf8"));
  for (const change of [
    {files:{}}, {files:{...base.files,"video.mp4":"e".repeat(64)}},
    {language:"tg"}, {name:"foreign.ru"}, {dispatchAuthorized:true},
    {decoded:{...base.decoded, fullDecode:false}},
    {decoded:{...base.decoded,technicalVerdict:"FAIL"}}
  ]) {
    fs.writeFileSync(target,JSON.stringify({...base,...change}));
    assert.throws(()=>inspectStudioPackage(root,{story}),/incomplete_or_mismatched_review/);
  }
});

test("worker cannot backdate a checkpoint or report completion before durable storage",async t=>{
  const {root}=studioFixture(t);
  let time=1000;
  const job={id:"clock",language:"ru",input:{n:1},ttl:500,clock:()=>time};
  await assert.rejects(executeFencedStudioJob(root,{...job,runStage:async (lease,save)=>{
    time=2000;
    await save("late",{done:true},1001);
  }}),/Stale/);
  await assert.rejects(executeFencedStudioJob(root,{...job,runStage:async ()=>({done:true})}),/missing_final_checkpoint/);
});

test("Task 3.4: buildRoleHandoffRecord binds verified artifacts, preserves owner style, returns missing creative parts to author, and rejects foreign or stale inputs", async (t) => {
  const { root, story, rev, files } = studioFixture(t);
  const videoRel = `review/studio/${story}/${rev.slice(0, 16)}/video.mp4`;
  const ok = buildRoleHandoffRecord(root, {
    role: "qa",
    holder: "qa-agent",
    until: 9000,
    artifactPath: videoRel,
    expectedSha256: files["video.mp4"],
    costUsd: 0,
    stageStatus: "approval-pending",
    nextAction: "owner-preview-review",
  });
  assert.equal(ok.op, "finish");
  assert.equal(ok.outputDigest, files["video.mp4"]);
  assert.equal(ok.stageStatus, "approval-pending");
  assert.equal(ok.costUsd, 0);
  assert.equal(ok.publicationAuthorized, false);

  const returned = buildRoleHandoffRecord(root, {
    role: "director",
    holder: "director-1",
    brief: {
      lane: "owner",
      language: "uz",
      platform: "instagram",
      topic: "Tungi poyezd",
      style: "minimalist qog‘oz teatr",
    },
    missingCreative: ["shot 2 hand prop"],
    costUsd: null,
  });
  assert.equal(returned.op, "return-to-author");
  assert.equal(returned.targetRole, "writer");
  assert.equal(returned.stageStatus, "blocked");
  assert.equal(returned.costUsd, null);
  assert.equal(returned.brief.topic, "Tungi poyezd");
  assert.equal(returned.brief.style, "minimalist qog‘oz teatr");

  assert.throws(
    () =>
      buildRoleHandoffRecord(root, {
        role: "render",
        holder: "runner-1",
        artifactPath: "../etc/passwd",
      }),
    /foreign_file_rejected/,
  );
  assert.throws(
    () =>
      buildRoleHandoffRecord(root, {
        role: "render",
        holder: "runner-1",
        expectedRevision: 3,
        actualRevision: 2,
      }),
    /stale_revision_rejected/,
  );
  assert.throws(
    () =>
      buildRoleHandoffRecord(root, {
        role: "writer",
        holder: "author-1",
        brief: { lane: "owner", topic: "", style: "x", language: "uz", platform: "ig" },
      }),
    /owner_order_missing_topic_or_style/,
  );
});
