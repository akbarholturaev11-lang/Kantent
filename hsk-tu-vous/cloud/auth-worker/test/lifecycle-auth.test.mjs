import {canonicalMcpNames} from '../../../scripts/cloud-lifecycle-registry.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes,generateKeyPairSync,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {encodeCBOR} from '@levischuck/tiny-cbor';
import {canonicalServiceClaims,servicePayloadDigest} from '../../../scripts/cloud-preview-service-auth.mjs';
import {VerifiedPreviewStore} from '../../../scripts/cloud-verified-preview-store.mjs';
const origin='https://kantent-cloud.hsk-ai-shop.workers.dev',resource=origin+'/mcp',callback='https://client.example.test/callback';
const hash=x=>createHash('sha256').update(x).digest(),hex=x=>hash(x).toString('hex'),b64=x=>Buffer.from(x).toString('base64url');
const contents={source:'synthetic source',voice:'synthetic silence marker',profile:'synthetic profile',cue:'synthetic cue',assets:'synthetic assets'};
const job={version:1,operation:'prepare-review',project:'kantent',episodeId:'synthetic-lifecycle-test',locale:'ru',sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),pipelineVersion:'c'.repeat(64),approvalScope:'review-only',inputs:Object.fromEntries(Object.entries(contents).map(([k,v])=>[k+'Sha256',hex(v)]))};
const keys={'runner-a':randomBytes(32),'runner-b':randomBytes(32)};
const challengeKey=b64(randomBytes(32)),secret=b64(randomBytes(32)),verifier=b64(randomBytes(32)),challenge=b64(hash(verifier));
const pair=generateKeyPairSync('ec',{namedCurve:'P-256'}),jwk=pair.publicKey.export({format:'jwk'}),cred=randomBytes(32),rp=hash(new URL(origin).hostname);
function webAuthn(options,kind,counter=0){
 const client=Buffer.from(JSON.stringify({type:kind==='enroll'?'webauthn.create':'webauthn.get',challenge:options.challenge,origin,crossOrigin:false}));
 const count=Buffer.alloc(4);count.writeUInt32BE(counter);
 if(kind==='enroll'){const cose=encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));
  const len=Buffer.alloc(2);len.writeUInt16BE(cred.length);const authData=Buffer.concat([rp,Buffer.from([0x45]),count,Buffer.alloc(16),len,cred,cose]);
  return{id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),attestationObject:b64(encodeCBOR(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]])))}};
 }
 const authData=Buffer.concat([rp,Buffer.from([0x05]),count]);
 return{id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),authenticatorData:b64(authData),signature:b64(sign('sha256',Buffer.concat([authData,hash(client)]),pair.privateKey)),userHandle:null}};
}
async function testBundle(){
 return (await build({entryPoints:['src/worker.mjs'],bundle:true,write:false,format:'esm',platform:'browser',
 conditions:['workerd','worker','browser'],external:['cloudflare:*','node:*']})).outputFiles[0].text;
}
const bindings={KANTENT_ENABLED:'1',KANTENT_ISSUER:origin,KANTENT_SETUP:'1',KANTENT_BOOTSTRAP_SHA256:b64(hash(secret)),
 KANTENT_CHALLENGE_KEY:challengeKey,KANTENT_CLIENTS_JSON:JSON.stringify([{redirect:callback}]),KANTENT_LIFECYCLE_PILOT:'1',
 KANTENT_PREVIEW_RUNNER_KEYS_JSON:JSON.stringify(Object.fromEntries(Object.entries(keys).map(([n,k])=>[n,k.toString('hex')])))};
