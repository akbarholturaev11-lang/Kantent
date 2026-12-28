import { OAuthProvider, OAuthError, insufficientScope } from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { z } from 'zod';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { validateJobRequest, canonicalJobDigest } from '../../../scripts/cloud-job-protocol.mjs';
import { ownerJs,page } from './owner-page.mjs';

// Deliberately one canonical origin, distinct from Shop; no caller-selected issuer.
const ORIGIN='https://kantent-cloud.hsk-ai-shop.workers.dev';
const RESOURCE=ORIGIN+'/mcp', OWNER='kantent_owner', READ='kantent.read', PREPARE='kantent.prepare';
const SCOPES=[READ,PREPARE], MAX_BODY=16384, MAX_MS=5000;
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status=403)=>json({error:'request_denied'},status);
const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const b64=b=>btoa(String.fromCharCode(...b)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const sha=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const token=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const endpoint=(r)=>new URL(r.url).pathname;
const validConfig=e=>e.KANTENT_ENABLED==='1'&&e.KANTENT_ISSUER===ORIGIN&&e.JOBS&&e.OAUTH_KV&&e.KANTENT_RATE&&/^[A-Za-z0-9_-]{43}$/.test(e.KANTENT_BOOTSTRAP_SHA256||'');
async function bounded(req){
 if(!req.body)return req;
 const reader=req.body.getReader(); let total=0, chunks=[], timer;
 try { const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('body_timeout')),MAX_MS)});
 while(true){const x=await Promise.race([reader.read(),timeout]);if(x.done)break;total+=x.value.length;if(total>MAX_BODY)throw Error('body_too_large');chunks.push(x.value)}
 const body=new Uint8Array(total);let n=0;for(const c of chunks){body.set(c,n);n+=c.length}
 return new Request(req.url,{method:req.method,headers:req.headers,body,redirect:'manual'});
 } catch(e){void reader.cancel().catch(()=>{});throw e} finally {clearTimeout(timer)}
}
async function limited(env,key,limit){
 const w=Math.floor(Date.now()/60000); const r=await env.JOBS.prepare('INSERT INTO kantent_auth_rate(subject,window,count) VALUES(?,?,1) ON CONFLICT(subject,window) DO UPDATE SET count=count+1 WHERE count<? RETURNING count').bind(key,w,limit).first();return !!r;
}
async function grant(env,p,a,scope){
 if(!p||!a||p.owner!==OWNER||a.userId!==OWNER||a.audience!==RESOURCE||!Number.isSafeInteger(a.expiresAt)||a.expiresAt*1000<=Date.now()||!a.scope.includes(scope)||typeof p.grant!=='string'||typeof a.clientId!=='string')return false;
 return !!await env.JOBS.prepare(`SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND o.active=1 AND g.revoked_ms IS NULL AND g.expires_ms>${nowSql} AND ? > ${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)`).bind(p.grant,OWNER,RESOURCE,a.clientId,a.expiresAt*1000,scope).first();
}
async function oauthGrant(env,p,client,scope){return !!(p&&p.owner===OWNER&&typeof p.grant==='string'&&await env.JOBS.prepare(`SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.client_id=? AND g.resource=? AND g.revoked_ms IS NULL AND o.active=1 AND g.expires_ms>${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)`).bind(p.grant,OWNER,client,RESOURCE,scope).first())}
const publicRow=r=>({digest:r.digest,status:r.status,receiptMode:'simulated',executionEnabled:false});
async function prepare(env,p,a,request,deadline){
 const canonical=validateJobRequest(request), digest=await canonicalJobDigest(canonical);
 // Same D1 write predicate rechecks owner, scope, grant & token expiration at commit.
 await env.JOBS.prepare(`INSERT INTO cloud_review_jobs(owner,digest,request_json) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND g.revoked_ms IS NULL AND o.active=1 AND g.expires_ms>${nowSql} AND ?>${nowSql} AND ?>${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)) ON CONFLICT(owner,digest) DO NOTHING`).bind(OWNER,digest,JSON.stringify(canonical),p.grant,OWNER,RESOURCE,a.clientId,a.expiresAt*1000,deadline,PREPARE).run();
 if(!await grant(env,p,a,PREPARE))throw Error('grant_revoked');
 const row=await env.JOBS.prepare('SELECT digest,status FROM cloud_review_jobs WHERE owner=? AND digest=?').bind(OWNER,digest).first();if(!row)throw Error('not_found');return publicRow(row);
}
const content=v=>({content:[{type:'text',text:JSON.stringify(v)}]});
const hash=z.string().regex(/^[a-f0-9]{64}$/), git=z.string().regex(/^[a-f0-9]{40}$/);
const requestSchema=z.strictObject({version:z.literal(1),operation:z.literal('prepare-review'),project:z.literal('kantent'),episodeId:z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),locale:z.enum(['ru','tg','uz']),sourceCommit:git,sourceTree:git,pipelineVersion:hash,inputs:z.strictObject({sourceSha256:hash,voiceSha256:hash,profileSha256:hash,cueSha256:hash,assetsSha256:hash}),approvalScope:z.literal('review-only')});
function server(env,ctx,deadline){
 const mcp=new McpServer({name:'Kantent cloud review',version:'0.1.0'});const p=ctx.props,a=ctx.auth;
 const guarded=(scope,fn)=>async(args)=>{if(Date.now()>=deadline||!(await grant(env,p,a,scope)))return {isError:true,...content({error:'grant_denied'})};try{return content(await fn(args))}catch{return {isError:true,...content({error:'request_denied'})}}};
 mcp.registerTool('health.get',{description:'Read-only Kantent status',inputSchema:z.strictObject({})},guarded(READ,async()=>({ok:true,executionEnabled:false})));
 mcp.registerTool('jobs.get',{description:'Read a review intent',inputSchema:z.strictObject({digest:hash})},guarded(READ,async({digest})=>{const row=await env.JOBS.prepare(`SELECT j.digest,j.status FROM cloud_review_jobs j WHERE j.owner=? AND j.digest=? AND EXISTS(SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND g.revoked_ms IS NULL AND o.active=1 AND g.expires_ms>${nowSql} AND ?>${nowSql} AND ?>${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?))`).bind(OWNER,digest,p.grant,OWNER,RESOURCE,a.clientId,a.expiresAt*1000,deadline,READ).first();if(!row)throw Error('not_found');return publicRow(row)}));
 if(a.scope.includes(PREPARE))mcp.registerTool('jobs.prepare',{description:'Record review-only intent, no execution or publication',inputSchema:z.strictObject({request:requestSchema})},guarded(PREPARE,async({request})=>prepare(env,p,a,request,deadline)));
 return mcp;
}
const apiHandler={async fetch(req,env,ctx){
 if(endpoint(req)!=='/mcp')return fail(404);const deadline=Number(req.headers.get('x-kantent-deadline-ms'));if(!Number.isSafeInteger(deadline)||Date.now()>=deadline)return fail(408);
 if(!ctx.auth?.scope?.includes(READ))return insufficientScope(ctx.auth,[READ]);
 if(!await grant(env,ctx.props,ctx.auth,READ))return fail(401);
 if(!await limited(env,'owner:'+OWNER,30))return fail(429);
 const handler=createMcpHandler(()=>server(env,ctx,deadline),{allowedHostnames:[new URL(ORIGIN).hostname],allowedOriginHostnames:[new URL(ORIGIN).hostname],corsOptions:false});
 // The URL origin is checked before OAuth; canonicalize the internal request Host for the SDK.
 const headers=new Headers(req.headers);headers.set('host',new URL(ORIGIN).hostname);return handler(new Request(req,{headers}),env,ctx);
}};
const sessionChallenge=async(env,kind,challenge,context)=>{const id=token();await env.JOBS.prepare('INSERT INTO kantent_owner_challenges(id,kind,challenge,context_json,expires_ms) VALUES(?,?,?,?,?)').bind(id,kind,challenge,JSON.stringify(context),Date.now()+300000).run();return id};
const getChallenge=(env,id,kind)=>env.JOBS.prepare(`SELECT * FROM kantent_owner_challenges WHERE id=? AND kind=? AND used=0 AND expires_ms>${nowSql}`).bind(id,kind).first();
const owner=env=>env.JOBS.prepare('SELECT * FROM kantent_owner WHERE id=? AND active=1').bind(OWNER).first();
async function bootstrap(req,env){ const v=req.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(v))return false;const s=await sha(v.slice(7));return env.KANTENT_SETUP==='1'&&s===env.KANTENT_BOOTSTRAP_SHA256&&!await env.JOBS.prepare('SELECT 1 FROM kantent_owner').first() }
async function enrollment(req,env){
 if(!await bootstrap(req,env))return fail();
 if(endpoint(req)==='/owner/enroll/options'){
 const opts=await generateRegistrationOptions({rpName:'Kantent',rpID:new URL(ORIGIN).hostname,userName:OWNER,userID:new TextEncoder().encode(OWNER),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}});
 return json({id:await sessionChallenge(env,'enroll',opts.challenge,{}),options:opts});}
 const {id,response}=await req.json(),c=await getChallenge(env,id,'enroll');if(!c)return fail();
 const v=await verifyRegistrationResponse({response,expectedChallenge:c.challenge,expectedOrigin:ORIGIN,expectedRPID:new URL(ORIGIN).hostname,requireUserVerification:true});if(!v.verified||!v.registrationInfo)return fail();const k=v.registrationInfo.credential;
 const res=await env.JOBS.batch([env.JOBS.prepare(`INSERT INTO kantent_owner(id,credential_id,public_key,counter) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM kantent_owner_challenges WHERE id=? AND kind='enroll' AND used=0 AND expires_ms>${nowSql}) AND NOT EXISTS(SELECT 1 FROM kantent_owner)`).bind(OWNER,k.id,b64(k.publicKey),k.counter,id),env.JOBS.prepare('UPDATE kantent_owner_challenges SET used=1 WHERE id=?').bind(id)]);
 if(res[0].meta.changes!==1)return fail();return json({enrolled:true});
}
async function ownerAuthOptions(env,kind,context){const o=await owner(env);if(!o)return fail();const opts=await generateAuthenticationOptions({rpID:new URL(ORIGIN).hostname,allowCredentials:[{id:o.credential_id}],userVerification:'required'});return json({id:await sessionChallenge(env,kind,opts.challenge,context),options:opts,consent:context})}
async function verifyOwner(env,c,response){const o=await owner(env);if(!o)return false;const v=await verifyAuthenticationResponse({response,expectedChallenge:c.challenge,expectedOrigin:ORIGIN,expectedRPID:new URL(ORIGIN).hostname,credential:{id:o.credential_id,publicKey:bytes(o.public_key),counter:o.counter},requireUserVerification:true});if(!v.verified)return false;
 // Atomic challenge consumption + counter CAS: only one consent may win.
 const result=await env.JOBS.batch([env.JOBS.prepare(`UPDATE kantent_owner_challenges SET used=1 WHERE id=? AND used=0 AND expires_ms>${nowSql} AND EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND counter=? AND active=1)`).bind(c.id,OWNER,o.counter),env.JOBS.prepare('UPDATE kantent_owner SET counter=? WHERE id=? AND counter=? AND changes()=1').bind(v.authenticationInfo.newCounter,OWNER,o.counter)]);return result[0].meta.changes===1&&result[1].meta.changes===1}
