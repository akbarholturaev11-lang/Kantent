import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { encodeCBOR } from '@levischuck/tiny-cbor';
import { ownerJs } from '../src/owner-page.mjs';
import { bundle } from './build.mjs';
const origin='https://kantent-cloud.hsk-ai-shop.workers.dev', resource=origin+'/mcp';
const callback='https://client.example.test/callback', b64=x=>Buffer.from(x).toString('base64url'), hash=x=>createHash('sha256').update(x).digest();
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
const settings={modules:true,scriptPath:'test/worker.bundle.mjs',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],d1Databases:{JOBS:'jobs'},kvNamespaces:{OAUTH_KV:'auth'},ratelimits:{KANTENT_RATE:{namespace_id:'1',simple:{limit:120,period:60}}},bindings:{KANTENT_ENABLED:'1',KANTENT_ISSUER:origin,KANTENT_SETUP:'1',KANTENT_BOOTSTRAP_SHA256:b64(hash(secret)),KANTENT_CLIENTS_JSON:JSON.stringify([{redirect:callback}])}};
async function makeMF(enabled='1'){return new Miniflare({workers:[{config:{name:'kantent-local',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:await readFile('test/worker.bundle.mjs','utf8')}}},env:{JOBS:{type:'d1',id:'jobs'},OAUTH_KV:{type:'kv',id:'auth'},KANTENT_RATE:{type:'rate-limit',namespace:'1',simple:{limit:120,period:60}},...Object.fromEntries(Object.entries({...settings.bindings,KANTENT_ENABLED:enabled}).map(([k,v])=>[k,{type:'text',value:v}]))}}}]})}
async function initialize(mf){const d=await mf.getD1Database('JOBS');for(const f of ['../migrations/0001_cloud_jobs.sql','../migrations/0002_cloud_owner_auth.sql']){
 const sql=await readFile(f,'utf8');for(const stmt of sql.split(/;\s*(?=CREATE |$)/g).filter(s=>s.trim()))await d.prepare(stmt).run();}return d}
