# Professional Motion V2 — planning source (not implementation)
Baseline main: ba3ffcd45e0f03732dfd20cdd3b3251f9d21f5c9. Active root: hsk-tu-vous. Canonical AGENTS.md, AI_RULES.md, PROJECT_MEMORY.md, content/WORKFLOW.md, EDITING_SPEC.md, PROMO_WORKFLOW.md and docs/audits/WORK_CONTEXT.md remain authoritative. OpenSpec is a planning overlay only. No runtime, publishing, audio generation, or activation change. The supplied reference is owner-provided, not stored in GitHub; observations below are sampled visual evidence, not a verified speech/SFX transcript or exhaustive manual frame review. All tasks remain open.

<!-- artifact: proposal -->
# Proposal
## Why
Existing professional motion is primarily an illustrated lesson feature and current semantic selection is partly positional/hash-based. Improve intentional editing across all four formats without rebuilding the renderer or compromising proven content and publication contracts.

## What Changes
- Add a review-only unified semantic shot/motion plan on the existing verified voice/cue timeline; expand existing camera, shot, graphics, kinetic type, transition and audio adapters only where evidence shows a gap.
- Adapt lesson, advertisement, series-part (short/serial) and Expert routes to their own editorial goals and safe defaults. Preserve existing independent premium HyperFrames routing.
- Establish identical-input V1/V2 real-render comparisons, measurable resource and synchronization gates, human visual QA, and explicit owner-controlled activation/rollback.

## Capabilities
### New Capabilities
- `semantic-motion-direction`: cue-bound shot selection, composition and coordinated motion across formats.
- `motion-review-and-rollout`: reproducible comparison, protection and approval requirements.
### Modified Capabilities
None (no existing OpenSpec capability inventory in Kantent at baseline).

## Impact
Existing Remotion composition, shared timing compiler, professional motion, semantic adviser, MotionKit, SoundKit, promo and Expert render paths; visual-system and existing canonical policies only. No new runtime service, AI API, dependency, parallel engine or paid assets by default. Existing code behavior remains default until explicit owner activation.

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
Goals: one semantic decision path and one cue clock; shared reusable primitives, format-specific direction; reproducible before/after review.
Non-goals: changing scripts, CTA, voice, translation, character, publication, experiment goals or calendar; replacing Remotion, migrating HyperFrames, inventing fake UI or mandatory tracking service; automatically publishing V2.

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

## Risks / Trade-offs
[Over-animation] → deliberate holds, readability and meaningful choices. [Incompatible assets] → explicit static/hard-cut fallback or block. [Resource increase] → paired budgets; profile heavy effects, reuse caches. [SFX collision] → single event ownership and audio QA. [Historical changes or auto-publish] → immutable snapshots, separate review and explicit owner approval. [Reference limited sampling] → P0 complete local visual/audio inspection before tuning. [No real voice assets on CI] → synthetic checks only, local owner-authorized real render. [Config drift] → central policy and version/hash checks. [CI success misunderstood] → separate structural, render and owner acceptance evidence.

## Migration Plan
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
## Workflow follow-up
- Owner-authorized staged rollout only; keep V1 rollback available. Measure actual platform retention and format-specific goal metrics only after separately approved publication; archive when implementation and owner acceptance are verified.
