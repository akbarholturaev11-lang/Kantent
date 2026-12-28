-- Exact owner proofs are not grants, not media approval execution, and not publication.
-- Pending requests can only be created by a trusted server-side candidate adapter.
CREATE TABLE kantent_owner_exact_approvals (
 request_id TEXT PRIMARY KEY CHECK(length(request_id)=43),
 owner TEXT NOT NULL REFERENCES kantent_owner(id),
 epoch INTEGER NOT NULL,
 grant_id TEXT NOT NULL, grant_client TEXT NOT NULL, grant_resource TEXT NOT NULL,
 release_digest TEXT NOT NULL CHECK(length(release_digest)=64),
 snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64),
 capability TEXT NOT NULL, action_digest TEXT NOT NULL CHECK(length(action_digest)=64),
 evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64),
 request_digest TEXT NOT NULL CHECK(length(request_digest)=64),
 display_json TEXT NOT NULL, expires_ms INTEGER NOT NULL, confirmed_ms INTEGER, confirmed_challenge_id TEXT UNIQUE
) STRICT;
CREATE INDEX kantent_exact_approval_expiry ON kantent_owner_exact_approvals(owner,expires_ms);
