# Story direction and independent writing

For each language, start from the same verified facts, teaching objective and campaign, then write an original opening, example, action, payoff and allowed close for that audience. Reuse the central CTA only where the route requires it. Write and verify the local spoken cues, shots and captions independently. Source hashes bind revisions for review. They never require a translated story or a shared runtime. Keep approved history immutable. A reviewer must still assess meaning and idiomatic speech.

| Direction | Brief and visual action | Voice and closing |
| --- | --- | --- |
| HSK AI | Use the calendar format, Hook Lab and source-checked beginner point. Stage a learner attempting a task, its consequence and the correction or practice. For ads use released product evidence. | Locale primary profile, local CTA Lab and format endings. |
| SHOP | Use the selected product, approved image, SKU, use case and demonstrable benefit under ../shop/formats-24.json. Use the locale and routes in ../shop/channel-pacing.json. | Follow the format voice mode. The RU pilot uses the primary profile. Hold voiced TG pending SHOP voice approval. No unsupported automated reply promise. |
| PROFESSIONAL FORMAT | Follow Expert policy and queue. Show a concrete problem, explain it with evidence, demonstrate an exercise and close with an actionable insight. | Separate locale Expert profile, no sales CTA. Preserve paused voices and separate reservations. |

Stage an observable action at each measured cue. Keep the approved cast, costume, props and location consistent inside the sequence. Change shot size to show the action, reaction or object detail. Inspect the frame before each cue, its onset and the settled action. Select or repair a shot without replacing the voice. Use the live-event safe area and localized captions. An alternative cut is a separate private preview with no inherited approvals.

## Private rehearsal

From `hsk-tu-vous/`, install the project dependencies and use the approved browser, FFmpeg and FFprobe. Restore the private episode reviews, word timings, matching audio under `public/generated/`, and the licensed product image, catalog snapshot and voice receipt from the authorized workspace. Keep those files outside Git. Missing or stale evidence stops the affected story. Consult the [workflow](../WORKFLOW.md), [editing spec](../EDITING_SPEC.md), [promo rules](../PROMO_WORKFLOW.md) and [studio handoff](../../../openspec/changes/complete-kantent-studio/README.md).

```sh
npm run content:studio -- learn
npm run content:studio -- plan speech.ru
npm run content:studio -- run
npm run content:studio -- verify
```

The default pilot set is `notebook.ru`, `cafe.ru`, `speech.ru`. The combined run writes a proposal, two camera stills for each shot, cached clips, a master, captions, contact sheets and a verification receipt. It reuses the recorded voice. For an alternate shot, run `npm run content:studio -- run speech.ru --camera=1:wide`. Running the same story without the override restores the original choice. Keep the latest job receipt with the corresponding revision. A stopped job can reuse verified clips. Never repeat an ambiguous provider request.

Inspect `review/studio/<story>/job.json` and the matching revision’s `verification.json`. Technical checks include decoded frames, caption copy and timing, audio correlation and peak, and distinct shot candidates. Compare the selected action against narration at each cue. Check idiom, pronunciation, continuity and CTA separately. Proposals under `review/studio/editorial/` may inform calendar preparation. These commands neither schedule nor publish, and no proposed script inherits audio or approval. New stories still require their own scenes and timing.

## Stories as data

A story file `<name>.<ru|tg|uz>.json` with `"set": "stage"` is a complete animated scene. Nobody writes new animation code for it. The engine is `scripts/studio/performance.mjs` (actors, props, lens), the drawing is `src/studio/cartoon/`, the gate is `scripts/studio/storyboard.mjs`.

- `location` is one of the keys of `LOCATIONS`. `cast` holds one to three actors with movable artwork (panda, monkey, rabbit, crane). `marks` may move an actor to another side. `props` declares each object by `kind`.
- `ideas` explains every spoken idea by its `cause`, visible `action` and `effect`.
- A shot starts on a measured `cue` and names `angle` (`wide`, `pair`, `close:<actor>`, `prop:<object>`, `paper:<step>` on the desk), what each actor `does` (a verb from `VERBS`), where each prop goes (`panda`, `panda:both`, `table:left`, `front`, `none`) and an optional line: `say` with its `voice`, or a `think` bubble.
- Poses continue from the previous shot, a walk is driven by the covered distance, a held object stays in the paw, the mouth follows the loudness of the saved voice only while that actor speaks. Original foley comes from `scripts/build-stage-sfx.mjs` and is laid under the untouched narration.

