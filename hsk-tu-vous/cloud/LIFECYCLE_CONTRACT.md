# Kantent cloud lifecycle capability contract (Phase 1.4 draft)

This source-only contract is stacked on the dedicated OAuth/Passkey draft #138, exact parent 0244d7325d709a926b730f988651f1b2efe7ee6a. **Not deployed; no cloud tools or new scopes are activated.** The owner wants AI to control the complete workflow, not a permanently review-only system. Implement that by wiring existing canonical operations, not by returning fake status or replacing the existing product systems.

## Acceptance map

`scripts/cloud-lifecycle-registry.mjs` enumerates every actual canonical `scripts/mcp-server.mjs` registration (38 at this revision) with stage, effect, required owner scope, route, gate, canonical source entry point and execution mode. Its regression scans source and fails on a missing or extra registered tool. Seven explicit additional contracts are future adapters to existing sources; their names are not misrepresented as already registered tools.

| Stage | Canonical route | Required live gate |
|---|---|---|
| Planning, script and CTA | Calendar/planningBuffer, skill router, existing editorial source and MCP validation; exact language/content revision | Scoped source reader or durable writer; change only review copies, preserve edits and invalidate affected hashes |
| Voice, word cues and captions | Existing approved locale/voice, Gemini/Fish/Whisper routing, exact MP3/WAV and SRT/VTT import | Private runner, exact source/voice/profile/cue hash; UZ local Whisper or block, no paid fallback; owner proof for voice choice/model/sample changes |
| Montage, render and preview | Remotion `render-episode.mjs` / `render-platform-videos.mjs`, semantic/live-event, MotionKit/SoundKit, cue/frame review and existing export audit | Verified private runner + exact package, approved source, QA; no re-synthesis of good takes; no rewriting approved/published packages |
| Standalone existing promo | `videos/hsk-ai-explained` and `videos/hsk-ai-pro-15s` use HyperFrames 0.8.107; `videos/hsk-ai-voice-promo` 0.8.148/custom render script | Preserve existing engine and skill router. Changing existing Remotion to HyperFrames remains explicitly owner-approved; package `publish` scripts are not callable by this contract |
| QA and recovery | `ai-scene`, `ai-media-audit`, `ai-operations`, `ai-repair-budget`, existing job/checkpoint/lease discipline | Exact owner scope, runner/receipt/source fence; bounded retries, no paid fallback or cancelling provider jobs as a side effect |
| Preview approval and scheduling | `approve_video_package`, Expert approval, `publication-ledger`, `zernio-approved-publish`, exact account/locale/settings/approved hashes | Exact actual owner consent plus canonical publication guard, existing booked slots retained; no auto retries of provider creates without readback; no second scheduler |
| Analytics | `zernio-v2-analytics` and current feedback, hook/CTA experimentation and learning records | Verified readbacks, same content/account/locale/time cohort, unknown stays unknown |
| Product and support context | `ai-outcomes`, `content-attribution`, `ai-support-readback`, existing product authenticated aggregates | No raw conversations, identities or secrets; no cross-product credentials or duplicate writer |

The main repository already has `openspec/changes/unify-kantent-hsk-growth`: contentIdentity + post ID + version + campaign/link identity, product-specific authenticated aggregate, campaign attribution and Support feedback. Shop/HSK AI remain the data owners. Existing product URLs (including exact Threads `https://hskai.app/download`) and Shop short-link/QR resolver stay unchanged. The current evidence documents source/offline tests and connected-product rollout, not a new cloud connector or complete live attribution. Store/privacy/provenance checking stay with the existing source contracts; no inferred product conversion, no raw user data, no automatic KB writes, no duplicate support reply. Existing Support Worker/KB Sync and one Growth news lane remain separate. Preserve Professional RU publication gap policy and current Jan 4–10 HOLD; this draft cannot alter reservations, enable a scheduler, schedule/post or retry. Future publication adapter must call existing exact approval/reservation/connected-account and receipt reconciliation, honor active hold and fail closed on missing evidence.

