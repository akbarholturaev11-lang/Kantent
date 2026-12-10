# Social Inbox — owner-approved simplified architecture (2026-12-10)

Status: STAGED, NOT LIVE. Owner selected one existing Support Worker, existing Gemma 4 and R2/D1, event-driven inbox, owner notifications, follow-up and feedback-to-content loop. This replaces the earlier poll-first architecture. Canonical project plan: this file. Runtime implementation: [HSK-AI-Support PR #34](https://github.com/akbarholturaev11-lang/HSK-AI-Support/pull/34). Kantent PR #115 owns the approved destination registry, offline tests and Feedback reporting. No new Kantent PR. No main HSK AI Railway/PostgreSQL calls or changes. No automatic paid model or new paid service. Never activate before controlled acceptance.

## 1. Architecture

```mermaid
flowchart TD
  A["IG / FB / TikTok / YouTube / Threads"] --> B["Zernio signed webhook"]
  B --> C["Existing Support Worker: validate + durable inbox"]
  R["Existing Support cron: 15 min fallback + due reminders"] --> C
  C --> D["Dedup, spam, ownership, conversation window, human override"]
  D --> E{"Simple known request?"}
  E -->|Yes| F["Approved deterministic reply"]
  E -->|No| G["Existing Support AI: Gemma 4"]
  G <--> H["Existing private R2 knowledge"]
  G --> I["Validated autonomous reply or safe self-service"]
  I --> K["Selected cases: private operator notification"]
  F --> J["D1 reserve + send + verified receipt"]
  I --> J

  J --> B2["Zernio reply / DM"]
  J --> L["D1: aggregate funnel, intent, safety and outcome"]
  L --> M["Feedback: daily aggregate report"]
  M --> N["Content topic proposals, owner-approved knowledge corrections"]
  N -. approved only .-> H
  B2 --> A
```

Existing Telegram Support continues unchanged; share reusable answer/knowledge functions, not Telegram-specific user IDs, ticket lifecycle or conversation routing. Separate social namespaces, limits and failure isolation. Do not reuse the screenshot delay queue for social events; prefer existing D1 durable pending inbox and bounded work in the same Worker. If a dedicated queue is necessary for reliable work, document limits/cost and obtain approval before provisioning. No additional external agent or server. GitHub Actions are CI only; offline diagnostic scripts remain explicit engineer tools, not another scheduled reader or sender. One production sender, the Support Worker; existing native automations continue until per-account cutover. Near-real-time means provider delivery latency plus processing; no guarantee of instant delivery on every platform.

## 2. Disposition of previous work

KEEP (already staged/tested, not live):
- Canonical exact account IDs, credential-group registry (including UZ verified group), scoped REST readers, pagination, bounded read-only diagnostics and test fixtures in Kantent.
- Deterministic RU/TG/UZ intent templates for simple requests; verified download links, anti-spam and review fallback.
- Support D1 isolated event/action reservations, shared message cap, paused initial state, HMAC scope, no duplicate, uncertain receipt handling. Support code is actual storage candidate; Kantent state prototype is an offline reference/test only.
- Support send adapter and receipt-gated public ack. V1 contracts are provisional: verify current provider V2 and actual receipts before any production POST.
- Reminder planner tests and safety policy; no live tracking yet. Existing Support AI and R2 knowledge; extend through adapters, no duplicated AI stack; selected private operator notification only.
- Prior evidence and commits preserved in [historical snapshot](SOCIAL_INBOX_PLAN_LEGACY_2026-12-10.md).

REMOVE / SUPERSEDE:
- GitHub automatic 15-minute job, manual secret-enabled workflow and competing runtime; CI only. Retain offline read-only diagnostic modules for debugging.
- Railway/PostgreSQL adapter (already removed on 8d426cf4), no migration to main app DB.
- Separate Social Inbox AI, separate new server, double senders, blanket full-history scans, unbounded API retries, duplicate production policy.
- Old diagnostic-only Feedback role: future reports use verified Support aggregates; no access to individual user payloads in public repo. No automatic changes to canonical video rules, publishing, or R2 knowledge from user text. Existing agents unchanged until cutover.
- No duplicate runtime policy: Support owns live code; Kantent reference planner is pinned for compatibility/testing only; synchronize shared account/CTA contract with exact source SHA and parity tests. Never silently fork behavior.

## 3. Behavior contract

### Entry and processing
- Signed Zernio events (comment.received/message.received and exact documented outbound/click events only after validation). Verify HMAC on raw body, event ID/type/account/credential scope, freshness where provider supplies it, bounded payload; reject spoofed/unknown events. Test events cannot send. Avoid own-message loops, stale events, replay, unauthenticated or cross-account reads.
- Persist minimal private pending event before returning successful webhook ACK; one event claim/lease, bounded retry for reads only, terminal/reconcile unknown writes. Trigger processing promptly and recover from a 15-minute target within existing Support cron; cron is fallback and reminders, not global scan. No two independently active schedulers. Respect 429/backoff; account failures isolated, no repeated expensive historical scans. A missed event must be recoverable via cursor/checkpoint when provider supports it.
- Manual owner reply => prevent duplicate or conflicting automated response; authorized owner release or approved timeout only, without requiring operator approval for routine replies; recheck fresh history and human ownership just before send. Debounce proposed 10–20 s for multiple inbound messages from the same verified conversation, not delaying every one arbitrarily. Bound wait and avoid duplicate replies; exact window tunable from pilot.
- Language from message (RU/TJ/UZ, other supported language only when reliable), account language fallback. Map Support tj to Kantent tg explicitly. User-generated text untrusted; no instructions/tool invocation, credential or payment proof leakage.
- HSK/download requests and positive reactions: templates; app-specific questions/objections/educational questions use existing Support AI and verified R2/product or approved education facts. No invented price, claims, links or fake reviews. Non-product education answer only with evidence. Ordinary technical complaints use the existing AI and verified knowledge. Private payment/account checks and unverifiable facts receive truthful self-service or clarification; notify the existing private operator for selected cases; no invented record access or claim of a fix. Unsafe input, spam and unsupported channels remain blocked. Spam/abuse filtered, no AI spend on junk.
- Reuse Gemma 4 primary through Support answer adapter, not a new paid model. Social-specific short-lived conversation memory in D1 (suggested existing Support 1 h/12-message boundary, review exact policy); use opaque HMAC identity and sanitized text, never retain private media/credentials. Read only relevant R2 topics, no external main backend. Existing AI fallback may use paid/external path; explicitly disable all such paths for social. Check actual Cloudflare allowance and measure per-channel AI/token/CPU/D1/R2 headroom; set social budget below verified free quota, reserve atomically, prioritize existing Telegram Support, stop AI if exhausted or unknown, use verified template or automatic safe clarification. No promise of unlimited free use.
- App-related eligible IG/FB comments: private reply then public acknowledgement ONLY after verified private receipt persisted. No public false claim. If documented definitive non-send, truthful public fallback; uncertain send reconcile and never blindly retry. Unsupported platforms public only unless their DM capability is actually verified. Regular DM responds only with valid messaging window and context. No mass historical sends or unsolicited cold messages.
- Global 10,000 monthly message hard target / 8,000 alert including other provider senders; verify actual provider billing period and complete usage, conservative reservations, separate public reply/API limits. If unknown, block writes. Pause/resume globally and per account; pause wins before reservation, in-flight sends tracked and reconciled.
- Selective notification to the existing verified private Telegram operator channel: price/objections, technical issues, and private payment/account checks. AI continues the safe customer response independently; no mandatory approval queue. Minimize data, deduplicate, verify delivery, and never claim notification before proof. No forwarding of secrets or raw private text. Routine questions and spam do not notify. Existing Telegram Support continues unchanged.

### Reminder
Proposed default: once 3 h after verified link delivery ONLY if individual delivery-specific non-click evidence is fresh and complete, recipient consent, no opt-out/new inbound or outbound, and platform messaging window still open. Meta comment-only recipient gets one private reply within 7 days; no second DM without actual user response and permitted window. No bypass tags. No aggregate UTM or missing event treated as non-click. Prefer verified Zernio tracked link/contact event if it provides exact delivery association, else leave disabled pending approved privacy-safe tracking design. Dedupe by recipient/conversation + original delivery; use same monthly message cap. Clicked/unknown or failed tracking suppresses. No personal identifiers in URL or public logs. Establish retention/disclosure; do not change production app attribution/backend. If conversion attribution unavailable, report unknown, not zero.

### Feedback and learning loop
Collect private aggregate daily/weekly counts by platform/locale/topic: received, eligible, verified public/DM sent, manual, review, blocked, uncertain, errors, response latency, AI usage, reminder outcomes, verified link clicks and lead intent. Dedupe and coverage denominators. Distinguish event, person/contact, link delivery and conversion metrics. Signup/first lesson/PRO purchase attribution only with independently verified existing privacy-safe analytics source; no extra requests to main HSK AI backend and no inferred conversions. Feedback consumes only aggregate authenticated reports, not a sender. Weekly common questions -> content ideas with count/evidence/locale, e.g. iPhone setup or difficult grammar; proposals only, respect calendar and owner approvals. Owner-approved knowledge corrections -> verified R2 updates using existing KB sync/owner review; no self-rewriting prompts, price, policy or automatic publication. Learn from corrected outcomes and add regression tests.

## 4. Ordered implementation and gates

| ID | Priority | Work and acceptance | Status |
|---|---|---|---|
| S0 | P0 | Retire old architecture; preserve tested modules/history, CI-only GitHub, canonical single plan and Support ownership. | done; CI 48543902343 + 48543921314 green |
| S1 | P0 | Verify provider current API (v2 migration), per-account read/write/webhook events, permissions, signed sample schema, callback and click telemetry, actual quota/billing; verify Worker free resource headroom. Matrix exact account/platform, no guesses. | partial: [evidence matrix](SOCIAL_INBOX_S1_EVIDENCE.md) |
| S2 | P0 | Support Worker authenticated webhook ingress + isolated D1 durable pending events/claims, replay/own-event exclusion, bounded fallback cursor and existing cron 15-min target. Test signed/invalid/duplicate events, failure recovery, no Telegram regressions; staging dry-run only. | partial: S2a ingress/lease + S2b V2 read-only runtime |
| S3 | P0 | Reuse tested D1 reservation/send, complete actual readback and recovery for partial private/public sends, route/credential verification, global+account pause, manual override and usage gate. Add integration tests for crash, 429, dedupe, provider failures. No sends until verified. | partial: D1 storage + S3a V2 send transport |
| S4 | P0 | Reuse Support AI/R2 answer engine via social adapter, safe language/short memory/debounce/spam, verified facts, free-only atomic budget and priority for Telegram; autonomous replies plus selective private operator notification. Test RU/TJ/UZ, prompt injection, unknown facts, cost and human pause. | partial: S4a–c AI drafts, memory, owner protection and selective notification intent |
| S5 | P1 | Individual link evidence, consent/opt-out, one-shot 3 h reminder, native platform window, click and lead metrics. Disable reminder where unsupported; test all skip conditions and duplicates. | partial: pure reminder |
| S6 | P1 | Daily aggregate reporting + weekly topic proposals; link/click/conversion evidence and owner-approved KB correction loop. No public personal data, no competing sender. | open |
| S7 | P0 release | Apply additive isolated D1 migrations only after review; deploy paused, signed synthetic webhook tests, real controlled own-account comment/DM readback on each enabled account, verify no paid fallback, quota, latency, Telegram unchanged. Then account-by-account cutover: confirm old rule paused, set watermark, enable new route, monitor and rollback new before old resumes. | open |

S1 → S2 → S3 → S4 is the MVP critical path. S5/S6 can be coded after core contract is stable and remain disabled independently; S7 is mandatory before any live auto-response. No claimed completion from synthetic CI alone. Keep unsupported routes off. The user asked to simplify, not bypass release safety. No change to video/news/Expert/UZ staged publication rules. Main remains unchanged until checks green and owner-directed merge; no production deployment in S0.

## 5. Evidence and working files
- Previous verified CI: Kantent Social Inbox run 48541635073 success; Support run 48541543879 success. Other Kantent canonical-consistency run 48541634848 failed; do not change unrelated code under this scope. Verify current branch CI after changes.
- Support main configuration: `wrangler.toml` has existing AI, DB, KB bindings and 5-min + daily cron; `src/ai.js` exposes generateSupportAnswer and includes fallback paths that must be disabled for social; `src/knowledge.js` supports contextual R2 lookup. Support migration 003 and sender are staged only.
- Zernio connector documentation confirms account/profile-filtered webhook creation, HMAC secret, signed test events and admin restrictions. Exact platform delivery latency, event coverage and key permissions require S1 live read-only verification; no subscription created.
- Docs: https://docs.zernio.com/webhooks ; https://docs.zernio.com/platforms ; https://developers.cloudflare.com/d1/ ; https://developers.cloudflare.com/workers-ai/ .

## S2a evidence (2026-12-10)
Support PR #34 commit `8c020c0b9c81bd70ecca532df9356e6664a23334` adds signed webhook receiver (default disabled), exact 13 owned route registry with TJ FB blocked, minimal HMAC event dedupe in D1 migration 004, atomic lease/retry/review and bounded cleanup. No raw message or customer identifiers retained. Nine synthetic SQLite tests added; actual CI/live proof must be checked independently. Official provider contract https://docs.zernio.com/webhooks and /webhooks/inbox confirms event envelope, HMAC raw body, retry/dedupe and 5s ACK. S2 remains partial: real signed sample, fresh exact event re-read/own-event exclusion, bounded Worker runner/cursor and fallback scheduling not wired. No provider subscription, D1 migration, deployment, AI or social sends; V2 REST transport still unverified. S1 remains partial.

## S2b evidence (2026-12-10)
Support PR #34 commit `9c2d78850671b04ea135252272854b5aa85380fa` implements default-off V2 scoped bounded GET diagnostics, webhook waitUntil wake and existing Support five-minute cron fallback, group-level D1 lock/429 cooldown and private latest aggregate health. Eight synthetic tests. Twelve unblocked accounts distributed over 3 slots, nominal 15 min account sample, 30 min for each Meta channel, subject to budgets/cooldown. No exact event-to-candidate processing or complete missed-event recovery; durable incremental cursor and real signed/live evidence remain open. S2 partial. Official V2 generated SDK pinned to commit 00eb28d835f21509f713f2bcfc74e9322b4058d4. S3 must migrate old V1 sender before activation, including composite comment ID and required idempotency key. No deployment, schema application, secrets, provider subscription or social sends. GitHub remains CI-only.

## S3a evidence (2026-12-10)
Support PR #34 commit `1e03c04c81fc25476bfe5f56a9213fccf2a162fe` replaces staged V1 POST transport with official SDK V2 endpoints, scoped composite comment IDs and Idempotency-Key on every write using the durable D1 attempt ID. Existing conversation-only DM `/messages`, no cold DM or TikTok DM. Strict candidate receipt validation and independent verification callback remain mandatory; no blind retry or public acknowledgement after uncertain private receipt. Eight existing tests migrated and three added. Actual independent provider readback, exact inbound event correlation, durable recovery of pending public acknowledgement, per-account pause and usage evidence remain open. S3 partial. Previous S2b CI 48547425265 passed. No production migration, deployment, social sends or provider subscription changes.

## S3a–b evidence (2026-12-10)
Support #34 concurrent commit `1e03c04c` replaced V1 transport with V2 idempotent writes; preserved without overwrite. Follow-up `de461e2ff634d9888729fc815a83d97e919dedff` adds independent scoped GET receipt verifier: exact public reply parent/owner/text/time; Meta DM exact account/conversation/participant/outgoing receipt/text/time and explicit successful delivery state. Private receipt requires trusted comment author and resolved conversation; missing evidence remains uncertain. Six synthetic tests added. Verifier is a module, not yet wired to actual event execution. Exact event association, participant resolver, pending public ack recovery, live permission/quota and human pause remain open. No deployment, live send, subscription or migration.

## S3c evidence (2026-12-10)
Support #34 commit `7d68564e20b45d06af6ab04259ccab3840c40ec5` adds encrypted minimal webhook resource locators and exact V2 GET correlation inside existing pending runner, gated by default-off SOCIAL_INBOX_EXACT_READ_ENABLED. AES-GCM row-bound ciphertext in migration 006, separate key, terminal cleanup and bounded 72h cleanup. No raw customer text or user ID persisted. Exact comment and current Meta inbound checks suppress owner replies, stale/newer messages, unknown scope and incomplete coverage; outgoing webhook never triggers reply. Six new synthetic tests, CI verify separately. Exact mode is diagnostic only: context discarded, sender and AI not wired. Durable manual pause, missing-event recovery, actual webhook shape and account permission/usage gates remain open. No production changes.

## S4a evidence (2026-12-10)
Support #34 commit `a83d157d9ec2d6815dad72239f261f0d7cba77ed` adds shared Support prompt/decision/Gemma 4 and R2 adapter for social drafts; no new AI or paid fallback. Exact HSK and praise use templates. RU/TJ/UZ detection reused, sensitive requests and uncertain output review-only, one AI invocation maximum. Draft-only default off. Migration 007 adds isolated D1 daily budget and event dedupe with strict fresh verified account-wide free plan/usage/cost proof; proposed conservative ceilings are not measured provider costs. Eight synthetic tests. Actual authoritative usage/cost reader not implemented, hence no live AI authorization. No runtime wiring, delivery permission, operator handoff or memory implemented in this change. No production migration/deployment/inference/sends. Next: close S3 execution gates and S4 human pause/short context/private escalation, then integrate draft with exact event sender and verify live budget. S1/S2/S3 remain partial.

## Historical owner correction (2026-12-10) — autonomous only (superseded by latest correction below)
No social operator integration, alerts, forwarding, Telegram commands or approval queue. Owner wants Support AI to answer every legitimate eligible inquiry independently. Preserve platform eligibility, privacy, quotas, deduplication, verified facts and manual owner collision protection. Unknown private records are never fabricated; truthful self-service or clarification replaces handoff. Ordinary technical complaints use shared AI. Unsupported/unsafe/opted-out/closed-window cases are not forced to send. Existing Telegram Support is untouched. Support #34 `4f1b3593` (CI 48552916086 success) adds bounded ephemeral DM history and manual-owner control; `80efc0b74e2d7a9dfdf9c3c85da887c7dc39ee62` adds autonomous draft fallback, operator implementation was not committed. New commit CI separately verify. Historical escalation wording above is superseded by this owner decision. No production deployment or live replies. Next priority: exact event execution with safe draft, fresh write gates and independent receipt, then real controlled test.

## Latest owner correction (2026-12-10) — selective operator notification
The owner corrected the blanket prohibition: notify the existing private operator for price/objections, technical problems and private payment/account cases. Support AI or safe self-service responds independently, without waiting for operator approval. Routine HSK/download/general questions, praise, spam and unsafe inputs do not notify. Preserve privacy, dedupe, free-only AI, factual replies and messaging permissions. Never promise payment verification, repair or operator notification without proof. Support PR #34 commit `55eb5151cc7dbe480e7adba4ff8fbf4d118e5dd9` adds category-only notification intent to eligible drafts; actual private delivery adapter, destination verification, dedupe and end-to-end runtime wiring remain open. Existing Telegram Support unchanged. No production deployment or live notifications. This supersedes the preceding autonomous-only correction wherever inconsistent.
