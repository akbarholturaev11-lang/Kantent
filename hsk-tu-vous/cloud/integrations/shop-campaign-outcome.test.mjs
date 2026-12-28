import test from 'node:test';
import assert from 'node:assert/strict';
import {readShopCampaignOutcome as read} from './shop-campaign-outcome.mjs';
const now=Date.parse('2026-12-28T10:00:00.000Z'),token='T'.repeat(43),experimentId='exp_example1';
const a={version:1,product:'shop',revision:1,level:'campaign',campaign:'example',source:null,
 from:'2026-12-26T00:00:00.000Z',until:'2026-12-27T00:00:00.000Z',asOf:'2026-12-28T01:00:00.000Z',complete:true,
 counts:{requests:2,convertedRequests:null,sales:0,refunds:0,revenueMinor:0,returnedMinor:0,costMinor:null}};
const invoke=async(x,overrides={})=>read({now,token,experimentId,fetcher:async()=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}}),...overrides});
test('authenticated fixed URL; return unchanged aggregate; absent conversion stays null',async()=>{
 let n=0;const r=await invoke(a,{fetcher:async(u,opts)=>{n++;assert.equal(u,'https://shop.hskai.app/internal/kantent/campaign-outcomes/exp_example1');assert.equal(opts.headers.Authorization,'Bearer '+token);assert.equal(opts.redirect,'manual');return Response.json(a)}});
 assert.equal(n,1);assert.deepEqual(r.aggregate,a);assert.equal(r.freshness,'current');
});
test('incomplete or stale history cannot masquerade as fresh evidence',async()=>{const r=await invoke({...a,asOf:a.until,complete:false});assert.equal(r.freshness,'historical');assert.equal(r.aggregate.complete,false)});
test('invalid experiment or missing credential makes no network call',async()=>{for(const p of [{experimentId:'exp_a/../anything'},{token:'bad'}]){let n=0;await assert.rejects(invoke(a,{...p,fetcher:()=>{n++;throw Error()}}),/unavailable/);assert.equal(n,0)}});
test('redirect, no source evidence, raw or future record, oversized chunk fail closed',async()=>{for(const o of [
 {fetcher:async()=>new Response(null,{status:302,headers:{location:'https://invalid'}})},
 {fetcher:async()=>new Response(null,{status:404})},{fetcher:async()=>Response.json({...a,privateData:'not permitted'})},
 {fetcher:async()=>Response.json({...a,asOf:'2030-01-01T00:00:00.000Z'})},{fetcher:async()=>Response.json({...a,product:'hsk-ai'})},
 {fetcher:async()=>new Response(' '.repeat(4097),{headers:{'Content-Type':'application/json'}})}])await assert.rejects(invoke(a,o),/^Error: shop_campaign_outcome_unavailable$/)});
