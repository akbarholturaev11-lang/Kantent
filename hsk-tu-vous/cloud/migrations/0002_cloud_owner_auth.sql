-- Dedicated Kantent owner, no shared Shop users or grants.
CREATE TABLE kantent_owner (
 id TEXT PRIMARY KEY CHECK(id='kantent_owner'),
 credential_id TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL,
 counter INTEGER NOT NULL CHECK(counter>=0), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1))
) STRICT;
CREATE TABLE kantent_owner_challenges (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('enroll','consent','revoke')),
 challenge TEXT NOT NULL, context_json TEXT NOT NULL CHECK(json_valid(context_json)),
 expires_ms INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0 CHECK(used IN(0,1))
) STRICT;
CREATE TABLE kantent_owner_grants (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES kantent_owner(id),
 client_id TEXT NOT NULL, resource TEXT NOT NULL, scope_json TEXT NOT NULL CHECK(json_valid(scope_json)),
 expires_ms INTEGER NOT NULL, revoked_ms INTEGER
) STRICT;
CREATE TABLE kantent_auth_rate (
 subject TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL CHECK(count>0), PRIMARY KEY(subject,window)
) STRICT;
