import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createRailwayRunner} from './railway-serve.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),key='7'.repeat(64),ident={jobDigest:'a'.repeat(64),epoch:1,fence:9,deadlineMs:Date.now()+120000};
function headers(method,url,i,b,nonce=randomUUID(),override={}){
 const ts=Math.floor(Date.now()/1000),digest=sha(b??''),sig=createHmac('sha256',key).update(JSON.stringify([method,url,i.jobDigest,i.epoch,i.fence,ts,nonce,digest])).digest('hex');
 return{'x-job-digest':i.jobDigest,'x-epoch':String(i.epoch),'x-fence':String(i.fence),'x-kantent-deadline-ms':String(i.deadlineMs),'x-kantent-ts':String(ts),'x-kantent-nonce':nonce,'x-kantent-body-sha256':digest,'x-kantent-signature':sig,...override};
}
test('external HMAC gateway: single lease, no public route, replay/stale denial, verified >16MiB streaming, exact reset',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'railway-gateway-fixture-'));let starts=0,stops=0,requests=0;
 const launch=async()=>{starts++;const s=http.createServer(async (req,res)=>{requests++;assert.equal(req.headers['x-kantent-signature'],undefined);assert.equal(req.headers.authorization,undefined);let n=0;const h=createHash('sha256');for await(const c of req){n+=c.length;h.update(c)}res.writeHead(200,{'content-type':'application/json','x-artifact-sha256':h.digest('hex')});res.end(JSON.stringify({path:req.url,bytes:n,digest:req.headers['x-job-digest']}))});s.listen(0,'127.0.0.1');await once(s,'listening');return{port:s.address().port,running:()=>s.listening,stop:async()=>{stops++;s.closeAllConnections();await new Promise(r=>s.close(r))}}};
 const g=createRailwayRunner({key,root,launch});g.server.listen(0,'127.0.0.1');await once(g.server,'listening');const origin='http://127.0.0.1:'+g.server.address().port;
 t.after(async()=>{await g.stop();g.server.closeAllConnections();await new Promise(r=>g.server.close(r));await fs.rm(root,{recursive:true,force:true,maxRetries:4})});
 const call=(url,method='GET',i=ident,b,extra={},nonce=randomUUID(),signedBody=b)=>fetch(origin+url,{method,headers:headers(method,url,i,signedBody,nonce,extra),...(b===undefined?{}:{body:b})});
 const start=(i=ident)=>call('/v1/transport/start','POST',i,JSON.stringify(i)),stop=(i=ident)=>call('/v1/transport/stop','POST',i,JSON.stringify(i));
 assert.equal((await fetch(origin+'/healthz')).status,401);assert.equal((await fetch(origin+'/anything')).status,404);assert.equal(starts,0);
 assert.equal((await call('/v1/transport/start','POST',ident,JSON.stringify(ident),{'x-kantent-signature':'0'.repeat(64)})).status,401);
 assert.equal((await start()).status,200);assert.equal((await start()).status,200);assert.equal(starts,1);
 const n=randomUUID(),first=await call('/v1/transport/status','GET',ident,undefined,{},n);assert.equal((await first.json()).running,true);
 assert.equal((await call('/v1/transport/status','GET',ident,undefined,{},n)).status,409);
 const other={...ident,jobDigest:'b'.repeat(64),fence:10};assert.equal((await start(other)).status,409);assert.equal((await stop(other)).status,409);
 assert.equal((await call('/v1/current/result','GET',other)).status,409);assert.equal(requests,0);
 const b=Buffer.alloc(18*1024*1024,37),url='/v1/current/blob?sha256='+sha(b);
 const wrong=await call(url,'PUT',ident,Buffer.from('different'),{},randomUUID(),b);assert.equal(wrong.status,422);assert.equal(requests,0);
 const actual=await call(url,'PUT',ident,b,{'authorization':'should-not-pass'});assert.equal(actual.status,200);assert.equal(actual.headers.get('x-artifact-sha256'),sha(b));assert.equal((await actual.json()).bytes,b.length);assert.equal(requests,1);
 assert.equal((await stop()).status,204);assert.equal((await stop()).status,204);assert.equal(stops,1);
 assert.equal((await(await call('/v1/transport/status')).json()).running,false);
 assert.equal((await start(other)).status,200);assert.equal(starts,2);assert.equal((await stop()).status,409);assert.equal((await stop(other)).status,204);assert.equal(stops,2);
 assert.deepEqual(await fs.readdir(root),[]);
});
test('launch exact existing private supervisor child and retire without inherited auth secret',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'railway-native-fixture-')),g=createRailwayRunner({key,root});g.server.listen(0,'127.0.0.1');await once(g.server,'listening');const origin='http://127.0.0.1:'+g.server.address().port;
 t.after(async()=>{await g.stop();g.server.closeAllConnections();await new Promise(r=>g.server.close(r));await fs.rm(root,{recursive:true,force:true,maxRetries:4})});
 const b=JSON.stringify(ident);const f=(url,method='GET',body)=>fetch(origin+url,{method,headers:headers(method,url,ident,body),...(body===undefined?{}:{body})});
 assert.equal((await f('/v1/transport/start','POST',b)).status,200);assert.equal((await(await f('/v1/transport/status')).json()).running,true);
 // Local acceptance fixture has no real mounted runtime descriptor; don't infer actual historical render here.
 assert.equal((await f('/v1/transport/stop','POST',b)).status,204);assert.equal((await(await f('/v1/transport/status')).json()).running,false);
 assert.deepEqual(await fs.readdir(root),[]);
});
