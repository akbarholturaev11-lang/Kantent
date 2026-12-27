import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {checkpointReadback} from "./ai-background.mjs";

test("defer outages, exhausted quota and stale observations without duplicate notifications",async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"quiet-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const now=new Date("2026-12-27T01:00:00.000Z");
  const row={accountId:"sensitive",platform:"instagram",content:{language:"uz"},scheduledFor:"2026-12-28T00:00:00Z",zernioPostId:"p"};
  const account={platform:row.platform,id:row.accountId,status:"disconnected"};
  const post={id:"p",scheduled_for:row.scheduledFor,status:"scheduled",
    targets:[{platform:row.platform,account_id:row.accountId,status:"pending"}]};
  const snapshot={asOf:"2026-12-27T00:59:00Z",accounts:[account],posts:[post]};
  const run=opts=>checkpointReadback(root,{registry:{records:[row]},snapshot,source:"local-feedback",start:"2026-12-28",now,...opts});
  await assert.rejects(run({source:"comment"}));
  for(const opts of [{available:false},{snapshot:null},{now:new Date("2026-12-28")}])assert.equal((await run(opts)).notify,false);
  assert.deepEqual(fs.readdirSync(root),[]);
  const first=await run();
  assert.equal(first.risk,1);assert.equal(first.notify,true);assert.equal(first.externalWrites,0);
  assert.equal((await run()).notify,false);
  const next={...snapshot,asOf:"2026-12-27T00:59:30Z"};
  assert.equal((await run({snapshot:next})).status,"unchanged");
  assert.equal((await run({snapshot:{...snapshot,accounts:[{...account,status:"connected"}]}})).status,"stale");
  assert.equal((await run({snapshot:{...next,accounts:[{...account,status:"connected"}]}})).status,"conflict");
  const recovered={...snapshot,asOf:now.toISOString(),accounts:[{...account,status:"connected"}]};
  assert.equal((await run({snapshot:recovered})).risk,0);
  assert.equal((await run()).status,"stale");
  assert.equal((await run({snapshot:recovered})).notify,false);
  assert.doesNotMatch(fs.readFileSync(path.join(root,"review/.ai-control/feedback/latest.json"),"utf8"),/sensitive|instagram/);
});