## Executable source-only contract

- `describeLifecycle` needs verified transport claims and exact named scopes; configured does **not** mean available.
- `dispatchLifecycle` accepts only a named capability, bounded JSON payload and optional opaque authorization reference. Owner identity comes from verified transport, never tool arguments. No arbitrary shell or endpoint, no credential output.
- Each canonical adapter must validate through existing exact input schema (artifact imports require typed owner-private immutable artifact references translated by the runner), probe its real availability, and use a trusted policy proof bound to owner/capability/content digest when required. No scopes are added to the OAuth draft by this module.
- Reads project only privacy-safe canonical result descriptors. Writes go through a durable queue adapter; accepted state requires matching owner, digest and durable job ID. The module makes no fake queue, provider API call, publication, storage mutation or local render by default. A missing adapter, gate, real runtime proof, scope or receipt returns explicit blocked/unavailable/rejected.
- Preserve source/canonical scopes: ordinary authorized work is not a new owner prompt; explicit owner sample/package consent, new paid calls, risky changes and publication still require their existing rules. Proof callback must derive from verified immutable records, never a caller boolean. Do not store token values or private payloads in a log.

## Implement + gate remaining real functionality

1. Merge/QA the parent auth, then wire a versioned owner authorization scope expansion with discovery tools for these capability descriptors. Opt-in installation/owner Passkey and exact verified session remain a live gate. Existing preview jobs remain compatible, not silently widened.
2. Add a new durable lifecycle job schema/version with owner/capability/digest, exact source revision and immutable private input/output hashes, stage/lease/fence, existing checkpoint/cancel/recovery and receipt semantics. Do not coerce the preview-only v1 stages. Only one claim/dispatch per owner+digest protects retries; all worker completions must be fenced. Bind adapter validator, policy proof and runtime probe to verified server-side records.
3. Implement control-plane adapters from canonical read/write modules and approved repo snapshots/R2 refs. Reuse the local MCP tool input contracts and translate artifact IDs to safe runner-owned scratch paths. Keep source files, status and existing review packages intact; publish nothing from job recovery.
4. Implement private Linux runner adapters for voice/captions/montage/QA/preview. Verify exact node lock, Chromium/FFmpeg/CJK, approved Whisper model and same-language voice. Existing synthetic #136/#137 prove portability only. Compare exact approved reference with actual private renderer, frame/cue/audio/codec/loudness and independent visual/semantic QA before production. Do not put private real media on public CI.
5. Bind provider analytics and publication to existing Zernio connector and same account mappings; only exact published-package owner approval and active schedule guard can write. Reconcile existing bookings and unknown outcomes, avoid duplicate reservations/posts or reissuing an ambiguous create.
6. Bind Shop, HSK AI, Support through their already authorized product/aggregate contracts. Missing connected account or unverified source remains unavailable; do not create parallel account/customer databases, scheduler, or support inbox.
7. Exercise a complete no-publish owner-approved canonical lesson in private staging: plan → script → existing voice/import → cues → montage → actual QA/preview → approval proof → publication dry admission (no live create) → provider readback fixture → product aggregate → resume/fence recovery. Independently test live separate owner auth, canonical backend, exact connected accounts, actual quality parity and any authorized live publication later.

## Source-only acceptance

Run from hsk-tu-vous:
```sh
node --test scripts/ai-cloud-lifecycle-registry.test.mjs scripts/content-attribution.test.mjs scripts/ai-outcomes.test.mjs scripts/ai-support-readback.test.mjs scripts/professional-coverage.test.mjs scripts/skill-router.test.mjs scripts/zernio-publication-core.test.mjs
```

The registry unit tests use only synthetic adapters/receipts and actual local registration/engine source scan. Existing canonical regression tests exercise attribution, Support, Professional schedules, engine boundary and exact publication gates without real provider calls. They are not a substitute for actual private runner, production account or owner consent verification. No existing workflow, account, publication, source or production code is changed.
