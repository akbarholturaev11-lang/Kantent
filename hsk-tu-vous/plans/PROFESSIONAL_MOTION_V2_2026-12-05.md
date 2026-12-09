# Professional Motion V2 — planning source (not implementation)
Baseline main: ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9. Active root: hsk-tu-vous. Canonical AGENTS.md, AI_RULES.md, PROJECT_MEMORY.md, content/WORKFLOW.md, EDITING_SPEC.md, PROMO_WORKFLOW.md and docs/audits/WORK_CONTEXT.md remain authoritative. OpenSpec is a planning overlay only. No runtime, publishing, audio generation, or activation change. The supplied reference is owner-provided, not stored in GitHub; observations below are sampled visual evidence, not a verified speech/SFX transcript or exhaustive manual frame review. All unfinished tasks remain open. Owner decision 2026-12-09 reactivates M4 as a separate, non-blocking implementation workstream; prior deferral is historical.

<!-- artifact: proposal -->
# Proposal
## Why
Existing professional motion is primarily an illustrated lesson feature and current semantic selection is partly positional/hash-based. Improve intentional editing across all four formats without rebuilding the renderer or compromising proven content and publication contracts.

## What Changes
- Add a review-only unified semantic shot/motion plan on the existing verified voice/cue timeline; expand existing camera, shot, graphics, kinetic type, transition and audio adapters only where evidence shows a gap.
- Adapt lesson, advertisement, series-part (short/serial) and Expert routes to their own editorial goals and safe defaults. Preserve existing independent premium HyperFrames routing.
- Establish identical-input V1/V2 real-render comparisons, measurable resource and synchronization gates, human visual QA, and explicit owner-controlled activation/rollback.

- Separately reconcile future CTA and evidence-backed editorial decisions with verified product/provider facts; strengthen Hooks and scripts according to each of the four existing format goals, and review the existing 110 Expert scripts. Preserve Expert no-CTA and historical packages; freeze motion A/B inputs independently. M4 conversion attribution is active as a separate workstream, not a motion gate.

## Capabilities
### New Capabilities
- `semantic-motion-direction`: cue-bound shot selection, composition and coordinated motion across formats.
- `motion-review-and-rollout`: reproducible comparison, protection and approval requirements.
- `evidence-backed-content-effectiveness`: locale/platform CTA truthfulness, format-specific Hook and script quality, auditable editorial claims and existing Feedback observations using existing contracts, not a new runtime subsystem. Advanced funnel attribution is addressed in the separate M4 workstream.
### Modified Capabilities
None (no existing OpenSpec capability inventory in Kantent at baseline).

## Impact
Existing Remotion composition, shared timing compiler, professional motion, semantic adviser, MotionKit, SoundKit, promo and Expert render paths; visual-system and existing canonical policies only. No new runtime service, AI API, dependency, parallel engine or paid assets by default. Existing code behavior remains default until explicit owner activation. Separate marketing scope uses existing CTA Lab, creative formats, promo evidence, Expert editorial queue and Feedback observation contracts; product-side attribution gaps are addressed by the separately authorized M4 workstream, reusing existing HSK-AI-Bot analytics; no parallel analytics system.

<!-- artifact: design -->
# Design
## Context
Baseline main ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9. See Proposal. Source observations:
- scripts/pro-motion-plan.mjs: proMotionActive is limited to enabled, dated explain-actions-v1 illustrated episodes. planShots selects transitions by layout/image/pose travel and hashes beat IDs for hold movement. Camera spring/whip/glide/punch/blur already exist; do not rebuild. visual-system.json#proMotion camera punchScale=.025, holdMaxPush=.045, motionBlurMaxPx=18: these are existing values, not demonstrated causes of weak visuals.
- scripts/motion-design-plan.mjs and cue-timeline.mjs: exact imported word cues, ambiguous or stale cues fail; reuse this authority. EpisodeComposition.tsx dispatches ExpertScene and PromoScene separately before illustrated professional motion; do not replace format-specific content.
- scripts/semantic-shot-adviser.mjs: keyword/context and index-based selection; proposal-only, not direct production truth.
- scripts/motion-kit-cue-plan.mjs: opt-in lesson art only, art-dissolve/art-drift, validated actual audio SHA and reviewed art. scripts/video-component-selector.mjs and src/video-components/MotionKit.tsx are existing reuse candidates.
- SoundKit P2/P3/P4: source brief, exact cue binding and opt-in render; P5 real metrics/P6 owner comparison outstanding per AGENTS. Existing proMotion sound is separate; prevent double SFX. Existing real smoke tests use synthetic audio, not real-voice quality proof.
- Owner supersession 2026-12-06: creative-formats.json#expertPolicy productionEnabled=true, publicationEnabled=true; no CTA, explicit owner voice selection, reserved time and exact preview remain mandatory. Real first RU/TJ voice/preview QA is pending. All nine primary video routes and the two RU secondary Expert routes are enabled; the primary-video weekly autopilot scope includes RU Facebook/Threads, not Expert or V2 activation. Canonical short/serial type is series-part; confirm any separate short route in P0 rather than introducing a new calendar type.
- Owner reference 6274331201624367914(1).mp4: 111.523 s, 512x910, 30 fps. 56 samples at 2-second spacing show 0–6 s hook/cutout/calendar; 6–16 cards/icons/branching; 16–32 phone/UI and contrasts; 32–46 UI/person/composition; 46–60 component grid and comparisons; 60–80 incremental graph/flow; 80–94 scale/time comparison; 94–111 chart and conclusion. Automated scene-score >.12 candidates include 2.50, 5.03, 22.27–22.43, 27, 32.53, 59.03–59.23, 76.83, 79.83, 87.47–87.63, 94.20 and 109.17–109.97 s; not all are confirmed cuts. Technique principles: hierarchy, staged reveal, connector continuity, contrast resets, restrained text emphasis, stable hold for reading. Do not copy palette, character, artwork, layout or infer exact easing/SFX from samples. Full adjacent-frame/cue and audio review remains P0; keep original outside repository and use hash/provenance.