const request=(mf,path,options={})=>mf.dispatchFetch(origin+path,{...options,headers:{'cf-connecting-ip':'198.51.100.10',...options.headers}});
const post=(mf,path,body,authorization)=>request(mf,path,{method:'POST',headers:{origin,'content-type':'application/json',...(authorization?{authorization}:{})},body:JSON.stringify(body)});
test('real workerd OAuth, WebAuthn and SDK roundtrip',async(t)=>{
 await bundle();const mf=await makeMF();t.after(()=>mf.dispose());const db=await initialize(mf);
 const denied=await request(mf,'/mcp');assert.equal(denied.status,401);assert.match(denied.headers.get('www-authenticate'),/resource_metadata/);
 assert.equal((await post(mf,'/owner/enroll/options',{},'Bearer '+b64(randomBytes(32)))).status,403);assert.equal((await request(mf,'/mcp',{method:'POST',headers:{origin:'https://evil.example.test'},body:'{}'})).status,403);assert.equal((await request(mf,'/mcp',{method:'POST',body:'x'.repeat(17000)})).status,400);
 const en=await post(mf,'/owner/enroll/options',{},'Bearer '+secret);assert.equal(en.status,200,await en.clone().text());const e=await en.json();
 const enrollBody={id:e.id,response:webAuthn(e.options,'enroll')};const er=await Promise.all([post(mf,'/owner/enroll/finish',enrollBody,'Bearer '+secret),post(mf,'/owner/enroll/finish',enrollBody,'Bearer '+secret)]);assert.equal(er.filter(x=>x.status===200).length,1);assert.equal(er.filter(x=>[400,403].includes(x.status)).length,1);
 assert.equal((await post(mf,'/owner/enroll/options',{},'Bearer '+secret)).status,403);
 const register=async redirect=>request(mf,'/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[redirect],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']})});
 assert.equal((await register('https://evil.example.test/callback')).status,400);
 const reg=await register(callback);assert.equal(reg.status,201,await reg.clone().text());const clientId=(await reg.json()).client_id;
 const authPath=(scope,term='90d')=>'/authorize?'+new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',state:'state-123',code_challenge:challenge,code_challenge_method:'S256',resource,scope,kantent_term:term});
 async function obtain(scope,counter,term='90d'){const ar=await request(mf,authPath(scope,term),{headers:{accept:'application/json'}});assert.equal(ar.status,200,await ar.clone().text());const a=await ar.json();
 const consentBody={id:a.id,response:webAuthn(a.options,'consent',counter)};const cr=await post(mf,'/owner/consent/finish',consentBody);assert.equal(cr.status,200,await cr.clone().text());const c=await cr.json();assert.equal((await post(mf,'/owner/consent/finish',consentBody)).status,403);const redirect=new URL(c.redirect);assert.equal(redirect.origin,new URL(callback).origin);assert.equal(redirect.searchParams.get('state'),'state-123');const code=redirect.searchParams.get('code');assert.ok(code);const deniedResource=await request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,redirect_uri:callback,code,code_verifier:verifier,resource:'https://shop.example.test/mcp'}).toString()});assert.equal(deniedResource.status,400);const tr=await request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,redirect_uri:callback,code,code_verifier:verifier,resource}).toString()});assert.equal(tr.status,200,await tr.clone().text());return {...await tr.json(),grantId:c.grantId}}
 const tokens=await obtain('kantent.read kantent.prepare',1);assert.ok(tokens.access_token);assert.ok(tokens.refresh_token);
 // SDK v2 stateless transport talks to actual workerd Worker; no raw fake transport.
 const client=new Client({name:'local-independent-test',version:'1.0.0'});const trans=new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+tokens.access_token,'cf-connecting-ip':'198.51.100.11',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)});await client.connect(trans);
 const tools=(await client.listTools()).tools.map(x=>x.name).sort();assert.deepEqual(tools,['health.get','jobs.get','jobs.prepare']);const healthy=await client.callTool({name:'health.get',arguments:{}});assert.equal(JSON.parse(healthy.content[0].text).executionEnabled,false);
 const h='a'.repeat(64),g='b'.repeat(40),job={version:1,operation:'prepare-review',project:'kantent',episodeId:'qa-review',locale:'uz',sourceCommit:g,sourceTree:g,pipelineVersion:h,inputs:{sourceSha256:h,voiceSha256:h,profileSha256:h,cueSha256:h,assetsSha256:h},approvalScope:'review-only'};
 const p=await client.callTool({name:'jobs.prepare',arguments:{request:job}});assert.equal(p.isError??false,false,JSON.stringify(p));const row=JSON.parse(p.content[0].text);assert.deepEqual(Object.keys(row).sort(),['digest','executionEnabled','receiptMode','status']);assert.equal(row.status,'queued');const got=await client.callTool({name:'jobs.get',arguments:{digest:row.digest}});assert.deepEqual(JSON.parse(got.content[0].text),row);assert.equal((await db.prepare('SELECT count(*) n FROM cloud_review_jobs').first()).n,1);await client.callTool({name:'jobs.prepare',arguments:{request:job}});assert.equal((await db.prepare('SELECT count(*) n FROM cloud_review_jobs').first()).n,1);
 const refresh=async()=>request(mf,'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,refresh_token:tokens.refresh_token,resource}).toString()});
 const opt=await post(mf,'/owner/revoke/options',{grantId:tokens.grantId});assert.equal(opt.status,200);const re=await opt.json();assert.equal((await post(mf,'/owner/revoke/finish',{id:re.id,response:webAuthn(re.options,'consent',2)})).status,200);
 assert.equal((await request(mf,'/mcp',{headers:{authorization:'Bearer '+tokens.access_token}})).status,401);assert.equal((await refresh()).status,400);await client.close();
 const readOnly=await obtain('kantent.read',3,'15m');assert.equal(readOnly.refresh_token,undefined);const c2=new Client({name:'read-only-test',version:'1.0.0'});await c2.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+readOnly.access_token,'cf-connecting-ip':'198.51.100.12',host:new URL(origin).hostname}},fetch:(input,init)=>mf.dispatchFetch(input instanceof Request?input.url:input,init)}));assert.deepEqual((await c2.listTools()).tools.map(x=>x.name).sort(),['health.get','jobs.get']);const unknown=await c2.callTool({name:'jobs.prepare',arguments:{request:job}}).catch(e=>e);assert.ok(unknown.isError||unknown instanceof Error);await db.prepare('UPDATE kantent_owner_grants SET expires_ms=0 WHERE id=?').bind(readOnly.grantId).run();assert.equal((await request(mf,'/mcp',{headers:{authorization:'Bearer '+readOnly.access_token}})).status,401);await c2.close();
});
test('hard off refuses every endpoint',async(t)=>{const mf=await makeMF('0');t.after(()=>mf.dispose());assert.equal((await request(mf,'/mcp')).status,503);assert.equal((await request(mf,'/owner/enroll')).status,503)});

test('browser owner script parses without inline injection',()=>{assert.doesNotThrow(()=>new Function(ownerJs));});
