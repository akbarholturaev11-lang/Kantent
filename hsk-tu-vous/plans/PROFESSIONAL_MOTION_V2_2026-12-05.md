# Professional Motion V2 — planning source (not implementation)
Baseline main: ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9. Active root: hsk-tu-vous. Canonical AGENTS.md, AI_RULES.md, PROJECT_MEMORY.md, content/WORKFLOW.md, EDITING_SPEC.md, PROMO_WORKFLOW.md and docs/audits/WORK_CONTEXT.md remain authoritative. OpenSpec is a planning overlay only. No runtime, publishing, audio generation, or activation change. The supplied reference is owner-provided, not stored in GitHub; observations below are sampled visual evidence, not a verified speech/SFX transcript or exhaustive manual frame review. All active tasks remain open; M4 is DEFERRED by owner decision, not completed and not an implementation or activation gate.

<!-- artifact: proposal -->
# Proposal
## Why
Existing professional motion is primarily an illustrated lesson feature and current semantic selection is partly positional/hash-based. Improve intentional editing across all four formats without rebuilding the renderer or compromising proven content and publication contracts.

## What Changes
- Add a review-only unified semantic shot/motion plan on the existing verified voice/cue timeline; expand existing camera, shot, graphics, kinetic type, transition and audio adapters only where evidence shows a gap.
- Adapt lesson, advertisement, series-part (short/serial) and Expert routes to their own editorial goals and safe defaults. Preserve existing independent premium HyperFrames routing.
- Establish identical-input V1/V2 real-render comparisons, measurable resource and synchronization gates, human visual QA, and explicit owner-controlled activation/rollback.

- Separately reconcile future CTA and evidence-backed editorial decisions with verified product/provider facts; strengthen Hooks and scripts according to each of the four existing format goals, and review the existing 110 Expert scripts. Preserve Expert no-CTA and historical packages; freeze motion A/B inputs independently. M4 conversion attribution is DEFERRED, outside the active scope and not a gate.

## Capabilities
### New Capabilities
- `semantic-motion-direction`: cue-bound shot selection, composition and coordinated motion across formats.
- `motion-review-and-rollout`: reproducible comparison, protection and approval requirements.
- `evidence-backed-content-effectiveness`: locale/platform CTA truthfulness, format-specific Hook and script quality, auditable editorial claims and existing Feedback observations using existing contracts, not a new runtime subsystem. Advanced funnel attribution remains a deferred follow-up only.
### Modified Capabilities
None (no existing OpenSpec capability inventory in Kantent at baseline).

## Impact
Existing Remotion composition, shared timing compiler, professional motion, semantic adviser, MotionKit, SoundKit, promo and Expert render paths; visual-system and existing canonical policies only. No new runtime service, AI API, dependency, parallel engine or paid assets by default. Existing code behavior remains default until explicit owner activation. Separate marketing scope uses existing CTA Lab, creative formats, promo evidence, Expert editorial queue and Feedback observation contracts; product-side attribution gaps remain documented evidence for deferred M4 only; no HSK-AI-Bot follow-up, UTM changes or new analytics integration is authorized or required now.

<!-- artifact: design -->
# Design
## Context
Baseline main ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9. See proposal.md. Source observations:
- scripts/pro-motion-plan.mjs: proMotionActive is limited to enabled, dated explain-actions-v1 illustrated episodes. planShots selects transitions by layout/image/pose travel and hashes beat IDs for hold movement. Camera spring/whip/glide/punch/blur already exist; do not rebuild. visual-system.json#proMotion camera punchScale=.025, holdMaxPush=.045, motionBlurMaxPx=18: these are existing values, not demonstrated causes of weak visuals.
- scripts/motion-design-plan.mjs and cue-timeline.mjs: exact imported word cues, ambiguous or stale cues fail; reuse this authority. EpisodeComposition.tsx dispatches ExpertScene and PromoScene separately before illustrated professional motion; do not replace format-specific content.
- scripts/semantic-shot-adviser.mjs: keyword/context and index-based selection; proposal-only, not direct production truth.
- scripts/motion-kit-cue-plan.mjs: opt-in lesson art only, art-dissolve/art-drift, validated actual audio SHA and reviewed art. scripts/video-component-selector.mjs and src/video-components/MotionKit.tsx are existing reuse candidates.
- SoundKit P2/P3/P4: source brief, exact cue binding and opt-in render; P5 real metrics/P6 owner comparison outstanding per AGENTS. Existing proMotion sound is separate; prevent double SFX. Existing real smoke tests use synthetic audio, not real-voice quality proof.
- Expert is review-only; creative-formats.json#expertPolicy productionEnabled=false, publicationEnabled=false, no CTA, explicit owner voice selection. Weekly autopilot exception applies only to its existing scope, not V2 activation. Canonical short/serial type is series-part; confirm any separate short route in P0 rather than introducing a new calendar type.
- Owner reference 6274331201624367914(1).mp4: 111.523 s, 512x910, 30 fps. 56 samples at 2-second spacing show 0–6 s hook/cutout/calendar; 6–16 cards/icons/branching; 16–32 phone/UI and contrasts; 32–46 UI/person/composition; 46–60 component grid and comparisons; 60–80 incremental graph/flow; 80–94 scale/time comparison; 94–111 chart and conclusion. Automated scene-score >.12 candidates include 2.50, 5.03, 22.27–22.43, 27, 32.53, 59.03–59.23, 76.83, 79.83, 87.47–87.63, 94.20 and 109.17–109.97 s; not all are confirmed cuts. Technique principles: hierarchy, staged reveal, connector continuity, contrast resets, restrained text emphasis, stable hold for reading. Do not copy palette, character, artwork, layout or infer exact easing/SFX from samples. Full adjacent-frame/cue and audio review remains P0; keep original outside repository and use hash/provenance.