## Goals / Non-Goals
Goals: one semantic decision path and one cue clock; shared reusable primitives, format-specific direction; reproducible before/after review. Separately, align future eligible marketing content with verified delivery, product evidence and audience needs; strengthen format-specific Hooks and scripts, audit the 110 Expert items, and report only existing verified observations without inventing conversion.
Non-goals: changing scripts, CTA, voice, translation, character, publication, experiment goals or calendar **as part of motion comparison**; replacing Remotion, migrating HyperFrames, inventing fake UI or mandatory tracking service; automatically publishing V2. The separate marketing group may propose narrowly scoped future/unapproved editorial and canonical CTA changes only; no rewriting historical corrections, approved voices/media, calendar order, Expert CTA-free policy, TikTok current wording, brand mentions, content goals, agent schedules, paid services or publication permissions. No new agent, API, parallel claim registry or analytics pipeline; no cross-repo code changes outside the separately authorized M4 scope. M4 was separately reactivated by the owner on 2026-12-09: Bio/DM attribution and verified signup/trial/payment joins are in M4 scope only. M4 does not block other work or motion activation; its own tests and CI are mandatory.

## Decisions
1. Reuse-first, one decision and one clock. Codex authors scene intent before voice using existing scene/beat schema and adviser/selector; after import, resolve exact spoken cues through cue-timeline.mjs and existing plan validation. Extend the existing contract only if a proven consumer gap requires it; no second planner, cue schema, registry or AI API. Renderer and sound consume the same resolved plan, with existing version/episode/locale/platform/asset/audio hashes. Select by role, visual subject, evidence, readability, assets and continuity, not index/hash except deterministic ties. Record purpose, focal subject, shot, composition, action, text role, transition, desired hold, optional sound/reason in existing fields where possible. Reject stale, missing, ambiguous or conflicting anchors; use explicit safe static/no-effect when meaning is preserved, otherwise block the review. No compulsory timer/effect count or invented timing. Preserve approval hashes and inspect neighboring shots; fast Hook, readable explanation, meaningful example, focused key insight, unchanged CTA. Confirm consumer graph before editing.
2. Reuse/import rule (part of baseline audit, not a separate subsystem). Inventory live components and the existing vendor-catalog/SOURCES.md, TRANSITIONS_SKILLS_IMPORT.md, skill-catalog, FULL_UI_MOTION_LIBRARY_ADOPTION and SOUND_DESIGN_LIBRARY plans. Main already contains free BoardUI source, three Transitions.dev skills, Beautiful UI reference snapshot, Bencho access notes, HyperFrames/GSAP references and 151 hash-verified CC0 Kenney mirror WAVs; these are not all production-ready. Reuse existing implementation first, improve it second, then selectively download a missing compatible, licensed source/asset from official Remotion/GitHub/other vetted sources if it is simpler than local implementation; create new code only as last resort. Check exact version, license, attribution, deterministic frame rendering, brand/legibility, bundle and render cost; adapt via existing MotionKit/SoundKit/pro-motion and keep vendor material isolated. Record provenance in existing catalogs/lockfiles; no reimport, Pro bypass, wholesale runtime dependency, internet-required render, new paid service or duplicate registry. Follow existing import/engine policy; reuse imported references as references, not as evidence of working components.
3. Unified visual upgrade: extend pro-motion-plan, illustrated-layout, ProIllustratedLessonScene, MotionSlide and SceneTransitions; PromoScene and ExpertScene consume shared primitives only where compatible. Wide/medium/close/extreme/detail/product-UI, eased push/pull/punch/pan, known-coordinate tracking, layered parallax only with separate assets, velocity blur on art not teaching text. No simulated depth or tracking on unsupported assets; static safe fallback. Continuous pose across boundaries; prevent edge exposure, clipping, subtitle/face overlap on intermediate frames. Keep one-line Hanzi, stable teaching card, caption safe band, exact cast vectors, genuine current localized product captures. Reuse existing GraphicScene/actions/MeaningStages/MotionKit and transition primitives as described below; tune central visual-system.json values only for measured gaps, not per-video hardcode.
4. Reuse GraphicScene/actions/MeaningStages/MotionKit where allowed: staged card/icon/number/connector reveals, semantic diagrams, morph only compatible geometry, bounded mask reveal, word-linked emphasis, one dominant focal hierarchy. Do not overlay raw authored primitives on realistic lesson art; choose standalone board/approved illustration/meaning component under current rules. Motion graph settle before next cue; never reveal answer early. No misleading stats. No arbitrary type/camera concurrency; reading time beats decorative effect.
5. Transition family selected by semantic relation, geometry and available duration: match/hard cut, whip, zoom, mask, morph, dissolve; speed ramp visual footage only if verified source and no audio/CTA/teaching timing drift. Existing transition parameters centrally in visual-system.json; add only demonstrated missing tokens, no per-video hardcode. Avoid overlapping transitions and effects at short cues.
6. Reuse SoundKit and existing pro SFX, one selected sound event per intended accent, explicit SILENCE valid, no double mix. Licensed existing library with provenance; no paid generation. Preserve approved source audio bytes, timing and full CTA; mix SFX separately, speech priority, clipping/true peak <= -1 dBTP existing policy, no truncation. P5 objective mix metrics and P6 owner review must pass; listen on phone.
7. Format profiles via existing visual-system and creative-formats ownership; lesson acquisition/readability, ad brand recall/genuine demo, series growth/story continuity, Expert documentary editorial/no CTA. No arbitrary fixed intensity scores; tune against reference and per-format baseline. Motion comparison uses only explicit unposted eligible imported owner-approved Expert voice. The separate Expert production/publication feature flags are enabled; the comparison itself never grants publishing permission.
8. V2 explicit review opt-in only, separate output under existing ignored review area, not official package status or publication ledger. Record plan, source/audio/assets, commit, configuration, renderer and output hashes. Protect approved/scheduled/published history; invalidation of visual approval requires exact new preview. Rollback by disabling review flag/default stays V1; after owner-approved staged activation, revert toggle/config, no destructive migration. No silent fallback claiming V2 success.
9. Lean baseline and comparison (owner-approved): four matched real MP4 pairs, one per existing format (4 V1 + 4 V2 = 8 total mandatory samples), using an eligible locale and original verified voice. Keep each pair's scenario, localized voice, artwork, CTA variant, cue timeline, fps/resolution/encoding and comparable render host/settings identical; reuse matching baseline/pilot outputs. Cover RU/TJ and applicable platform/CTA branches with existing automated regression checks; render additional matched locale/platform samples only when distinct visual/audio behavior, a failed check or unresolved risk warrants it. Missing original voice/assets block the affected mandatory pair; no synthetic substitution or approved voice regeneration. Measure comparable wall time, peak RSS where measurable, output bytes and failures once per arm; repeat only for anomalous or inconclusive results or a material regression. No fixed 120%/115% budget or mandatory repeated runs; investigate material resource increases, optimize or document the trade-off for owner acceptance. Keep existing cue synchronization tolerance (onset within one frame of canonical anchor, intentional SFX pre-roll recorded separately), voice/caption/source hashes, frame duration and CTA boundaries. Structural/synthetic CI is not real visual proof.
10. One practical quality review: compare the four real pairs in full playback at normal speed and phone size; inspect relevant cue and transition frames when checking synchronization, clipping or readability. Use existing decode/bounds and QA utilities where available. Assess semantic clarity, composition, natural motion, rhythm, readability, audio sync and brand; record concrete improvements, regressions and unresolved risks, not numeric ratings or blind labels. Each format must show a meaningful improvement with no material quality/safety regression. The owner alone may accept exact samples; no second reviewer required. After a meaningful visual change, review only the affected sample/segment, reusing valid evidence; rerender affected full output when needed for final acceptance. Resolve defects at root cause, not by repetitive blind retries. No retention claim without actual approved publication and platform analytics; evaluate per canonical content goal and comparable cohort, descriptive if underpowered.

