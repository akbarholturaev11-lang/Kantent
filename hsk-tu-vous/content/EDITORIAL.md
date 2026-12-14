# Platform-native scripts · effective 14 December 2026

**One topic can share facts, not a finished take.** The current calendar, Discovery assignments, product evidence, CTA Lab, verified destination matrix, locked voices and shipping gates remain authoritative. Older “one master voice/video”, profile-link and platform-ending examples are for pre-migration readback only. No new account, API spend, media replacement, comment automation, scheduling or publication is authorized by writing a script.

## 1. Writer (Hafta Rejachisi, Discovery, lesson, ad, series and Expert)

From the studio directory, run:

    node scripts/editorial.mjs packet mei-vs-bu-breakfast-20261214 ru

The same packet is exposed by MCP `native_script_briefs`, the draft and make entry points. Weekly planning reports the packet command per target. Request each language separately. Never manufacture a missing translation or destination; the approved local source must exist. Retain the default languages from the relevant pipeline. Skip protected takes, paused routes and duplicate destinations; reconcile existing receipts instead.

Read `.agents/skills/platform-script/SKILL.md`. Its structured rules are loaded by the compiler and version-bound with the audience, corrections and source. For each eligible account:

- Choose between three concrete openings. Write one self-contained payoff, not “wait until the end”. Match the source scene IDs but change story structure, demonstration, tempo and copy. Walk through each visual against the exact spoken words.
- Lesson: contrast the real mistake with the correct Chinese, then require transfer to a second situation. Ad: show a real, localized product capability and why it helps. An idle screenshot cannot prove a successful action. Series: one decision with consequences and an earned story question. Expert: challenge one belief with a practical demonstration; never replace the locked brand closing.
- Read RU, TG (Tajik) and UZ aloud. Preserve intended nuance, Chinese meaning, approved pinyin sources and proof. Rework literal translations. Do not copy competitors or infer virality from one cross-platform outlier. Compare same-account, like-age public examples when available; separate the mechanism from their words.
- Use `brief.feedback` when choosing the opening. A retired or already-tried failed idea cannot be salvaged by renaming it. Change the source hypothesis via Hook Lab before requesting a fresh packet.

Writers provide natural prose, not provider calls. Submit UTF-8 JSON with `writer`, `briefHashes` (platform → packet's exact briefHash) and `variants` (all eligible platforms). Each variant supplies `hook`, `body` (one line per remaining non-CTA scene), `visual`, `retention`, `caption`, `seconds` per beat, `bridge` and optional `cues` (old to new exact cue). See `editorial/mei-vs-bu-breakfast-20261214.ru.json`. The compiler materializes distinct episodes, posts, CTA registrations, hooks and review templates; it does not pretend an LLM generated text without a writer.

    node scripts/editorial.mjs compose ID LANGUAGE < /path/to/agent-submission.json
    node scripts/editorial.mjs check ID LANGUAGE PLATFORM

Compose creates a new file exclusively. A revision is an explicit reviewed diff in the source JSON, not an overwrite of an approved take. The platform-specific native track lives at `editorial/tracks/ID.LANGUAGE.PLATFORM.json`; its non-CTA lesson text hash, actions, cover, spoken cues and CTA copy must match. A check with blockers exits 2. A missing track, rejected/stale review or unsupported route is a hold, never permission to fall back to a shared MP4.

## 2. Independent reviewer

A second editor reads the source, hears the lines aloud, checks the Chinese, visible evidence and current route, and writes distinct concrete observations under all ten keys returned in `review`. A flaw means `revise`: send it back, change the text or track and repeat. No scoring threshold, author self-approval or automatic pass. The reviewer signs the exact UTF-8 `JSON.stringify(review)` object (before adding `signatureBase64`) with Ed25519; keep the private key outside this checkout and outside the writer. Save only public evidence at `editorial/reviews/ID.LANGUAGE.PLATFORM.json`. Verify with `check` again.

Only a maintainer-approved reviewer may be enrolled via a separately reviewed change to `editorial-reviewers.json`. The pilot public key is scoped to 14–20 December, not a production enrollment or an owner authorization. Reviewers must not be added by candidate scripts. Post-pilot signing requires maintainer key enrollment. A signature attests the source version only; it cannot grant spend or publishing rights.

## 3. Media and owner handoff

Only after a clean independent pass and permitted work on the selected source:

    node scripts/editorial.mjs prepare ID LANGUAGE PLATFORM

Use the returned `HSK_CONTENT_LANGUAGE` and `HSK_EDITORIAL_TARGET` together for **all** subsequent stages. This registers only the approved CTA experiment through the existing append-only lab and creates an isolated review copy. A second prepare of that take is refused. Reuse the matching voice; do not generate paid speech without permission. The normal generate-voice, import-voice and render-episode commands consume the scoped copy, not a sibling or old working episode. Each route owns its audio, STT, cues, cover, MP4, caption and post. Do not use the legacy per-platform ending-only mode. Validate actual word timing, visual holds, pronunciation, product proof, cover and playback before showing the owner.

For lesson/ad, the authored bridge leads into the approved locale's HSK comment action. Never claim a private message, delivery, or clickable comment/description link. Verify live automation and actual delivery on that account before any delivery claim. RU Threads uses a post link only. Series and Expert retain no CTA.

A weekly plan is **not** release authority. New scripts disable unattended shared publication. For a manually reviewed, exact route include the selected status package's `nativeMediaSha256` on its **single** preview target, alongside the exact caption, account, schedule and settings. Only after explicit owner approval, the usual content:approve command archives it. Dispatch uses the same scoped local review directory and existing confirmation; it re-reads the owner archive and checks the signed script, current CTA, target, settings, schedule and actual hashes. No approval file or synthetic test fixture is a live receipt. Existing receipts remain readable.

## 4. Feedback and acceptance

Sync verified provider receipts into the publication ledger. Read its account-scoped observations or place a private normalized Zernio export (`{exported,observedAt}`) in ignored `review/editorial-zernio-export.json`. The next packet uses exact attribution and maturity before applying Hook Lab retry/retire rules. Distinguish total from organic views. Monitor 10K, 50K, 100K verified organic milestones separately; no outcome is guaranteed.

    node --test scripts/editorial.test.mjs scripts/editorial-feedback.test.mjs

Tests exercise actual authored copy with in-memory timing substitutes. They do **not** prove paid narration, real STT, a final MP4, private-message delivery or organic performance. See the weekly review, platform research and live evidence in `docs/audits/`.
