-- Existing private current-source voice lane only. One durable dispatch
-- reservation per stable canonical take/request step, never a billable retry
-- after an ambiguous provider contact. No credentials or raw narration stored.
CREATE TABLE kantent_voice_provider_steps(
 owner TEXT NOT NULL REFERENCES kantent_owner(id),
 take_digest TEXT NOT NULL CHECK(length(take_digest)=64),
 step_digest TEXT NOT NULL CHECK(length(step_digest)=64),
 method TEXT NOT NULL CHECK(method IN('openrouter-tts-v1','openrouter-stt-v1','gemini-direct-tts-v1','gemini-direct-stt-v1')),
 body_sha TEXT NOT NULL CHECK(length(body_sha)=64),
 request_bytes INTEGER NOT NULL CHECK(request_bytes>0),
 profile_digest TEXT NOT NULL CHECK(length(profile_digest)=64),
 narration_hash TEXT NOT NULL CHECK(length(narration_hash)=64),
 provider_account_digest TEXT NOT NULL CHECK(length(provider_account_digest)=64),
 route_verification_digest TEXT NOT NULL CHECK(length(route_verification_digest)=64),
 budget_digest TEXT CHECK(budget_digest IS NULL OR length(budget_digest)=64),
 max_charge_micros INTEGER NOT NULL DEFAULT 0 CHECK(max_charge_micros>=0 AND (max_charge_micros=0 OR budget_digest IS NOT NULL)),
 plan_digest TEXT NOT NULL CHECK(length(plan_digest)=64),
 reserved_job TEXT NOT NULL CHECK(length(reserved_job)=64),
 reserved_fence INTEGER NOT NULL CHECK(reserved_fence>=1),
 epoch INTEGER NOT NULL,
 originating_grant TEXT NOT NULL, originating_client TEXT NOT NULL, originating_resource TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('dispatching','complete','uncertain','refused')),
 reserved_ms INTEGER NOT NULL, finished_ms INTEGER,
 receipt_sha TEXT CHECK(receipt_sha IS NULL OR length(receipt_sha)=64),
 response_sha TEXT CHECK(response_sha IS NULL OR length(response_sha)=64),
 response_bytes INTEGER CHECK(response_bytes IS NULL OR response_bytes>0),
 PRIMARY KEY(owner,take_digest,step_digest),
 FOREIGN KEY(owner,reserved_job) REFERENCES kantent_canonical_jobs(owner,digest),
 CHECK((state='complete' AND receipt_sha IS NOT NULL AND response_sha IS NOT NULL AND response_bytes IS NOT NULL AND finished_ms IS NOT NULL)
 OR (state<>'complete' AND receipt_sha IS NULL AND response_sha IS NULL AND response_bytes IS NULL))
) STRICT;
CREATE TRIGGER kantent_voice_provider_terminal_immutable BEFORE UPDATE ON kantent_voice_provider_steps
 WHEN OLD.state IN('complete','uncertain','refused') BEGIN SELECT RAISE(ABORT,'voice_provider_terminal_immutable'); END;
CREATE TRIGGER kantent_voice_provider_binding_immutable BEFORE UPDATE ON kantent_voice_provider_steps
 WHEN NEW.owner<>OLD.owner OR NEW.take_digest<>OLD.take_digest OR NEW.step_digest<>OLD.step_digest OR NEW.method<>OLD.method OR NEW.body_sha<>OLD.body_sha OR NEW.request_bytes<>OLD.request_bytes OR NEW.profile_digest<>OLD.profile_digest OR NEW.narration_hash<>OLD.narration_hash OR NEW.provider_account_digest<>OLD.provider_account_digest OR NEW.route_verification_digest<>OLD.route_verification_digest OR NEW.budget_digest IS NOT OLD.budget_digest OR NEW.max_charge_micros<>OLD.max_charge_micros OR NEW.plan_digest<>OLD.plan_digest OR NEW.reserved_job<>OLD.reserved_job OR NEW.reserved_fence<>OLD.reserved_fence OR NEW.epoch<>OLD.epoch OR NEW.originating_grant<>OLD.originating_grant OR NEW.originating_client<>OLD.originating_client OR NEW.originating_resource<>OLD.originating_resource OR NEW.reserved_ms<>OLD.reserved_ms
 BEGIN SELECT RAISE(ABORT,'voice_provider_binding_immutable'); END;
