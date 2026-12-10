// Pure state transitions only. No network, persistence, logs or external writes.
// Production requires an approved durable private transactional adapter and provider readback.
import {createHmac,randomUUID} from "node:crypto";

export const POLICY=Object.freeze({monthlyMessages:10000,warningMessages:8000,usageMaxAgeMs:5*60*1000});
const hashPattern=/^[a-f0-9]{64}$/;
const validDate=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
const monthOf=now=>new Date(now).toISOString().slice(0,7);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const actions=new Set(["comment-private","comment-public","conversation-reply","conversation-reminder"]);
const messageAction=x=>x!=="comment-public";
const states=new Set(["reserved","uncertain","verified-sent","definitive-not-sent"]);
const own=(obj,key)=>Object.hasOwn(obj,key);

export function identity({accountId,subjectId,eventId,action},secret){
  if(typeof secret!=="string"||Buffer.byteLength(secret)<32||!actions.has(action)||
     ![accountId,subjectId,eventId].every(x=>typeof x==="string"&&x.length>0&&x.length<=512))
    throw Error("invalid dedupe identity");
  // Comment actions use the same immutable comment event and subject (post ID).
  // Conversation replies use conversation ID plus latest inbound message ID.
  return createHmac("sha256",secret).update(JSON.stringify([accountId,subjectId,eventId,action])).digest("hex");
}
export function blankState(){
  return {version:1,paused:true,events:{},months:{}};
}
const onlyKeys=(obj,keys)=>obj&&Object.keys(obj).every(k=>keys.includes(k));
export function isSafeState(s){
  return onlyKeys(s,["version","paused","events","months"])&&s?.version===1&&typeof s.paused==="boolean"&&s.events&&typeof s.events==="object"&&!Array.isArray(s.events)&&
    s.months&&typeof s.months==="object"&&!Array.isArray(s.months)&&
    Object.entries(s.events).every(([id,e])=>hashPattern.test(id)&&onlyKeys(e,["action","status","attempt","reservedAt","month","receiptDigest"])&&states.has(e?.status)&&actions.has(e.action)&&
      (e.status==="verified-sent"?hashPattern.test(e.receiptDigest??""):!Object.hasOwn(e,"receiptDigest"))&&
      typeof e.attempt==="string"&&/^[0-9a-f-]{36}$/.test(e.attempt)&&validDate(e.reservedAt)&&/^\d{4}-\d{2}$/.test(e.month))&&
    Object.entries(s.months).every(([month,v])=>/^\d{4}-\d{2}$/.test(month)&&onlyKeys(v,["messageReservations"])&&count(v?.messageReservations));
}
function blocked(reason){return {status:"blocked",reason};}

// Usage receipt is an authenticated account-complete aggregate for the billing month.
// UTC month is a proposed gate; do not set verified until the provider's billing period is confirmed.
// Count provider sends + all local reservations conservatively (may double count).
// Never release a reservation on error/timeout; a crash can happen after provider acceptance.
function budget(s,usage,now){
  const month=monthOf(now);
  if(usage?.verified!==true||usage?.complete!==true||usage.month!==month||
     !count(usage.sent)||!validDate(usage.checkedAt)) return blocked("usage-unverified");
  const age=now-Date.parse(usage.checkedAt);
  if(age<0||age>POLICY.usageMaxAgeMs) return blocked("usage-stale");
  const local=s.months[month]?.messageReservations??0;
  const used=usage.sent+local;
  if(!Number.isSafeInteger(used)||used>=POLICY.monthlyMessages) return blocked("monthly-cap");
  return {status:"ok",month,used,warning:used+1>=POLICY.warningMessages};
}

// Must run in a serializable transaction on ONE private state across every account.
// verified gates are supplied by future trusted runtime, not by incoming content.
export function reserve(s,{id,action,now,usage,gates,privateId,receiptType}={}){
  if(!isSafeState(s)||!Number.isFinite(now)||!hashPattern.test(id??"")||!actions.has(action))return blocked("invalid-state-or-request");
  if(s.paused||gates?.enabled!==true||gates?.accountVerified!==true||gates?.nativeOverlapCleared!==true||
     gates?.freshCandidate!==true||gates?.writePermissionVerified!==true||gates?.afterCutover!==true||
     gates?.otherSendersCoordinated!==true) return blocked("write-gate");
  if(own(s.events,id))return blocked("already-reserved-or-final");
  if(action==="conversation-reminder"&&gates?.reminderEligibilityVerified!==true)return blocked("reminder-gate");
  if(action==="comment-public"){
    if(gates?.publicBudgetVerified!==true)return blocked("public-budget-unverified");
    if(receiptType==="private-ack"||receiptType==="private-fallback"){
      if(!hashPattern.test(privateId??"")||privateId===id)return blocked("missing-private-state");
      const p=s.events[privateId];
      if(p?.action!=="comment-private"||p.status!==(receiptType==="private-ack"?"verified-sent":"definitive-not-sent"))
        return blocked("private-outcome-unverified");
      // Caller must derive privateId from the same canonical account/post/comment identity.
      if(gates?.sameCommentBindingVerified!==true)return blocked("private-binding-unverified");
    }else if(receiptType!=="ordinary-public")return blocked("invalid-public-type");
  }
  const b=messageAction(action)?budget(s,usage,now):{status:"ok",month:monthOf(now),warning:false};
  if(b.status!=="ok")return b;
  const next=structuredClone(s),attempt=randomUUID();
  next.events[id]={action,status:"reserved",attempt,reservedAt:new Date(now).toISOString(),month:b.month};
  if(messageAction(action)){
    next.months[b.month]??={messageReservations:0};
    next.months[b.month].messageReservations++;
  }
  return {status:"reserved",state:next,attempt,warning:b.warning};
}

// verified=true is a contract for authenticated provider evidence, including exact event binding.
// Only a keyed digest of provider receipt is stored. Raw message/recipient IDs never persist.
export function settle(s,{id,attempt,status,verified=false,receiptDigest}={}){
  if(!isSafeState(s)||!hashPattern.test(id??"")||!own(s.events,id))return blocked("unknown-reservation");
  const e=s.events[id];
  if(e.attempt!==attempt||!["reserved","uncertain"].includes(e.status))return blocked("invalid-transition");
  if(status==="verified-sent"){
    if(verified!==true||!hashPattern.test(receiptDigest??""))return blocked("unverified-receipt");
  }else if(status==="definitive-not-sent"){
    if(verified!==true)return blocked("unverified-non-send");
  }else if(status!=="uncertain")return blocked("invalid-outcome");
  const next=structuredClone(s);
  next.events[id]={...e,status,...(status==="verified-sent"?{receiptDigest}:{})};
  return {status,state:next};
}

// An adapter must implement transact(fn) with atomic, durable commit before returning.
// This deliberately supplies no filesystem, public artifact or in-memory production adapter.
export async function reserveAtomically(store,request){
  if(store?.durablePrivateVerified!==true||typeof store.transact!=="function")return blocked("private-store-unverified");
  return store.transact(s=>reserve(s,request));
}
export async function settleAtomically(store,request){
  if(store?.durablePrivateVerified!==true||typeof store.transact!=="function")return blocked("private-store-unverified");
  return store.transact(s=>settle(s,request));
}
