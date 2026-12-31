## ADDED Requirements

### Requirement: One durable owner workflow
The existing owner controller SHALL remain authoritative for typed operations, private checkpoints, approvals and writes across local, primary remote and fallback execution.

#### Scenario: Start result is uncertain
- **WHEN** a start call fails without a confirmed response
- **THEN** reconcile the exact lease, status, stage, provider ledger and remaining budget before permitting another start
- **AND** a stopped job with no render request supplies no render success evidence

#### Scenario: Recover after interruption
- **WHEN** a worker disappears during voice, render, upload or review
- **THEN** its successor verifies source, locale, voice, artifact hashes, stage and lease version, rejects late writes and resumes from the last verified checkpoint
- **AND** an uncertain provider call awaits reconciliation with the existing request

#### Scenario: Railway is unreachable or its project was deleted
- **WHEN** an accepted render packet in private R2 has no matching completion receipt
- **THEN** the scheduled GitHub executor SHALL discover it independently of Railway and the workstation, resume verified parts and skip verified output on retry
- **AND** a damaged receipt or an unavailable research feed SHALL NOT prevent other valid slots from rendering
- **AND** the fallback grants no publishing, voice generation or paid-start authority

#### Scenario: No authority or no supported route
- **WHEN** a grant is revoked, a private input is unverified, a required scope is absent or the cost allowance is unknown or exhausted
- **THEN** the affected operation is held and reports a recoverable reason without exposing secrets or enabling another paid route

### Requirement: Private weekly studio production
A dedicated GitHub-hosted workflow on main SHALL create one private review per direction, language (RU, TG, UZ) and UTC week independently of Railway and desktop media.

#### Scenario: A week has no prepared inputs
- **WHEN** a new week starts and the approved free route is available
- **THEN** write the direction-specific script, persist one speech request, measure the recorded words and produce a verified private master
- **AND** apply only eligible channel-specific writing trials and omit any unverified offer

#### Scenario: A recording requires an independent check
- **WHEN** automatic recognition cannot confirm the exact words
- **THEN** preserve the recording and require independent review of the script, voice and audio before measuring the reference with local Whisper DTW
- **AND** a change of language, profile, source recording or narration invalidates that check
- **AND** the review confers no publishing authority

#### Scenario: A weekly job is repeated
- **WHEN** the job already has a matching master and receipt
- **THEN** verify the bytes and frame count before skipping setup and speech
- **AND** expose status separately from prepared slots without modifying publication state

### Requirement: Remote acceptance with the Mac offline
The server SHALL demonstrate a complete private run under its real identity and an explicit measured cost limit before taking over scheduling.

#### Scenario: Rehearse a historical reference
- **WHEN** an authorized reference rehearsal is admitted
- **THEN** verify the deployed code and runtime against the recorded private build, restore approved inputs, and compare Linux with the original timeline, sound and visuals without new generation
- **AND** retain technical and independent visual verdicts separately

#### Scenario: Demonstrate unattended recovery
- **WHEN** the Mac is offline and a remote authenticated job is interrupted and resubmitted
- **THEN** one private review package with verified contents is retrievable from another client without a local file, cookie, process or remote desktop session
- **AND** the original calendar and social bookings remain unchanged during this test

### Requirement: Publication safety and rollback
Only an existing authorized publisher SHALL admit a matching final package after live route, owner policy, offer, link, pause, destination and duplicate checks.

#### Scenario: A destination changed
- **WHEN** a connected account changes, a link no longer resolves, rights expire or a live offer no longer matches the package
- **THEN** hold the affected target and retain independent targets and prior receipts

#### Scenario: Ambiguous publish and rollback
- **WHEN** a platform times out or a writer fails during cutover
- **THEN** reconcile by provider ID and exact revision before retry, fence the outgoing writer and restore a single scheduler with the latest ledger
- **AND** approval of one package cannot authorize a different cut or account