## Marketing evidence and decisions (separate workstream M; source audit 2026-12-05)
Source pins: Kantent main `ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9`; HSK-AI-Bot main `bc66c73c95bdde7b2d48180b5fe4e49ba282e4a2`; HSK-AI-Private-Analytics main `03ce154d8d3a5cc781605b6739ee2591a30231bf`. Refresh all before implementation. Code is not deployment proof.
- CTA: Both `content/cta-lab.json` and `content/locales/tg/cta-lab.json` select Instagram profile-link-download, copySource=offer, automationVerified=null. Authenticated Zernio TJ: connected hskai.tj, active automation 6b0da3fe88cf5417c34af38c, exact HSK, repeat once, linkTracking=true, 1 triggered / 1 DM sent / 0 failed / 2 clicks / 1 unique click (cumulative, not per-post conversion). Button is https://hskai.app/download?utm_source=instagram&utm_medium=social&utm_campaign=bio. RU connector confirms hskai.app connected; automation read endpoint unavailable on RU connector; active rule, keyword, delivery and stats remain unverified. Both TikTok platformVariants use ai-install-guide, keyword null; TJ policy.localizedGuardrails still describes manual HSK/DM; old readbacks/experiments are historical evidence.
- Claims: `content/PROMO_WORKFLOW.md` already defines evidence receipts {id,kind,sourcePath,checkedAt,supports}, claim IDs and verbatim narration binding, documented personal stories, genuine captures/crops and localized planning. Bot `app/services/course_mistake_service.py` and related mistake target/drill code are source candidates; `app/services/pro_trial_service.py` defines pro_trial_7_days with enabled/eligibility/already-used/active-access checks. Verify deployed availability, region/client/eligibility and actual lesson/UI before promoting. No invented outcomes, screenshots, universal guarantees or customer quotes.
- Analytics (historical baseline; revalidate for active M4): Private Analytics `analytics/sources/latest.json` generated 2026-12-05 08:21 UTC (rolling 7 days): 25 anonymous tagged site visits, 86 subscription-entry events, approved payment records with recorded/unknown source null, attribution descriptive_only_no_causal_claim. Different grains; cannot divide into conversion. `analytics/funnel/latest.json` and `analytics/money/latest.json` are aggregate projections, not Instagram cohort joins. `marketing/README.md` says campaign attribution/conversion/spend/A-B outcomes are not independently verified. Bot `app/services/public_site_analytics_service.py` normalizes social source to instagram/tiktok/youtube/other and counts by day+source; cannot distinguish Bio/DM or account/locale. Existing `conversion_funnel_service.py` records trial_started/trial_converted/payment_approved with account/source/payment fields, not proof of anonymous-visit-to-account linkage. Existing OpenSpec analytics-subscription-sources-platform covers same-client subscription/payment source, not social attribution. Current Feedback observation schema (e.g. Instagram RU 2026-12-05) includes total comments, not HSK keyword/DM/conversion.
- Expert: `content/expert-videos-20261202.json` contains 110 items (10 originals + 100 day plans, ten batches). Existing reviews block price/benefit verification for expert-100day-024 and expert-100day-040. $7.90/month and $64.90/year are owner-supplied draft prices, not verified live checkout. Conditional math 7.90×12=94.80; 94.80−64.90=29.90; yearly cheaper from month 9 only if same entitlements, unchanged prices/currency and terms. Initial structured screen flagged other review candidates 034, 042, 049, 069, 074, 079; flags are not proven defects. 001 illustrates sourceUz finalPhrase/UZ script may request contact while RU/TJ production draft and closingMode remain practical-conclusion-only. Full claim-by-claim audit of all 110 and underlying receipts remains M3.

M1. Reconcile existing CTA Lab locale/platform overrides, not global offer or historical corrections. Verify Instagram RU/TJ independently using authenticated account/rule and actual delivery evidence; keep exact HSK comment-to-DM where verified, one immediate action and short checkable reason (receive download link), localized words/cues and honest illustrative visuals. Keep profile route only where applicable, no second ask. RU remains blocked for DM claim until verified; do not disable working automation. In TJ TikTok supersede stale active guardrail only, retain approved AI-install-help words, visuals, routing and history; audit active consumers. Use current CTA resolver, experiment metrics and exact preview approval; future copy changes cannot reuse incompatible audio or regenerate approved takes.

