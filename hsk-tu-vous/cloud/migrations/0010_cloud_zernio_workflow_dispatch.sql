-- Existing owner-controlled original GitHub posting workflow only. A durable
-- reservation is made BEFORE dispatch; ambiguous delivery is never auto-retried.
-- No secret, caption, raw connector response or public media is stored here.
CREATE TABLE kantent_zernio_workflow_dispatch(
 owner TEXT NOT NULL REFERENCES kantent_owner(id),
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key)=60 AND substr(idempotency_key,1,4)='hsk-'),
 plan_digest TEXT NOT NULL CHECK(length(plan_digest)=64), action_digest TEXT NOT NULL CHECK(length(action_digest)=64),
 job_digest TEXT NOT NULL CHECK(length(job_digest)=64), snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64),
 source_revision TEXT NOT NULL CHECK(length(source_revision)=64), epoch INTEGER NOT NULL CHECK(epoch>=0), fence INTEGER NOT NULL CHECK(fence>=1),
 initiating_grant TEXT NOT NULL, initiating_client TEXT NOT NULL, initiating_resource TEXT NOT NULL,
 reserved_ms INTEGER NOT NULL, finished_ms INTEGER,
 state TEXT NOT NULL CHECK(state IN('dispatch-started','dispatch-acknowledged','dispatch-outcome-unknown','not-dispatched')),
 PRIMARY KEY(owner,idempotency_key),
 CHECK((state='dispatch-started' AND finished_ms IS NULL) OR (state<>'dispatch-started' AND finished_ms IS NOT NULL))
) STRICT;
CREATE TRIGGER kantent_zernio_dispatch_terminal_immutable BEFORE UPDATE ON kantent_zernio_workflow_dispatch
 WHEN OLD.state<>'dispatch-started' BEGIN SELECT RAISE(ABORT,'zernio_dispatch_terminal_immutable'); END;
CREATE TRIGGER kantent_zernio_dispatch_binding_immutable BEFORE UPDATE ON kantent_zernio_workflow_dispatch
 WHEN NEW.owner<>OLD.owner OR NEW.idempotency_key<>OLD.idempotency_key OR NEW.plan_digest<>OLD.plan_digest OR NEW.action_digest<>OLD.action_digest OR NEW.job_digest<>OLD.job_digest OR NEW.snapshot_digest<>OLD.snapshot_digest OR NEW.source_revision<>OLD.source_revision OR NEW.epoch<>OLD.epoch OR NEW.fence<>OLD.fence OR NEW.initiating_grant<>OLD.initiating_grant OR NEW.initiating_client<>OLD.initiating_client OR NEW.initiating_resource<>OLD.initiating_resource OR NEW.reserved_ms<>OLD.reserved_ms
 BEGIN SELECT RAISE(ABORT,'zernio_dispatch_binding_immutable'); END;
