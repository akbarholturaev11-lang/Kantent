-- Individual approved external-media capabilities; only SHA256 token digest is
-- durable, never the opaque URL/token, raw caption or a user-supplied R2 key.
CREATE TABLE kantent_publication_media_capabilities(
 token_sha TEXT PRIMARY KEY CHECK(length(token_sha)=64),
 owner TEXT NOT NULL REFERENCES kantent_owner(id), epoch INTEGER NOT NULL CHECK(epoch>=0),
 grant_id TEXT NOT NULL, grant_client TEXT NOT NULL, grant_resource TEXT NOT NULL,
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), approval_job TEXT NOT NULL CHECK(length(approval_job)=64),
 approval_path TEXT NOT NULL, approval_sha TEXT NOT NULL CHECK(length(approval_sha)=64),
 destination_sha TEXT NOT NULL CHECK(length(destination_sha)=64), language TEXT NOT NULL CHECK(language IN('ru','tg','uz')),
 platform TEXT NOT NULL CHECK(platform IN('instagram','facebook','tiktok','youtube','threads')), account_id TEXT NOT NULL CHECK(length(account_id)=24),
 role TEXT NOT NULL CHECK(role IN('video','cover')), media_path TEXT NOT NULL, media_sha TEXT NOT NULL CHECK(length(media_sha)=64),
 media_bytes INTEGER NOT NULL CHECK(media_bytes>0), object_etag TEXT NOT NULL, storage_kind TEXT NOT NULL CHECK(storage_kind IN('canonical','archive')),
 target_digest TEXT NOT NULL CHECK(length(target_digest)=64), scheduled_ms INTEGER, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL,
 UNIQUE(owner,token_sha), CHECK(expires_ms>created_ms AND expires_ms-created_ms<=1800000)
) STRICT;
CREATE INDEX kantent_publication_media_expiry ON kantent_publication_media_capabilities(expires_ms);
CREATE TRIGGER kantent_publication_media_capability_immutable BEFORE UPDATE ON kantent_publication_media_capabilities
 BEGIN SELECT RAISE(ABORT,'publication_media_capability_immutable'); END;
-- Standing receipt is only inserted by the trusted weekly runner/store after
-- actual original weekly approval, never by caller-supplied checklist flags.
CREATE TABLE kantent_weekly_expert_approval_receipts(
 owner TEXT NOT NULL REFERENCES kantent_owner(id), job_digest TEXT NOT NULL CHECK(length(job_digest)=64), epoch INTEGER NOT NULL,
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), source_snapshot TEXT NOT NULL CHECK(length(source_snapshot)=64),
 approval_path TEXT NOT NULL, approval_sha TEXT NOT NULL CHECK(length(approval_sha)=64),
 weekly_binding TEXT NOT NULL CHECK(length(weekly_binding)=64), scheduler_receipt_sha TEXT NOT NULL CHECK(length(scheduler_receipt_sha)=64),
 evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64), verified_ms INTEGER NOT NULL,
 PRIMARY KEY(owner,job_digest,approval_path)
) STRICT;
CREATE TRIGGER kantent_weekly_expert_receipt_immutable BEFORE UPDATE ON kantent_weekly_expert_approval_receipts
 BEGIN SELECT RAISE(ABORT,'weekly_expert_receipt_immutable'); END;