M2. Future eligible drafts reuse existing promo receipt/claim contract or reference its canonical evidence via existing format schema, not a second registry. Focus students arriving in China within a year and students already studying there; concrete situations (campus, daily transactions, study, mistakes), one suitable reason. Preserve existing goals: lesson acquisition, advertisement recall, series-part follows, Expert trust/reach without CTA. Follow, HSK comment, install, eligible trial and purchase have different commitment; stronger asks require stronger verified reasons and actual product/demo or example where possible. Seven-day free PRO trial only when available and eligible; no fluency guarantees or universal access. Statistics require source, cohort/window/denominator and limitations. Owner anecdote requires documented personal-story evidence; no fictional testimonial. RU/TJ semantic parity, localized cues. Calendar Reserve checks new eligible drafts within existing scope; Codex validates real localized visuals, product facts and cue match before paid media. Extend only existing creative-formats, Hook Lab/Discovery, storytellingPolicy, PROMO_WORKFLOW and Expert editorial contracts as appropriate; no parallel rules or new agents.

M2 format-specific editorial acceptance (future eligible drafts only):
- Lesson: Hook addresses a real China-related problem of the target audience; deliver the answer early, reinforce with a concrete example and a self-practice prompt (learning exercise, not a marketing CTA). Preserve existing Hook Discovery, 3,000-view threshold and retry/retest mechanism exactly as currently canonical; no new thresholds or retry policy.
- Advertisement: one primary checkable argument demonstrated through a genuine feature, advantage, workflow, capture or example; avoid generic praise and repeated problem setup. Preserve brand-recall goal, existing brand cues and ending.
- Series-part: begin an interesting event in the opening seconds; establish character goal, meaningful stakes/consequences, intrigue and payoff. Resolve the current promised teaching point and story task; an honest next-part curiosity cue concerns actual remaining story events, not withheld answers or artificial suspense. Preserve existing story continuity, audience-growth goal and CTA.
- Expert: documented founder experience, professional explanation, practical examples and checkable evidence rather than generic advice. Professionalism, trust and reach are the strategic goal; no sales, follow, comment, Direct or other CTA, including in Hook or ending; preserve natural approved brand mentions.
Across formats, every Hook promise must be fully fulfilled within that script; no unsupported promise, fake result, artificial intrigue or unverifiable marketing argument. Preserve current CTA policies (including verified Instagram HSK-to-DM and current TikTok variant), except Expert remains CTA-free. Do not mix format goals or ask for every action.

M3. Audit all 110 Expert items in-place against existing editorial review fields and original/production sources: Hook and fulfilled promise, professional specificity, substance, practical benefit, documented founder experience where relevant, claims/evidence/checked date, time sensitivity, feasibility and action/no-CTA. Preserve IDs, order, topics, original 10, original Uzbek source metadata, agreed brand mentions/orders and current exact reservation, voice and per-post preview gates. Expand the first 10 original short scripts substantively in their eligible production drafts, adding supported explanation, examples, practical takeaways or documented founder experience; do not inflate duration with filler. Target natural 45–55 seconds in both production locales, not a hard length gate or artificial padding. For the other 100, correct only demonstrated editorial defects; no bulk rewrite. Hypothetical scenarios must be explicitly illustrative, never presented as actual customer results. Avoid volatile price, statistics and product details in evergreen scripts without current evidence and a clear reason. Prioritize 024/040: verify actual region/client checkout, entitlements, renewal/cancellation and fees; if unavailable or too volatile, replace future spoken numeric claim/overlay with durable advice to compare current in-app price and usage; preserve topic. Existing block remains until supported evidence or safe correction. Record per-ID pass/correct/blocked, concrete source and minimal diff proposal in existing editorial audit/review fields. Expert professionalism, audience trust and reach are intentional; no sales, subscription/follow, comment or Direct CTA in any production script or closing; preserve approved natural brand mentions. No script edits, recording or activation during planning; no approved/published artifact changes.

M4. ACTIVE — owner decision 2026-12-09. Separate implementation workstream, not a dependency of motion or other marketing tasks. Reuse existing Zernio, publication ledger, Feedback and HSK-AI-Bot analytics; no new scheduler or paid service. Do not mutate live links until receiver and rollback tests pass.

**Verified read-only baseline, 2026-12-09:** All four primary IG/FB HSK comment automations active; RU Instagram 1 trigger/1 send/1 unique click; TJ Instagram 1/1/1 (2 total clicks). Both FB automations report 0 triggers/sends and linkTracking=false; FB zero click counters therefore do not establish zero clicks. Provider source: authenticated comment-automation list, exact RU IG 6b0da248947330ebfd5040b0, TJ IG 6b0da3fe88cf5417c34af38c, RU FB 6b1465988539c6cd1fe19456, TJ FB 6b146599db761b29f0f1fd08; provider updatedAt 2026-12-09 02:32–02:37 UTC. No commenter data collected. All four DM destinations incorrectly share the Bio campaign tag. These are cumulative automation counters, not per-post or signup cohorts. Current product public_site_analytics_service.py aggregates by day and source (no campaign/account key); conversion_funnel_service.py records source, account/payment events but no proven acquisition join. Existing content-attribution.mjs and feedback/CONTENT_TRACKING.md bind verified post/account/locale identities. Bot PR #403 website SEO/measurement overlaps entry points; coordinate before changing shared code.

**Implementation contract:** use existing social/source allowlist, distinguish bio vs comment_dm with controlled campaign values, and use optional bounded account/content identifiers only when provider supports a verified mapping. Keep campaign data separate from client/payment origin. Persist an acquisition association only through a verified consent-compatible session-to-canonical-account handoff; preserve auth/payment/entitlement and attribution precedence. Distinguish visits vs unique accounts, new signups vs existing users, eligible trial starts, unique approved PRO purchasers vs approved payment count, refunds and trial-to-paid. Dedup and keep unknown separate from zero; never infer identity by date or username. Report explicit same-cohort denominator, observation window, coverage and unknowns; post-level conversion only with exact proven linkage, otherwise account/channel level. No raw social commenter identities or contact data in Git/R2 exports; publish only privacy-safe aggregate counts. Reuse existing analytics-integrity checks and R2 export; Feedback reads aggregates and provider evidence without changing editorial or publishing authority. Existing videos/CTA speech and Expert no-CTA remain unchanged. Rollout: validate backend first, then exact four future-facing DM link updates preserving Bio, keyword, copy, reply and repeat policy; verify redirect/handoff and readback, rollback on failure. Do not send a real unsolicited test message or create a paid transaction for validation.

