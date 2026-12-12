import test from "node:test";
import assert from "node:assert/strict";
import {identity,blankState,reserve,settle,reserveAtomically,settleAtomically} from "./social-inbox-state.mjs";
const now=Date.parse("2026-12-10T11:00:00Z");
const secret="test-only-secret-not-production-12345";
const event={accountId:"a",subjectId:"post",eventId:"comment"};
const id=action=>identity({...event,action},secret);
const usage={verified:true,complete:true,month:"2026-12",sent:0,checkedAt:new Date(now).toISOString()};
const gates={enabled:true,accountVerified:true,nativeOverlapCleared:true,freshCandidate:true,writePermissionVerified:true,afterCutover:true,otherSendersCoordinated:true,publicBudgetVerified:true,sameCommentBindingVerified:true};
const state=()=>({...blankState(),paused:false});
const req={id:id("comment-private"),action:"comment-private",now,usage,gates};
const pub={...req,id:id("comment-public"),action:"comment-public",privateId:req.id,receiptType:"private-ack"};
const receiptDigest="a".repeat(64);
test("identity isolates account, event, action and secret; raw IDs not stored",()=>{
  assert.equal(id("comment-private"),req.id);assert.notEqual(id("comment-public"),req.id);
  assert.notEqual(identity({...event,accountId:"b",action:"comment-private"},secret),req.id);
  assert.throws(()=>identity({...event,action:"comment-private"},"short"));
  assert.match(req.id,/^[a-f0-9]{64}$/);
});
test("paused by default and missing independent permission gates block",()=>{
  assert.equal(reserve(blankState(),req).reason,"write-gate");
  for(const gate of ["nativeOverlapCleared","freshCandidate","writePermissionVerified","afterCutover","otherSendersCoordinated"])
    assert.equal(reserve(state(),{...req,gates:{...gates,[gate]:false}}).reason,"write-gate");
});
test("unverified durable adapter blocks both operations",async()=>{
  assert.equal((await reserveAtomically({},req)).reason,"private-store-unverified");
  assert.equal((await settleAtomically({},{})).reason,"private-store-unverified");
});
test("reserve once before sending; immutable transition",()=>{
  const s=state(),r=reserve(s,req);assert.equal(r.status,"reserved");
  assert.equal(Object.keys(s.events).length,0);
  assert.equal(r.state.months["2026-12"].messageReservations,1);
  assert.equal(reserve(r.state,req).reason,"already-reserved-or-final");
});
test("crash and ambiguous outcome cannot retry or acknowledge",()=>{
  const r=reserve(state(),req);
  assert.equal(reserve(r.state,pub).reason,"private-outcome-unverified");
  const u=settle(r.state,{id:req.id,attempt:r.attempt,status:"uncertain"});
  assert.equal(u.status,"uncertain");
  assert.equal(reserve(u.state,req).reason,"already-reserved-or-final");
  assert.equal(reserve(u.state,pub).reason,"private-outcome-unverified");
});
test("verified private receipt unlocks public acknowledgement once",()=>{
  const r=reserve(state(),req);
  assert.equal(settle(r.state,{id:req.id,attempt:r.attempt,status:"verified-sent"}).reason,"unverified-receipt");
  const v=settle(r.state,{id:req.id,attempt:r.attempt,status:"verified-sent",verified:true,receiptDigest});
  assert.equal(v.status,"verified-sent");
  const p=reserve(v.state,pub);assert.equal(p.status,"reserved");
  assert.equal(p.state.months["2026-12"].messageReservations,1);
  assert.equal(reserve(p.state,pub).reason,"already-reserved-or-final");
  assert.equal(reserve(v.state,{...pub,gates:{...gates,sameCommentBindingVerified:false}}).reason,"private-binding-unverified");
});
test("definitive failure allows truthful fallback, never acknowledgement",()=>{
  const r=reserve(state(),req);
  assert.equal(settle(r.state,{id:req.id,attempt:r.attempt,status:"definitive-not-sent"}).reason,"unverified-non-send");
  const f=settle(r.state,{id:req.id,attempt:r.attempt,status:"definitive-not-sent",verified:true});
  assert.equal(reserve(f.state,pub).reason,"private-outcome-unverified");
  assert.equal(reserve(f.state,{...pub,receiptType:"private-fallback"}).status,"reserved");
  assert.equal(f.state.months["2026-12"].messageReservations,1);
});
test("wrong attempt and final receipt cannot be overwritten",()=>{
  const r=reserve(state(),req);
  assert.equal(settle(r.state,{id:req.id,attempt:"wrong",status:"uncertain"}).reason,"invalid-transition");
  const v=settle(r.state,{id:req.id,attempt:r.attempt,status:"verified-sent",verified:true,receiptDigest});
  assert.equal(settle(v.state,{id:req.id,attempt:r.attempt,status:"uncertain"}).reason,"invalid-transition");
});
test("unknown, stale, incomplete, future or wrong-month usage fails closed",()=>{
  for(const patch of [{verified:false},{complete:false},{sent:-1},{month:"2026-11"}])assert.equal(reserve(state(),{...req,usage:{...usage,...patch}}).reason,"usage-unverified");
  for(const checkedAt of ["2026-12-10T10:00:00Z","2026-12-10T12:00:00Z"])assert.equal(reserve(state(),{...req,usage:{...usage,checkedAt}}).reason,"usage-stale");
});
test("warning at 8000, cap at 10000, conservative local reservations included",()=>{
  assert.equal(reserve(state(),{...req,usage:{...usage,sent:7999}}).warning,true);
  assert.equal(reserve(state(),{...req,usage:{...usage,sent:10000}}).reason,"monthly-cap");
  const r=reserve(state(),{...req,usage:{...usage,sent:9999}});
  const next={...req,id:identity({...event,eventId:"other",action:req.action},secret),usage:{...usage,sent:9999}};
  assert.equal(reserve(r.state,next).reason,"monthly-cap");
});
test("public reply requires separately verified public budget",()=>{
  assert.equal(reserve(state(),{...pub,receiptType:"ordinary-public",gates:{...gates,publicBudgetVerified:false}}).reason,"public-budget-unverified");
});
test("cross-month replay remains blocked and new month counter is isolated",()=>{
  const r=reserve(state(),req),jan=Date.parse("2027-01-01T00:00:00Z");
  const q={...req,now:jan,usage:{...usage,month:"2027-01",checkedAt:new Date(jan).toISOString()}};
  assert.equal(reserve(r.state,q).reason,"already-reserved-or-final");
  const n=reserve(r.state,{...q,id:identity({...event,eventId:"new",action:req.action},secret)});
  assert.equal(n.state.months["2027-01"].messageReservations,1);
  assert.equal(n.state.months["2026-12"].messageReservations,1);
});
test("serialized test-only adapter demonstrates concurrent reservation contract",async()=>{
  let s=state(),tail=Promise.resolve();
  const store={durablePrivateVerified:true,transact(fn){const op=tail.then(()=>{const r=fn(s);if(r.state)s=r.state;return r;});tail=op.catch(()=>{});return op;}};
  const out=await Promise.all([reserveAtomically(store,req),reserveAtomically(store,req)]);
  assert.equal(out.filter(x=>x.status==="reserved").length,1);
  assert.equal(out.filter(x=>x.reason==="already-reserved-or-final").length,1);
  assert.equal(s.months["2026-12"].messageReservations,1);
});
