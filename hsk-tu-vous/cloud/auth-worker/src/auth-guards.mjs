// The same predicate fences both D1 review-intent writes and their public reply
// reads. Call only with context built from the OAuth provider's verified grant.
const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const guard=`EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner
 WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND o.active=1
 AND g.expires_ms>${nowSql} AND ?>${nowSql} AND ?>${nowSql}
 AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?))`;
const args=c=>[c.grant,c.owner,c.resource,c.client,c.expiry,c.deadline,c.scope];
export function guardedJobRead(db,c,digest){
 return db.prepare(`SELECT digest,status FROM cloud_review_jobs WHERE owner=? AND digest=? AND ${guard}`).bind(c.owner,digest,...args(c)).first();
}
export function guardedJobInsert(db,c,digest,requestJson){
 return db.prepare(`INSERT INTO cloud_review_jobs(owner,digest,request_json) SELECT ?,?,? WHERE ${guard} ON CONFLICT(owner,digest) DO NOTHING`).bind(c.owner,digest,requestJson,...args(c)).run();
}

// Capture the epoch when an owner consent challenge is created. A global
// revocation changes it atomically with revoking all already-committed grants.
export function guardedConsentGrantInsert(db,c){
 return db.prepare(`INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms)
 SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM kantent_owner_grants WHERE owner=? AND revoked_ms IS NULL AND expires_ms>?)<20
 AND (SELECT COUNT(*) FROM kantent_owner_grants WHERE owner=?)<100 AND ?>${nowSql}
 AND EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND active=1 AND consent_epoch=?)`)
 .bind(c.id,c.owner,c.client,c.redirect,c.resource,c.scopeJson,c.created,c.expiry,c.owner,c.created,c.owner,c.deadline,c.owner,c.epoch).run();
}
export async function revokeAllGrants(db,owner,deadline){
 const result=await db.batch([db.prepare(`UPDATE kantent_owner SET consent_epoch=consent_epoch+1,dcr_until_ms=0
 WHERE id=? AND active=1 AND ?>${nowSql}`).bind(owner,deadline),
 db.prepare(`UPDATE kantent_owner_grants SET revoked_ms=${nowSql} WHERE owner=? AND revoked_ms IS NULL AND changes()=1`).bind(owner)]);
 return result[0].meta.changes===1;
}
// Called only from the official provider's post-PKCE authorization-code
// callback. D1 is authoritative even when independent KV reads lag.
export function redeemAuthorizationGrant(db,c){
 return db.prepare(`UPDATE kantent_owner_grants SET redeemed_ms=${nowSql} WHERE id=? AND owner=? AND client_id=? AND resource=?
 AND redeemed_ms IS NULL AND revoked_ms IS NULL AND expires_ms>${nowSql}+60000 AND ?>${nowSql}
 AND EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND active=1)
 AND EXISTS(SELECT 1 FROM json_each(scope_json) WHERE value=?)`)
 .bind(c.grant,c.owner,c.client,c.resource,c.deadline,c.owner,c.scope).run();
}
