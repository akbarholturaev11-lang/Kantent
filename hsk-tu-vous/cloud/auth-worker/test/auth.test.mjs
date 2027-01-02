import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { encodeCBOR } from '@levischuck/tiny-cbor';
import { guardedJobRead, guardedJobInsert, guardedConsentGrantInsert, redeemAuthorizationGrant } from '../src/auth-guards.mjs';
import { ownerJs, consentQuery } from '../src/owner-page.mjs';
import { redirectKind, validPublicRegistration } from '../src/redirect-policy.mjs';
import { recordDcrDiagnostic } from '../src/dcr-diagnostics.mjs';
import { bundle } from './build.mjs';
const origin='https://kantent-cloud.hsk-ai-shop.workers.dev', resource=origin+'/mcp';
const callback='https://client.example.test/callback', b64=x=>Buffer.from(x).toString('base64url'), hash=x=>createHash('sha256').update(x).digest();
const studioJSON=JSON.stringify({version:1,entries:[{story:'test.uz',language:'uz',direction:'hsk-ai',revision:'b'.repeat(64),frames:150,fps:30,shots:[{at:10}]}]});
const studioPin=hash(studioJSON).toString('hex');
const challengeKey=b64(randomBytes(32));
const secret=b64(randomBytes(32)), verifier=b64(randomBytes(32)), challenge=b64(hash(verifier));
const pair=generateKeyPairSync('ec',{namedCurve:'P-256'}), jwk=pair.publicKey.export({format:'jwk'}), cred=randomBytes(32);
const rp=hash(new URL(origin).hostname);
function webAuthn(options,kind,counter=0){
 const client=Buffer.from(JSON.stringify({type:kind==='enroll'?'webauthn.create':'webauthn.get',challenge:options.challenge,origin,crossOrigin:false}));
 const count=Buffer.alloc(4);count.writeUInt32BE(counter);
 if(kind==='enroll'){
 const cose=encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));const len=Buffer.alloc(2);len.writeUInt16BE(cred.length);
 const authData=Buffer.concat([rp,Buffer.from([0x45]),count,Buffer.alloc(16),len,cred,cose]);
 const att=encodeCBOR(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]]));return {id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),attestationObject:b64(att)}};
 }const authData=Buffer.concat([rp,Buffer.from([0x05]),count]);return {id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),authenticatorData:b64(authData),signature:b64(sign('sha256',Buffer.concat([authData,hash(client)]),pair.privateKey)),userHandle:null}}
}
const settings={modules:true,scriptPath:'test/worker.bundle.mjs',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],d1Databases:{JOBS:'jobs'},kvNamespaces:{OAUTH_KV:'auth'},ratelimits:{KANTENT_RATE:{namespace_id:'1',simple:{limit:240,period:60}}},bindings:{KANTENT_ENABLED:'1',KANTENT_ISSUER:origin,KANTENT_SETUP:'1',KANTENT_BOOTSTRAP_SHA256:b64(hash(secret)),KANTENT_CHALLENGE_KEY:challengeKey}};
async function makeMF(enabled='1',setup='1'){const bindings={...settings.bindings,KANTENT_ENABLED:enabled,KANTENT_SETUP:setup};if(setup==='0')delete bindings.KANTENT_BOOTSTRAP_SHA256;return new Miniflare({workers:[{config:{name:'kantent-local',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:await readFile('test/worker.bundle.mjs','utf8')}}},env:{ARTIFACTS:{type:'r2'},KANTENT_STUDIO_INDEX_SHA256:{type:'text',value:studioPin},JOBS:{type:'d1',id:'jobs'},OAUTH_KV:{type:'kv',id:'auth'},KANTENT_RATE:{type:'rate-limit',namespace:'1',simple:{limit:240,period:60}},...Object.fromEntries(Object.entries(bindings).map(([k,v])=>[k,{type:'text',value:v}]))}}}]})}
async function initialize(mf){const d=await mf.getD1Database('JOBS');for(const f of ['../migrations/0001_cloud_jobs.sql','../migrations/0002_cloud_owner_auth.sql']){
 const sql=await readFile(f,'utf8');for(const stmt of sql.split(/;\s*(?=CREATE |$)/g).filter(s=>s.trim()))await d.prepare(stmt).run();}return d}
