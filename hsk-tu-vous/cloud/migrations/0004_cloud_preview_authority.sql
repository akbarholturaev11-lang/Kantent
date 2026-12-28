-- Draft guarded lifecycle extension. Existing V1 and V2 test rows stay separate.
ALTER TABLE cloud_verified_preview_jobs ADD COLUMN grant_id TEXT;
ALTER TABLE cloud_verified_preview_jobs ADD COLUMN grant_client TEXT;
ALTER TABLE cloud_verified_preview_jobs ADD COLUMN grant_resource TEXT;
ALTER TABLE cloud_verified_preview_jobs ADD COLUMN grant_scope TEXT;
CREATE TRIGGER cloud_preview_grant_immutable
BEFORE UPDATE OF grant_id,grant_client,grant_resource,grant_scope ON cloud_verified_preview_jobs
WHEN NEW.grant_id IS NOT OLD.grant_id OR NEW.grant_client IS NOT OLD.grant_client
 OR NEW.grant_resource IS NOT OLD.grant_resource OR NEW.grant_scope IS NOT OLD.grant_scope
BEGIN
 SELECT RAISE(ABORT,'preview_grant_immutable');
END;
CREATE TRIGGER cloud_preview_grant_initial
BEFORE INSERT ON cloud_verified_preview_jobs
WHEN (NEW.grant_id IS NOT NULL OR NEW.grant_client IS NOT NULL OR NEW.grant_resource IS NOT NULL OR NEW.grant_scope IS NOT NULL)
 AND (NEW.grant_id IS NULL OR NEW.grant_client IS NULL OR NEW.grant_resource IS NOT 'https://kantent-cloud.hsk-ai-shop.workers.dev/mcp'
 OR NEW.grant_scope IS NOT 'kantent.manage'
 OR NOT EXISTS(SELECT 1 FROM kantent_owner_grants g WHERE g.id=NEW.grant_id AND g.owner=NEW.owner AND g.client_id=NEW.grant_client
  AND g.resource=NEW.grant_resource AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL
  AND g.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)
  AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=NEW.grant_scope)))
BEGIN
 SELECT RAISE(ABORT,'preview_grant_invalid');
END;

-- Count actual unique immutable reservations, even orphaned objects, until
-- reviewed retention cleanup. No automatic deletes or external billing.
CREATE TABLE cloud_preview_object_budget (
 owner TEXT NOT NULL CHECK(owner='kantent_owner'),
 epoch INTEGER NOT NULL CHECK(epoch>=0),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^a-f0-9]*'),
 bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 16777216),
 created_ms INTEGER NOT NULL CHECK(created_ms>=0),
 PRIMARY KEY(owner,digest,sha256),
 FOREIGN KEY(owner,digest) REFERENCES cloud_verified_preview_jobs(owner,digest)
) WITHOUT ROWID, STRICT;
CREATE TRIGGER cloud_preview_budget_immutable
BEFORE UPDATE ON cloud_preview_object_budget
BEGIN
 SELECT RAISE(ABORT,'preview_budget_immutable');
END;

-- HMAC service proofs have short time-to-live and one-use nonce per runner.
-- Nonces are not bearer tokens; bounded expired-row pruning only.
CREATE TABLE cloud_preview_service_nonce (
 runner_id TEXT NOT NULL,
 nonce TEXT NOT NULL,
 expires_ms INTEGER NOT NULL,
 PRIMARY KEY(runner_id,nonce)
) WITHOUT ROWID, STRICT;
CREATE INDEX cloud_preview_service_nonce_expiry ON cloud_preview_service_nonce(expires_ms);
