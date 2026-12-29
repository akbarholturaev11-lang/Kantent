CREATE TABLE kantent_canonical_heads(
 owner TEXT PRIMARY KEY REFERENCES kantent_owner(id),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64),
 snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64)
) STRICT;
CREATE TABLE kantent_canonical_jobs(
 owner TEXT NOT NULL REFERENCES kantent_owner(id), digest TEXT NOT NULL CHECK(length(digest)=64),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), previous_digest TEXT NOT NULL CHECK(length(previous_digest)=64),
 epoch INTEGER NOT NULL CHECK(epoch>=0), scope TEXT NOT NULL CHECK(scope IN('kantent.read','kantent.manage')), initiating_grant TEXT NOT NULL, initiating_client TEXT NOT NULL, initiating_resource TEXT NOT NULL,
 fence INTEGER NOT NULL CHECK(fence>=1), attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 3),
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

-- Existing approved immutable archive bytes can back a current snapshot without
-- copying the whole archive into duplicate storage. Import is operator-only.
CREATE TABLE kantent_canonical_imports(
 owner TEXT NOT NULL REFERENCES kantent_owner(id), plan_digest TEXT NOT NULL CHECK(length(plan_digest)=64),
 archive_digest TEXT NOT NULL CHECK(length(archive_digest)=64), snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), epoch INTEGER NOT NULL,
 cursor INTEGER NOT NULL DEFAULT 0, objects INTEGER NOT NULL CHECK(objects>=0),
 state TEXT NOT NULL CHECK(state IN('verifying','verified','seeded')),
 PRIMARY KEY(owner,plan_digest), CHECK(cursor BETWEEN 0 AND objects)
) STRICT;
CREATE TABLE kantent_canonical_archive_objects(
 owner TEXT NOT NULL, plan_digest TEXT NOT NULL, sha TEXT NOT NULL CHECK(length(sha)=64), bytes INTEGER NOT NULL CHECK(bytes>=0),
 PRIMARY KEY(owner,plan_digest,sha), FOREIGN KEY(owner,plan_digest) REFERENCES kantent_canonical_imports(owner,plan_digest)
) STRICT;
CREATE INDEX kantent_archive_lookup ON kantent_canonical_archive_objects(owner,sha,bytes);

CREATE TABLE kantent_canonical_allocations(
 owner TEXT NOT NULL, digest TEXT NOT NULL, fence INTEGER NOT NULL,
 sha TEXT NOT NULL CHECK(length(sha)=64), bytes INTEGER NOT NULL CHECK(bytes>=0),
 PRIMARY KEY(owner,digest,fence,sha),
 FOREIGN KEY(owner,digest) REFERENCES kantent_canonical_jobs(owner,digest)
) STRICT;