const request=(mf,path,options={})=>mf.dispatchFetch(origin+path,{...options,headers:{'cf-connecting-ip':'198.51.100.10',...options.headers}});
const post=(mf,path,body,authorization)=>request(mf,path,{method:'POST',headers:{origin,'content-type':'application/json',...(authorization?{authorization}:{})},body:JSON.stringify(body)});
test('real workerd OAuth, WebAuthn and SDK roundtrip',async(t)=>{
 await bundle();const mf=await makeMF();t.after(()=>mf.dispose());const db=await initialize(mf);
 const denied=await request(mf,'/mcp');assert.equal(denied.status,401);assert.match(denied.headers.get('www-authenticate'),/resource_metadata/);
 assert.equal((await post(mf,'/owner/enroll/options',{},'Bearer '+b64(randomBytes(32)))).status,403);assert.equal((await request(mf,'/mcp',{method:'POST',headers:{origin:'https://evil.example.test'},body:'{}'})).status,403);assert.equal((await request(mf,'/mcp',{method:'POST',body:'x'.repeat(17000)})).status,400);
 const en=await post(mf,'/owner/enroll/options',{},'Bearer '+secret);assert.equal(en.status,200,await en.clone().text());const e=await en.json();
 assert.equal((await db.prepare('SELECT count(*) n FROM kantent_owner_challenges').first()).n,0);
 const enrollBody={id:e.id,response:webAuthn(e.options,'enroll')};
 const remix=(id,patch)=>{const payload={...JSON.parse(Buffer.from(id.split('.')[0],'base64url')), ...patch};const data=b64(Buffer.from(JSON.stringify(payload)));return data+'.'+b64(createHmac('sha256',Buffer.from(challengeKey,'base64url')).update(data).digest())};
 const expired=Date.now()-300001,future=Date.now()+60000;
 for(const id of [e.id.slice(0,-5)+'AAAAA',remix(e.id,{issued_ms:expired,expires_ms:expired+300000}),remix(e.id,{issued_ms:future,expires_ms:future+300000}),remix(e.id,{kind:'consent'}),remix(e.id,{origin:'https://evil.example.test'}),remix(e.id,{rpId:'evil.example.test'})])assert.equal((await post(mf,'/owner/enroll/finish',{...enrollBody,id},'Bearer '+secret)).status,403);
const er=await Promise.all([post(mf,'/owner/enroll/finish',enrollBody,'Bearer '+secret),post(mf,'/owner/enroll/finish',enrollBody,'Bearer '+secret)]);assert.equal(er.filter(x=>x.status===200).length,1);assert.equal(er.filter(x=>[400,403].includes(x.status)).length,1);
 assert.equal((await post(mf,'/owner/enroll/options',{},'Bearer '+secret)).status,403);
 const register=async(redirect,applicationType)=>request(mf,'/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:Array.isArray(redirect)?redirect:[redirect],client_name:'Synthetic MCP client',...(applicationType?{application_type:applicationType}:{}),token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})});
 let ownerCounter=0;
 assert.equal((await register(callback)).status,403);
 const authWindow=async(action)=>{
  const opt=await post(mf,'/owner/registration/options',{action});assert.equal(opt.status,200);
  const r=await opt.json();assert.equal(r.consent.action,action);
  return post(mf,'/owner/registration/finish',{id:r.id,response:webAuthn(r.options,'consent',++ownerCounter)});
 };
 const noProof=await (await post(mf,'/owner/registration/options',{action:'open'})).json();
 assert.equal((await post(mf,'/owner/registration/finish',{id:noProof.id,response:{}})).status,400);
 assert.equal((await register(callback)).status,403);
 const countDiag=async reason=>(await db.prepare('SELECT COALESCE(SUM(count),0) n FROM kantent_auth_rate WHERE subject=?').bind('diag:dcr:'+reason).first()).n;
 const waitDiag=async reason=>{for(let i=0;i<30;i++){if(await countDiag(reason))return;await new Promise(r=>setTimeout(r,30))}assert.fail('Missing redacted diagnostic '+reason)};
 assert.equal(await countDiag('window_closed'),0); // manually closed, diagnostics not active
 const opened=await authWindow('open');assert.equal(opened.status,200);
 const until=(await opened.json()).registrationUntilMs;assert.ok(until>Date.now()&&until<=Date.now()+600000);
 // Official hosted Claude callback, public DCR only. Synthetic local provider;
 // the returned local authorization is never followed to the real Claude URL.
 const claudeCallback='https://claude.ai/api/mcp/auth_callback';
 const claudeMeta={redirect_uris:[claudeCallback],client_name:'Synthetic MCP client',application_type:'web',token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code'],scope:'kantent.read'};
 const rawRegister=(payload,headers={})=>request(mf,'/oauth/register',{method:'POST',headers:{'content-type':'application/json',...headers},body:typeof payload==='string'?payload:JSON.stringify(payload)});
 assert.equal((await rawRegister(claudeMeta,{origin:'https://claude.ai'})).status,403);
 assert.equal((await request(mf,'/oauth/register',{method:'OPTIONS',headers:{origin:'https://claude.ai','access-control-request-method':'POST'}})).status,403);
 assert.equal((await request(mf,'/.well-known/oauth-authorization-server',{headers:{origin:'https://claude.ai'}})).status,403);
 assert.equal((await request(mf,'/mcp',{method:'POST',headers:{origin:'https://claude.ai'},body:'{}'})).status,403);
 const missing={...claudeMeta};delete missing.token_endpoint_auth_method;assert.equal((await rawRegister(missing)).status,400);
 assert.equal((await rawRegister({...claudeMeta,token_endpoint_auth_method:'client_secret_post'})).status,400);
 assert.equal((await rawRegister('not-json',{'content-type':'text/plain'})).status,400);
 assert.equal((await rawRegister('{not-json')).status,400);
 const hostedClaude=await rawRegister(claudeMeta);assert.equal(hostedClaude.status,201,await hostedClaude.clone().text());const claudeClientId=(await hostedClaude.json()).client_id;
 for(const reason of ['register_origin_rejected','preflight_origin_rejected','discovery_origin_rejected','mcp_origin_rejected','auth_method_missing','auth_method_secret_post','body_type_rejected','provider_rejected_before_callback','registered'])await waitDiag(reason);
 const catalog=await request(mf,'/.well-known/oauth-authorization-server');assert.equal(catalog.status,200);assert.deepEqual((await catalog.json()).token_endpoint_auth_methods_supported,['none']);
 // Cap diagnostic counters and refuse unknown arbitrary labels.
 await Promise.all(Array.from({length:45},()=>recordDcrDiagnostic(db,'body_read_failed')));const capRead=await db.prepare("SELECT MAX(count) max_count,SUM(count) sum_count FROM kantent_auth_rate WHERE subject='diag:dcr:body_read_failed'").first();assert.ok(capRead.max_count<=40&&capRead.sum_count>=40&&capRead.sum_count<=45);
 await recordDcrDiagnostic(db,'untrusted-request-text');assert.equal(await countDiag('untrusted-request-text'),0);
 for(const bad of ['http://external.example.test/callback','http://localhost.evil.example.test/callback','https://name:pass@client.example.test/callback','https://client.example.test/callback#fragment','https://%63lient.example.test/callback','http://0x7f000001:1234/callback','https://client.example.test/*','private-app:/callback'])assert.equal((await register(bad)).status,400,bad);
 assert.equal((await register([], 'web')).status,400);assert.equal((await register([callback,callback],'web')).status,400);assert.equal((await register(Array.from({length:5},(_,i)=>callback+'/'+i),'web')).status,400);
 assert.equal((await register('http://127.0.0.1:4444/callback/loop?channel=qa','web')).status,400);
 const reg=await register(callback);assert.equal(reg.status,201,await reg.clone().text());const clientId=(await reg.json()).client_id;
 const hostedOther='https://second-agent.example.test/independent/callback';const hostedAlternate='https://second-agent.example.test/alternate/callback';
 const other=await register([hostedOther,hostedAlternate],'web');assert.equal(other.status,201,await other.clone().text());const otherId=(await other.json()).client_id;
 const loopRegistered='http://127.0.0.1:4444/callback/loop?channel=qa', loopActual='http://127.0.0.1:5555/callback/loop?channel=qa';
 const ipv6Registered='http://[::1]:4444/callback/loop?channel=qa', ipv6Actual='http://[::1]:5555/callback/loop?channel=qa';
 const localRegistered='http://localhost:4444/callback/loop?channel=qa', localActual='http://localhost:5555/callback/loop?channel=qa';
 const native=await register([loopRegistered,ipv6Registered,localRegistered],'native');assert.equal(native.status,201,await native.clone().text());const nativeId=(await native.json()).client_id;
 const closed=await authWindow('close');assert.equal(closed.status,200);assert.equal((await closed.json()).registrationUntilMs,0);assert.equal((await register(callback)).status,403);
 const authPath=(scope,term='90d',id=clientId,uri=callback)=>'/authorize?'+new URLSearchParams({client_id:id,redirect_uri:uri,response_type:'code',state:'state-123',code_challenge:challenge,code_challenge_method:'S256',resource,...(scope===undefined?{}:{scope}),kantent_term:term});
 for(const [id,uri] of [[clientId,hostedOther],[otherId,callback],[nativeId,'http://127.0.0.1:5555/callback/other?channel=qa'],[nativeId,'http://127.0.0.1:5555/callback/loop?channel=other'],[nativeId,'http://localhost.evil.example.test:5555/callback/loop?channel=qa']]){const denied=await request(mf,authPath('kantent.read','15m',id,uri),{headers:{accept:'application/json'}});assert.ok([400,403].includes(denied.status),await denied.clone().text());assert.equal(denied.headers.get('location'),null)}
 for(const path of [authPath('kantent.read')+'&kantent_term=15m',authPath('kantent.read')+'&state=attacker',authPath('kantent.read')+'&code_challenge='+challenge,authPath('kantent.read')+'&redirect_uri='+encodeURIComponent(callback),authPath('kantent.read').replace('state=state-123','state='),authPath('kantent.read').replace('state=state-123&','')])assert.equal((await request(mf,path,{headers:{accept:'application/json'}})).status,403);
 const authoritative=consentQuery(new URL(authPath('kantent.read','90d'),origin).search,'15m');const ar=await request(mf,authoritative,{headers:{accept:'application/json'}});assert.equal(ar.status,200);assert.equal((await ar.json()).consent.term,'15m');
 const consumedBefore=(await db.prepare('SELECT count(*) n FROM kantent_owner_challenges').first()).n;const rawOptions=await post(mf,'/owner/connections/options',{});assert.equal(rawOptions.status,200);const anonymousChallenge=await rawOptions.json();assert.equal(anonymousChallenge.options.allowCredentials?.length??0,0);assert.deepEqual(anonymousChallenge.consent,{});assert.equal((await post(mf,'/owner/connections/finish',{id:anonymousChallenge.id,response:{}})).status,400);
 assert.equal((await db.prepare('SELECT count(*) n FROM kantent_owner_challenges').first()).n,consumedBefore);
 async function obtain(scope,term='90d',replay=false,concurrent=false,identity={id:clientId,uri:callback}){const ar=await request(mf,authPath(scope,term,identity.id,identity.uri),{headers:{accept:'application/json'}});assert.equal(ar.status,200,await ar.clone().text());const a=await ar.json();assert.equal(a.consent.clientId,identity.id);assert.equal(a.consent.redirectUri,identity.uri);assert.equal(a.consent.clientLabel,'Synthetic MCP client');assert.deepEqual(a.consent.scopes,scope===undefined?['kantent.read']:scope.split(' '));
 const consentBody={id:a.id,response:webAuthn(a.options,'consent',++ownerCounter)};const cr=await post(mf,'/owner/consent/finish',consentBody);assert.equal(cr.status,200,await cr.clone().text());const c=await cr.json();assert.equal((await post(mf,'/owner/consent/finish',consentBody)).status,403);const redirect=new URL(c.redirect);assert.equal(redirect.origin,new URL(identity.uri).origin);assert.equal(redirect.pathname,new URL(identity.uri).pathname);for(const [key,value] of new URL(identity.uri).searchParams)assert.equal(redirect.searchParams.get(key),value);assert.equal(redirect.searchParams.get('state'),'state-123');const code=redirect.searchParams.get('code');assert.ok(code);const deniedResource=await request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:identity.id,redirect_uri:identity.uri,code,code_verifier:verifier,resource:'https://shop.example.test/mcp'}).toString()});assert.equal(deniedResource.status,400);const tokenBody=new URLSearchParams({grant_type:'authorization_code',client_id:identity.id,redirect_uri:identity.uri,code,code_verifier:verifier,resource});
 const exchange=body=>request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:body.toString()});
 assert.equal((await exchange(tokenBody.toString()+'&code_verifier=hostile')).status,400);const wrong=new URLSearchParams(tokenBody);wrong.set('code_verifier',b64(randomBytes(32)));assert.equal((await exchange(wrong)).status,400);
 const missingRedirect=new URLSearchParams(tokenBody);missingRedirect.delete('redirect_uri');assert.equal((await exchange(missingRedirect)).status,400);
 if(identity.wrongUri){const mismatch=new URLSearchParams(tokenBody);mismatch.set('redirect_uri',identity.wrongUri);assert.equal((await exchange(mismatch)).status,400)}
 assert.equal((await db.prepare('SELECT redeemed_ms FROM kantent_owner_grants WHERE id=?').bind(c.grantId).first()).redeemed_ms,null);
 const replies=concurrent?await Promise.all([exchange(tokenBody),exchange(tokenBody)]):[await exchange(tokenBody)];assert.equal(replies.filter(r=>r.status===200).length,1);if(concurrent)assert.equal(replies.filter(r=>r.status===400).length,1);
 const issued=await replies.find(r=>r.status===200).json();assert.ok((await db.prepare('SELECT redeemed_ms FROM kantent_owner_grants WHERE id=?').bind(c.grantId).first()).redeemed_ms>Date.now()-60000);if(replay)assert.equal((await exchange(tokenBody)).status,400);return {...issued,grantId:c.grantId}}
 const tokens=await obtain('kantent.read kantent.prepare');assert.ok(tokens.access_token);assert.ok(tokens.refresh_token);
 // SDK v2 stateless transport talks to actual workerd Worker; no raw fake transport.
 const client=new Client({name:'local-independent-test',version:'1.0.0'});const trans=new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+tokens.access_token,'cf-connecting-ip':'198.51.100.11',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)});await client.connect(trans);
 const artifactStore=await mf.getR2Bucket('ARTIFACTS');
 await artifactStore.put('studio/review/'+studioPin+'.json',studioJSON);
 const tools=(await client.listTools()).tools.map(x=>x.name).sort();assert.deepEqual(tools,['health.get','jobs.get','jobs.prepare','recommend_skills','studio.check','studio.draft','studio.review']);const healthy=await client.callTool({name:'health.get',arguments:{}});assert.equal(JSON.parse(healthy.content[0].text).executionEnabled,false);
 assert.equal(JSON.parse(healthy.content[0].text).studio.packages,1);
 const review=await client.callTool({name:'studio.review',arguments:{story:'test.uz'}});
 assert.equal(JSON.parse(review.content[0].text).entries[0].shots[0].at,10);
 const stale=await client.callTool({name:'studio.review',arguments:{story:'test.uz',revision:'a'.repeat(64)}});
 assert.equal(stale.isError,true);
 const draft={id:'test',language:'uz',direction:'hsk-ai',narration:'Panda kirdi.',words:[
  {text:'Panda',startMs:80,endMs:330},{text:'kirdi.',startMs:355,endMs:700}]};
 const plan=await client.callTool({name:'studio.draft',arguments:draft});
 const result=JSON.parse(plan.content[0].text);
 assert.equal(result.story.scriptHash,hash(JSON.stringify(draft.narration)).toString('hex'));
 assert.equal(result.status,'author-required');
 const {direction,language,cast,location,props,ideas,shots}=result.story;
 const check=await client.callTool({name:'studio.check',arguments:{direction,language,cast,location,props,ideas,shots}});
 assert.equal(JSON.parse(check.content[0].text).status,'author-required');
 const serialDraft={id:'expert-serial-001',direction:'professional',language:'ru',narration:'Акбар входит в магазин. Фарид ждёт.',words:[
  ['Акбар',0,400],['входит',400,800],['в',800,900],['магазин.',900,1300],['Фарид',1500,1900],['ждёт.',1900,2400]
 ].map(([text,startMs,endMs])=>({text,startMs,endMs}))};
 const serialPlan=JSON.parse((await client.callTool({name:'studio.draft',arguments:serialDraft})).content[0].text);
 assert.deepEqual(serialPlan.story.cast,['akbar','farid']);
 const serialStory={id:serialDraft.id,presentation:'professional-serial',direction:'professional',language:'ru',location:'exhibition',cast:['akbar','farid'],props:{},ideas:{test:{cause:'A buyer is uncertain',action:'He asks his partner',effect:'The partner stops to listen'}},shots:[{cue:'Акбар',angle:'hand:farid',idea:'test',does:{akbar:'listen',farid:'one'}}]};
 const serialCheck=JSON.parse((await client.callTool({name:'studio.check',arguments:serialStory})).content[0].text);
 assert.equal(serialCheck.status,'structure-valid');
 const wrongScope=JSON.parse((await client.callTool({name:'studio.check',arguments:{...serialStory,direction:'hsk-ai'}})).content[0].text);
 assert.equal(wrongScope.status,'author-required');
 assert.equal((await client.callTool({name:'studio.draft',arguments:{...draft,narration:'other'}})).isError,true);
 await artifactStore.put('studio/review/'+studioPin+'.json','{}');
 assert.equal((await client.callTool({name:'studio.review',arguments:{}})).isError,true);
 const h='a'.repeat(64),g='b'.repeat(40),job={version:1,operation:'prepare-review',project:'kantent',episodeId:'qa-review',locale:'uz',sourceCommit:g,sourceTree:g,pipelineVersion:h,inputs:{sourceSha256:h,voiceSha256:h,profileSha256:h,cueSha256:h,assetsSha256:h},approvalScope:'review-only'};
 const p=await client.callTool({name:'jobs.prepare',arguments:{request:job}});assert.equal(p.isError??false,false,JSON.stringify(p));const row=JSON.parse(p.content[0].text);assert.deepEqual(Object.keys(row).sort(),['digest','executionEnabled','receiptMode','status']);assert.equal(row.status,'queued');const got=await client.callTool({name:'jobs.get',arguments:{digest:row.digest}});assert.deepEqual(JSON.parse(got.content[0].text),row);assert.equal((await db.prepare('SELECT count(*) n FROM cloud_review_jobs').first()).n,1);await client.callTool({name:'jobs.prepare',arguments:{request:job}});assert.equal((await db.prepare('SELECT count(*) n FROM cloud_review_jobs').first()).n,1);
 const cap={owner:'kantent_owner',resource,grant:tokens.grantId,client:clientId,expiry:Date.now()+10000,deadline:Date.now()+10000,scope:'kantent.prepare'};
 assert.ok(await guardedJobRead(db,cap,row.digest));
 const crossing={...cap,deadline:Date.now()+500};assert.ok(await guardedJobRead(db,crossing,row.digest));await new Promise(r=>setTimeout(r,650));assert.equal(await guardedJobRead(db,crossing,row.digest),null);assert.equal((await guardedJobInsert(db,crossing,'c'.repeat(64),JSON.stringify(job))).meta.changes,0);
 assert.equal(await guardedJobRead(db,{...cap,expiry:Date.now()-1},row.digest),null);
 await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?)').bind('qa-old-expired','kantent_owner',clientId,callback,resource,JSON.stringify(['kantent.read']),Date.now()-9*86400000,Date.now()-8*86400000).run();
 const ownerList=await post(mf,'/owner/connections/options',{});const li=await ownerList.json();const listReq={id:li.id,response:webAuthn(li.options,'consent',++ownerCounter)};const lr=await post(mf,'/owner/connections/finish',listReq);assert.equal(lr.status,200);const ownerStatus=await lr.json();assert.equal(ownerStatus.registrationUntilMs,0);const listed=ownerStatus.connections;assert.equal(listed.length,1);assert.equal(await db.prepare('SELECT id FROM kantent_owner_grants WHERE id=?').bind('qa-old-expired').first(),null);assert.equal(listed[0].grantId,tokens.grantId);assert.deepEqual(Object.keys(listed[0]).sort(),['clientId','createdMs','expiresMs','grantId','redirectUri','scopes','status']);assert.equal((await post(mf,'/owner/connections/finish',listReq)).status,403);
 const refresh=async()=>request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,refresh_token:tokens.refresh_token,resource}).toString()});
 const renewed=await refresh();assert.equal(renewed.status,200,await renewed.clone().text());const renewedTokens=await renewed.json();assert.ok(renewedTokens.access_token);tokens.refresh_token=renewedTokens.refresh_token; // existing client works with DCR closed
 const opt=await post(mf,'/owner/revoke/options',{grantId:tokens.grantId});assert.equal(opt.status,200);const re=await opt.json();assert.equal((await post(mf,'/owner/revoke/finish',{id:re.id,response:webAuthn(re.options,'consent',++ownerCounter)})).status,200);
 assert.equal((await request(mf,'/mcp',{headers:{authorization:'Bearer '+tokens.access_token}})).status,401);assert.equal((await refresh()).status,400);assert.equal(await guardedJobRead(db,cap,row.digest),null);await client.close();
 const readOnly=await obtain('kantent.read','15m');assert.equal(readOnly.refresh_token,undefined);const c2=new Client({name:'read-only-test',version:'1.0.0'});await c2.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+readOnly.access_token,'cf-connecting-ip':'198.51.100.12',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)}));assert.deepEqual((await c2.listTools()).tools.map(x=>x.name).sort(),['health.get','jobs.get','recommend_skills','studio.check','studio.draft','studio.review']);const actual=await c2.callTool({name:'recommend_skills',arguments:{task:'HSK lesson video with captions',language:'uz'}});assert.equal(actual.isError??false,false);const rec=JSON.parse(actual.content[0].text);assert.equal(rec.engine,'remotion');assert.ok(rec.skills.some(s=>s.name==='remotion-best-practices'));const unknown=await c2.callTool({name:'jobs.prepare',arguments:{request:job}}).catch(e=>e);assert.ok(unknown.isError||unknown instanceof Error);await db.prepare('UPDATE kantent_owner_grants SET expires_ms=0 WHERE id=?').bind(readOnly.grantId).run();assert.equal((await request(mf,'/mcp',{headers:{authorization:'Bearer '+readOnly.access_token}})).status,401);await c2.close();
 const claudeGrant=await obtain('kantent.read','15m',false,false,{id:claudeClientId,uri:claudeCallback});assert.ok(claudeGrant.access_token);assert.equal(claudeGrant.refresh_token,undefined);
 const nativeDefault=await obtain(undefined,'15m',false,false,{id:nativeId,uri:loopActual,wrongUri:loopRegistered});assert.equal(nativeDefault.scope,'kantent.read');assert.equal(nativeDefault.refresh_token,undefined);assert.ok(nativeDefault.access_token);
 const ipv6=await obtain('kantent.read','15m',false,false,{id:nativeId,uri:ipv6Actual,wrongUri:ipv6Registered});assert.ok(ipv6.access_token);
 const localhost=await obtain('kantent.read','15m',false,false,{id:nativeId,uri:localActual,wrongUri:localRegistered});assert.ok(localhost.access_token);
 const hosted=await obtain('kantent.read','15m',false,false,{id:otherId,uri:hostedOther,wrongUri:hostedAlternate});assert.ok(hosted.access_token);
 const nativeSdk=new Client({name:'native-loopback-test',version:'1.0.0'});await nativeSdk.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+nativeDefault.access_token,'cf-connecting-ip':'198.51.100.13',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)}));assert.deepEqual((await nativeSdk.listTools()).tools.map(x=>x.name).sort(),['health.get','jobs.get','recommend_skills','studio.check','studio.draft','studio.review']);await nativeSdk.close();
 const replayed=await obtain('kantent.read','15m',true);assert.ok(replayed.access_token);
  const simultaneous=await obtain('kantent.read','15m',false,true);assert.ok(simultaneous.access_token);
 // Exercise the D1 race independently of the emulator's possibly serialized
 // KV read/write order, on a real local consent whose code is not exchanged.
 const casOpt=await (await request(mf,authPath('kantent.read'),{headers:{accept:'application/json'}})).json();
 const casApproval=await post(mf,'/owner/consent/finish',{id:casOpt.id,response:webAuthn(casOpt.options,'consent',++ownerCounter)});assert.equal(casApproval.status,200);
 const casGrant=(await casApproval.json()).grantId;
 const reservation={owner:'kantent_owner',resource,grant:casGrant,client:clientId,deadline:Date.now()+10000,scope:'kantent.read'};
 assert.equal((await redeemAuthorizationGrant(db,{...reservation,client:'unknown-local-client'})).meta.changes,0);
 assert.equal((await redeemAuthorizationGrant(db,{...reservation,scope:'kantent.prepare'})).meta.changes,0);
 assert.equal((await db.prepare('SELECT redeemed_ms FROM kantent_owner_grants WHERE id=?').bind(casGrant).first()).redeemed_ms,null);
 const admissions=await Promise.all([redeemAuthorizationGrant(db,reservation),redeemAuthorizationGrant(db,reservation)]);
 assert.deepEqual(admissions.map(a=>a.meta.changes).sort(),[0,1]);
 assert.equal((await authWindow('open')).status,200);
 await db.prepare("UPDATE kantent_auth_rate SET count=20 WHERE subject LIKE 'dcr:%'").run();assert.equal((await register('https://new-unseen-host.example.test/different')).status,429);await waitDiag('rate_or_window_rejected');
 await db.prepare("UPDATE kantent_owner SET dcr_until_ms=? WHERE id='kantent_owner'").bind(Date.now()-1).run();assert.equal((await register(callback)).status,403);await waitDiag('window_closed');
 assert.equal((await authWindow('open')).status,200);
 const pending=await (await request(mf,authPath('kantent.read'),{headers:{accept:'application/json'}})).json();
 const oldEpoch=pending.consent.epoch;
 const allOpt=await (await post(mf,'/owner/revoke/options',{grantId:'all'})).json();
 assert.equal((await post(mf,'/owner/revoke/finish',{id:allOpt.id,response:webAuthn(allOpt.options,'consent',++ownerCounter)})).status,200);
 const current=await db.prepare("SELECT consent_epoch,dcr_until_ms FROM kantent_owner WHERE id='kantent_owner'").first();assert.equal(current.consent_epoch,oldEpoch+1);assert.equal(current.dcr_until_ms,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM kantent_owner_grants WHERE revoked_ms IS NULL').first()).n,0);
 // The same grant-insert predicate denies a consent already past WebAuthn verification.
 const created=Date.now();const late=await guardedConsentGrantInsert(db,{id:'qa-stale-consent',owner:'kantent_owner',client:clientId,redirect:callback,resource,scopeJson:JSON.stringify(['kantent.read']),created,expiry:created+600000,deadline:created+10000,epoch:oldEpoch});assert.equal(late.meta.changes,0);
 assert.equal((await post(mf,'/owner/consent/finish',{id:pending.id,response:webAuthn(pending.options,'consent',++ownerCounter)})).status,403);
 assert.equal((await register(callback)).status,403);
 assert.equal((await request(mf,'/mcp',{headers:{authorization:'Bearer '+simultaneous.access_token}})).status,401);
 const diag=await db.prepare("SELECT subject,window,count FROM kantent_auth_rate WHERE subject LIKE 'diag:dcr:%'").all();assert.ok(diag.results.length>0);assert.ok(diag.results.every(r=>/^diag:dcr:[a-z_]+$/.test(r.subject)&&Number.isSafeInteger(r.window)&&r.count<=40));
 const p2=await post(mf,'/owner/connections/options',{});assert.equal(p2.status,200);const x2=await p2.json();assert.equal((await post(mf,'/owner/connections/finish',{id:x2.id,response:webAuthn(x2.options,'consent',++ownerCounter)})).status,200);

});
test('setup off permits OAuth discovery without bootstrap secret',async(t)=>{const mf=await makeMF('1','0');t.after(()=>mf.dispose());const denied=await request(mf,'/mcp');assert.equal(denied.status,401);assert.equal((await request(mf,'/owner/enroll')).status,404);const as=await request(mf,'/.well-known/oauth-authorization-server');assert.equal(as.status,200);const meta=await as.json();assert.equal(meta.issuer,origin);assert.equal(meta.authorization_endpoint,origin+'/authorize');assert.equal(meta.token_endpoint,origin+'/oauth/token');assert.equal(meta.registration_endpoint,origin+'/oauth/register');assert.deepEqual(meta.code_challenge_methods_supported,['S256']);assert.deepEqual(meta.token_endpoint_auth_methods_supported,['none']);assert.ok(!meta.scopes_supported.includes('kantent.manage'));assert.equal((await request(mf,'/internal/preview-runner',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404);assert.equal((await request(mf,'/.well-known/oauth-authorization-server',{method:'HEAD'})).status,200);const rs=await request(mf,'/.well-known/oauth-protected-resource/mcp');assert.equal(rs.status,200);assert.deepEqual((await rs.json()).authorization_servers,[origin]);assert.equal((await request(mf,'/.well-known/oauth-protected-resource/mcp',{method:'HEAD'})).status,200)});
test('slow body exceeds real Worker read deadline before any OAuth write',async(t)=>{const mf=await makeMF();t.after(()=>mf.dispose());const db=await initialize(mf);let timer,tailSent=false;const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('grant_type=authorization_code&'));timer=setTimeout(()=>{tailSent=true;try{controller.enqueue(new TextEncoder().encode('code=hostile'));controller.close()}catch{}},6500)},cancel(){clearTimeout(timer)}});t.after(()=>clearTimeout(timer));const response=await request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body,duplex:'half'});assert.equal(response.status,400);assert.equal(tailSent,false);assert.equal((await db.prepare('SELECT count(*) n FROM kantent_owner_grants').first()).n,0);});
test('hard off refuses every endpoint',async(t)=>{const mf=await makeMF('0');t.after(()=>mf.dispose());assert.equal((await request(mf,'/mcp')).status,503);assert.equal((await request(mf,'/owner/enroll')).status,503)});

