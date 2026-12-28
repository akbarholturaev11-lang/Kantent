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
 // Only this in-memory local bundle is instrumented. Actual worker.mjs is
 // unchanged. Exact marker assertions force re-review if auth source changes.
 const plugin={name:'local-lifecycle-integration',setup(build){
  build.onLoad({filter:/\/src\/worker\.mjs$/},async args=>{
   let s=await readFile(args.path,'utf8');
   assert.equal(s.split('SCOPES=[READ,PREPARE]').length,2);
   assert.equal(s.split(' return mcp;').length,2);
   s="import {registerLifecyclePilot} from './lifecycle-integration.mjs';\n"+s;
   s=s.replace('SCOPES=[READ,PREPARE]','SCOPES=[READ,PREPARE,\'kantent.manage\']').replace(' return mcp;',
    ' registerLifecyclePilot(mcp,env,ctx,deadline,{fixtureRequest:'+JSON.stringify(job)+'}); return mcp;');
   return{contents:s,loader:'js',resolveDir:args.path.slice(0,args.path.lastIndexOf('/'))};
  });
 }};
 return (await build({entryPoints:['test/lifecycle-auth.fixture.mjs'],bundle:true,write:false,format:'esm',platform:'browser',
 conditions:['workerd','worker','browser'],external:['cloudflare:*','node:*'],plugins:[plugin]})).outputFiles[0].text;
}
const bindings={KANTENT_ENABLED:'1',KANTENT_ISSUER:origin,KANTENT_SETUP:'1',KANTENT_BOOTSTRAP_SHA256:b64(hash(secret)),
 KANTENT_CHALLENGE_KEY:challengeKey,KANTENT_CLIENTS_JSON:JSON.stringify([{redirect:callback}]),KANTENT_LIFECYCLE_PILOT:'1',
 TEST_RUNNER_KEYS:JSON.stringify(Object.fromEntries(Object.entries(keys).map(([n,k])=>[n,k.toString('hex')])))};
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
 assert.ok(!legacyNames.includes('preview.prepare'));assert.ok(legacyNames.includes('jobs.prepare'));
 const inventory=await good(legacy,'lifecycle.capabilities');
 assert.equal(inventory.canonicalCount,38);assert.equal(inventory.capabilities.length,38);assert.ok(inventory.capabilities.every(x=>x.availability==='unavailable'));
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
 const service=async body=>post('/__local_fixture_runner',body);
 const callRunner=async(...args)=>jsonOk(await service(await signed(...args)));
 const badRunner=async(pattern,body)=>{const r=await service(body);assert.equal(r.status,400);assert.match((await r.json()).error,pattern)};
 const claimBody=await signed('claim','runner-a',{leaseMs:300000}),first=await jsonOk(await service(claimBody));
 await badRunner(/replayed/ ,claimBody);
 assert.equal(first.attempts,1);const f=first.fence;
 const tooLarge='x'.repeat(17000);
 await badRunner(/artifact_budget_exceeded/,await signed('put','runner-a',{text:tooLarge,sha256:hex(tooLarge)},f));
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