## Goals / Non-Goals
Goals: one semantic decision path and one cue clock; shared reusable primitives, format-specific direction; reproducible before/after review. Separately, align future eligible marketing content with verified delivery, product evidence and audience needs; strengthen format-specific Hooks and scripts, audit the 110 Expert items, and report only existing verified observations without inventing conversion.
Non-goals: changing scripts, CTA, voice, translation, character, publication, experiment goals or calendar **as part of motion comparison**; replacing Remotion, migrating HyperFrames, inventing fake UI or mandatory tracking service; automatically publishing V2. The separate marketing group may propose narrowly scoped future/unapproved editorial and canonical CTA changes only; no rewriting historical corrections, approved voices/media, calendar order, Expert CTA-free policy, TikTok current wording, brand mentions, content goals, agent schedules, paid services or publication permissions. No new agent, API, parallel claim registry or analytics pipeline; no cross-repo code changes or implementation authorized by this amendment. M4 is DEFERRED: no advanced content-to-purchase attribution, Bio/DM UTM split, signup/trial/payment joins, new instrumentation or linked HSK-AI-Bot integration in active scope. M4 cannot block any other task, CI, tests or motion activation; only a separate owner decision may reactivate it.

## Decisions
1. Extend existing planning/validation path, not parallel engine. Before voice, Codex authors intent (scene purpose, focal subject, shot, composition, action, text role, transition, desired hold, optional sound and reason) from actual localized script using existing scene/beat schema. After import, bind exact occurrence to existing cue timeline, fps and SHA; reuse or extend existing plan contract with version, episode/locale/platform/asset hashes. Render consumes resolved plan; no new model API. Reject stale, missing, ambiguous or conflicting anchors, report explicit safe no-effect/static alternative where semantics are retained; otherwise block V2 preview. Never invent timestamps. Preserve prior source/approval hashes.
2. Semantic candidate ranking uses role, actual visual subject, evidence, readability, available assets and continuity; deterministic ties only, not ID hash/index as creative decision. Inspect neighboring shots; no compulsory timer or effect count. Explicit editorial hold/no effect is valid. Hook fast, explanation readable, example meaningful action, key insight focused, existing CTA unchanged. Reuse semantic adviser and component selector; confirm exact current consumer graph first.
3. Extend pro-motion-plan, illustrated-layout, ProIllustratedLessonScene, MotionSlide and SceneTransitions; PromoScene and ExpertScene consume shared primitives only where compatible. Wide/medium/close/extreme/detail/product-UI, eased push/pull/punch/pan, known-coordinate tracking, layered parallax only with separate assets, velocity blur on art not teaching text. No simulated depth or tracking on unsupported assets; static safe fallback. Continuous pose across boundaries; prevent edge exposure, clipping, subtitle/face overlap on intermediate frames. Keep one-line Hanzi, stable teaching card, caption safe band, exact cast vectors, genuine current localized product captures.
4. Reuse GraphicScene/actions/MeaningStages/MotionKit where allowed: staged card/icon/number/connector reveals, semantic diagrams, morph only compatible geometry, bounded mask reveal, word-linked emphasis, one dominant focal hierarchy. Do not overlay raw authored primitives on realistic lesson art; choose standalone board/approved illustration/meaning component under current rules. Motion graph settle before next cue; never reveal answer early. No misleading stats. No arbitrary type/camera concurrency; reading time beats decorative effect.
5. Transition family selected by semantic relation, geometry and available duration: match/hard cut, whip, zoom, mask, morph, dissolve; speed ramp visual footage only if verified source and no audio/CTA/teaching timing drift. Existing transition parameters centrally in visual-system.json; add only demonstrated missing tokens, no per-video hardcode. Avoid overlapping transitions and effects at short cues.
6. Reuse SoundKit and existing pro SFX, one selected sound event per intended accent, explicit SILENCE valid, no double mix. Licensed existing library with provenance; no paid generation. Preserve approved source audio bytes, timing and full CTA; mix SFX separately, speech priority, clipping/true peak <= -1 dBTP existing policy, no truncation. P5 objective mix metrics and P6 owner review must pass; listen on phone.
7. Format profiles via existing visual-system and creative-formats ownership; lesson acquisition/readability, ad brand recall/genuine demo, series growth/story continuity, Expert documentary editorial/no CTA. No arbitrary fixed intensity scores; tune against reference and per-format baseline. Expert review can use only explicit unposted eligible imported owner-approved voice; no production/publication activation.
8. V2 explicit review opt-in only, separate output under existing ignored review area, not official package status or publication ledger. Record plan, source/audio/assets, commit, configuration, renderer and output hashes. Protect approved/scheduled/published history; invalidation of visual approval requires exact new preview. Rollback by disabling review flag/default stays V1; after owner-approved staged activation, revert toggle/config, no destructive migration. No silent fallback claiming V2 success.
9. P0 baseline: same scenario, localized original voice, art, CTA variants, renderer version, host, fps/resolution/concurrency/encoding. 4 types x 2 languages x 2 versions = 16 minimum real MP4s, plus separate TikTok variants for applicable routes; if assets missing mark blocked, do not synthesize or regenerate approved voice. Three comparable timed runs per case (warm/cold documented), median wall time, peak RSS of process tree, output bytes, failures, CPU if available; provisional V2 median time <=120%, peak RSS <=115% of paired V1; justify owner-approved exceptions before activation. Exact cue-bound onset within one frame of canonical frame (intentional SFX pre-roll recorded separately); no changed voice/caption/source hashes, frame duration or CTA boundary. Structural tests and synthetic CI distinct from real voice results.
10. Blind label V1/V2 and score 1–5 on semantic clarity, composition, motion naturalness, rhythm, readability, audio sync and brand; minimum 4/5 each V2 dimension, no regression vs V1, at least one motion/clarity improvement per format. Two reviewers where possible (owner approval mandatory; if only one, disclose). Inspect whole MP4 at normal speed and phone 270x480, before/at/settled cue and transition intermediate frames, all frames automatically for decode/bounds where feasible; investigate failures, not retries. No retention claim without actual approved publication and platform analytics; evaluate per canonical content goal and comparable cohort, descriptive if underpowered.

