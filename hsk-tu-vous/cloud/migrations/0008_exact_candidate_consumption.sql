-- Exact candidate confirmation is consumed at the same authoritative D1
-- snapshot CAS as successful native execution. No provider/external calls.
ALTER TABLE kantent_owner_exact_approvals ADD COLUMN consumed_job_digest TEXT;
ALTER TABLE kantent_owner_exact_approvals ADD COLUMN consumed_ms INTEGER;
CREATE UNIQUE INDEX kantent_exact_approval_consumed_job ON kantent_owner_exact_approvals(owner,consumed_job_digest) WHERE consumed_job_digest IS NOT NULL;
ALTER TABLE kantent_canonical_jobs ADD COLUMN tool_name TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE kantent_canonical_jobs ADD COLUMN approval_request_id TEXT;
ALTER TABLE kantent_canonical_jobs ADD COLUMN approval_action_digest TEXT;
ALTER TABLE kantent_canonical_jobs ADD COLUMN approval_evidence_digest TEXT;
CREATE TRIGGER kantent_exact_binding_insert BEFORE INSERT ON kantent_canonical_jobs
 WHEN (
  NEW.tool_name IN('approve_voice_profile','approve_voice_model_for_sample','record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample','promote_cta_pattern','approve_expert_video_package','approve_video_package')
  AND (NEW.scope<>'kantent.manage' OR NEW.approval_request_id IS NULL OR length(NEW.approval_request_id)<>43 OR NEW.approval_action_digest IS NULL OR length(NEW.approval_action_digest)<>64 OR NEW.approval_evidence_digest IS NULL OR length(NEW.approval_evidence_digest)<>64)
 ) OR (
  NEW.tool_name NOT IN('approve_voice_profile','approve_voice_model_for_sample','record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample','promote_cta_pattern','approve_expert_video_package','approve_video_package')
  AND (NEW.approval_request_id IS NOT NULL OR NEW.approval_action_digest IS NOT NULL OR NEW.approval_evidence_digest IS NOT NULL)
 )
 BEGIN SELECT RAISE(ABORT,'exact_approval_binding_required'); END;
CREATE TRIGGER kantent_exact_binding_immutable BEFORE UPDATE OF tool_name,approval_request_id,approval_action_digest,approval_evidence_digest ON kantent_canonical_jobs
 WHEN NEW.tool_name IS NOT OLD.tool_name OR NEW.approval_request_id IS NOT OLD.approval_request_id OR NEW.approval_action_digest IS NOT OLD.approval_action_digest OR NEW.approval_evidence_digest IS NOT OLD.approval_evidence_digest
 BEGIN SELECT RAISE(ABORT,'exact_approval_binding_immutable'); END;
CREATE TRIGGER kantent_exact_consume_before_commit BEFORE UPDATE OF state ON kantent_canonical_jobs
 WHEN NEW.state='committed' AND OLD.state<>'committed' AND NEW.approval_request_id IS NOT NULL
 BEGIN
  UPDATE kantent_owner_exact_approvals SET consumed_job_digest=NEW.digest,consumed_ms=CAST(unixepoch('subsec')*1000 AS INTEGER)
   WHERE request_id=NEW.approval_request_id AND owner=NEW.owner AND epoch=NEW.epoch AND grant_id=NEW.initiating_grant
    AND grant_client=NEW.initiating_client AND grant_resource=NEW.initiating_resource
    AND release_digest=NEW.source_revision AND snapshot_digest=NEW.previous_digest AND capability=NEW.tool_name
    AND action_digest=NEW.approval_action_digest AND evidence_digest=NEW.approval_evidence_digest
    AND confirmed_ms IS NOT NULL AND confirmed_challenge_id IS NOT NULL AND consumed_job_digest IS NULL AND consumed_ms IS NULL
    AND expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)
    AND NEW.scope='kantent.manage' AND OLD.state='running' AND OLD.lease_until_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)
    AND EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id WHERE o.id=NEW.owner AND o.active=1 AND o.consent_epoch=NEW.epoch
     AND g.id=NEW.initiating_grant AND g.client_id=NEW.initiating_client AND g.resource=NEW.initiating_resource AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL
     AND g.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER) AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))
    AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=NEW.owner AND h.source_revision=NEW.source_revision AND h.snapshot_digest=NEW.previous_digest);
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'exact_approval_denied') END;
 END;
CREATE TRIGGER kantent_exact_consumption_immutable BEFORE UPDATE OF consumed_job_digest,consumed_ms ON kantent_owner_exact_approvals
 WHEN OLD.consumed_job_digest IS NOT NULL OR OLD.consumed_ms IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'exact_approval_already_consumed'); END;
