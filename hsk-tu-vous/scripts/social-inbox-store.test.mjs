import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresStore} from "./social-inbox-store.mjs";
import {blankState,identity,reserveAtomically,settleAtomically} from "./social-inbox-state.mjs";
const now=Date.parse("2026-12-10T12:00:00Z");
const id=identity({accountId:"a",subjectId:"p",eventId:"c",action:"comment-private"},"test-only-secret-not-production-12345");
const request={id,action:"comment-private",now,usage:{verified:true,complete:true,month:"2026-12",sent:0,checkedAt:new Date(now).toISOString()},gates:{enabled:true,accountVerified:true,nativeOverlapCleared:true,freshCandidate:true,writePermissionVerified:true,afterCutover:true,otherSendersCoordinated:true}};
function fake(initial={...blankState(),paused:false}){
  let revision=0n,payload=initial;
  const query=async(sql,args)=>{
    if(sql.startsWith("SELECT"))return {rows:[{revision:String(revision),payload:structuredClone(payload)}]};
    assert.match(sql,/WHERE singleton = 1 AND revision = \$2::bigint/);
    if(String(revision)!==args[1])return {rows:[]};
    payload=JSON.parse(args[0]);revision++;return {rows:[{revision:String(revision)}]};
  };
  return {query,get:()=>structuredClone(payload)};
}
test("private deployment attestation required",()=>assert.throws(()=>createPostgresStore({query:async()=>{}})));
test("atomic concurrent reservations through separate adapter instances",async()=>{
  const db=fake();const a=createPostgresStore({query:db.query,privateDeploymentVerified:true}),b=createPostgresStore({query:db.query,privateDeploymentVerified:true});
  const r=await Promise.all([reserveAtomically(a,request),reserveAtomically(b,request)]);
  assert.equal(r.filter(x=>x.status==="reserved").length,1);
  assert.equal(r.filter(x=>x.reason==="already-reserved-or-final").length,1);
  assert.equal(db.get().months["2026-12"].messageReservations,1);
});
test("restart preserves reservation and settlement",async()=>{
  const db=fake();let a=createPostgresStore({query:db.query,privateDeploymentVerified:true});
  const r=await reserveAtomically(a,request);
  a=createPostgresStore({query:db.query,privateDeploymentVerified:true});
  assert.equal((await reserveAtomically(a,request)).reason,"already-reserved-or-final");
  const v=await settleAtomically(a,{id,attempt:r.attempt,status:"verified-sent",verified:true,receiptDigest:"a".repeat(64)});
  assert.equal(v.status,"verified-sent");assert.equal(db.get().events[id].status,"verified-sent");
});
test("missing or malformed row fails closed, never initializes",async()=>{
  for(const rows of [[],[{revision:"0",payload:{}}],[{revision:"bad",payload:blankState()}]]){
    let n=0;const a=createPostgresStore({privateDeploymentVerified:true,query:async()=>{n++;return {rows}}});
    await assert.rejects(reserveAtomically(a,request),/private state unavailable/);assert.equal(n,1);
  }
});
test("extra private fields cannot persist",async()=>{
  const db=fake(),a=createPostgresStore({query:db.query,privateDeploymentVerified:true});
  await assert.rejects(a.transact(s=>({status:"reserved",state:{...s,customerText:"private"}})),/private state unavailable/);
  assert.equal(db.get().customerText,undefined);
});
test("ambiguous DB response cannot permit a send or erase committed reservation",async()=>{
  const db=fake();const a=createPostgresStore({privateDeploymentVerified:true,query:async(sql,args)=>{const r=await db.query(sql,args);if(sql.startsWith("UPDATE"))throw Error("private DSN");return r;}});
  await assert.rejects(reserveAtomically(a,request),e=>e.message==="private state unavailable or invalid");
  const b=createPostgresStore({privateDeploymentVerified:true,query:db.query});
  assert.equal((await reserveAtomically(b,request)).reason,"already-reserved-or-final");
});
test("paused state survives database reads",async()=>{
  const db=fake(blankState());const a=createPostgresStore({query:db.query,privateDeploymentVerified:true});
  assert.equal((await reserveAtomically(a,request)).reason,"write-gate");
});
