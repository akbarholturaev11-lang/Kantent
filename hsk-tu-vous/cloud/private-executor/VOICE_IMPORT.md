# Current native voice lifecycle increment (source-only)

The original scripts/import-voice.mjs CLI keeps the existing fresh Git check,
publication ledger/approval guard, profile and language policy, exact narration
hash, word-cue validation, audio-duration and scene timing, and output bytes.
The canonical body is extracted into importVoiceArtifacts so a private execution
adapter can supply a cloud release/source attestation without faking a Git
checkout. The original local CLI option parsing is unchanged. The private import
writes the same four canonical outputs and additionally labels source provenance,
keeps project-relative references instead of temporary absolute paths, and
declares publicationAuthorized:false. No voice is generated or audio altered.

The supervisor materializes the verified exact private owner snapshot; it must
independently check the actual release Git commit and main ancestry, and use its
trusted verifyGitHubSource callback, not any MCP input 'verified' flag. The helper
checks exact releaseCommit/releaseDigest/snapshotDigest, branch, remoteMain,
mainAncestorVerified, and fresh timestamp, and uses a distinct
cloud-private-voice-import-source-attested provenance (not clean Git-main).
Source binding and existing owner/manage proof are checked again at completion.
The operation requires a verified prepared draft with exact voiceTextHash,
same episode/locale MP3/WAV and SRT/VTT owner manifest refs, and an approved or
canonically authorized designated-sample voice profile. Missing material is a
legitimate blocker; no replacement voice is bought or synthesized. The original
canonical handler ensures timing and exact normalized script match; it cannot
prove the actual speaker/voice rights or audio semantics of owner-supplied input,
so actual owner-supplied provenance/listening remains separate.

prepareCurrentVoiceReuse independently verifies the exact imported canonical
voice file, profile, current narration, caption file/word cues, source snapshot
and owner proof, invokes the original generate_voice native stdio handler
with forceNewTake:false, and requires positive reusedImportedVoice and no TTS/STT
proof plus unchanged exact source files. New provider generation is not wired;
force new fails before stdio. Existing provider credentials must never be sent
to the private container; new TTS must use authorized existing provider route
and idempotent exact signed job request, explicit current profile/sample policy,
spend controls, and genuine readback. No new provider, spend, voice reconstruction
or paid API calls occur here. Existing approved voice metadata is not treated
as universal owner consent to change voice/model or approve a sample.

Integration: parent-owned existing current job transport materializes and
hashes source refs with streamed ingress, calls these internal functions with
trusted adapters, independently inventories all effects against allowedEffects,
writes immutable output blobs and atomically commits the existing fenced
owner snapshot/digest/grant receipt. Reuse allows no changes. No permanent
16 MiB limit is imposed by these drivers (transport still needs streamed support).
No generic absolute paths, raw public object endpoints or shell accepted.
Exact owner voice/model/sample authorization must use separately verified one-time
owner action proof (native Passkey and exact candidate), not agent's wording.
This branch does not enable live MCP routes or provider credentials.

Local synthetic fixture acceptance: actual canonical MP3/VTT and WAV/SRT
imports preserve exact input hashes, use canonical scene alignment, and give
~20.2s output from isolated synthetic tone/word cue input. Actual original
generate_voice through native stdio reuses the exact imported result, no
provider; wrong transcript, protected stage, cross-owner, stale/mismatched
source proof, traversal and force-new fail closed. Test date 2027-01-04 is
existing public planned source copied to isolated temp; no actual owner media.
The 2026-12-28 source was initially selected but its real canonical provider
receipt guard correctly refused mutation, so fixture used another unposted
source. No production changes, real owner data/approval/provider calls.

## Exact voice/model/sample decisions (source-only candidate adapter)

current-voice-approval.mjs implements the trusted candidate and native execution
interfaces for all five existing owner-exact voice operations. It independently
re-hashes exact owner-snapshot profile, sample audio/captions/metadata and
prepared episode references, invokes original policy functions, and constructs
an evidence digest bound to action digest, release, snapshot, owner/epoch and
independent provider capability/presentation receipts where applicable.
The stage adapter supplies the existing owner exact approval service
loadVerifiedCandidate callback; its returned kind matches the existing gate map.
Human display lists exact model/provider/voice/locale and action, proposed words
for owner confirmation, exact sample hashes if applicable. No credential or
general file path is exposed. Candidate creation never performs actual TTS,
publication or owner approval.

Native execution calls original same canonical stdio handler only after a
separate verified exact Passkey proof query, rechecks that proof before the
authoritative commit, and restricts draft effects to the exact primary/Expert
profile. Native handler receives the same args the owner confirmed, not an
agent-generated proof claim. Actual D1 CAS must atomically join and consume the
one-use exact proof on unchanged source and original grant; this driver alone
does not do so and no public route is enabled here. Existing native primary or
Expert sample already approved does not become a new sample automatically.
Provider capability receipt and audition presentation receipt must be actual
trusted, exact owner/snapshot/config/media readbacks. Synthetic tests prove the
adapter and canonical handlers, not actual provider support or owner listening.

Four test cases exercise five original native handlers over isolated copied
source and synthetic samples: Expert choice, sample model decision, designated
Expert authorization, Expert preserved sample approval, and primary preserved
sample approval. Missing or mismatched owner proof, missing independent provider
receipt, and missing audition presentation receipt fail closed. Actual hosted
owner confirmation and atomic proof consumption remain required.