M5. Keep marketing and motion test identities distinct. Freeze identical scenario, localized audio, CTA text/visual/delivery variant, assets and timings for both motion arms; if marketing changes later, create separately controlled comparison, never cross-compare mismatched inputs. Use old CTA in both arms when required by saved voice; no regeneration. Record existing hash/variant and publication state; no retention or conversion promise. Review proposal/design/spec/tasks coverage, minimal code owners, duplicate sources, unresolved evidence and contradictory policy before authorizing implementation. Agent role changes limited to canonical docs, not new automation. Verify M4 remains separate and non-blocking for motion acceptance; M4 attribution deliverables and cross-repo work are validated independently.

## Risks / Trade-offs
[Over-animation] → deliberate holds, readability and meaningful choices. [Incompatible assets] → explicit static/hard-cut fallback or block. [Resource increase] → compare actual resource use once, investigate material regressions, reuse caches. [SFX collision] → single event ownership and audio QA. [Historical changes or auto-publish] → immutable snapshots, separate review and explicit owner approval. [Reference limited sampling] → P0 complete local visual/audio inspection before tuning. [No real voice assets on CI] → synthetic checks only, local owner-authorized real render. [Config drift] → central policy and version/hash checks. [CI success misunderstood] → separate structural, render and owner acceptance evidence.

## Migration Plan
Active marketing M1/M2/M3/M5 is separately reviewable, independent of motion-only baseline/QA; resolve source blocks before related future editorial use, not by changing frozen A/B. M4 is active and non-blocking for this rollout; its product attribution follow-up and tests are tracked separately. Existing Feedback/Zernio operations remain unchanged until verified M4 changes pass their own rollout gates. No new runtime or publication approval here.

Four execution phases (existing P0–P7 scope consolidated, not parallel workstreams): 1. Audit and reusable baseline (P0) → 2. Cue-bound visual and sound improvements in the existing pipeline (P1–P5) → 3. Format integration and protected review (P6) → 4. Shared acceptance, audits and owner rollout decision (P7). Active M1/M2/M3 remain independent editorial work; M5 is the marketing-specific boundary check within the same final audit, not another QA run. Each stage adds only targeted tests and canonical doc updates for actual changes. Use one shared audit/checklist covering architecture/reuse/anti-overengineering, visual/motion/audio and performance/regression. Gather baseline evidence in phase 1 and complete the same audit in phase 4; no separate duplicate audit runs. During implementation use targeted checks only; render only for material visual/audio changes and run mandatory existing CI at final acceptance. No rollout until owner accepts exact samples and explicit V2 activation; separate implementation PR, mandatory checks, no merge or publishing implied. Keep existing WORK_CONTEXT/CURRENT_TASKS as progress owner, link this proposal rather than copying live status.

<!-- artifact: spec:semantic-motion-direction -->
# Spec Delta
## Purpose
Enable intentional, speech-synchronized video direction across HSK AI formats while preserving legibility and brand identity.

## ADDED Requirements
### Requirement: Meaning-driven shot direction
The system SHALL select shots, focal targets, motion, composition and transitions using scene purpose, actual localized narration, reviewed assets, continuity and reading time rather than arbitrary time intervals or identifiers.
#### Scenario: Explanation versus hook
- **WHEN** a hook is followed by a teaching explanation
- **THEN** the plan records distinct purposeful pacing and a readable hold for the explanation.
#### Scenario: Insufficient evidence
- **WHEN** an effect requires a subject or asset that is unavailable
- **THEN** an explicitly recorded safe alternative is used or the review is blocked, never a fabricated asset.

### Requirement: Verified cue binding
The system SHALL bind resolved motion and sound events to the same verified voice timeline and reject stale, missing, ambiguous or mismatched evidence.
#### Scenario: Changed cue source
- **WHEN** the audio hash, locale or cue occurrence differs from the resolved plan
- **THEN** V2 rendering fails closed without altering the approved source audio.
#### Scenario: Exact accent
- **WHEN** a word-triggered visual event is rendered
- **THEN** its intended onset is within one frame of the canonical anchor.

### Requirement: Reusable visual primitives and legibility
The system SHALL support format-appropriate camera framing, transitions, staged graphics and typography using reusable effects while preserving safe areas, Hanzi, captions, genuine UI and approved character identity.
#### Scenario: Camera move over a lesson
- **WHEN** the camera tracks or zooms toward a subject
- **THEN** intermediate and settled frames preserve readable text and required subject visibility.
#### Scenario: Unsupported depth or morph
- **WHEN** source layers or compatible geometry are absent
- **THEN** the plan uses a safe supported alternative and records the reason.

### Requirement: Coordinated sound accents
The system SHALL coordinate licensed sound effects with intended motion, keep narration dominant and avoid duplicate sound events.
#### Scenario: Conflicting effects
- **WHEN** two sound paths request the same accent
- **THEN** the render plan resolves one event or silence and preserves the verified narration.
#### Scenario: No meaningful accent
- **WHEN** a scene requires uninterrupted teaching speech
- **THEN** silence is a valid sound-design decision.

### Requirement: Format-specific editorial policies
The system SHALL respect each existing format and locale policy, including the separate Expert review scope and existing platform CTA variants.
#### Scenario: Expert review
- **WHEN** an eligible Expert review uses V2
- **THEN** documentary direction is preserved without adding a CTA or enabling production or publication.
#### Scenario: Platform-specific ending
- **WHEN** a lesson or promotion has a platform-specific CTA
- **THEN** its existing approved ending and voice boundaries remain unchanged.

<!-- artifact: spec:motion-review-and-rollout -->
# Spec Delta
## Purpose
Keep experimental motion changes reproducible, measurable and isolated until owner-approved quality evidence permits a staged rollout.

