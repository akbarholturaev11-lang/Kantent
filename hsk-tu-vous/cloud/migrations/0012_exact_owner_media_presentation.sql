-- Per-ticket delivery of fixed private preview bytes. This is not a claim of visual review.
CREATE TABLE IF NOT EXISTS kantent_owner_presented_media(
 request_id TEXT NOT NULL REFERENCES kantent_owner_exact_approvals(request_id) ON DELETE CASCADE,
 slot INTEGER NOT NULL CHECK(slot>=0 AND slot<25),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 bytes INTEGER NOT NULL CHECK(bytes>0),
 delivered_ms INTEGER NOT NULL,
 PRIMARY KEY(request_id,slot)
);
