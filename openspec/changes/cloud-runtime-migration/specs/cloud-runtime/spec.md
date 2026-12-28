## ADDED Requirements
### Requirement: Authenticated remote tools
The cloud runtime SHALL authenticate owner-approved scopes and expose bounded typed operations only.
#### Scenario: Unauthorized tool
- **WHEN** a client is anonymous, revoked, wrong-resource, insufficient scope or requests an arbitrary command
- **THEN** access is denied without processing or exposing tokens and files.
#### Scenario: Authorized read
- **WHEN** the owner-authorized client invokes status
- **THEN** exact persisted status and next action are returned without starting compute.

### Requirement: Portable quality-preserving execution
Execution SHALL retain the canonical renderer, model, approved audio, cues and release rules and validate parity before cutover.
#### Scenario: Missing Whisper or artifacts
- **WHEN** a required binary/model, source hash, audio or cue receipt is missing or changed
- **THEN** the job blocks with an exact reason and no paid fallback or protected regeneration.
#### Scenario: Linux comparison
- **WHEN** a controlled comparator finishes
- **THEN** actual independent frame/audio/cue review and measured resource result determine acceptance, not a fabricated quality percentage.

### Requirement: Durable nonduplicate recovery
Jobs SHALL use immutable stage inputs, verified checkpoint manifests, fenced leases and idempotent side effects.
#### Scenario: Lost worker
- **WHEN** compute is interrupted and a new worker claims the job
- **THEN** only intact matching stages resume and an ambiguous external operation is reconciled before retry.
#### Scenario: Duplicate request
- **WHEN** the same request is repeated or an existing scheduler remains active
- **THEN** existing result/status is returned without duplicate provider bill, media or publication.

### Requirement: Cost and release authority
The system SHALL fail closed on unknown budget, unapproved account, unverified package or missing release authorization.
#### Scenario: No cloud entitlement
- **WHEN** account or plan or remaining budget cannot be confirmed
- **THEN** deploy/paid compute remains disabled and current production remains intact.
#### Scenario: Attempt publish
- **WHEN** a job asks to publish without exact canonical owner approval or standing scope
- **THEN** no external write occurs and its package remains review-only.
