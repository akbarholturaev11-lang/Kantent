// D1 authoritative private reference-render stage. Isolated tagged real reference,
// not V2 synthetic profile/assets proof. No public entrypoint, no provider.
const OWNER='kantent_owner',RESOURCE='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
export const SOURCE='7a594c92e4e16d5ad056b58297da35a607328e49';
const HEX=/^[a-f0-9]{64}$/,NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)",T='cloud_reference_preview_jobs';
const OPEN="status IN ('queued','verifying','staged','rendering')";
const CURRENT="EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id="+T+".grant_id AND g.client_id="+T+".grant_client AND g.resource="+T+".grant_resource AND g.owner="+T+".owner AND o.active=1 AND o.consent_epoch="+T+".epoch AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>"+NOW+" AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))";
const AUTH="EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.client_id=? AND g.resource=? AND g.owner=? AND o.active=1 AND o.consent_epoch=? AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>"+NOW+" AND ?>"+NOW+" AND ?>"+NOW+" AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))";
const te=new TextEncoder();
export async function digestBytes(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')}
export function stageRequest(env){
 if(env.KANTENT_PRIVATE_PREVIEW_STAGE!=='1'||!HEX.test(env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256||'')||typeof env.KANTENT_PRIVATE_REFERENCE_KEY!=='string'||!/^parity\/[a-z0-9-]+\/[a-f0-9]{64}\/manifest\.json$/.test(env.KANTENT_PRIVATE_REFERENCE_KEY)||!HEX.test(env.KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST||'')||!HEX.test(env.KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256||''))throw Error('stage_unavailable');
 return {tag:'reference-render-v1',manifestSha256:env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256,sourceRevision:SOURCE,runtimeDigest:env.KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST,assetsManifestSha256:env.KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256,platform:'instagram',locale:'ru',variant:'historical-off'};
}
function ownerArgs(ctx){
 const a=ctx?.oauth;if(ctx?.verifiedOwner!==true||ctx.ownerId!==OWNER||!Number.isSafeInteger(ctx.epoch)||ctx.epoch<0||!a||a.resource!==RESOURCE||
 !Array.isArray(a.scopes)||!a.scopes.includes('kantent.manage')||typeof a.grantId!=='string'||typeof a.clientId!=='string'||
 !Number.isSafeInteger(a.expiresMs)||!Number.isSafeInteger(a.deadlineMs))throw Error('manage_required');
 return [a.grantId,a.clientId,RESOURCE,OWNER,ctx.epoch,a.expiresMs,a.deadlineMs];
}
export class ReferenceStageStore {
 constructor(db){if(!db)throw Error('stage_unavailable');this.db=db}
 async enqueue(ctx,request){
  const args=ownerArgs(ctx),digest=await digestBytes(te.encode(JSON.stringify(request)));
  await this.db.prepare("INSERT INTO "+T+"(owner,epoch,digest,request_json,grant_id,grant_client,grant_resource,deadline_ms) SELECT ?,?,?,?,?,?,?,"+NOW+"+600000 WHERE "+AUTH+" ON CONFLICT(owner,digest) DO NOTHING").bind(OWNER,ctx.epoch,digest,JSON.stringify(request),args[0],args[1],RESOURCE,...args).run();
  const row=await this.readOwner(ctx,digest);if(!row)throw Error('stage_denied');return row;
 }
 async readOwner(ctx,digest){const args=ownerArgs(ctx);if(!HEX.test(digest))throw Error('stage_denied');
 return this.db.prepare("SELECT digest,status,attempts,fence,cursor,epoch,receipt_json FROM "+T+" WHERE owner=? AND digest=? AND epoch=? AND "+CURRENT+" AND "+AUTH).bind(OWNER,digest,ctx.epoch,...args).first()}
 async active(){return this.db.prepare("SELECT *, "+NOW+" actual_now_ms FROM "+T+" WHERE owner=? AND "+OPEN+" ORDER BY deadline_ms LIMIT 1").bind(OWNER).first()}
 async authorized(row){return !!await this.db.prepare("SELECT 1 FROM "+T+" WHERE owner=? AND digest=? AND epoch=? AND fence=? AND "+OPEN+" AND deadline_ms>"+NOW+" AND "+CURRENT).bind(OWNER,row.digest,row.epoch,row.fence).first()}
 async claim(row){
 return this.db.prepare("UPDATE "+T+" SET status='verifying',cursor=0,attempts=attempts+1,fence=fence+1,attempt_started_ms="+NOW+",lease_until_ms=min(deadline_ms,"+NOW+"+90000) WHERE owner=? AND digest=? AND epoch=? AND fence=? AND "+OPEN+" AND (status='queued' OR lease_until_ms<="+NOW+") AND attempts<3 AND deadline_ms>"+NOW+" AND "+CURRENT+" RETURNING *").bind(OWNER,row.digest,row.epoch,row.fence).first()}
 async renew(row){
 return this.db.prepare("UPDATE "+T+" SET lease_until_ms=min(deadline_ms,"+NOW+"+90000) WHERE owner=? AND digest=? AND epoch=? AND fence=? AND "+OPEN+" AND status<>'queued' AND attempt_started_ms+240000>"+NOW+" AND lease_until_ms>"+NOW+" AND deadline_ms>"+NOW+" AND "+CURRENT+" RETURNING *").bind(OWNER,row.digest,row.epoch,row.fence).first()}
 async transition(row,status,cursor,receipt=null){
 const permitted=(row.status==='verifying'&&status==='verifying'&&cursor===row.cursor+1&&cursor<7)||(row.status==='verifying'&&status==='staged'&&row.cursor===6&&cursor===7)||(row.status==='staged'&&status==='rendering'&&cursor===7)||(row.status==='rendering'&&status==='verified'&&cursor===7&&receipt);
 if(!permitted)throw Error('stage_transition');
 const x=await this.db.prepare("UPDATE "+T+" SET status=?,cursor=?,receipt_json=? WHERE owner=? AND digest=? AND epoch=? AND fence=? AND status=? AND cursor=? AND attempt_started_ms+240000>"+NOW+" AND lease_until_ms>"+NOW+" AND deadline_ms>"+NOW+" AND "+CURRENT+" RETURNING *").bind(status,cursor,receipt?JSON.stringify(receipt):null,OWNER,row.digest,row.epoch,row.fence,row.status,row.cursor).first();
 if(!x)throw Error('stage_stale');return x;
 }
 async retry(row){
 return this.db.prepare("UPDATE "+T+" SET status=CASE WHEN attempts>=3 OR deadline_ms<="+NOW+" OR NOT "+CURRENT+" THEN 'failed' ELSE 'queued' END,cursor=0,lease_until_ms=0 WHERE owner=? AND digest=? AND epoch=? AND fence=? AND status=? AND cursor=? AND "+OPEN+" RETURNING status").bind(OWNER,row.digest,row.epoch,row.fence,row.status,row.cursor).first()}
 async terminate(row){return this.db.prepare("UPDATE "+T+" SET status='failed',cursor=0,lease_until_ms=0 WHERE owner=? AND digest=? AND epoch=? AND fence=? AND status=? AND cursor=? AND "+OPEN+" RETURNING status").bind(OWNER,row.digest,row.epoch,row.fence,row.status,row.cursor).first()}
}
export function publicStage(row){return row?{digest:row.digest,state:row.status,attempts:row.attempts,stage:row.cursor,receipt:row.receipt_json?JSON.parse(row.receipt_json):null}:null}
