-- Preview-only Phase 1.2a schema. Not deployed. No grants or real receipts.
CREATE TABLE cloud_review_jobs (
  owner TEXT NOT NULL CHECK(length(owner) BETWEEN 1 AND 96 AND owner NOT GLOB '*[^a-zA-Z0-9_-]*'),
  digest TEXT NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^a-f0-9]*'),
  request_json TEXT NOT NULL CHECK(json_valid(request_json) AND length(request_json)<=4096
    AND json_extract(request_json,'$.operation') IS 'prepare-review'
    AND json_extract(request_json,'$.approvalScope') IS 'review-only'),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','paused','blocked','cancelled','review-ready')),
  fence INTEGER NOT NULL DEFAULT 0 CHECK(fence BETWEEN 0 AND 9007199254740991),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  lease_until_ms INTEGER NOT NULL DEFAULT 0 CHECK(lease_until_ms BETWEEN 0 AND 9007199254740991),
  observed_ms INTEGER NOT NULL DEFAULT 0 CHECK(observed_ms BETWEEN 0 AND 9007199254740991),
  checkpoints_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(checkpoints_json)
    AND json_type(checkpoints_json)='array' AND json_array_length(checkpoints_json)<=3),
  PRIMARY KEY(owner,digest),
  CHECK((status='running' AND lease_until_ms>0) OR (status<>'running' AND lease_until_ms=0)),
  CHECK(status<>'review-ready' OR json_array_length(checkpoints_json)=3)
) WITHOUT ROWID, STRICT;

-- Database-level fence against rewriting historical checkpoint data.
-- The adapter only appends one canonical simulated receipt at a time.
CREATE TRIGGER cloud_review_jobs_checkpoint_append
BEFORE UPDATE OF checkpoints_json ON cloud_review_jobs
WHEN NEW.checkpoints_json <> OLD.checkpoints_json
BEGIN
  SELECT CASE WHEN json_array_length(NEW.checkpoints_json)<>json_array_length(OLD.checkpoints_json)+1
    OR EXISTS(SELECT 1 FROM json_each(OLD.checkpoints_json) old
      WHERE json_extract(NEW.checkpoints_json,'$['||old.key||']') IS NOT old.value)
    OR json_extract(NEW.checkpoints_json,'$[#-1].proof') IS NOT 'simulated'
    OR coalesce(length(json_extract(NEW.checkpoints_json,'$[#-1].manifestSha256')),0)<>64
    OR json_extract(NEW.checkpoints_json,'$[#-1].manifestSha256') GLOB '*[^a-f0-9]*'
    OR json_extract(NEW.checkpoints_json,'$[#-1].stage') IS NOT
      CASE json_array_length(NEW.checkpoints_json) WHEN 1 THEN 'source-verified'
        WHEN 2 THEN 'checkpoint-verified' WHEN 3 THEN 'preview-verified' END
    OR OLD.status<>'running'
    THEN RAISE(ABORT,'checkpoint_immutable') END;
END;

CREATE TRIGGER cloud_review_jobs_identity_immutable
BEFORE UPDATE OF owner,digest,request_json ON cloud_review_jobs
WHEN NEW.owner<>OLD.owner OR NEW.digest<>OLD.digest OR NEW.request_json<>OLD.request_json
BEGIN
  SELECT RAISE(ABORT,'identity_immutable');
END;