## Marketing evidence and decisions (separate workstream M; source audit 2026-12-05)
Source pins: Kantent main `ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9`; HSK-AI-Bot main `bc66c73c95bdde7b2d48180b5fe4e49ba282e4a2`; HSK-AI-Private-Analytics main `03ce154d8d3a5cc781605b6739ee2591a30231bf`. Refresh all before implementation. Code is not deployment proof.
- CTA: Both `content/cta-lab.json` and `content/locales/tg/cta-lab.json` select Instagram profile-link-download, copySource=offer, automationVerified=null. Authenticated Zernio TJ: connected hskai.tj, active automation 6b0da3fe88cf5417c34af38c, exact HSK, repeat once, linkTracking=true, 1 triggered / 1 DM sent / 0 failed / 2 clicks / 1 unique click (cumulative, not per-post conversion). Button is https://hskai.app/download?utm_source=instagram&utm_medium=social&utm_campaign=bio. RU connector confirms hskai.app connected; automation read endpoint unavailable on RU connector; active rule, keyword, delivery and stats remain unverified. Both TikTok platformVariants use ai-install-guide, keyword null; TJ policy.localizedGuardrails still describes manual HSK/DM; old readbacks/experiments are historical evidence.
- Claims: `content/PROMO_WORKFLOW.md` already defines evidence receipts {id,kind,sourcePath,checkedAt,supports}, claim IDs and verbatim narration binding, documented personal stories, genuine captures/crops and localized planning. Bot `app/services/course_mistake_service.py` and related mistake target/drill code are source candidates; `app/services/pro_trial_service.py` defines pro_trial_7_days with enabled/eligibility/already-used/active-access checks. Verify deployed availability, region/client/eligibility and actual lesson/UI before promoting. No invented outcomes, screenshots, universal guarantees or customer quotes.
- Analytics (retained historical evidence for DEFERRED M4; not an active requirement): Private Analytics `analytics/sources/latest.json` generated 2026-12-05 08:21 UTC (rolling 7 days): 25 anonymous tagged site visits, 86 subscription-entry events, approved payment records with recorded/unknown source null, attribution descriptive_only_no_causal_claim. Different grains; cannot divide into conversion. `analytics/funnel/latest.json` and `analytics/money/latest.json` are aggregate projections, not Instagram cohort joins. `marketing/README.md` says campaign attribution/conversion/spend/A-B outcomes are not independently verified. Bot `app/services/public_site_analytics_service.py` normalizes social source to instagram/tiktok/youtube/other and counts by day+source; cannot distinguish Bio/DM or account/locale. Existing `conversion_funnel_service.py` records trial_started/trial_converted/payment_approved with account/source/payment fields, not proof of anonymous-visit-to-account linkage. Existing OpenSpec analytics-subscription-sources-platform covers same-client subscription/payment source, not social attribution. Current Feedback observation schema (e.g. Instagram RU 2026-12-05) includes total comments, not HSK keyword/DM/conversion.
- Expert: `content/expert-videos-20261202.json` contains 110 items (10 originals + 100 day plans, ten batches). Existing reviews block price/benefit verification for expert-100day-024 and expert-100day-040. $7.90/month and $64.90/year are owner-supplied draft prices, not verified live checkout. Conditional math 7.90×12=94.80; 94.80−64.90=29.90; yearly cheaper from month 9 only if same entitlements, unchanged prices/currency and terms. Initial structured screen flagged other review candidates 034, 042, 049, 069, 074, 079; flags are not proven defects. 001 illustrates sourceUz finalPhrase/UZ script may request contact while RU/TJ production draft and closingMode remain practical-conclusion-only. Full claim-by-claim audit of all 110 and underlying receipts remains M3.

