CREATE TABLE kantent_canonical_heads(
 owner TEXT PRIMARY KEY REFERENCES kantent_owner(id),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64),
 snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64)
) STRICT;
CREATE TABLE kantent_canonical_jobs(
 owner TEXT NOT NULL REFERENCES kantent_owner(id), digest TEXT NOT NULL CHECK(length(digest)=64),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), previous_digest TEXT NOT NULL CHECK(length(previous_digest)=64),
 epoch INTEGER NOT NULL CHECK(epoch>=0), fence INTEGER NOT NULL CHECK(fence>=1), attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 3),
 state TEXT NOT NULL CHECK(state IN('running','released','committed')), lease_until_ms INTEGER NOT NULL,
 next_digest TEXT, result_sha TEXT, PRIMARY KEY(owner,digest)
) STRICT;
CREATE TRIGGER kantent_canonical_commit AFTER UPDATE OF state ON kantent_canonical_jobs
 WHEN NEW.state='committed' AND OLD.state<>'committed'
 BEGIN
  UPDATE kantent_canonical_heads SET snapshot_digest=NEW.next_digest
    WHERE owner=NEW.owner AND snapshot_digest=NEW.previous_digest AND source_revision=NEW.source_revision
    AND EXISTS(SELECT 1 FROM kantent_owner o WHERE o.id=NEW.owner AND o.active=1 AND o.consent_epoch=NEW.epoch);
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'canonical_stale_snapshot') END;
 END;
CREATE TRIGGER kantent_canonical_receipt_immutable BEFORE UPDATE ON kantent_canonical_jobs
 WHEN OLD.state='committed' BEGIN SELECT RAISE(ABORT,'canonical_immutable_receipt'); END;

-- One active lane per owner. Reference and current may share the same Container.
CREATE TRIGGER kantent_native_vs_reference_insert BEFORE INSERT ON kantent_canonical_jobs
 WHEN NEW.state='running' AND EXISTS(SELECT 1 FROM cloud_reference_preview_jobs r WHERE r.owner=NEW.owner AND r.status IN('queued','verifying','staged','rendering'))
 BEGIN SELECT RAISE(ABORT,'reference_lane_active'); END;
CREATE TRIGGER kantent_native_vs_reference_update BEFORE UPDATE OF state ON kantent_canonical_jobs
 WHEN NEW.state='running' AND EXISTS(SELECT 1 FROM cloud_reference_preview_jobs r WHERE r.owner=NEW.owner AND r.status IN('queued','verifying','staged','rendering'))
 BEGIN SELECT RAISE(ABORT,'reference_lane_active'); END;
CREATE TRIGGER kantent_reference_vs_native_insert BEFORE INSERT ON cloud_reference_preview_jobs
 WHEN NEW.status='queued' AND EXISTS(SELECT 1 FROM kantent_canonical_jobs j WHERE j.owner=NEW.owner AND j.state='running' AND j.lease_until_ms>CAST(unixepoch('subsec')*1000 AS INTEGER))
 BEGIN SELECT RAISE(ABORT,'current_lane_active'); END;
CREATE UNIQUE INDEX kantent_one_native_job ON kantent_canonical_jobs(owner) WHERE state='running';
