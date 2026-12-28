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
-- Trusted current-source scheduler authorization, not a public MCP approval.
-- Source snapshot and actual owner standing grant are exact. Candidate rows are
-- inert until the native job commits, when the real receipt is inserted in the
-- same SQL transaction as the canonical head CAS.
CREATE TABLE kantent_weekly_expert_job_authorizations(
 owner TEXT NOT NULL REFERENCES kantent_owner(id), job_digest TEXT NOT NULL CHECK(length(job_digest)=64),
 epoch INTEGER NOT NULL, source_revision TEXT NOT NULL CHECK(length(source_revision)=64), source_snapshot TEXT NOT NULL CHECK(length(source_snapshot)=64),
 grant_id TEXT NOT NULL, grant_client TEXT NOT NULL, grant_resource TEXT NOT NULL, run_id TEXT NOT NULL,
 scheduler_receipt_sha TEXT NOT NULL CHECK(length(scheduler_receipt_sha)=64), started_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL,
 PRIMARY KEY(owner,job_digest)
) STRICT;
CREATE TABLE kantent_weekly_expert_job_candidates(
 owner TEXT NOT NULL, job_digest TEXT NOT NULL, fence INTEGER NOT NULL,
 approval_path TEXT NOT NULL, approval_sha TEXT NOT NULL CHECK(length(approval_sha)=64),
 weekly_binding TEXT NOT NULL CHECK(length(weekly_binding)=64), evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64),
 PRIMARY KEY(owner,job_digest,fence), FOREIGN KEY(owner,job_digest) REFERENCES kantent_weekly_expert_job_authorizations(owner,job_digest)
) STRICT;
CREATE TRIGGER kantent_weekly_expert_authorization_immutable BEFORE UPDATE ON kantent_weekly_expert_job_authorizations
 BEGIN SELECT RAISE(ABORT,'weekly_expert_authorization_immutable'); END;
CREATE TRIGGER kantent_weekly_expert_candidate_immutable BEFORE UPDATE ON kantent_weekly_expert_job_candidates
 BEGIN SELECT RAISE(ABORT,'weekly_expert_candidate_immutable'); END;
CREATE TRIGGER kantent_weekly_expert_commit_requires_standing BEFORE UPDATE OF state ON kantent_canonical_jobs
 WHEN NEW.state='committed' AND NEW.tool_name='weekly-expert-approval-v1'
 BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kantent_weekly_expert_job_authorizations a JOIN kantent_weekly_expert_job_candidates c ON c.owner=a.owner AND c.job_digest=a.job_digest
   JOIN kantent_owner o ON o.id=a.owner JOIN kantent_owner_grants g ON g.id=a.grant_id AND g.owner=a.owner
   WHERE a.owner=NEW.owner AND a.job_digest=NEW.digest AND a.epoch=NEW.epoch AND a.source_revision=NEW.source_revision AND a.source_snapshot=NEW.previous_digest
   AND a.grant_id=NEW.initiating_grant AND a.grant_client=NEW.initiating_client AND a.grant_resource=NEW.initiating_resource AND c.fence=NEW.fence
   AND a.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER) AND o.active=1 AND o.consent_epoch=a.epoch AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL
   AND g.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER) AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))
   THEN RAISE(ABORT,'weekly_expert_standing_missing') END;
 END;
CREATE TRIGGER kantent_weekly_expert_commit_receipt AFTER UPDATE OF state ON kantent_canonical_jobs
 WHEN NEW.state='committed' AND NEW.tool_name='weekly-expert-approval-v1'
 BEGIN
  INSERT INTO kantent_weekly_expert_approval_receipts(owner,job_digest,epoch,source_revision,source_snapshot,approval_path,approval_sha,weekly_binding,scheduler_receipt_sha,evidence_digest,verified_ms)
  SELECT a.owner,a.job_digest,a.epoch,a.source_revision,a.source_snapshot,c.approval_path,c.approval_sha,c.weekly_binding,a.scheduler_receipt_sha,c.evidence_digest,CAST(unixepoch('subsec')*1000 AS INTEGER)
  FROM kantent_weekly_expert_job_authorizations a JOIN kantent_weekly_expert_job_candidates c ON c.owner=a.owner AND c.job_digest=a.job_digest
  WHERE a.owner=NEW.owner AND a.job_digest=NEW.digest AND c.fence=NEW.fence;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'weekly_expert_receipt_missing') END;
 END;
CREATE TABLE kantent_weekly_expert_account_refreshes(
 owner TEXT NOT NULL, job_digest TEXT NOT NULL, platform TEXT NOT NULL, account_id TEXT NOT NULL,
 approval_sha TEXT NOT NULL CHECK(length(approval_sha)=64), weekly_binding TEXT NOT NULL CHECK(length(weekly_binding)=64),
 target_digest TEXT NOT NULL CHECK(length(target_digest)=64), checked_ms INTEGER NOT NULL,
 provider_receipt_sha TEXT NOT NULL CHECK(length(provider_receipt_sha)=64),
 PRIMARY KEY(owner,job_digest,platform,account_id,checked_ms)
) STRICT;
CREATE TRIGGER kantent_weekly_expert_refresh_immutable BEFORE UPDATE ON kantent_weekly_expert_account_refreshes
 BEGIN SELECT RAISE(ABORT,'weekly_expert_refresh_immutable'); END;
