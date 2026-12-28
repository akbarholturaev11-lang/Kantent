-- V2 local/hosted verification contract draft. Do not apply to live D1 yet.
-- V1 cloud_review_jobs and simulated proofs are unchanged.
CREATE TABLE cloud_verified_preview_jobs (
 owner TEXT NOT NULL CHECK(owner='kantent_owner'),
 epoch INTEGER NOT NULL CHECK(epoch>=0),
 digest TEXT NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^a-f0-9]*'),
 request_json TEXT NOT NULL CHECK(json_valid(request_json) AND length(request_json)<=4096
  AND json_extract(request_json,'$.operation') IS 'prepare-review'
  AND json_extract(request_json,'$.approvalScope') IS 'review-only'),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','running','paused','blocked','cancelled','preview-bytes-verified')),
 runner_id TEXT CHECK(runner_id IS NULL OR (length(runner_id) BETWEEN 1 AND 96 AND runner_id NOT GLOB '*[^a-zA-Z0-9_-]*')),
 fence INTEGER NOT NULL DEFAULT 0 CHECK(fence>=0),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 lease_until_ms INTEGER NOT NULL DEFAULT 0 CHECK(lease_until_ms>=0),
 observed_ms INTEGER NOT NULL DEFAULT 0 CHECK(observed_ms>=0),
 checkpoints_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(checkpoints_json) AND json_type(checkpoints_json)='array' AND json_array_length(checkpoints_json)<=3),
 PRIMARY KEY(owner,digest),
 CHECK((status='running' AND runner_id IS NOT NULL AND lease_until_ms>0) OR (status<>'running' AND runner_id IS NULL AND lease_until_ms=0)),
 CHECK(status<>'preview-bytes-verified' OR json_array_length(checkpoints_json)=3)
) WITHOUT ROWID, STRICT;

CREATE TRIGGER cloud_verified_preview_initial_state
BEFORE INSERT ON cloud_verified_preview_jobs
WHEN NEW.status<>'queued' OR NEW.runner_id IS NOT NULL OR NEW.fence<>0 OR NEW.attempts<>0 OR NEW.lease_until_ms<>0
 OR json_array_length(NEW.checkpoints_json)<>0
 OR NOT EXISTS(SELECT 1 FROM kantent_owner WHERE id=NEW.owner AND active=1 AND consent_epoch=NEW.epoch)
BEGIN
 SELECT RAISE(ABORT,'verified_initial_state_invalid');
END;

CREATE TRIGGER cloud_verified_preview_identity_immutable
BEFORE UPDATE OF owner,epoch,digest,request_json ON cloud_verified_preview_jobs
WHEN NEW.owner<>OLD.owner OR NEW.epoch<>OLD.epoch OR NEW.digest<>OLD.digest OR NEW.request_json<>OLD.request_json
BEGIN
 SELECT RAISE(ABORT,'verified_identity_immutable');
END;

CREATE TRIGGER cloud_verified_preview_checkpoint_append
BEFORE UPDATE OF checkpoints_json ON cloud_verified_preview_jobs
WHEN NEW.checkpoints_json<>OLD.checkpoints_json
BEGIN
 SELECT CASE WHEN json_array_length(NEW.checkpoints_json)<>json_array_length(OLD.checkpoints_json)+1
 OR EXISTS(SELECT 1 FROM json_each(OLD.checkpoints_json) old WHERE json_extract(NEW.checkpoints_json,'$['||old.key||']') IS NOT old.value)
 OR json_extract(NEW.checkpoints_json,'$[#-1].proof') IS NOT 'r2-bytes-verified-v2'
 OR json_extract(NEW.checkpoints_json,'$[#-1].epoch') IS NOT OLD.epoch
 OR json_extract(NEW.checkpoints_json,'$[#-1].fence') IS NOT OLD.fence
 OR json_extract(NEW.checkpoints_json,'$[#-1].runnerId') IS NOT OLD.runner_id
 OR (SELECT count(*) FROM json_each(json_extract(NEW.checkpoints_json,'$[#-1]')))<>7
 OR json_type(NEW.checkpoints_json,'$[#-1].manifestBytes') IS NOT 'integer'
 OR json_extract(NEW.checkpoints_json,'$[#-1].manifestBytes') NOT BETWEEN 1 AND 16777216
 OR coalesce(length(json_extract(NEW.checkpoints_json,'$[#-1].manifestSha256')),0)<>64
 OR json_extract(NEW.checkpoints_json,'$[#-1].manifestSha256') GLOB '*[^a-f0-9]*'
 OR json_extract(NEW.checkpoints_json,'$[#-1].stage') IS NOT CASE json_array_length(NEW.checkpoints_json)
 WHEN 1 THEN 'source-verified' WHEN 2 THEN 'checkpoint-verified' WHEN 3 THEN 'preview-verified' END
 OR OLD.status<>'running' OR OLD.lease_until_ms<=max(OLD.observed_ms,(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)))
 OR NOT EXISTS(SELECT 1 FROM kantent_owner WHERE id=OLD.owner AND active=1 AND consent_epoch=OLD.epoch)
 THEN RAISE(ABORT,'verified_checkpoint_immutable') END;
END;