M1. Reconcile existing CTA Lab locale/platform overrides, not global offer or historical corrections. Verify Instagram RU/TJ independently using authenticated account/rule and actual delivery evidence; keep exact HSK comment-to-DM where verified, one immediate action and short checkable reason (receive download link), localized words/cues and honest illustrative visuals. Keep profile route only where applicable, no second ask. RU remains blocked for DM claim until verified; do not disable working automation. In TJ TikTok supersede stale active guardrail only, retain approved AI-install-help words, visuals, routing and history; audit active consumers. Use current CTA resolver, experiment metrics and exact preview approval; future copy changes cannot reuse incompatible audio or regenerate approved takes.

M2. Future eligible drafts reuse existing promo receipt/claim contract or reference its canonical evidence via existing format schema, not a second registry. Focus students arriving in China within a year and students already studying there; concrete situations (campus, daily transactions, study, mistakes), one suitable reason. Preserve existing goals: lesson acquisition, advertisement recall, series-part follows, Expert trust/reach without CTA. Follow, HSK comment, install, eligible trial and purchase have different commitment; stronger asks require stronger verified reasons and actual product/demo or example where possible. Seven-day free PRO trial only when available and eligible; no fluency guarantees or universal access. Statistics require source, cohort/window/denominator and limitations. Owner anecdote requires documented personal-story evidence; no fictional testimonial. RU/TJ semantic parity, localized cues. Calendar Reserve checks new eligible drafts within existing scope; Codex validates real localized visuals, product facts and cue match before paid media. Extend only existing creative-formats, Hook Lab/Discovery, storytellingPolicy, PROMO_WORKFLOW and Expert editorial contracts as appropriate; no parallel rules or new agents.