Single-room stories keep continuous motion (owner 2026-12-29). The lens travels from aim to aim like a camera on a slider and an aim is held for at least 1.6 seconds, unless an object, a page or another speaker needs its own view. Gestures, props, lines and head marks flow into the next ones and eyes close briefly while an expression changes. The laws are `LENS`, `POSE` and `ease` in `performance.mjs`. Existing single-room motion and its speed checks stay unchanged.

For the owner's complete first-serial repair (2027-01-01), the **same production renderer** also accepts an authored `scene` on a shot: `{location, cast, marks, spots}`. `stageAt` resolves only the actors and props belonging to that room. A new scene establishes a fresh camera and room state; the cinematic shot cuts and slight pushes are driven by the same measured timeline. New locations are `exhibition`, `library`, `bookshop` and `practice`. A shot's `contact` maps a prop to its supporting actor and `near`/`far` paw; both follow the same motion during a transfer. `voice` binds mouth movement only to the actual speaker. `sit` and `turnback` retain a seated character rather than making that character leave. These are reusable story fields in `StoryReview`, not a separate test composition or a substitute production app. The first serial's staging lives beside its unchanged spoken beats in `professional-program.json`.

The gate refuses an unknown verb, place or prop, an unexplained idea, Chinese without pinyin, a cut that changes nothing and a story made of object close-ups. Its answer is `author-required` with the exact shots. Add a verb, place or prop only when several stories need it, with a test.

```sh
npm run content:studio -- run cafe.uz taxi.uz
npm run content:studio -- film train.uz
```

`draft` reads the approved voice timing and `action-lexicon.json`, proposes shots under `review/studio/drafts/` and lists every phrase it cannot show. The author answers that list and saves the finished story here. `film` joins verified parts from `films.json`. Each language keeps its own cast, props, order and jokes: do not copy another language file. `learn` adds the computed author checks (`scripts/studio/authoring.mjs`) and the calendar slot to every proposal. A person still judges idiom and spoken rhythm.

## Production format (owner-approved 2026-12-29)

`content/visual-system.json#studioStage` owns the switch, the first date, the languages and the types that need a story. Only the owner changes them. Booked and published episodes keep their look.

Order of work for every lesson and serial part from that date, in each language on its own:

1. Write the lesson source and the live-event track as before. The cover, the cue binding and the scene gate still use the track. From the week of 2027-01-11 the script and its story are checked first ([Scripts that learn](#scripts-that-learn-owner-2026-12-29)). Generate and verify the approved voice.
2. `npm run content:story -- draft <episode-id> <ru|tg|uz>` proposes scenes from the measured words and lists every open question. The render also writes this draft when it stops with `studio-story-required`.
3. Finish the story in `content/studio/<name>.<language>.json`: answer the questions, write each idea's cause, action and effect, choose this language's own cast, order and jokes. Mark the closing idea with `"cta": true`. A variant without a call to action ends before it.
4. `npm run content:story -- bind <episode-id> <language>`, then `check`, then `sheet`. Look at the sheet: the action fits the spoken word, no face, number or line is covered, props make sense.
5. Run the normal preparation. It draws the story for every platform variant. The mix, caption, cover, approval and publication rules are unchanged.

A missing or stale story stops that language and never returns to the previous look by itself. Expert and advertisement items use a story as soon as one exists and keep the live-event look until then. In an advertisement show the app only through a `phone` prop with a genuine `capture` in the video's language. A file with `"production": false` is a review sample. SHOP keeps its own route.

## Full-screen staging

The [creative map](../../../openspec/changes/complete-kantent-studio/creative-scope.md) connects the existing story types, locale drafts, camera choices and service handoff. The studio review path uses full-bleed backgrounds in `src/studio/Location.tsx` and `src/studio/cartoon/Places.tsx`. Key actions and on-screen copy remain in the safe band. `src/studio/train/Cast.tsx` poses the approved SVG paths. A measured RMS envelope from `voiceEnvelope` drives mouth opening only when the character is speaking. This is amplitude-based animation. It does not identify phonemes. Preview each expression and prop contact before approval.

A changed [notebook opening](../shop/notebook-openings.json) belongs only to the matching product draft, locale and format. Check the entire draft for natural continuity before it can become an episode. Recheck current facts and route approvals. Never infer a new winner from a single observed post.
A missing or stale story stops that language and never returns to the previous look by itself. Expert and advertisement items use a story as soon as one exists and keep the live-event look until then. In an advertisement show the app only through a `phone` prop with a genuine `capture` in the video's language. A file with `"production": false` is a review sample. SHOP is outside this switch.

## Scripts that learn (owner 2026-12-29)

Scripts for this format are written for the stage and improve from results. `scenario-policy.json` owns the limits, the first date (`effectiveFromDate`, week of 2027-01-11) and the types. Everything here steers scripts that have no voice yet. Voices, calls to action, dates, approvals, booked and published work stay untouched, and only the owner makes a permanent rule.

```sh
npm run content:scenario -- collect --write            # daily totals of posts nobody read in time
npm run content:scenario -- freeze --write             # directions of the next week, once, after Sunday 08:00
npm run content:scenario -- brief  <date> <ru|tg|uz>   # read this before writing
npm run content:scenario -- sketch <episode-id> <ru|tg|uz>
npm run content:scenario -- check  <episode-id> <ru|tg|uz>
npm run content:scenario -- learn                      # what published videos show
npm run content:scenario -- due                        # posts to read today
```

**Writing order**, for each language on its own:

1. Read the brief. It holds the goal, the Discovery family, the beats, what helped and what did not in this language, one thing to try, the strongest and weakest openings so far, the places and openings used lately, and the words this stage can act.
2. Write the script so that every sentence is a visible action, a reaction or a spoken Chinese line. The first sentence has somebody in it, every scene has something to do, and the place is one the stage can draw.
3. `sketch` proposes the storyboard from the text alone. Finish it as `content/studio/<name>.<language>.json`.
4. `check` reads the text, compares it with the directions of the week and plays the story on an estimated voice. `content:make` runs the same check and stops with `studio-scenario-required` before a voice is generated.
5. After the approved voice is verified, run `content:story -- bind`, `check` and `sheet` as above. The exact limits apply to the real words.

**How it learns.** Each published post is read once, near its third day. Its result is the share of neighbouring posts on the same account that it beats, so account growth and platform size do not matter. The script is read again from the exact published words (`sourceHash` has to match) and, for a cartoon, from its story. Every choice in `scripts/studio/traits.mjs` is then compared inside one language and one content type. Each account gets its own advice. The cross-platform average is descriptive only.

**Account feedback.** See the [scheduled read path](../feedback/AGENT_PLAYBOOK.md#server-measurements). Inspect `studio.insights.coverage` and `studio.insights.writing` after the transfer. The writing rehearsal matches the next planned weekly test to original locale-specific variants of the reusable lesson brief. It keeps an existing match and flags an unsupported combination for the author. The setup uses the first eligible week before the policy starts. The rehearsal never books that example, freezes a week, or edits a voiced episode. Use the existing scenario brief for the actual assigned date.

**When to adapt.** Follow [the decision table](../../../openspec/changes/complete-kantent-studio/design.md#platforma-uchun-variant) and [scenario policy](scenario-policy.json). Use the latest distinct scripts without searching older results for a more convenient comparison. Lessons and serial parts use the age-matched scenario readings separately. Expert and SHOP use their fixed Hook Lab window and exact topic or product format. A route with no comparable peer keeps the control. Check links and technical delivery before treating low retention as a writing problem.

Run `node scripts/studio/cli.mjs learn` to save local proposals including the reason for each decision. After learning sync, request `studio.trial` with the same lane, locale, platform and account. Use `selected` and `adaptation` for planning. An unused opening in `candidate` is an idea only. A pacing test leaves the words intact. This endpoint covers the current native briefs and SHOP F07. Other SHOP formats stay in local editorial planning. Check availability, authorization and experiment rules separately. No response authorizes publishing.

- A choice becomes advice only with at least three videos on each side, fifteen points of distance, at most a ten percent chance of luck after counting all questions asked at once, and only if no single video carries it. On 2026-12-29 shuffled results of the real Russian videos gave false advice in 5 percent of weeks. Without counting the questions it was 53 percent.
- Advice is followed by a check on later videos only. If three of them do not beat their neighbours, the advice is dropped for eight weeks. `followUp` in `learn` shows held and dropped advice.
- One lesson a week in each language tries the choice that teaches the most. Advice from another language is a trial here, never a fact.
- `scenario-weeks.json` keeps what writers were told and on which evidence. A written week is never changed.
- Daily totals in `content/feedback/timelines/` come from the provider, one row for a calendar day. They fill gaps for these leads only and are never a fixed `24h` or `7d` window.

Too little evidence keeps the shared control. Weekly shared exploration remains independent of platform trials. Do not change the reading age, the limits or `action-lexicon.json` because of a result. Extend the lexicon when a visible action is missed, in all three languages at once.

### Weekly private production on GitHub

Every Monday at 06:17 UTC, `studio-factory.yml` starts one private job per business and language. Wednesday and Friday at the same time verify that week and resume incomplete jobs. All nine combinations run on GitHub Linux independently of Railway, the editor and its files. Manual runs can select one Monday, lane and language. Preserve the original RU issue IDs.

Each writer uses verified examples and separate local actions and narration. TG uses Tajik Cyrillic and UZ uses Uzbek Latin. The current library contains 16 lesson examples and three exercises per direction, with a separate opening week. A later identical draft is held until the library is refreshed. Only a matching Instagram trial can change an opening or pacing. A private UZ SHOP draft creates no destination or sales entitlement.

- RU and UZ check the approved free Fish Audio route. UZ uses the Anvarjon profile for its own lane. HSK AI TG uses Kore. SHOP TG uses Puck. The owner selected Puck for the private TG Professional pilot. Keep the production Expert profile and publication gates separate.
- Only the primary Gemini credential is available to TG. The owner confirmed Free Tier. Clear the repository variable `STUDIO_TG_FREE_TIER` before changing the tariff or key. Restore `confirmed-primary` only for a confirmed free primary account. An uncertain TTS claim requires reconciliation. Never silently switch providers.
- Local Whisper measures each recording. For private TG, UZ and mixed RU/Mandarin speech, the contextual decoder runs on windows shorter than 30 seconds. An Uzbek or mixed-script lexical mismatch can trigger a longer context pass and a final beam search of width three. Acoustic failures stop immediately. When the script ends, the hint drops out so the recognizer can hear silence or extra speech. It must decode the complete ordered copy and agree with ordinary Whisper anchors and audible PCM. No token is forced. Ambiguous takes remain on hold. Use Studio private production with `verify_speech=true`, language and Monday to replay saved sources without TTS, reviewed exceptions, stored timings, rendering or writes. If recognition still differs, listen to the saved source and check the exact narration, including Mandarin. Preserve failed recordings. A listened match can be recorded in `reviewed-speech.json` with its SHA-256, narration hash and profile. The reference timer measures token positions from actual cross-attention. It cannot approve words. A different take, missing speech or missing timestamps must remain on hold.
- Read `studio.renders` with `language` set to `ru` (default), `tg` or `uz`. The three matching receipts are in `weekly`. The original ten prepared slots remain in `reports`. Fetch using `node scripts/studio/cloud/fetch-issue.mjs YYYY-MM-DD all tg` and the existing private transfer grant. Substitute `uz` for Uzbek. See [server evidence and recovery](../../../openspec/changes/complete-kantent-studio/cloud-delivery.md).

### Private long lesson

Run `gh workflow run studio-factory.yml --ref main -f lane=hsk-ai -f language=uz -f week=2026-12-28 -f long_lesson=true` for the dedicated café pilot. The Monday identifies the rehearsal. Repeating the command reuses existing speech and verifies completed chapters before installing tools. The twelve scenes are authored in Uzbek with Mandarin examples from the lesson catalog. Changing the date does not generate a different story. This rehearsal stays separate from the scheduled nine weekly reviews and from publication.

Fetch the verified MP4, SRT, script, timeline and receipt with `node scripts/studio/cloud/fetch-issue.mjs 2026-12-28 hsk-ai uz --extended` from the project directory with the existing private grant. Use `--long` to retrieve the earlier six-scene pilot. The extended lesson adds three four-second response clocks followed by Mandarin audio from measured cues in the recap, with Hanzi and pinyin. The master aligns audio to 1,600 samples per frame at 48 kHz and checks a 5,400–7,200 frame budget at 30 fps. One bounded H.264 encode keeps the file within the private 80 MiB object limit. A failed chapter or invalid duration holds the master.

For one continuous private take, `inspectSpeech` first tries the ordinary transcript. On a mismatch at 30 seconds or longer it locates quiet intervals between recognized anchors and rechecks each window from the original PCM without reviewed exceptions. Only a fresh decode supplies word times. Missing boundaries or unclear speech hold the take. A chaptered production instead measures each source once and offsets cues by cumulative rendered frames.

### Production decisions

A PDF, idea or reference is never an order. Keep private manuscripts out of this public repository. There is no attachment watcher. Use the existing animal rigs, action verbs, staged props, speech cues and camera rules. Do not turn a reference into a collection of stills. The [human face rule](../WORKFLOW.md#human-face-review-for-every-video) still applies across the project.

1. For a new public-safe HSK AI or Professional episode, write its native narration in the language's canonical episode file and its coded shots in the corresponding Studio story. A reference, a draft or a story with `production: false` is ineligible. Run `npm run content:story -- bind-private <episode-id> <ru|tg|uz>` after reviewing the staged actions. This checks the script, shot order, actor rig and props and binds the exact revision. It neither needs nor creates audio. Rebind after edits. Keep previously measured takes in the existing production path. This private route accepts only drawn props. SHOP uses the established product verification path.
2. After integration into main, use the project stdio MCP tool `plan_studio_production` with one `lane` (hsk-ai, shop, professional), `language`, UTC Monday `week` and optional `storyId`. Omit the ID to inspect the weekly control. For an eligible account proposal, plan again with its opaque `trial` value from `proposals[].source` instead of a story ID. A proposal is a writing test only. No extra platform versions are rendered automatically.
3. Only on a production decision, call `start_studio_production` with the same input plus the returned `decision` and `action` set to `start-private-render`. The MCP host needs GitHub CLI workflow access. Only the route, week and digests go to the existing Linux workflow. The runner rechecks the selection before voice work. A changed source, voice profile or trial stops the request. The normal weekly jobs use their existing schedule and immutable identities. No additional scheduler is installed.
4. A dispatch response means requested. Check the run and the private receipt before retrying a lost response. Use `get_studio_production` with the returned lane, language, week, source and decision to read the original order even after the plan rotates. The tool uses the private transfer grant and FFmpeg. A pending claim requires reconciliation before any retry. The verified result covers the master bytes, measured words, continuous shots and unchanged AAC stream. It does not certify speech quality.
5. For a separate check on a GitHub runner use `verify_studio_production` with those same five fields and `action` set to `verify-existing-on-linux`. The runner reads R2 with its own OIDC identity. It cannot fall through to the producer on missing or invalid data. A request is not proof until the verification job completes.
6. For a separate story or trial, set `STUDIO_SOURCE` to the exact returned source and run `node scripts/studio/cloud/fetch-issue.mjs <week> <lane> <language>` with the existing transfer grant. The result is stored separately by order ID. Rendering grants no publishing approval.

Test planning, delegation and recovery with `node --test scripts/studio/production-control.test.mjs`. The transport and storage are simulated. Use a small real render only for a question these checks cannot answer.

### Scheduled desk orders

For an approved HSK AI or Professional coded story, choose either direct dispatch above or the existing scheduled runner below.

1. Create a private `studio.order` with a public-safe `requestId`, lane, language and `targetWeek` (UTC Monday). Leave manuscripts and private attachments out of Git. Hand research and writing to the director through `studio.work`.
2. Run `npm run content:story -- bind-private <episode-id> <ru|tg|uz> <requestId> <YYYY-MM-DD>` and merge the reviewed source to main. Run `plan_studio_production` for the same storyId, week, lane and language. Check the returned deskRequest. Rebinding without the last two arguments removes scheduled delivery.
3. With the director lease and current revision, call `studio.work` with action `{op: "queue-render", source, decision, lease, note}` using that plan. The scheduled GitHub job checks both the bound source and the director decision during the target week. An unclaimed order does not start provider setup. Weekly jobs and SHOP product verification remain separate.
4. Inspect `studio.tasks` and `studio.renders` with its exact `order` (lane, language, week, source, decision). Only a matching stored result moves the render to QA. A replacement runner may claim an expired lease. A transient first failure can resume at the next scheduled check. Reconcile any uncertain speech request before retrying. For a changed source or missed week, use `return-to-director` on an inactive render and review the new plan. A different target week needs a matching brief. No step grants publication approval.

### Review the selected script before calendar entry

Run `npm run --silent content:scenario-buffer -- --json` for `calendarProposals`
and `campaignHolds`. The control stays visible even when no trial is proposed.
Read the selected opening, story, example, close and actions in the target
language. Check the separate destination ending and the actual source revision.
Resolve each item in `open` before recording a review.

Store each speaker's review privately in
`review/studio/editorial/author-reviews.json` under the exact `reviewKey`.
Each value has an `author`, the route's `language`, an ISO `reviewedAt` and
a `checks` object with one boolean for each named check in the proposal.
Only the reviewer records a true check after examining that item. Rerun the
command to see `reviewed-proposal`. Changes to copy, actions, facts, decision,
destination, voice, ending or slot need a new review. This does not write
a booking, authorize production, or approve publication.

### Inspect coverage without making videos

`npm run --silent content:make -- --coverage` reads planned episodes from
the studio rollout date, the next queued Expert episode, separate Professional
destinations, and the SHOP formats. It includes inactive destinations and
missing samples so the operator can distinguish them from eligible routes.
An empty `open` means the source checks in this report passed. The full audio,
scene, publication and approval gates still apply in the production command.

For an actual reviewed cut, put the private file under
`review/studio/samples/<sha256>.mp4`. In `review/studio/sample-reviews.json`
use the row's `key` as the key. Its value has `sha256`, `reviewer`,
`reviewedAt` (ISO) and `checks`. Each check listed in `sample.pending` needs
a true entry only after the actual inspection. Review cue frames immediately
before, on and after the word, privacy, action, props, subtitles, safe area
and duration. Record listening on both devices, product checks or Mandarin
and recall where applicable. Record owner review only after it happened.
This report checks receipt completeness and file identity. It grants no
authority to publish. Never use estimated rehearsal times as measured cues.

## Professional RU week

The program visual review in professional-program.json is currently rejected by the owner. The Sunday scan reports visual-format-rejected for these new serial/practice variants and performs no provider reads or rendering. Single-order MCP plans expose the same hold, and start_studio_production refuses it. Existing primary Expert videos retain their current workflow. Saved audio, masters and measurements remain available for readback and correction.

The Sunday job in `.github/workflows/studio-factory.yml` runs at 06:02 UTC. A single GitHub runner checks all 14 private orders, installs tools at most once and produces missing masters sequentially. The other scheduled Factory jobs do not select the serial. A rerun uses the original GitHub run date. If a speech claim has no recording, investigate it before resuming. Keep missing scripts open. Never loop a season.

From `hsk-tu-vous/`, `node scripts/studio/cloud/weekly-program.mjs plan 2027-01-04` prints the non-publishing plan. For a single MCP preview call `plan_studio_production` with `{"lane":"professional","language":"ru","week":"2027-01-04","programDate":"2027-01-04","programSlot":"serial"}`. Use `expert` for the second slot. A direct story ID and a date/slot request share the same order. A new source revision or caption requires a new decision.

In `professional-program.json` each legacy beat contains narration, lead action, supporting action, camera, changes to prop placement and an optional supporting role. Old animal role tokens are migration aliases only; `professional-program.mjs` resolves serial roles to the independent story cast. New authored `staging` uses the actual story character IDs. The clock comes from measured speech. The first season has 26 story entries and two separately labelled epilogues. The 28 RU practice scripts take their topics from 006–033, with full episode hashes for 006–012 and RU editorial draft hashes thereafter. These new private variants do not change primary editorial statuses, reservations, original scripts or paid audio.

The job summary reports technical results for each planned release time. The special calendar CLI reads a verified Studio receipt for a proposed preview only. A master still needs visual, voice, language, face, product and link review plus the separate approved publishing package. Never treat the summary or a proposed time as Zernio evidence. There is no automatic DM in this job.

The independent fiction serial (`direction: professional`, `id: expert-serial-NNN`, `presentation: professional-serial`) uses original illustrative adults from `content/studio/serial-characters.json`. HSK educational mascots stay in their own lesson and learning-series scope. Human heads are natively featureless, with crisp hair, ears and clothing; acting comes from body, head, hands and the verified voice. The character registry binds to the visual order and continuity hash, independently of the saved speech key. Production serials also include the portable renderer/planner code revision, package lock, Remotion config and visual policy in their visual source, so a code-only pose fix cannot reuse an old master. The source revision is carried inside the serialized plan, verified by the renderer before drawing and matched against the stored story during master readback; this binds the remote part/receipt prefix as well as the packet lookup key. Speech identity remains narration plus its approved voice profile, plus `story.speechTurns` for multi-speaker serials whose character voices are selected once by the owner and locked for the entire season in `content/studio/serial-characters.json` (`akbar`, `farid`, `xiaoyu`, `noziya`, `seller`, all `$0` `fish-audio/s3-pro:free`). Visual-only fixes leave `speechTurns` and the multi-speaker `voiceId` unchanged so saved multi-speaker audio is reused without re-synthesis. Both local authoring and Worker `studio.draft`/`studio.check` resolve that same scope. Technical skill recommendations select an engine recipe, never a creative cast policy. After a Worker update, refresh the MCP client’s tool catalog: `studio.check` must expose `id` and `presentation` and allow up to eight total characters, with one to three visible per scene. An old client schema can strip those fields and truncate the cast even though `studio.draft` already uses the new registry. This is a client metadata refresh, not a request for wider OAuth or publication permission.

Use the existing Stage/StoryReview, Factory, measured narration and export. `scene` selects the room and its visible cast; `contact` binds a supporting hand to the prop. `hand:actor` shows a gesture, human `close:actor` frames a reaction, and `prop:item` shows a real story detail. Independent serial cuts retain the author's measured cue choices. `floor:left|mid|right|actor` puts a chair on its legs, so a lateral push does not turn into carrying it. Additional cuts must reveal a cause, action, reaction or consequence; a higher shot count alone proves no creative quality.

## Restore a Professional program export

The Sunday runner restores each newly verified program master into the existing Expert export layout after rendering. The private master and its measurements remain in R2. An operator or agent on a later server can restore the same files using the private readback grant or the existing GitHub OIDC identity.

Run `node scripts/studio/program-export.mjs expert-serial-001 2027-01-04`. The command checks the current immutable order and packet, copies the exact master, uses measured word timings for SRT and extracts one 1080×1920 JPEG cover. It creates both Instagram and TikTok packages without generating speech or rendering the master again. An existing review is retained.

After reviewing the final master, use `node scripts/studio/program-export.mjs ID qa.json --record-review`. The QA JSON supplies the exact order, packet and video hashes, reviewer, checkedAt, pictureChecked, voiceChecked, languageChecked, claimsChecked, linksChecked and the hash-bound faceReview including the cover. These booleans represent completed checks. The function checks the saved files and updates both package identities together.

The regular special calendar, exact preview, approve-package and secondary publication batch then handle the result. A restored export or a recorded QA does not grant publication approval. Persisted source, packet, media, post or subtitle changes invalidate the subsequent approval. See [social profile links](../SOCIAL_LINKS.md) for the verified fixed destinations.