## ADDED Requirements
### Requirement: Protected review mode
V2 SHALL be opt-in and separate from official packages, publication and approved historical assets until the owner explicitly authorizes activation.
#### Scenario: Default render
- **WHEN** a normal production or autopilot job runs without the review opt-in
- **THEN** it retains existing V1 behavior and publication rules.
#### Scenario: Protected video
- **WHEN** a V2 request targets an approved, scheduled or published snapshot
- **THEN** the original snapshot is not overwritten or reapproved automatically.

### Requirement: Identical-input comparison
The system SHALL provide four paired V1/V2 real MP4 comparisons (eight mandatory samples total, one pair per existing format) with unchanged source material and recorded comparable render environment, hashes, resource and synchronization measurements. Existing automated regression checks SHALL cover RU/TJ and applicable platform variants; additional real pairs SHALL be required only for identified locale/platform-specific risk, failed checks or inconclusive evidence.
#### Scenario: Missing original voice
- **WHEN** a required verified voice or asset is unavailable
- **THEN** the comparison is marked blocked, not replaced with regenerated voice or synthetic proof.
#### Scenario: Resource regression
- **WHEN** a comparable single-run measurement indicates a material or unexplained resource regression
- **THEN** investigate and repeat only if needed, optimize or document the trade-off for owner acceptance; no fixed percentage threshold or mandatory repeated benchmark.

### Requirement: Visual quality acceptance
The system SHALL require one shared practical QA review using real MP4 playback, phone-size readability, relevant cue/transition evidence, existing targeted regression checks, mandatory CI and exact owner preview approval before activation, without mandatory numerical scores or a second reviewer.
#### Scenario: Synthetic test passes
- **WHEN** CI passes using synthetic fixtures
- **THEN** the report labels structural and synthetic evidence separately from real-voice visual quality.
#### Scenario: No publication analytics
- **WHEN** only render comparison evidence exists
- **THEN** no retention or business uplift is represented as measured.

### Requirement: Reversible activation
The system SHALL support explicit staged activation and rollback without rewriting approved audio, content or publication history.
#### Scenario: V2 failure after activation
- **WHEN** a regression is detected
- **THEN** the authorized operator can revert to V1 without destructive data changes.

<!-- artifact: spec:evidence-backed-content-effectiveness -->
# Spec Delta
## Purpose
Keep future content Hooks, scripts, claims, platform CTA fulfillment and existing observations grounded in verified evidence using existing contracts, independently of motion changes. Advanced attribution (M4) is a separately authorized non-blocking workstream.

## ADDED Requirements
### Requirement: Verified locale-specific CTA
The system SHALL use one goal-appropriate immediate action and verified locale/platform delivery, with matching speech, visual, CTA metadata and measurement, preserving current TikTok AI-install-help and historical snapshots.
#### Scenario: Confirmed Instagram automation
- **WHEN** an authenticated locale/account has an active exact-HSK comment-to-DM rule and verified delivery evidence
- **THEN** its future eligible CTA may request HSK to receive the link, with a matching cue-linked demonstration and existing provider keyword/DM evidence where available, without requiring new attribution instrumentation.
#### Scenario: Unverified account or stale TikTok rule
- **WHEN** automation is not independently verified or a historical HSK/DM instruction conflicts with the active TikTok variant
- **THEN** no unverified delivery claim is made; stale active policy is reconciled without rewriting history or changing current TikTok wording.

### Requirement: Checkable editorial claims
Future eligible content SHALL reuse existing promo evidence/claim and visual provenance rules; it SHALL use a verified feature, genuine example or documented experience and a reason proportional to the requested action, respecting the audience and existing content goals.
#### Scenario: Unverified trial or result
- **WHEN** availability, eligibility, price, statistic, customer result or claim is unsupported
- **THEN** the claim is blocked or replaced with a supported non-promissory explanation before media preparation.

### Requirement: Format-specific Hook and script quality
Future eligible drafts SHALL fulfill every Hook promise within the script and follow existing format-specific goals, canonical editorial rules and CTA policies without fake results, unsupported promises, artificial intrigue or unverifiable marketing arguments.
#### Scenario: Lesson draft
- **WHEN** a lesson is authored
- **THEN** its Hook addresses a real China-related audience problem, gives the answer early and reinforces it with an example and independent learning exercise; existing Hook Discovery, 3,000-view threshold and retest mechanism remain unchanged.
#### Scenario: Advertisement draft
- **WHEN** an advertisement is authored
- **THEN** one primary checkable product argument is shown through a genuine feature or workflow/example, with no generic praise or repetitive problem setup; existing brand-recall goal and ending are retained.
#### Scenario: Serial story draft
- **WHEN** a series-part is authored
- **THEN** an interesting event starts in the opening seconds, with a character goal, stakes, consequences and payoff; current promises are resolved and any next-part intrigue is grounded in the actual continuing story, preserving the existing CTA and audience-growth goal.
#### Scenario: Expert draft
- **WHEN** an Expert script is authored or corrected
- **THEN** it uses documented founder experience where relevant, professional explanation, practical examples and evidence; preserves natural approved brand mentions and professionalism/trust/reach goal, without any sales, follow, comment or Direct CTA.

### Requirement: Expert editorial audit and bounded improvement
All 110 existing Expert items SHALL be reviewed for Hook fulfillment, professionalism, substance, practical benefit, documented experience and evidence; preserve IDs, order, topics, original source metadata, agreed brand mentions, no-CTA policy and protected history.
#### Scenario: Original ten short scripts
- **WHEN** an eligible production draft from the original ten is reviewed
- **THEN** it is substantively expanded with useful explanation or example, targeting natural 45–55 seconds without filler or a hard duration gate.
#### Scenario: Other Expert scripts or volatile claims
- **WHEN** the remaining 100 items are reviewed or a claim relies on hypothetical cases, time-sensitive prices, statistics or product data
- **THEN** record pass/correct/blocked with concrete evidence and only necessary corrections; label hypothetical examples honestly, avoid unneeded volatile details, and verify live checkout or use durable advice for 024/040. Do not modify approved or published artifacts.

