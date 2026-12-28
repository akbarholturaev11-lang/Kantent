// The same predicate fences both D1 review-intent writes and their public reply
// reads. Call only with context built from the OAuth provider's verified grant.
const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const guard=`EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner
 WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND g.revoked_ms IS NULL AND o.active=1
 AND g.expires_ms>${nowSql} AND ?>${nowSql} AND ?>${nowSql}
 AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?))`;
const args=c=>[c.grant,c.owner,c.resource,c.client,c.expiry,c.deadline,c.scope];
export function guardedJobRead(db,c,digest){
 return db.prepare(`SELECT digest,status FROM cloud_review_jobs WHERE owner=? AND digest=? AND ${guard}`).bind(c.owner,digest,...args(c)).first();
}
export function guardedJobInsert(db,c,digest,requestJson){
 return db.prepare(`INSERT INTO cloud_review_jobs(owner,digest,request_json) SELECT ?,?,? WHERE ${guard} ON CONFLICT(owner,digest) DO NOTHING`).bind(c.owner,digest,requestJson,...args(c)).run();
}
