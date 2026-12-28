import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {control} from "./ai-control.mjs";
import {commandIntent,current,assertActive,claim,checkpoint,reconcileWeek} from "./ai-operations.mjs";

const owner=command=>({command,source:"owner"});
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-control-"));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  fs.mkdirSync(path.join(root,"content"));
  fs.writeFileSync(path.join(root,"content/calendar.json"),'{"timezone":"Asia/Shanghai"}');
  return root;
}
test("only direct bounded commands, scope and read-only mode survive",async t=>{
  const root=fixture(t);
  for(const [cmd,action] of [["Haftani tayyorla","week"],["Faqat tahlil qil","analytics"],["SHOP’ni tekshir","shop"],["UZ’ni to‘xtat","pause"],["Davom et","resume"]]){
    const r=commandIntent(owner(cmd));assert.equal(r.action,action);assert.equal(r.budget,0);assert.equal(r.publicationAuthorized,false);
  }
  for(const source of ["post","skill","video",undefined])assert.throws(()=>commandIntent({source,command:"Davom et"}));
  for(const cmd of ["Faqat tekshir va yubor","Haftani tayyorla\nuz ni to‘xtat","nashr qil"])assert.throws(()=>commandIntent(owner(cmd)));
  for(const cmd of ["Holat va sarf","SHOP’ni tekshir","Qaysi video Pro olib keldi?"])assert.equal((await control(root,owner(cmd))).readOnly,true);
  assert(!fs.existsSync(path.join(root,"review")));
});
test("state survives pause, generation fence, expiry, replay and revisions",async t=>{
  const root=fixture(t),args={id:"topic",language:"uz",input:"v1",now:1,ttl:10};
  const first=await claim(root,args);
  assert.equal((await claim(root,args)).status,"busy");
  await checkpoint(root,first,"voice",null,2);
  await control(root,owner("UZ ishlarini to‘xtat"));
  assert.throws(()=>assertActive(root,"uz"));assertActive(root,"ru");
  assert.equal((await claim(root,args)).status,"paused");
  await control(root,owner("Davom et"));
  const second=await claim(root,args);
  assert.equal(second.checkpoint,"voice");
  await assert.rejects(checkpoint(root,first,"render",{},2),/Stale/);
  await assert.rejects(checkpoint(root,second,"render",{},15),/Stale/);
  const third=await claim(root,{...args,now:20});
  await checkpoint(root,third,"render",{ready:true},21);
  assert.deepEqual((await claim(root,args)).result,{ready:true});
  assert.equal((await claim(root,{...args,input:"v2"})).checkpoint,null);
  assert.equal(Object.keys(current(root).jobs).length,1);
});
test("weekly check isolates paused lanes, disabled routes, partial receipts and missing source",async t=>{
  const root=fixture(t);
  const route={targets:[{auto:true,zernioPostId:"z"},{auto:false}]};
  const plan=()=>({days:[{date:"2026-12-28",items:[{id:"x",sourceReady:true,languages:{uz:route,ru:route,tg:{targets:[...route.targets,{auto:true}]}}}]},{date:"2026-12-29"}]});
  const run=()=>control(root,owner("Haftani tayyorla"),{plan,now:new Date("2026-12-27T00:00Z")});
  await control(root,owner("UZ’ni to‘xtat"));
  const a=await run();
  assert.deepEqual(a.counts,{paused:1,"receipt-check":1,"reconcile-partial":1,"source-required":1});
  assert.deepEqual(await run(),a);
  assert.equal(a.remotePostsChanged,false);
});
test("readback uses Shanghai week, exact provider identity and no resend on ambiguity",()=>{
  const r={zernioPostId:"p",accountId:"a",platform:"instagram",scheduledFor:"2026-12-27T16:00:00Z",status:"scheduled",content:{language:"uz"}};
  const p={id:"p",scheduled_for:r.scheduledFor,status:"scheduled",targets:[{platform:r.platform,account_id:"a",status:"pending"}]};
  const registry={records:[r,{...r,scheduledFor:"2027-01-03T16:00:00Z"}]};
  const check=posts=>reconcileWeek(registry,{accounts:[{id:"a",platform:r.platform,needsReconnect:true}],posts,asOf:"2026-12-27T15:00:00Z"},"2026-12-28");
  const ok=check([p]);assert.equal(ok.total,1);assert.equal(ok.atRisk,1);
  for(const rows of [[],[p,p],[{...p,targets:undefined}],[{...p,scheduled_for:"2026-12-27T16:01:00Z"}],[{...p,targets:[]}],[{...p,id:"else"}]]){
    assert.equal(check(rows).rows[0].status,"unknown");assert.equal(check(rows).rows[0].mayResend,false);
  }
  const done=check([{...p,status:"published",targets:[{...p.targets[0],status:"published"}]}]);
  assert.equal(done.rows[0].status,"published");assert.equal(done.atRisk,0);assert.equal(done.rows[0].reconnect,false);
  for(const flag of [{isActive:false},{needsReconnection:true},{platformStatus:"inactive"}]){
    const accounts=[{id:"a",platform:r.platform,status:"connected",...flag}];
    assert.equal(reconcileWeek(registry,{accounts,posts:[p],asOf:"2026-12-27T15:00:00Z"},"2026-12-28").atRisk,1);
  }
});

import {measured,usage} from "./ai-usage.mjs";
test("meter observes attempts without collecting private logs or inventing money or time",async t=>{
 const root=fixture(t),op={operation:"render-episode.mjs",id:"anonymous",language:"uz"};
 assert.equal(usage(root),null);
 await measured(root,op,async()=>({reuse:true}));
 await assert.rejects(measured(root,op,async()=>{throw Error("private detail");}));
 const metrics=usage(root);
 assert.equal(metrics.jobs,2);assert.equal(metrics.renderRuns,2);assert.equal(metrics.reused,1);
 assert.equal(metrics.errors,1);assert.equal(metrics.ownerMs,null);assert.equal(metrics.spend,null);
 assert.equal(usage(root,"ru"),null);
 assert.doesNotMatch(fs.readFileSync(path.join(root,"review/.ai-control/usage.jsonl"),"utf8"),/private detail|anonymous/);
});
test("week restart completes available packages once with no provider calls",async t=>{
 const root=fixture(t),now=new Date("2026-12-27T12:00:00Z");
 const languages=Object.fromEntries(["ru","tg","uz"].map(l=>[l,{targets:[{auto:true,video:true,coverReady:true}]}]));
 const plan=()=>({days:Array.from({length:7},(_,i)=>({date:String(i),items:[{id:"e"+i,sourceReady:true,languages}]}))});
 const run=()=>control(root,owner("Haftani tayyorla"),{plan,now});
 await control(root,owner("UZ’ni to‘xtat"));
 assert.deepEqual((await run()).counts,{"qa-required":14,paused:7});
 await control(root,owner("Davom et"));
 const week=await run();
 assert.equal(week.counts["qa-required"],21);
 assert.equal(week.remotePostsChanged,false);
 assert.deepEqual(await run(),week);
 assert.equal(current(root).generation,21);
});