### Requirement: Independently gated social acquisition attribution
M4 SHALL distinguish verified acquisition channels and account cohorts using existing provider/product sources, with explicit unknowns, consent-compatible verified identity, deduplication and privacy-safe aggregate reporting. M4 SHALL NOT gate motion activation or widen publication authority.
#### Scenario: Missing campaign or identity linkage
- **WHEN** campaign, account, post, window or verified identity linkage is missing
- **THEN** report only supported granularity and unknown conversion; do not infer a join or substitute zero.
#### Scenario: Verified acquisition and payment
- **WHEN** an allowlisted acquisition is bound through verified signup and a canonical account has a verified trial or approved payment
- **THEN** count distinct eligible accounts in the same acquisition cohort and window, separate payments and refunds, and preserve existing source and payment authority.
#### Scenario: Existing agent boundaries
- **WHEN** Feedback consumes M4 aggregate evidence
- **THEN** use the existing append-only workflow without a new agent, scheduler or broader publishing authority.

### Requirement: Isolated motion comparison
Motion V1/V2 SHALL retain identical scenario, original voice, CTA variant, assets and timing; marketing experiments and proposed editorial corrections SHALL be evaluated separately.
#### Scenario: New CTA or script
- **WHEN** marketing changes copy or CTA delivery
- **THEN** freeze original comparison inputs or establish a separately controlled experiment; never attribute marketing differences to motion.

<!-- artifact: tasks -->
# Tasks
## 1. Audit and baseline (P0)
- [ ] 1.1 Gather evidence for one shared audit: refresh main; trace live consumers and inventory code/TEST-only gaps, reference cut/cue/audio evidence and source SHA; apply Design reuse/import rule. Acceptance: file:line evidence and one checklist covering architecture/reuse/anti-overengineering, visual/motion/audio and performance/regression; link to WORK_CONTEXT, no copied reference artwork. Complete this same checklist in 4.1, not a second audit.
- [ ] 1.2 Build shared fixtures and baseline per Design 9, one eligible locale per four formats, with applicable CTA and Expert eligibility. Acceptance: four V1 real MP4s or reusable matching outputs, original verified inputs, comparable single-run resource/provenance evidence; blocked missing inputs explicit. Reuse fixtures in later tasks; RU/TJ and platform paths covered by existing automated regression checks, additional real pairs risk-based only.
## 2. Upgrade the existing motion path (P1–P5)
- [ ] 2.1 Extend existing adviser/selector and cue contract only where audit proves gaps (Design 1–2). Acceptance: targeted stale/ambiguous/negated/repeated/short/overlapping cue, missing asset and CLI/MCP parity checks; reuse a mandatory real-voice pair as the review-only pilot when a material visual/audio change warrants rendering; no new planner/API or production side effects.
- [ ] 2.2 Improve camera, framing, graphics, kinetic type and transitions together using Design 2–5 and existing central tokens. Acceptance: targeted tests and relevant real cue/intermediate frames from shared fixtures cover pose/bounds, static fallback, subject/face avoidance, safe zones, one-line Hanzi, RU/TJ/pinyin/captions, no early answer, short/overlapping cues and unchanged voice duration. Rerender only for material visual changes or unresolved risks; update existing EDITING_SPEC/schema only for proven changes.
- [ ] 2.3 Complete existing SoundKit P5/P6 (Design 6). Acceptance: licensed cue-linked single mix or silence, collision/missing asset/failure tests, peak/voice clarity and real owner A/B using shared footage; no TTS regeneration.
## 3. Integrate four formats and protect review (P6)
- [ ] 3.1 Integrate existing four routes and protected review per Design 7–8. Acceptance: four formats x RU/TJ, short/dense cues, legacy default/platform routing, hash-bound isolated output, immutable approved history, rollback and no publishing/autopilot leakage; preserve genuine UI, format goals, CTA, and exact reserved Expert publication gates; the motion test remains isolated.
## 4. Shared acceptance and rollout (P7)
- [ ] 4.1 Complete shared acceptance per Design 9–10: four matched V1/V2 real MP4 pairs (8 mandatory samples total), reusable outputs and one comparable measurement per arm; extra locale/platform renders and measurement repeats only for identified risk or inconclusive evidence. Acceptance: full playback/phone, relevant cue/transition/audio QA, concrete visual improvement without material regression, resource results, RU/TJ and applicable platform automated regressions, targeted tests and final mandatory lint/consistency/CI. Complete the same audit checklist from 1.1, including M5, no duplicate audit or numeric scoring; resolve root causes, report blocked evidence and no unjustified dependencies. M4 non-blocking.
- [ ] 4.2 Separate implementation PR: reuse 4.1 evidence, samples, qualitative findings, timings, hashes, tests and risks; explicit owner approval of exact samples before V2 activation; keep V1 rollback. No merge/publish on planning approval.
## M. Marketing and content effectiveness (separate from motion; M4 active, non-blocking)
- [ ] M1 — CTA alignment. Problem/evidence: Original audit found a profile-link/DM discrepancy; superseded by verified RU/TJ Instagram and Facebook configurations and owner-confirmed Facebook delivery on 2026-12-06. Common production CTA enabled for both locales; real preview acceptance remains open. Preserve active TikTok ai-install-guide. Minimal solution: independently read RU/TJ provider rules and exact account IDs, verify actual delivery/link and existing CTA consumers; adjust only future locale-specific canonical CTA resolution, matching spoken/cue visual and metrics; preserve TikTok words/visuals/routing and historical readbacks. Acceptance: both account-specific evidence receipts or explicit blocked RU/TJ, no fake send, one action, existing CTA resolver/locale/platform/approval tests, unchanged TikTok active CTA and historical audio/hash; no automation mutation until authorized.
- [ ] M2 — Audience, Hooks and verifiable reasons. Problem/evidence: generic promises are not checkable; existing PROMO_WORKFLOW receipts and actual captures, conditional trial/mistake code (not proof of live universal access), and canonical Hook/creative formats already exist. Minimal solution: apply Design M2's shared claims and four distinct editorial criteria using existing fields, not a second registry; verify live feature/demo/eligibility and documented evidence where relevant. Acceptance: representative RU/TJ future draft per existing format passes Design M2 Hook-promise, source, visual/cue and format checks; unchanged Hook Discovery/3,000-view/retest, format goals and CTA boundaries; no invented claims, artificial intrigue or new agent. Calendar Reserve/Codex ownership unchanged.
- [ ] M3 — Expert editorial audit and improvement. Problem/evidence: 110 items; first ten short, 024/040 price-dependent, other candidates and source/production differences in Design. Minimal solution: reuse M2 claim/Hook rubric and Design M3 Expert-specific criteria in existing editorial fields; expand only first ten eligible drafts substantively, correct demonstrated defects in remaining 100. Acceptance: 110/110 reviewed with pass/correct/blocked, concrete source/date and minimal localized correction; 10/10 expansion decisions, natural 45–55 s without padding, 024/040 live terms or durable advice, no invented results or stale claims; preserve IDs/order/topics/original metadata, approved natural brand mentions, professionalism/trust/reach and entirely CTA-free RU/TJ. Protected items untouched; no voice or activation during planning.
- [ ] M4 — social acquisition attribution (ACTIVE; owner 2026-12-09; independent of motion). Execute these ordered acceptance checkpoints:
  - [ ] M4.1 — Revalidate four provider automations, canonical accounts, available post-level logs and current product/analytics/SEO overlap; record exact source paths, windows, missing fields and privacy boundaries. Initial four-account read-only baseline is in Design M4; post-level logs and live export still open.
  - [ ] M4.2 — Product-side minimal delta: separate allowlisted Bio/DM tags and source dimensions, verify download/PWA/Android paths, consent-compatible canonical signup association; keep unknown when unsupported. Reuse existing funnel/events/R2, no duplicate pipeline; coordinate PR #403 and analytics-subscription-sources-platform. Regression: invalid tags, legacy no-tag traffic, duplicate/replayed and existing-user handoffs, account switch, cross-platform loss, auth/privacy/payments unchanged.
  - [ ] M4.3 — Join distinct canonical signup/trial/approved PRO cohorts and payment/refund counts with coverage, window and explicit denominators. Test missing IDs, ambiguous matches, repeated trials/payments and late events; preserve current payment/source semantics and analytics-integrity CI.
  - [ ] M4.4 — After product receiver is verified, change exact four primary IG/FB DM URLs from bio to comment_dm (preserve Bio URL, text, active status, keyword/repeat/reply); verify each readback and rollback; record unsupported Facebook click tracking as unavailable. No Expert CTA or publication changes.
  - [ ] M4.5 — Existing Feedback consumes only verified privacy-safe aggregates plus matching Zernio evidence, reporting account/platform/locale/campaign and post only where proven. End-to-end synthetic and authorized real-path validation, CI, R2 export and source readback before DONE. No new agent or scheduler; no fabricated metrics or real test payment.