### Requirement: Accountable handoff from brief to review
The existing studio SHALL track the accepted input revision, active role, lease, output digest, cost, failure and next action through research, writing, direction, audio, render, QA and subsequent authorized operations. Public references SHALL be a source of hypotheses only.

#### Scenario: A scheduled idea becomes a private review
- **WHEN** a scheduled market observation leads to an eligible localized brief
- **THEN** resolve the actual configured destination and hand each verified result to the next role until a private review or a specific missing input is recorded
- **AND** demonstrate scheduled execution separately from a manual dispatch, including creation of the private render input without local file transfer

#### Scenario: Owner request requires a new style
- **WHEN** a private owner order requests a topic and style outside existing business templates
- **THEN** preserve its brief, return unsupported creative work to the responsible role and resume from the accepted material
- **AND** keep it out of business schedules, experiment results and automatic publication

#### Scenario: Uploaded media is not an observed publication
- **WHEN** Zernio accepts media or reserves a slot without a confirmed platform post
- **THEN** retain the corresponding receipt and wait for the actual publication mapping before counting performance

### Requirement: Recover short private speech without a new take
The studio SHALL reuse the saved source when short private Uzbek or Tajik speech fails ordinary recognition. Contextual recognition SHALL leave other tokens available and require complete word order, measured timing, ordinary decoder support and audible speech. Reference-only timing SHALL require an independently listened source and script pair.

#### Scenario: A prompted word falls in a silent gap
- **WHEN** spelling context suggests the missing word but the corresponding audio interval is silent or lacks a distinct measured anchor
- **THEN** hold the take with the word position and retain the original audio without requesting another recording

#### Scenario: Verify automatic recognition of a completed issue
- **WHEN** a speech replay is dispatched for a saved language, business and week
- **THEN** read only the script and original voice, bypass manual exceptions and cached timing, and report automatic recognition or a failed check
- **AND** do not reserve TTS, write to storage, render a new master or publish anything

### Requirement: Time continuous speech and resume a long private lesson
The studio SHALL support private narration beyond the 30-second decoder window and preserve the ordered script and measured timing across language switches. The dedicated Uzbek–Mandarin lesson SHALL remain independent of weekly issue keys and publishing.

#### Scenario: A continuous recording requires contextual recognition
- **WHEN** a private long take needs corroboration after ordinary recognition
- **THEN** select real pauses supported by aligned words, recheck the entire audio as contiguous shorter windows and offset verified words by their actual sample positions
- **AND** reject unsupported cuts, missing words, silent substitutions or extra speech without estimating timestamps

#### Scenario: A single chapter fails after synthesis
- **WHEN** the same lesson is dispatched again
- **THEN** reuse stored source recordings, verify completed chapter receipts and resume unfinished work
- **AND** release a private master only after verifying all chapters, every word, continuous frames, audio duration, the 180–240 second runtime, full decode and storage readback

#### Scenario: The learner answers before hearing the example
- **WHEN** an extended practice question ends
- **THEN** show a four-second response clock before the measured answer and reveal Hanzi and pinyin
- **AND** reuse the unique matching recap phrase and account for the complete practice interval in all later subtitles and audio

### Requirement: Decision-driven coded production

The studio SHALL keep references inert and use the existing coded stage for new private productions. The canonical human face privacy rule and final video and cover verification SHALL remain in force.

#### Scenario: The owner shares an example or asks for a plan
- **WHEN** a reference, draft or plan is provided without a production decision
- **THEN** do not dispatch, synthesize speech, render or publish

#### Scenario: One exact production is requested
- **WHEN** the local MCP receives an explicit private render request for a reviewed source or a weekly control
- **THEN** check the exact source, lane, language, week and voice identity before provider work
- **AND** reuse completed work and keep separate orders out of the weekly control slot

#### Scenario: Evidence differs across accounts
- **WHEN** one eligible route proposes an opening or pacing trial
- **THEN** keep the shared master unchanged and isolate that variant to the exact business, language, platform and account

#### Scenario: A final output changes
- **WHEN** a video or its cover differs from the reviewed hashes
- **THEN** block prepublication simulation even when an approval exists
