# Local synthetic preview receipt proof (draft)

Stacked on #139. **Not deployed. No private media, credentials, provider requests, paid compute, publish attempt or hosted runner.** This is an isolated executable bridge, not the production lifecycle adapter.

The new `prepare_synthetic_preview` descriptor is explicitly a non-canonical test-only route. It accepts exactly the synthesized fixture's V1 `prepare-review` request, binds source Git commit/tree, fixture and implementation hashes, synthetic no-voice/profile/cue/asset markers, verified transport/scope and fixture policy proof. No user-provided paths, arbitrary shell, content IDs, external media or provider endpoint reach the fixed renderer.

The local SQLite database reuses the unchanged migration 0001 and canonical `SqlCloudJobStore` claim/renew/checkpoint/pause/resume/fence limits. **V1 DB receipts remain labeled simulated.** A separate local immutable filesystem object store uses owner + job digest + SHA paths, exclusive atomic link, file fsync and byte readback. Actual stage manifests are content addressed and their SHA is checkpointed under the active fence. Local result `local-preview-verified` is returned only if:
- all three DB checkpoints/stages are present, ordered and bound to the same owner/job;
- every manifest and actual referenced object hash/size verifies after reopening the database;
- fixed renderer produces H264 1080x1920 30 fps exactly 30 unique decoded frames, no audio, and exact FFprobe JSON rechecks.

The test-only renderer uses the same silent original fixture as #136, pinned repository Remotion CLI and explicit trusted local Chromium path. It does not call production render/package approval/publish or regenerate existing material. A completed SQL control row is not a real preview: result and subsequent completed dispatch must re-verify independent bytes. A stale fence is rejected; tampered bytes prevent resumption even though a DB checkpoint exists.

## Source and local acceptance

Default tests have no render, no provider and no media transfer:
```sh
node --test scripts/ai-cloud-local-preview-runner.test.mjs scripts/ai-cloud-lifecycle-registry.test.mjs scripts/ai-cloud-job-store.test.mjs
```

Opt-in actual synthetic render (manual local or the dedicated standard public synthetic-only CI; never private media):
```sh
npm ci --no-audit --no-fund
./node_modules/.bin/remotion browser ensure
# Set HSK_REMOTION_BROWSER_EXECUTABLE to the verified downloaded executable.
RUN_LOCAL_PREVIEW_RENDER=1 node --test scripts/ai-cloud-local-preview-runner.test.mjs
```

Observed on private Dot Linux, exact source 776d92a, Node 22.24.0, Remotion 4.0.529, exact lock SHA7410c2d541faf7f775cb7db10fae703f1525401877f8c88fb3cbac56f9ce2e68, official Chrome Headless Shell 149.0.7790.0: all 18 control/registry/lease tests passed, including actual local persisted SQLite restart, immutable source/props receipts, duplicate/different-owner fencing and tampered object rejection. The opt-in nineteenth real render test failed before output: Node `os.networkInterfaces()` returned `uv_interface_addresses: Unknown system error 1` in Remotion's loopback-server setup. The sandbox did not permit that interface; no output or preview receipt was fabricated and no security workarounds were attempted. Earlier #136 independently verified actual Linux synthetic Remotion render; that is not an integrated local runner receipt. A permitted private loopback runtime is required to rerun this opt-in test.

The additive workflow `cloud-local-preview-proof.yml` runs only the original silent fixture on a bounded standard public Ubuntu runner, no credentials/provider or artifact uploads. This is a synthetic integration proof, not a private real-content or hosted-runtime claim.

Remaining gates: actual integrated synthetic render acceptance; versioned hosted D1/R2 verified receipt store (V1 remains preview-only/simulated), service-authenticated owner/job/fence routing, actual private runtime, immutable linked input/profile/cues, human/source QA; then delegate canonical full lifecycle adapters with existing product/approval/recovery boundaries. This proof cannot schedule, publish or change Professional reservations. No existing production workflows, migrations or auth Worker changed.
