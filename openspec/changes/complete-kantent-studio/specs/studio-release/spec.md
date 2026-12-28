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

#### Scenario: No authority or no supported route
- **WHEN** a grant is revoked, a private input is unverified, a required scope is absent or the cost allowance is unknown or exhausted
- **THEN** the affected operation is held and reports a recoverable reason without exposing secrets or enabling another paid route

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
