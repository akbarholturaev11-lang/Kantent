import test from "node:test";
import assert from "node:assert/strict";
import {readV2PostMetrics} from "./zernio-v2-analytics.mjs";
const args={accountId:"a".repeat(24),platform:"instagram",fromDate:"2026-11-11",toDate:"2026-12-10"};
const meta={entity:"posts",granularity:"total",fromDate:args.fromDate,toDate:args.toDate,stale:false,missingIds:[]};
const row=id=>({postId:id,accountId:args.accountId,platform:args.platform,syncStatus:"synced",metrics:{views:null}});
test("V2 metrics cursor follows short pages and keeps unknown metrics null",async()=>{const calls=[];const rows=await readV2PostMetrics(async route=>{calls.push(route);return {data:[row("p"+calls.length)],meta,pagination:calls.length===1?{hasMore:true,nextCursor:"opaque /"}:{hasMore:false,nextCursor:null}}},args);assert.equal(rows.length,2);assert.equal(rows[0].metrics.views,null);assert.equal(new URLSearchParams(calls[1].split("?")[1]).get("cursor"),"opaque /");assert.ok(!calls[0].includes("platform="));});
test("V2 analytics fails closed on stale, foreign and incomplete data",async()=>{for(const p of [{data:[row("p")],meta:{...meta,stale:true},pagination:{hasMore:false,nextCursor:null}},{data:[{...row("p"),accountId:"other"}],meta,pagination:{hasMore:false,nextCursor:null}},{data:[row("p")],meta,pagination:{hasMore:true,nextCursor:"again"}}])await assert.rejects(readV2PostMetrics(async()=>p,{...args,maxPages:1}));});
