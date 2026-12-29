import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createFixtureMcpHandler} from './cloud-mcp-fixture.mjs';
import {SqlCloudJobStore} from './cloud-job-store.mjs';
const MODERN='2026-07-28', LEGACY='2025-11-25';
const schema=readFileSync(new URL('../cloud/migrations/0001_cloud_jobs.sql',import.meta.url),'utf8');
const h=c=>c.repeat(64);
const recipe=()=>({version:1,operation:'prepare-review',project:'kantent',episodeId:'lesson-01',locale:'uz',
  sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),pipelineVersion:h('c'),
  inputs:{sourceSha256:h('d'),voiceSha256:h('e'),profileSha256:h('f'),cueSha256:h('1'),assetsSha256:h('2')},
  approvalScope:'review-only'});
const modernMeta={'io.modelcontextprotocol/protocolVersion':MODERN,'io.modelcontextprotocol/clientCapabilities':{}};
class LocalD1 {
  constructor(db){this.db=db;}
  prepare(sql){return {bind:(...args)=>({sql,args})};}
  async batch(stmts){
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out=stmts.map(({sql,args})=>({success:true,results:this.db.prepare(sql).all(...args)}));
      this.db.exec('COMMIT');return out;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
}
async function setup(t){
  const db=new DatabaseSync(':memory:');db.exec(schema);
  const store=new SqlCloudJobStore(new LocalD1(db));
  let endpoint,handler,now=1000,verifications=0;
  const claims=new Map();
  const server=createServer(async(req,res)=>{
    try {
      const u=new URL(req.url,'http://'+req.headers.host);
      const r=await handler(new Request(u,{method:req.method,headers:req.headers,
        ...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})}));
      res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
    }catch{res.writeHead(500);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();});
  endpoint='http://127.0.0.1:'+server.address().port+'/mcp';
  const issuer='https://issuer.fixture.invalid';
  function token(overrides={}){
    const key=randomUUID();claims.set(key,{verified:true,revoked:false,issuer,audience:endpoint,
      expiresAtMs:now+86400000,ownerId:'ownerA',scopes:['jobs.read','jobs.prepare'],...overrides});return key;
  }
  const a=token(), b=token({ownerId:'ownerB'}), read=token({scopes:['jobs.read']});
  const config={fixtureOnly:true,endpoint,expectedIssuer:issuer,store,clock:()=>now,
    verifyBearer:async key=>{verifications++;return claims.get(key);}};
  handler=createFixtureMcpHandler(config);
  async function post(body,{key=a,version=LEGACY,modern=false,headers={},raw,method='POST',path=endpoint}={}){
    const payload=modern?{...body,params:{...body.params,_meta:modernMeta}}:body;
    const r=await fetch(path,{method,headers:{authorization:'Bearer '+key,
      'content-type':'application/json',accept:'application/json, text/event-stream',
      ...(version===null?{}:{'mcp-protocol-version':version}),
      ...(modern?{'mcp-method':body.method,...(body.method==='tools/call'?{'mcp-name':body.params?.name}:{})}:{}),
      ...headers},...(['GET','HEAD'].includes(method)?{}:{body:raw??JSON.stringify(payload)})});
    return {status:r.status,headers:r.headers,body:r.status===202?null:await r.json()};
  }
  const call=(method,params={},id=1,opts)=>post({jsonrpc:'2.0',id,method,params},opts);
  return {db,store,a,b,read,token,claims,call,post,endpoint,config,
    setHandler:x=>{handler=x;},setNow:x=>{now=x;},reads:()=>verifications};
}
test('real loopback legacy initialize + read/prepare tools, no fence or private fields',async t=>{
  const s=await setup(t);
  const init=await s.call('initialize',{protocolVersion:LEGACY,capabilities:{},clientInfo:{name:'test',version:'1'}},1,{version:null});
  assert.equal(init.body.result.protocolVersion,LEGACY);
  assert.equal(init.headers.get('mcp-session-id'),null);
  assert.equal((await s.post({jsonrpc:'2.0',method:'notifications/initialized'})).status,202);
  const list=await s.call('tools/list');
  assert.deepEqual(list.body.result.tools.map(x=>x.name),['health.get','jobs.get','jobs.prepare']);
  const one=await s.call('tools/call',{name:'jobs.prepare',arguments:recipe()});
  const state=one.body.result.structuredContent;
  assert.deepEqual(Object.keys(state),['digest','status','receiptMode','executionEnabled']);
  assert.equal(state.executionEnabled,false);
  assert.equal(state.receiptMode,'simulated');
  const two=await s.call('tools/call',{name:'jobs.prepare',arguments:recipe()},2);
  assert.deepEqual(two.body.result.structuredContent,state);
  assert.equal(s.db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,1);
  const row=await s.store.claim('ownerA',state.digest,100000);assert.ok(row.fence>0);
  const get=await s.call('tools/call',{name:'jobs.get',arguments:{digest:state.digest}},3);
  assert.equal(get.body.result.structuredContent.status,'running');
  assert.deepEqual(Object.keys(get.body.result.structuredContent),Object.keys(state));
  assert.equal(s.reads(),6);
});
test('modern discovery, metadata, header matching, private no-cache and unsupported protocol',async t=>{
  const s=await setup(t), modern={modern:true,version:MODERN};
  const discovery=await s.call('server/discover',{},1,modern);
  assert.deepEqual(discovery.body.result.supportedVersions,[MODERN,LEGACY]);
  assert.equal(discovery.body.result.ttlMs,0);
  assert.equal(discovery.body.result.cacheScope,'private');
  assert.equal(discovery.headers.get('cache-control'),'private, no-store');
  assert.equal((await s.call('tools/list',{},2,modern)).status,200);
  const hello=await s.call('tools/call',{name:'health.get',arguments:{}},3,modern);
  assert.equal(hello.body.result.structuredContent.fixtureOnly,true);
  const encoded='=?base64?'+btoa('health.get')+'?=';
  assert.equal((await s.call('tools/call',{name:'health.get'},4,{...modern,headers:{'mcp-name':encoded}})).status,200);
  assert.equal((await s.call('tools/call',{name:'health.get'},5,{...modern,headers:{'mcp-name':'jobs.prepare'}})).body.error.code,-32020);
  assert.equal((await s.call('tools/list',{},6,{...modern,headers:{'mcp-method':'tools/call'}})).status,400);
  assert.equal((await s.post({jsonrpc:'2.0',id:7,method:'tools/list',params:{_meta:{...modernMeta,'io.modelcontextprotocol/protocolVersion':'2099-01-01'}}},{version:'2099-01-01',headers:{'mcp-method':'tools/list'}})).body.error.code,-32022);
});
test('verify every request; unauthorized/revoked/issuer/audience/expiry/scope denied',async t=>{
  const s=await setup(t);
  for(const override of [{verified:false},{revoked:true},{issuer:'https://wrong.invalid'},
    {audience:'https://else.invalid'},{expiresAtMs:1000}]){
    const key=s.token(override);
    assert.equal((await s.call('tools/list',{},1,{key})).status,401);
  }
  assert.equal((await s.call('tools/list',{},1,{key:'invalid'})).status,401);
  assert.equal((await s.call('tools/list',{},1,{key:s.token({scopes:[]})})).status,403);
  const read=await s.call('tools/list',{},1,{key:s.read});
  assert.deepEqual(read.body.result.tools.map(x=>x.name),['health.get','jobs.get']);
  assert.equal((await s.call('tools/call',{name:'jobs.prepare',arguments:recipe()},1,{key:s.read})).body.result.isError,true);
  s.claims.get(s.a).revoked=true;
  assert.equal((await s.call('tools/list')).status,401);
  assert.equal(s.db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,0);
});
test('cross owner and hostile tool operations cannot access or mutate state',async t=>{
  const s=await setup(t);
  const row=(await s.call('tools/call',{name:'jobs.prepare',arguments:recipe()})).body.result.structuredContent;
  assert.equal((await s.call('tools/call',{name:'jobs.get',arguments:{digest:row.digest}},1,{key:s.b})).body.result.isError,true);
  for(const [name,arguments_] of [['jobs.claim',{digest:row.digest}],['publish',{}],['approve',{}],['shell',{}],
    ['jobs.prepare',{...recipe(),ownerId:'ownerB'}],['jobs.prepare',{...recipe(),operation:'publish'}],
    ['jobs.get',{digest:row.digest,fence:1}]]){
    assert.equal((await s.call('tools/call',{name,arguments:arguments_})).body.result.isError,true);
  }
  assert.equal(s.db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,1);
  assert.equal((await s.store.get('ownerA',row.digest)).status,'queued');
});
test('fail closed absent config/verifier and non-loopback target',async t=>{
  const s=await setup(t);
  for(const config of [{...s.config,fixtureOnly:false},{...s.config,verifyBearer:null},{...s.config,endpoint:'https://example.invalid/mcp'}]){
    s.setHandler(createFixtureMcpHandler(config));
    assert.equal((await s.call('tools/list')).status,503);
  }
});
test('reject origin, unsupported method, session, malformed, oversized and hostile IDs',async t=>{
  const s=await setup(t);
  assert.equal((await s.call('tools/list',{},1,{headers:{origin:'https://evil.invalid'}})).status,403);
  assert.equal((await s.call('tools/list',{},1,{method:'GET'})).status,405);
  assert.equal((await s.call('tools/list',{},1,{headers:{'mcp-session-id':'fake'}})).status,400);
  assert.equal((await s.call('tools/list',{},1,{raw:'{'})).body.error.code,-32700);
  assert.equal((await s.call('tools/list',{},1,{raw:'x'.repeat(8200)})).status,413);
  assert.equal((await s.call('tools/list',{},'x'.repeat(65))).status,400);
  assert.equal((await s.call('tools/list',{},{})).status,400);
  assert.equal((await s.call('unknown')).status,404);
  assert.equal((await s.call('tools/list',{},1,{headers:{accept:'application/json'}})).status,406);
  assert.equal((await s.call('tools/list',{},1,{headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await s.call('tools/list',{},1,{path:s.endpoint+'?x=1'})).status,404);
});
test('local bounded owner/global rate windows, no extra compute',async t=>{
  const s=await setup(t);
  for(let i=0;i<30;i++)assert.equal((await s.call('tools/list')).status,200);
  assert.equal((await s.call('tools/list')).status,429);
  for(let i=0;i<89;i++)await s.call('tools/list',{},1,{key:'invalid'});
  assert.equal((await s.call('tools/list',{},1,{key:s.b})).status,429);
  s.setNow(61000);
  assert.equal((await s.call('tools/list')).status,200);
  assert.equal(s.db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,0);
});
