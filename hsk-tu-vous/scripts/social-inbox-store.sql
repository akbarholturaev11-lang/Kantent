-- Apply only to a dedicated private PostgreSQL database/schema after owner-approved access review.
-- Run once as the dedicated schema owner, not the HSK application owner.
-- No automatic initialization, dropping or resetting existing state.
BEGIN;
CREATE SCHEMA social_inbox;
REVOKE ALL ON SCHEMA social_inbox FROM PUBLIC;
CREATE TABLE social_inbox.state (
  singleton integer PRIMARY KEY CHECK (singleton = 1),
  revision bigint NOT NULL CHECK (revision >= 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object')
);
REVOKE ALL ON social_inbox.state FROM PUBLIC;
INSERT INTO social_inbox.state(singleton,revision,payload)
VALUES (1,0,'{"version":1,"paused":true,"events":{},"months":{}}'::jsonb);
COMMIT;
-- Grant USAGE on schema and SELECT, UPDATE on table ONLY to the dedicated runtime role.
-- Runtime role must not own the schema, have DDL privileges or access application customer tables.