test('actual OAuth/Passkey MCP inventory and scoped synthetic V2 D1/R2 runner resume, quota, replay and revoke',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-lifecycle-local',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:await testBundle()}}},
 env:{JOBS:{type:'d1',id:'lifecycle-local'},OAUTH_KV:{type:'kv',id:'lifecycle-auth'},ARTIFACTS:{type:'r2'},
 KANTENT_RATE:{type:'rate-limit',namespace:'1',simple:{limit:120,period:60}},
 ...Object.fromEntries(Object.entries(bindings).map(([k,v])=>[k,{type:'text',value:v}]))}}}]});
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0001_cloud_jobs.sql','0002_cloud_owner_auth.sql','0003_cloud_verified_preview.sql','0004_cloud_preview_authority.sql']){
  const sql=(await readFile('../migrations/'+f,'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const request=(p,options={})=>mf.dispatchFetch(origin+p,{...options,headers:{'cf-connecting-ip':'198.51.100.10',...options.headers}});
 const post=(p,body,authorization)=>request(p,{method:'POST',headers:{origin,'content-type':'application/json',...(authorization?{authorization}:{})},body:JSON.stringify(body)});
 const jsonOk=async(response,status=200)=>{assert.equal(response.status,status,await response.clone().text());return response.json()};
 const e=await jsonOk(await post('/owner/enroll/options',{},'Bearer '+secret));
 await jsonOk(await post('/owner/enroll/finish',{id:e.id,response:webAuthn(e.options,'enroll')},'Bearer '+secret));
 let counter=0;const window=await jsonOk(await post('/owner/registration/options',{action:'open'}));
 await jsonOk(await post('/owner/registration/finish',{id:window.id,response:webAuthn(window.options,'consent',++counter)}));
 const reg=await jsonOk(await request('/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[callback],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})}),201);
 const clientId=reg.client_id;
 async function grant(scope){
  const path='/authorize?'+new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',state:'state-lifecycle',code_challenge:challenge,code_challenge_method:'S256',resource,scope,kantent_term:'90d'});
  const a=await jsonOk(await request(path,{headers:{accept:'application/json'}}));
  const c=await jsonOk(await post('/owner/consent/finish',{id:a.id,response:webAuthn(a.options,'consent',++counter)}));
  const code=new URL(c.redirect).searchParams.get('code');
  const token=await jsonOk(await request('/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,redirect_uri:callback,code,code_verifier:verifier,resource}).toString()}));
  return {...token,grantId:c.grantId};
 }
 async function connect(token){
  const client=new Client({name:'local-lifecycle-test',version:'1'});
  t.after(()=>client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+token,'cf-connecting-ip':'198.51.100.11',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)}));
  return client;
 }
 const invoke=async(client,name,args={})=>{const r=await client.callTool({name,arguments:args});return{error:r.isError??false,value:JSON.parse(r.content[0].text)}};
 const good=async(...args)=>{const r=await invoke(...args);assert.equal(r.error,false,JSON.stringify(r));return r.value};
 const legacyTokens=await grant('kantent.read kantent.prepare'),legacy=await connect(legacyTokens.access_token);
 const legacyNames=(await legacy.listTools()).tools.map(x=>x.name);
 assert.ok(!legacyNames.some(x=>x.startsWith('preview.')));assert.ok(legacyNames.includes('jobs.prepare'));
 const inventory=await good(legacy,'lifecycle.capabilities');
 assert.equal(inventory.canonicalCount,canonicalMcpNames.length);assert.equal(inventory.capabilities.length,canonicalMcpNames.length);assert.equal(inventory.capabilities.filter(x=>x.availability==='available-read-only').length,1);assert.equal(inventory.capabilities.find(x=>x.availability==='available-read-only').name,'recommend_skills');assert.equal(inventory.capabilities.filter(x=>x.availability==='unavailable').length,canonicalMcpNames.length-1);
 assert.equal(inventory.pilot.availability,'manage-consent-required');
 const manageTokens=await grant('kantent.read kantent.manage'),client=await connect(manageTokens.access_token);
 assert.ok((await client.listTools()).tools.some(x=>x.name==='preview.prepare'));
 assert.equal((await invoke(client,'preview.prepare',{request:{...job,episodeId:'not-fixture'}})).error,true);
 const q=await good(client,'preview.prepare',{request:job});assert.equal(q.state,'queued');const digest=q.jobId;
 const dup=await good(client,'preview.prepare',{request:job});assert.equal(dup.jobId,digest);
 assert.equal((await db.prepare('SELECT count(*) n FROM cloud_verified_preview_jobs').first()).n,1);
 assert.equal((await good(client,'preview.get',{digest})).state,'queued');
 assert.equal((await db.prepare('SELECT grant_id FROM cloud_verified_preview_jobs').first()).grant_id,manageTokens.grantId);
 async function signed(op,runnerId,input,fence=0){
  const payload=op==='put'?{sha256:input.sha256,bytes:Buffer.byteLength(input.text)}:input;
  const now=Date.now();const claims=canonicalServiceClaims({version:1,ownerId:'kantent_owner',epoch:0,digest,runnerId,fence,operation:op,
   payloadSha256:await servicePayloadDigest(payload),issuedAt:now,expiresAt:now+60000,nonce:b64(randomBytes(24))});
  const signature=createHmac('sha256',keys[runnerId]).update(JSON.stringify(claims)).digest('hex');
  return{claims,signature,input};
 }
 const service=async body=>request('/internal/preview-runner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const callRunner=async(...args)=>jsonOk(await service(await signed(...args)));
 const badRunner=async(_pattern,body,status=400)=>{const r=await service(body);assert.equal(r.status,status);assert.deepEqual(await r.json(),{error:'request_denied'})};
 const claimBody=await signed('claim','runner-a',{leaseMs:300000});
 await badRunner(/denied/,{...claimBody,signature:'0'.repeat(64)});
 assert.equal((await post('/internal/preview-runner',claimBody)).status,403);
 await badRunner(/denied/,{...claimBody,claims:{...claimBody.claims,digest:'d'.repeat(64)}});
 const first=await jsonOk(await service(claimBody));
 await badRunner(/replayed/ ,claimBody);
 assert.equal(first.attempts,1);const f=first.fence;
 const tooLarge='x'.repeat(17000);
 await badRunner(/artifact_budget_exceeded/,await signed('put','runner-a',{text:tooLarge,sha256:hex(tooLarge)},f),413);
 assert.equal((await bucket.list()).objects.length,0);
 const sourceRefs=[];
 for(const [name,text] of Object.entries(contents)){const a=await callRunner('put','runner-a',{text,sha256:hex(text)},f);sourceRefs.push({name,...a});}
 const tampered=await signed('put','runner-a',{text:'first',sha256:hex('first')},f);
 await badRunner(/invalid_service_proof/,{...tampered,input:{text:'other',sha256:hex('other')}});
 await callRunner('checkpoint','runner-a',{stage:'source-verified',artifacts:sourceRefs},f);
 await good(client,'preview.pause',{digest});
 await badRunner(/stale_runner_lease/,await signed('put','runner-a',{text:'stale',sha256:hex('stale')},f));
 await good(client,'preview.resume',{digest});
 const resumed=await callRunner('claim','runner-b',{leaseMs:300000});assert.equal(resumed.attempts,2);assert.equal(resumed.checkpoints.length,1);
 const f2=resumed.fence;
 const checkpoint=await callRunner('put','runner-b',{text:'synthetic checkpoint',sha256:hex('synthetic checkpoint')},f2);
 await callRunner('checkpoint','runner-b',{stage:'checkpoint-verified',artifacts:[{name:'checkpoint',...checkpoint}]},f2);
 const preview=await callRunner('put','runner-b',{text:'synthetic preview bytes',sha256:hex('synthetic preview bytes')},f2);
 const qa=await callRunner('put','runner-b',{text:'not a semantic QA result',sha256:hex('not a semantic QA result')},f2);
 await callRunner('checkpoint','runner-b',{stage:'preview-verified',artifacts:[{name:'preview',...preview},{name:'qa',...qa}]},f2);
 const deniedLegacy=await legacy.callTool({name:'preview.get',arguments:{digest}}).catch(e=>e);assert.ok(deniedLegacy.isError||deniedLegacy instanceof Error);
 const result=await good(client,'preview.get',{digest});assert.equal(result.state,'preview-bytes-verified');assert.equal(result.quality,'not-verified');assert.equal(result.checkpoints.length,3);
 assert.equal((await db.prepare('SELECT count(*) n FROM cloud_preview_object_budget').first()).n,11);
 // Direct local adapter test: grant/token expired/revoked AFTER an internal
 // context was derived, before actual D1 mutation. No live auth or resource.
 const store=new VerifiedPreviewStore({db,bucket,verifiedPreviewOnly:true,requireOAuthGrant:true});
 const internal={verifiedOwner:true,ownerId:'kantent_owner',epoch:0,scopes:['kantent.preview.read','kantent.preview.write'],
  oauth:{grantId:manageTokens.grantId,clientId,resource,scopes:['kantent.read','kantent.manage'],expiresMs:Date.now()+60000,deadlineMs:Date.now()+60000}};
 await assert.rejects(store.prepare({...internal,oauth:{...internal.oauth,expiresMs:Date.now()-1}},{...job,episodeId:'expired-token'}),/job_or_epoch_not_found/);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),manageTokens.grantId).run();
 await assert.rejects(store.prepare(internal,{...job,episodeId:'revoked-grant'}),/job_or_epoch_not_found/);
 await assert.rejects(store.verifiedResult(internal,digest),/job_or_epoch_not_found/);
 assert.equal((await db.prepare('SELECT count(*) n FROM cloud_verified_preview_jobs').first()).n,1);
 console.log(JSON.stringify({actualOAuthMcp:true,canonicalInventory:inventory.canonicalCount,previewState:result.state,quality:result.quality,actualR2Objects:(await bucket.list()).objects.length,attempts:resumed.attempts,individualGrantGuard:true,runnerProofReplayRejected:true}));
});