M2 format-specific editorial acceptance (future eligible drafts only):
- Lesson: Hook addresses a real China-related problem of the target audience; deliver the answer early, reinforce with a concrete example and a self-practice prompt (learning exercise, not a marketing CTA). Preserve existing Hook Discovery, 3,000-view threshold and retry/retest mechanism exactly as currently canonical; no new thresholds or retry policy.
- Advertisement: one primary checkable argument demonstrated through a genuine feature, advantage, workflow, capture or example; avoid generic praise and repeated problem setup. Preserve brand-recall goal, existing brand cues and ending.
- Series-part: begin an interesting event in the opening seconds; establish character goal, meaningful stakes/consequences, intrigue and payoff. Resolve the current promised teaching point and story task; an honest next-part curiosity cue concerns actual remaining story events, not withheld answers or artificial suspense. Preserve existing story continuity, audience-growth goal and CTA.
- Expert: documented founder experience, professional explanation, practical examples and checkable evidence rather than generic advice. Professionalism, trust and reach are the strategic goal; no sales, follow, comment, Direct or other CTA, including in Hook or ending; preserve natural approved brand mentions.
Across formats, every Hook promise must be fully fulfilled within that script; no unsupported promise, fake result, artificial intrigue or unverifiable marketing argument. Preserve current CTA policies (including verified Instagram HSK-to-DM and current TikTok variant), except Expert remains CTA-free. Do not mix format goals or ask for every action.

M3. Audit all 110 Expert items in-place against existing editorial review fields and original/production sources: Hook and fulfilled promise, professional specificity, substance, practical benefit, documented founder experience where relevant, claims/evidence/checked date, time sensitivity, feasibility and action/no-CTA. Preserve IDs, order, topics, original 10, original Uzbek source metadata, agreed brand mentions/orders and current review-only gates. Expand the first 10 original short scripts substantively in their eligible production drafts, adding supported explanation, examples, practical takeaways or documented founder experience; do not inflate duration with filler. Target natural 45–55 seconds in both production locales, not a hard length gate or artificial padding. For the other 100, correct only demonstrated editorial defects; no bulk rewrite. Hypothetical scenarios must be explicitly illustrative, never presented as actual customer results. Avoid volatile price, statistics and product details in evergreen scripts without current evidence and a clear reason. Prioritize 024/040: verify actual region/client checkout, entitlements, renewal/cancellation and fees; if unavailable or too volatile, replace future spoken numeric claim/overlay with durable advice to compare current in-app price and usage; preserve topic. Existing block remains until supported evidence or safe correction. Record per-ID pass/correct/blocked, concrete source and minimal diff proposal in existing editorial audit/review fields. Expert professionalism, audience trust and reach are intentional; no sales, subscription/follow, comment or Direct CTA in any production script or closing; preserve approved natural brand mentions. No script edits, recording or activation during planning; no approved/published artifact changes.

M4. DEFERRED — owner decision; not active. Preserve the prior attribution problem, evidence and proposed solution as deferred context below, not requirements for this modernization. Continue existing Zernio and Feedback observations/reports under their current schemas and permissions; do not change tracking, UTM links, analytics contracts, agent schedules, APIs or HSK-AI-Bot integration. M1 can verify current CTA/DM delivery using already available provider evidence; this is not attribution implementation. M4 is not a dependency, acceptance gate or test requirement for M1/M2/M3/M5, technical tasks, CI, review, publication under existing rules or V2 activation. No owner decision to activate M4 is implied by any other approval.

Deferred proposal (retain for a separate owner-authorized future decision only): Existing Feedback agent and observation schema are the only content analytics path. Would measure separately: total comments; exact HSK comments and unique commenters; automation triggers, sent/failed/skipped/gated, delivery/read when available; provider total/unique clicks; first-party tagged visits; actual registration; eligible trial_started; approved PRO purchase (distinct paying accounts vs payments; trial conversion separate). Group RU/TJ account, platform, post ID, CTA variant, source and same window/cohort when supported; deduplicate, explicit denominators, null/unknown rather than guessed zero. Lifetime automation stats cannot be assigned to posts/windows without logs proving identity. Proposed URL split: retain utm_source=instagram, utm_medium=social; distinct campaign=bio vs comment_dm; bounded locale/account tag (e.g. utm_content=ru/tg) only if existing product contract supports it; no per-user identifiers. Would verify redirect/PWA/Android entry and consent-safe attribution before a separately authorized rollout, using existing URL/CTA ownership. Feedback appends source-backed observations/reports and permitted ledger reconciliation only; no script/policy mutations. Reuse product funnels and current analytics integrity work. If campaign join absent, a separately authorized future task could link HSK-AI-Bot follow-up to existing analytics handoff (do not duplicate analytics-subscription-sources-platform): preserve allowlisted source/medium/campaign/content through download/activation/signup as technically feasible, server-bound account association only with evidence, trial/payment join, existing R2 allowlisted aggregate/readback/tests, unknown bucket and privacy/data minimization. No cross-repo write under this plan. No conversion/causal claim unless measured matched cohort; separate attribution from business causality. Weekly Autopilot only enforces applicable existing validated checks and publication authorization; no new schedule or widened Expert/V2 approval. Feedback reports hypotheses, not auto-promotion.