function clients(env){const c=JSON.parse(env.KANTENT_CLIENTS_JSON||'[]');return Array.isArray(c)&&c.length<=8?c:[]}
const allowedRedirects=env=>clients(env).map(c=>c.redirect).filter(s=>typeof s==='string'&&s.startsWith('https://'));
function clientAllowed(env,r){return allowedRedirects(env).includes(r.redirectUri)&&r.resource===RESOURCE&&r.codeChallengeMethod==='S256'&&typeof r.codeChallenge==='string'&&/^[A-Za-z0-9_-]{43}$/.test(r.codeChallenge)&&r.scope.length>0&&r.scope.includes(READ)&&r.scope.every(s=>SCOPES.includes(s))}
const defaultHandler={async fetch(req,env){
 if(req.method==='POST'&&req.headers.get('origin')!==ORIGIN)return fail();
 const path=endpoint(req);
 if(req.method==='GET'&&path==='/owner.js')return new Response(ownerJs,{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(req.method==='GET'&&path==='/owner/enroll'&&env.KANTENT_SETUP==='1')return page('enroll');
 if(req.method==='GET'&&path==='/owner/revoke')return page('revoke');
 if(path==='/owner/enroll/options'&&req.method==='POST'||path==='/owner/enroll/finish'&&req.method==='POST')return enrollment(req,env);
 // Client registration restricted in advance; only owner bootstrapped exact redirect entries.
 if(path==='/authorize'&&req.method==='GET'){
 if(!allowedRedirects(env).includes(new URL(req.url).searchParams.get('redirect_uri')))return fail();
 const r=await env.OAUTH_PROVIDER.parseAuthRequest(req);if(!clientAllowed(env,r))return fail();if(!req.headers.get('accept')?.includes('application/json'))return page('consent');const term=new URL(req.url).searchParams.get('kantent_term');if(!['15m','90d'].includes(term))return fail();return ownerAuthOptions(env,'consent',{request:r,clientId:r.clientId,redirectUri:r.redirectUri,scopes:r.scope,term});}
 if(path==='/owner/consent/finish'&&req.method==='POST'){
 const {id,response}=await req.json(), c=await getChallenge(env,id,'consent');if(!c)return fail();const {request:r,term}=JSON.parse(c.context_json);if(!['15m','90d'].includes(term))return fail();if(!clientAllowed(env,r)||!await verifyOwner(env,c,response))return fail();
 const g=token();await env.JOBS.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,resource,scope_json,expires_ms) VALUES(?,?,?,?,?,?)').bind(g,OWNER,r.clientId,RESOURCE,JSON.stringify(r.scope),Date.now()+(term==='90d'?90*86400000:900000)).run();
 const out=await env.OAUTH_PROVIDER.completeAuthorization({request:r,userId:OWNER,metadata:{},scope:r.scope,props:{owner:OWNER,grant:g},revokeExistingGrants:false});return json({redirect:out.redirectTo,grantId:g});}
 if(path==='/owner/revoke/options'&&req.method==='POST'){
 const {grantId}=await req.json();if(typeof grantId!=='string'||(grantId!=='all'&&!await env.JOBS.prepare('SELECT 1 FROM kantent_owner_grants WHERE owner=? AND id=? AND revoked_ms IS NULL').bind(OWNER,grantId).first()))return fail();return ownerAuthOptions(env,'revoke',{grantId});}
 if(path==='/owner/revoke/finish'&&req.method==='POST'){
 const {id,response}=await req.json(),c=await getChallenge(env,id,'revoke');if(!c||!await verifyOwner(env,c,response))return fail();const g=JSON.parse(c.context_json).grantId;await env.JOBS.prepare("UPDATE kantent_owner_grants SET revoked_ms=? WHERE owner=? AND (id=? OR ?='all') AND revoked_ms IS NULL").bind(Date.now(),OWNER,g,g).run();return json({revoked:true});}
 return fail(404);
}};
const providerFor=env=>new OAuthProvider({apiRoute:RESOURCE,apiHandler,defaultHandler,authorizeEndpoint:ORIGIN+'/authorize',tokenEndpoint:ORIGIN+'/oauth/token',clientRegistrationEndpoint:ORIGIN+'/oauth/register',clientRegistrationCallback:({clientMetadata:m})=>{if(m.token_endpoint_auth_method!=='none'||!Array.isArray(m.redirect_uris)||m.redirect_uris.length!==1||!allowedRedirects(env).includes(m.redirect_uris[0])||m.jwks_uri||m.jwks||m.software_statement)return {code:'invalid_client_metadata',description:'Registration refused'}},accessTokenTTL:900,refreshTokenTTL:90*86400,scopesSupported:SCOPES,requiredScopes:[READ],resourceMetadata:{resource:RESOURCE,authorization_servers:[ORIGIN]},allowTokenExchangeGrant:false,clientIdMetadataDocumentEnabled:false,tokenExchangeCallback:async(o)=>{if(o.resource!==RESOURCE||!await oauthGrant(o.env,o.props,o.clientId,READ)||!o.requestedScope.every(s=>SCOPES.includes(s)))throw new OAuthError('invalid_grant',{description:'Grant denied'});const r=await o.env.JOBS.prepare('SELECT expires_ms FROM kantent_owner_grants WHERE id=?').bind(o.props.grant).first();const remaining=Math.floor((r.expires_ms-Date.now())/1000);if(remaining<=0)throw new OAuthError('invalid_grant',{description:'Grant denied'});return {accessTokenTTL:Math.min(900,remaining),refreshTokenTTL:remaining<=900?0:remaining}}});
export default {async fetch(request,env,ctx){
 try{const deadline=Date.now()+10000;if(!validConfig(env))return fail(503);const url=new URL(request.url);if(url.origin!==ORIGIN||url.search.length>8192||request.url.length>10000)return fail();const origin=request.headers.get('origin');if(origin&&origin!==ORIGIN)return fail();
 // Edge per-source limiter is separate from verified owner budget; no anonymous global lockout.
 const ip=request.headers.get('cf-connecting-ip');if(!ip)return fail(503);const lane=url.pathname==='/mcp'?'mcp':'auth';const limitedResult=await env.KANTENT_RATE.limit({key:await sha(lane+':'+ip)});if(!limitedResult.success)return fail(429);
 const boundedRequest=await bounded(request);if(Date.now()>=deadline)return fail(408);const headers=new Headers(boundedRequest.headers);headers.set('x-kantent-deadline-ms',String(deadline));return await providerFor(env).fetch(new Request(boundedRequest,{headers}),env,ctx);
 }catch{return fail(400)}
}};