test('actual Worker OAuth manage opt-in with private stage binding only, no synthetic HMAC, and actual DO RPC+alarm private byte receipt',async t=>{
 const enc=new TextEncoder(),prefix='parity/worker-fixture/'+'a'.repeat(64)+'/',episode='synthetic-worker';
 const named=['authored.json','production-episode.json','cue-timeline.json','captions.srt','voice.mp3','video.mp4'];
 const files=[],objects=[];
 for(const [i,name] of named.entries()){
  const body=enc.encode('synthetic Worker fixture '+name),sha256=hex(body),bytes=body.byteLength;
  const f={name,relativePath:i===0?'content/episodes/'+episode+'.json':i===4?'public/generated/'+episode+'/instagram/voice.mp3':'review/'+episode+'/instagram/'+name,bytes,sha256};
  if(i<4){f.key=prefix+name;objects.push([f.key,body]);}else{const key=prefix+(i===4?'voice':'video')+'.parts/0000-'+sha256;f.parts=[{index:0,key,bytes,sha256}];objects.push([key,body]);}files.push(f);
 }
 const m={schemaVersion:1,state:'complete-private-reference-pack',sourceRevision:'7a594c92e4e16d5ad056b58297da35a607328e49',sourceTreeClean:true,verifiedEveryPart:true,verifiedWholeMedia:true,approvalManifestSha256:'e'.repeat(64),canonicalContentHash:'a'.repeat(64),authoredCanonicalHash:'f'.repeat(64),logicalFiles:6,files,totalSourceBytes:files.reduce((n,f)=>n+f.bytes,0),storageObjectsBeforeManifest:6};
 const raw=enc.encode(JSON.stringify(m)),key=prefix+'manifest.json',stageBindings={...bindings,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:'f'.repeat(64),KANTENT_PRIVATE_PREVIEW_STAGE:'1',KANTENT_PRIVATE_REFERENCE_KEY:key,KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256:hex(raw),KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST:'c'.repeat(64),KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256:'d'.repeat(64)};
 delete stageBindings.KANTENT_LIFECYCLE_PILOT;delete stageBindings.KANTENT_PREVIEW_RUNNER_KEYS_JSON;
 const source=(await build({entryPoints:['test/reference-stage-worker.fixture.mjs'],bundle:true,write:false,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],external:['cloudflare:*','node:*']})).outputFiles[0].text;
 const name='kantent-reference-stage-local';
 const mf=new Miniflare({workers:[{config:{name,compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:source}}},
 exports:{SyntheticStageDO:{type:'durable-object',storage:'sqlite'}},
 env:{JOBS:{type:'d1',id:'reference-stage-worker'},OAUTH_KV:{type:'kv',id:'reference-stage-auth'},ARTIFACTS:{type:'r2'},
 PRIVATE_PREVIEW_STAGE:{type:'durable-object',worker:name,exportName:'SyntheticStageDO'},KANTENT_RATE:{type:'rate-limit',namespace:'1',simple:{limit:120,period:60}},
 ...Object.fromEntries(Object.entries(stageBindings).map(([k,v])=>[k,{type:'text',value:v}]))}}}]});
 t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0001_cloud_jobs.sql','0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await readFile('../migrations/'+f,'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();}
 for(const [k,v] of [...objects,[key,raw]])await bucket.put(k,v);
 const request=(p,options={})=>mf.dispatchFetch(origin+p,{...options,headers:{'cf-connecting-ip':'198.51.100.21',...options.headers}});
 const post=(p,body,authorization)=>request(p,{method:'POST',headers:{origin,'content-type':'application/json',...(authorization?{authorization}:{})},body:JSON.stringify(body)});
 const ok=async(response,status=200)=>{assert.equal(response.status,status,await response.clone().text());return response.json()};
 const metadata=await ok(await request('/.well-known/oauth-authorization-server'));assert.ok(metadata.scopes_supported.includes('kantent.manage'));
 assert.equal((await request('/internal/preview-runner',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404);
 const e=await ok(await post('/owner/enroll/options',{},'Bearer '+secret));await ok(await post('/owner/enroll/finish',{id:e.id,response:webAuthn(e.options,'enroll')},'Bearer '+secret));
 let counter=0;const w=await ok(await post('/owner/registration/options',{action:'open'}));await ok(await post('/owner/registration/finish',{id:w.id,response:webAuthn(w.options,'consent',++counter)}));
 const reg=await ok(await request('/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[callback],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})}),201);
 async function clientFor(scope){
  const p='/authorize?'+new URLSearchParams({client_id:reg.client_id,redirect_uri:callback,response_type:'code',state:'stage-test',code_challenge:challenge,code_challenge_method:'S256',resource,scope,kantent_term:'90d'});
  const a=await ok(await request(p,{headers:{accept:'application/json'}}));const c=await ok(await post('/owner/consent/finish',{id:a.id,response:webAuthn(a.options,'consent',++counter)}));
  const result=await ok(await request('/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:reg.client_id,redirect_uri:callback,code:new URL(c.redirect).searchParams.get('code'),code_verifier:verifier,resource}).toString()}));
  const client=new Client({name:'synthetic-private-stage-test',version:'1'});t.after(()=>client.close());await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+result.access_token,'cf-connecting-ip':'198.51.100.22',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)}));return{client,grantId:c.grantId};
 }
 const value=async(client,name,args={})=>{const result=await client.callTool({name,arguments:args});assert.equal(result.isError??false,false,JSON.stringify(result));return JSON.parse(result.content[0].text)};
 const legacy=(await clientFor('kantent.read kantent.prepare')).client;assert.ok(!(await legacy.listTools()).tools.some(x=>x.name.startsWith('reference.preview')));
 const inventory=await value(legacy,'lifecycle.capabilities');assert.equal(inventory.referencePilot.availability,'manage-consent-required');assert.equal(inventory.pilot.availability,'unavailable');
 assert.equal(inventory.capabilities.filter(x=>x.availability==='available-read-only').length,1);
 const {client,grantId}=await clientFor('kantent.read kantent.manage');
 assert.ok((await client.listTools()).tools.some(x=>x.name==='reference.preview.prepare'));
 assert.ok((await client.listTools()).tools.some(x=>x.name==='current.preview'));assert.ok((await client.listTools()).tools.some(x=>x.name==='current.preview.part'));
 assert.ok(!(await client.listTools()).tools.some(x=>x.name==='preview.prepare'));
 assert.ok(!(await legacy.listTools()).tools.some(x=>x.name.startsWith('current.preview')));
 const current=await value(legacy,'current.capabilities');assert.equal(current.capabilities.length,canonicalMcpNames.length);assert.equal(current.capabilities.filter(x=>x.state==='requires-private-current-snapshot').length,38);
 const legacyNames=(await legacy.listTools()).tools.map(t=>t.name),managedNames=(await client.listTools()).tools.map(t=>t.name);
 assert.equal(managedNames.filter(n=>n==='recommend_skills').length,1);assert(legacyNames.includes('get_production_plan'));assert(!legacyNames.includes('update_production_plan'));assert(managedNames.includes('update_production_plan'));
 for(const x of current.capabilities.filter(x=>x.state==='requires-private-current-snapshot'))assert(managedNames.includes(x.name),x.name);
 assert.equal((await value(legacy,'get_production_plan',{date:'2026-12-28'})).reason,'private_current_snapshot_not_bootstrapped');
 assert.equal((await value(legacy,'ai_control',{command:'Holat'})).reason,'private_current_snapshot_not_bootstrapped');
 assert.equal((await legacy.callTool({name:'ai_control',arguments:{command:'UZ ishlarini to‘xtat'}})).isError,true);
 const noCurrent=await value(legacy,'current.execute',{name:'get_production_plan',args:{date:'2026-12-28'},expectedSourceDigest:undefined});assert.equal(noCurrent.reason,'private_current_snapshot_not_bootstrapped');
 const forbidden=await legacy.callTool({name:'current.execute',arguments:{name:'update_production_plan',args:{date:'2026-12-28',title:'not-authorized'}}});assert.equal(forbidden.isError,true);
 assert.equal(current.capabilities.find(x=>x.name==='ai_control').effect,'dynamic');
 const controlRead=await value(legacy,'current.execute',{name:'ai_control',args:{command:'Holat'}});assert.equal(controlRead.reason,'private_current_snapshot_not_bootstrapped');
 for(const args of [{command:'UZ ishlarini to‘xtat'},{command:'Holat',source:'owner'},{command:'Holat',controlCycle:'state'}])assert.equal((await legacy.callTool({name:'current.execute',arguments:{name:'ai_control',args}})).isError,true);
 const queue=await value(client,'reference.preview.prepare');assert.equal(queue.state,'queued');
 const again=await value(client,'reference.preview.prepare');assert.equal(again.digest,queue.digest);
 let row;for(let i=0;i<120;i++){row=await db.prepare('SELECT status, grant_id FROM cloud_reference_preview_jobs WHERE digest=?').bind(queue.digest).first();if(row.status==='verified')break;if(row.status==='failed')assert.fail('reference stage failed');await new Promise(r=>setTimeout(r,100))}
 assert.equal(row.status,'verified');assert.equal(row.grant_id,grantId);
 const receipt=await value(client,'reference.preview.get',{digest:queue.digest});assert.equal(receipt.state,'verified');assert.equal(receipt.receipt.quality,'not-verified');
 assert.equal((await bucket.list({prefix:'reference-stage/v1/'})).objects.length,2);
 const denied=await legacy.callTool({name:'reference.preview.get',arguments:{digest:queue.digest}}).catch(e=>e);assert.ok(denied.isError||denied instanceof Error);
 console.log(JSON.stringify({actualWorkerOAuth:true,actualDO:true,actualAlarm:true,actualD1:true,actualR2:true,syntheticContainer:true,privateOutputs:2,noSyntheticHmac:true,quality:'not-verified'}));
});

test('private Container template is disabled, singleton, same owner origin and no public routes',async()=>{
 const template=JSON.parse((await readFile('wrangler.private-stage.example.jsonc','utf8')).replace(/^\/\/.*$/gm,''));
 assert.equal(template.vars.KANTENT_PRIVATE_PREVIEW_STAGE,'0');assert.equal(template.vars.KANTENT_ENABLED,'0');assert.equal(template.vars.KANTENT_LIFECYCLE_PILOT,'0');
 assert.equal(template.vars.KANTENT_ISSUER,origin);assert.equal(template.workers_dev,false);assert.equal(template.preview_urls,false);assert.equal(template.routes,undefined);
 assert.equal(template.containers.length,1);assert.equal(template.containers[0].max_instances,1);assert.equal(template.containers[0].instance_type,'standard-3');
 assert.equal(template.containers[0].class_name,'KantentPrivatePreview');assert.equal(template.durable_objects.bindings[0].name,'PRIVATE_PREVIEW_STAGE');
 assert.equal(template.vars.KANTENT_PREVIEW_RUNNER_KEYS_JSON,undefined);assert.equal(template.vars.KANTENT_PRIVATE_REFERENCE_KEY,undefined);
});