M5. Keep marketing and motion test identities distinct. Freeze identical scenario, localized audio, CTA text/visual/delivery variant, assets and timings for both motion arms; if marketing changes later, create separately controlled comparison, never cross-compare mismatched inputs. Use old CTA in both arms when required by saved voice; no regeneration. Record existing hash/variant and publication state; no retention or conversion promise. Review proposal/design/spec/tasks coverage, minimal code owners, duplicate sources, unresolved evidence and contradictory policy before authorizing implementation. Agent role changes limited to canonical docs, not new automation. Verify M4 remains explicitly deferred and non-blocking across Proposal, Design, Spec and Tasks; no attribution deliverables, cross-repo task or UTM work in active acceptance.

## Risks / Trade-offs
[Over-animation] → deliberate holds, readability and meaningful choices. [Incompatible assets] → explicit static/hard-cut fallback or block. [Resource increase] → paired budgets; profile heavy effects, reuse caches. [SFX collision] → single event ownership and audio QA. [Historical changes or auto-publish] → immutable snapshots, separate review and explicit owner approval. [Reference limited sampling] → P0 complete local visual/audio inspection before tuning. [No real voice assets on CI] → synthetic checks only, local owner-authorized real render. [Config drift] → central policy and version/hash checks. [CI success misunderstood] → separate structural, render and owner acceptance evidence.

## Migration Plan
Active marketing M1/M2/M3/M5 is separately reviewable, independent of motion-only baseline/QA; resolve source blocks before related future editorial use, not by changing frozen A/B. M4 stays DEFERRED and non-blocking; no product attribution follow-up is created now. Existing Feedback/Zernio operations remain unchanged. No new runtime or publication approval here.

P0 audit and baseline -> P1 semantic contract -> P2 camera/shots -> P3 graphics/type -> P4 transitions -> P5 sound -> P6 format integration -> P7 real comparison and final audits. Each stage adds targeted tests and canonical doc updates only for actual code. No rollout until owner accepts exact samples and explicit V2 activation; separate implementation PR, mandatory checks, no merge or publishing implied by this plan. Keep existing WORK_CONTEXT/CURRENT_TASKS as progress owner, link this proposal rather than copying live status.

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
The system SHALL provide paired V1/V2 real MP4 evidence for the four formats and configured RU/TJ locales, with unchanged source material and recorded render environment, hashes, resource and synchronization measurements.
#### Scenario: Missing original voice
- **WHEN** a required verified voice or asset is unavailable
- **THEN** the comparison is marked blocked, not replaced with regenerated voice or synthetic proof.
#### Scenario: Resource regression
- **WHEN** the paired benchmark exceeds the accepted resource budget
- **THEN** rollout is blocked pending optimization or explicit owner acceptance of an exception.

### Requirement: Visual quality acceptance
The system SHALL require decoded MP4 inspection, phone-size readability, cue and transition evidence, regression checks and exact owner preview approval before activation.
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
Keep future content Hooks, scripts, claims, platform CTA fulfillment and existing observations grounded in verified evidence using existing contracts, independently of motion changes. Advanced attribution (M4) is deferred.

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

### Requirement: Deferred attribution boundary
The modernization SHALL retain M4 as a documented DEFERRED task without requiring Bio/Direct UTM changes, advanced attribution, signup/trial/payment joins, new analytics instrumentation or HSK-AI-Bot integration. Existing Zernio and Feedback analytics SHALL remain operational under their existing contracts; no inferred conversion.
#### Scenario: Missing campaign linkage or incomplete M4
- **WHEN** existing data cannot establish conversion or M4 has not been separately authorized
- **THEN** report only verified observations and unknown conversion, with no M4 implementation or new follow-up; M4 does not block active tasks, tests, CI or V2 activation.
#### Scenario: Existing agent boundaries
- **WHEN** Calendar Reserve, Codex, Feedback or Weekly Autopilot handles an active marketing requirement
- **THEN** use its current authorized workflow and canonical sources, without new agent, API, schedule or broader publishing authority.
#### Scenario: Later owner decision
- **WHEN** the owner separately authorizes M4 in the future
- **THEN** revalidate its retained proposal and evidence as a separately scoped task; no current approval implicitly activates it.

### Requirement: Isolated motion comparison
Motion V1/V2 SHALL retain identical scenario, original voice, CTA variant, assets and timing; marketing experiments and proposed editorial corrections SHALL be evaluated separately.
#### Scenario: New CTA or script
- **WHEN** marketing changes copy or CTA delivery
- **THEN** freeze original comparison inputs or establish a separately controlled experiment; never attribute marketing differences to motion.

