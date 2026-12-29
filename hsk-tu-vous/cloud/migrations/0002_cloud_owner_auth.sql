-- Dedicated Kantent owner, no shared Shop users or grants.
CREATE TABLE kantent_owner (
 id TEXT PRIMARY KEY CHECK(id='kantent_owner'),
 credential_id TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL,
 counter INTEGER NOT NULL CHECK(counter>=0), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 consent_epoch INTEGER NOT NULL DEFAULT 0 CHECK(consent_epoch>=0),
 dcr_until_ms INTEGER NOT NULL DEFAULT 0 CHECK(dcr_until_ms>=0)
) STRICT;
-- Only successfully verified owner assertions are recorded; anonymous challenge
-- requests are stateless and cannot write pending challenge rows.
CREATE TABLE kantent_owner_challenges (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('enroll','consent','revoke','connections','dcr-window')),
 expires_ms INTEGER NOT NULL
) STRICT;
CREATE TABLE kantent_owner_grants (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES kantent_owner(id),
 client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, resource TEXT NOT NULL, scope_json TEXT NOT NULL CHECK(json_valid(scope_json)),
 created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL, revoked_ms INTEGER, redeemed_ms INTEGER
) STRICT;
CREATE TABLE kantent_auth_rate (
 subject TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL CHECK(count>0), PRIMARY KEY(subject,window)
) STRICT;

CREATE INDEX kantent_challenges_expiry ON kantent_owner_challenges(expires_ms);
CREATE INDEX kantent_grants_owner ON kantent_owner_grants(owner,expires_ms,revoked_ms);
