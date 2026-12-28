-- Dedicated tagged historical reference-render proof. Never shares synthetic profile/assets proof.
CREATE TABLE IF NOT EXISTS cloud_reference_preview_jobs (
 owner TEXT NOT NULL CHECK(owner='kantent_owner'), epoch INTEGER NOT NULL CHECK(epoch>=0),
 digest TEXT NOT NULL CHECK(length(digest)=64), request_json TEXT NOT NULL CHECK(json_valid(request_json)),
 grant_id TEXT NOT NULL, grant_client TEXT NOT NULL, grant_resource TEXT NOT NULL CHECK(grant_resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp'),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','verifying','staged','rendering','verified','failed')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3), fence INTEGER NOT NULL DEFAULT 0 CHECK(fence=attempts),
 cursor INTEGER NOT NULL DEFAULT 0 CHECK(cursor BETWEEN 0 AND 7), lease_until_ms INTEGER NOT NULL DEFAULT 0,
 attempt_started_ms INTEGER NOT NULL DEFAULT 0,
 deadline_ms INTEGER NOT NULL, receipt_json TEXT CHECK(receipt_json IS NULL OR json_valid(receipt_json)),
 PRIMARY KEY(owner,digest), CHECK((status='verified')=(receipt_json IS NOT NULL)),
 CHECK(json_extract(request_json,'$.tag')='reference-render-v1')
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS cloud_reference_preview_single_active ON cloud_reference_preview_jobs(owner) WHERE status IN ('queued','verifying','staged','rendering');
CREATE TRIGGER IF NOT EXISTS cloud_reference_preview_immutable BEFORE UPDATE ON cloud_reference_preview_jobs
WHEN NEW.owner<>OLD.owner OR NEW.epoch<>OLD.epoch OR NEW.digest<>OLD.digest OR NEW.request_json<>OLD.request_json OR NEW.grant_id<>OLD.grant_id OR NEW.grant_client<>OLD.grant_client OR NEW.grant_resource<>OLD.grant_resource OR NEW.deadline_ms<>OLD.deadline_ms OR OLD.status IN ('verified','failed')
BEGIN SELECT RAISE(ABORT,'immutable_reference_job'); END;
CREATE TRIGGER IF NOT EXISTS cloud_reference_preview_initial BEFORE INSERT ON cloud_reference_preview_jobs
WHEN NEW.status<>'queued' OR NEW.attempts<>0 OR NEW.fence<>0 OR NEW.cursor<>0 OR NEW.lease_until_ms<>0 OR NEW.attempt_started_ms<>0 OR NEW.receipt_json IS NOT NULL
BEGIN SELECT RAISE(ABORT,'invalid_reference_initial'); END;