- [ ] M5 — Marketing boundary check within task 4.1, not a second QA pipeline. Problem/evidence: changed marketing inputs confound motion A/B and expanded roles create drift. Minimal solution: use Design M5 and existing canonical agent roles; check only marketing-specific scope/ownership, frozen scenario/CTA/audio/asset hashes, and Proposal/Design/Spec/Tasks consistency. Acceptance: no mixed comparisons, duplicate policy, new agent or authority; M1 preserved, M4 active but independently gated/non-blocking across artifacts, existing Zernio/Feedback unchanged, unresolved evidence explicit; rely on task 4.1 for shared tests/audits and strict OpenSpec CLI for planning validity. No implementation, publication, merge or activation under planning approval.

## Workflow follow-up
- Owner-authorized staged rollout only; keep V1 rollback available. Measure actual platform retention and format-specific goal metrics only after separately approved publication; archive when implementation and owner acceptance are verified.

## Owner M1 scope amendment (2026-12-06)
Facebook RU/TJ configured the HSK comment-to-private-message rules too. Reuse one existing locale-specific CTA reviewVariant, one voice/cue timeline and exact same MP4 for Instagram/Facebook; neutral private-message copy, no named messaging service. Independently validate canonical account/automation IDs, delivery evidence, links, post approvals and metrics. Facebook rules verified active but no observed sends yet. Existing explicit Instagram review option is the shared media-owner path, not a second renderer. Preserve YouTube/TikTok/Threads, format endings, history, existing authorization and the independent M4 rollout boundary. Actual media/owner acceptance and safe production promotion remain open.

### M5 source-level boundary checkpoint (2026-12-06; real-media acceptance remains open)
Compared current main `59da720a45aaef660311c11e80795c1c87dccac7` with PR head `f3004b2c41e690de6ef806f6428587b8852502f0`. Found stale profile-link and platform-specific-render instructions in current creative-format/runbook/CTA Lab guidance after the approved common private-message rollout; reconciled guidance against the existing CTA registry and package verifier, without altering CTA copy, provider rules, metrics history, code policy or permission. Same calendar and Expert queue; all 110 IDs/order/original Uzbek metadata and original ten briefs intact. RU/TJ offers, TikTok and YouTube variants, contentTypeEndings, corrections (21 RU/2 TJ), experiment histories (284 RU/161 TJ), and readbacks/promotions unchanged. Main publication ledger and feedback observations unchanged by the PR, primary and Expert voice profiles, existing episode/art sources, visual-system and dependency lock unchanged; no new API, engine, scheduler or paid asset. Static-news scope stays four existing targets (same TJ IG ID, current username only), existing weekly schedule/gates/technicalRepair unchanged; its allowed RU Facebook/Threads primary-video destinations are the explicit owner-approved extension, never Expert standing approval. M4 remains DEFERRED/non-blocking in proposal/design/spec/tasks; no product-side instrumentation or new UTM. Existing comparison path binds both arms to the same current exact registered episode/CTA/voice/cue/asset snapshot and publication-history gate. This is source-level audit, not proof of actual media or native-language QA. M5 final 4.1 sign-off remains open until real V1/V2 media pairs and exact-head CI evidence are reviewed.