test('browser owner script parses without inline injection',()=>{assert.doesNotThrow(()=>new Function(ownerJs));const out=new URL(consentQuery('?state=ok&kantent_term=90d&kantent_term=90d','15m'),origin);assert.deepEqual(out.searchParams.getAll('kantent_term'),['15m']);});

test('callback policy accepts canonical HTTPS and exact local loopback only',()=>{
 for(const v of ['https://example.test/callback?q=1','http://127.0.0.1:4321/callback','http://[::1]:4321/callback','http://localhost:4321/callback'])assert.ok(redirectKind(v),v);
 for(const v of ['https://user@client.test/callback','https://@client.test/callback','https://%63lient.test/callback','https://client.test/callback#','https://client.test/a/../callback','https://client.test/%2E%2E/callback','https://client.test/a%2ab','https://client.test/*','https://client.test\\@evil.test/callback','http://127.1/callback','http://0177.0.0.1/callback','http://2130706433/callback','http://127.0.0.1.evil.test/callback','http://localhost./callback','ftp://client.test/callback','javascript:alert(1)'])assert.equal(redirectKind(v),null,v);
 const native={token_endpoint_auth_method:'none',redirect_uris:['http://127.0.0.1:7000/callback']};assert.equal(validPublicRegistration({...native,application_type:'native'}),true);assert.equal(validPublicRegistration(native),true);assert.equal(validPublicRegistration({...native,application_type:'web'}),false);
 assert.equal(validPublicRegistration({...native,redirect_uris:Array.from({length:5},(_,i)=>'https://client.test/cb'+i)}),false);
});