<!-- artifact: tasks -->
# Tasks
## 1. Evidence and baseline
- [ ] 1.1 Refresh main; trace CLI/MCP/autopilot, composition, promo/Expert/TikTok routes and all current motion/sound consumers; inventory real component activation and cite file:line evidence. Run pre-implementation architecture, anti-overengineering, reuse, motion, performance, regression and visual audits; link findings to existing WORK_CONTEXT.
- [ ] 1.2 Inspect original reference at adjacent cut/cue frames and listen to audio; record timestamps, movement, composition, hold, effects and uncertainty with original file SHA; no copying source artwork.
- [ ] 1.3 Select four unapproved paired fixtures per RU/TJ with original verified voice and reviewed assets, include platform variants and Expert eligibility. Produce V1 MP4s and resource baseline; blocked fixtures stay blocked. Record provenance.
## 2. Semantic plan
- [ ] 2.1 Extend existing adviser/planners and shared cue contract, select deliberate shot roles and hold/no-effect; test stale hashes, ambiguous/negated/repeated cues, short/overlap, missing assets and deterministic ties. Update relevant schema docs.
- [ ] 2.2 Verify review-only renderer input and no production side effects; test default legacy route and protected snapshots, CLI/MCP parity, no new API. Render one bounded pilot against original voice.
## 3. Camera and shots
- [ ] 3.1 Reuse camera and layout functions; add missing wide/medium/close/extreme/detail/UI, smooth/punch zoom, known-coordinate tracking, layered parallax and art-only blur where evidence warrants. Test pose continuity, bounds and static fallback; verify real cue/intermediate frames.
- [ ] 3.2 Tune central tokens with baseline; test portrait safe zones, subject/face avoidance, one-line Hanzi and caption collision; document only proven changes.
## 4. Graphics and type
- [ ] 4.1 Reuse existing meaning/graphic/MotionKit components for staged diagrams, cards, icons, numbers, connector reveals and compatible morph/mask. Test visible-state and no early answer; render representative real scenes.
- [ ] 4.2 Bind kinetic emphasis to verified cues; test multi-script RU/TJ/Hanzi/pinyin and phone-size text; maintain existing caption and art restrictions; update EDITING_SPEC after evidence.
## 5. Transitions and sound
- [ ] 5.1 Extend existing transitions for semantic match/hard cut, whip, zoom, mask, morph, dissolve and supported visual-only speed ramp; test short cues/overlap, unchanged audio duration and intermediate frame bounds.
- [ ] 5.2 Complete existing SoundKit P5/P6 evaluation with licensed assets, single sound ownership, optional silence, exact cue anchors, peak/voice clarity and real owner A/B; test collision, missing asset and mix failure; no TTS regeneration.
## 6. Four-format integration
- [ ] 6.1 Connect lesson, advertisement, series-part and Expert to appropriate shared primitives; preserve existing creative goals, genuine UI, localized captions, CTA variants and Expert review-only state. Test four format routes x RU/TJ, short and dense cues, legacy paths and authorized platform routing.
- [ ] 6.2 Record version/hash-bound separate V2 review artifacts; test output isolation, approved snapshot immutability, rollback and no publishing/weekly autopilot leakage. Document minimal central settings and handoff links.
## 7. Acceptance and rollout
- [ ] 7.1 Produce at least 16 paired real MP4s and applicable platform variants; compare frame samples and full playback, run matched resource benchmarks and blinded rubric per design. Report actual numbers and missing evidence separately.
- [ ] 7.2 Repeat all seven audits, run targeted unit/integration tests, npm run lint, npm run check:consistency, mandatory existing CI and real MP4 QA. Resolve root causes, not symptoms. Verify no runtime dependencies or duplicate policy without justified decision.
- [ ] 7.3 Open separate implementation PR with baseline/candidate samples, scores, timings, hashes, tests and risks. Obtain explicit owner acceptance before any V2 production activation; do not merge/publish on planning approval alone.
## M. Marketing and content effectiveness (separate from motion; M1/M2/M3/M5 open; M4 DEFERRED, non-blocking)
- [ ] M1 — CTA alignment. Problem/evidence: RU/TJ Instagram canonical profile-link route differs from confirmed TJ Zernio exact-HSK DM; RU rule unavailable; TJ TikTok stale policy.localizedGuardrails conflicts with active ai-install-guide. Minimal solution: independently read RU/TJ provider rules and exact account IDs, verify actual delivery/link and existing CTA consumers; adjust only future locale-specific canonical CTA resolution, matching spoken/cue visual and metrics; preserve TikTok words/visuals/routing and historical readbacks. Acceptance: both account-specific evidence receipts or explicit blocked RU/TJ, no fake send, one action, existing CTA resolver/locale/platform/approval tests, unchanged TikTok active CTA and historical audio/hash; no automation mutation until authorized.
- [ ] M2 — Audience, Hooks and verifiable reasons. Problem/evidence: generic promises are not checkable; PROMO_WORKFLOW already supplies claim/receipt IDs and actual capture rules; product code proves a conditional seven-day trial and mistake mechanisms, not universal live access or results. Minimal solution: reuse canonical promo evidence and existing creative-format/episode fields; apply the four format-specific editorial criteria in Design M2 (lesson real China problem/early answer/example/self-practice and unchanged Hook Discovery 3,000-view threshold/retest; ad one demonstrated argument and unchanged brand ending; series opening event/character goal/stakes/consequences/payoff and unchanged CTA; Expert documented experience/professional explanation/practical evidence, trust/reach, no CTA). Confirm current product/demo and eligibility, documented owner story and statistics with source/window/denominator. Acceptance: representative RU/TJ future draft per existing format passes claim-to-source, Hook-promise fulfillment, format-specific editorial and visible meaning/cue review; no invented customer results/guarantees, artificial suspense or generic unsupported praise; no duplicated registry, no extra CTA in Expert and no change to other format goals or existing Hook mechanism; Calendar Reserve/Codex ownership unchanged.
- [ ] M3 — Existing Expert editorial audit and improvement. Problem/evidence: 110 items; original ten short scripts need substantive expansion; 024/040 prices blocked pending checkout, other review candidates in design; original Uzbek metadata and CTA-free production copy differ in some entries. Minimal solution: review all 110 for Hook, professionalism, substance, practical benefit, documented personal experience, evidence, volatility and no-CTA; expand first ten eligible production drafts with real useful content; for remaining 100 propose only demonstrated corrections. Use existing editorial audit and receipt fields, mark pass/correct/blocked with source/checked date and smallest localized correction; distinguish illustrative cases from actual client results; verify live regional/device price/terms or use durable non-numeric advice for 024/040. Acceptance: 110/110 accounted for, first 10/10 expansion decisions with substantive material (blocked protected items remain untouched), natural 45–55 second target without filler or hard duration gate; exact IDs/order/topics/original metadata and agreed natural brand mentions unchanged; RU/TJ production entirely CTA-free (no sales, follows, comments or Direct); professionalism/trust/reach retained; no unsupported volatile data or fictional results; no approved/published artifact overwritten, no voice or activation during planning.
**M4 — DEFERRED (not completed; excluded from active task checklist, CI, testing and activation gates).** Problem/evidence: TJ DM and Bio share campaign=bio; current anonymous source visits and subscription-entry totals have different grains, no verified Instagram-to-payment join; current observation metrics only total comments. Retained future solution and acceptance reference: Design M4 deferred proposal (existing Zernio/Feedback sources, possible Bio/DM tags, existing product funnel linkage, explicit unknown/dedup/denominator, no fabricated conversion). No UTM changes, new analytics system/agent/API, attribution tests, HSK-AI-Bot follow-up or integration now. Existing Zernio/Feedback continues as-is. Reopen only on a separate explicit owner decision; M4 cannot block any other task, CI, tests or V2 activation.
- [ ] M5 — Integration/review gate. Problem/evidence: marketing changes would confound V1/V2 and expand agent roles if mixed. Minimal solution: retain original motion tasks and frozen input hashes; place new requirements in proposal/design/spec/tasks; align canonical roles (Reserve editorial, Codex visual, Feedback observations/hypotheses, Autopilot existing QA/publish gates). Acceptance: independent comparisons, source and CTA/audio hashes equal in motion pairs, no duplicate mechanism or policy contradiction, explicit blocked evidence, scope/ownership/rollback review and strict OpenSpec CLI validation; M4 explicitly deferred and absent from active requirements/gates across all four artifacts, existing Zernio/Feedback and M1 unchanged; no implementation, publication, merge or V2 activation under planning approval.

## Workflow follow-up
- Owner-authorized staged rollout only; keep V1 rollback available. Measure actual platform retention and format-specific goal metrics only after separately approved publication; archive when implementation and owner acceptance are verified.
