import test from "node:test";
import assert from "node:assert/strict";
import {dryRun,scanRoute,formatFeedback} from "./social-inbox-dry-run.mjs";
const route={language:"ru",platform:"instagram",account:"@owned",verifiedAccountId:"acct",credentialGroup:"ru-primary"};
const env={ZERNIO_RU_API_KEY:"test-private-key"};
const now=Date.parse("2026-12-10T12:00:00Z"),createdAt="2026-12-10T11:00:00Z";
const meta={accountsQueried:1,accountsFailed:0,failedAccounts:[],accountsSkipped:[]},pagination={hasMore:false};
const account={id:"acct",platform:"instagram",username:"owned",status:"connected",platformStatus:"active"};
const post={id:"secret-post",accountId:"acct",platform:"instagram"};
const conversation={id:"secret-conversation",accountId:"acct",platform:"instagram"};
const comment={id:"acct:secret-post:secret-comment",platformCommentId:"secret-comment",platform:"instagram",from:{id:"secret-person",isOwner:false},isHidden:false,message:"HSK",canReply:true,replyCount:0,createdTime:createdAt};
const message={id:"secret-message",accountId:"acct",platform:"instagram",conversationId:conversation.id,direction:"incoming",createdAt,message:"Сколько стоит приложение?"};
const response=data=>({ok:true,status:200,json:async()=>data});
function mock(calls,change={}){
  return async(url,opts)=>{
    assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");calls.push(url.pathname);
    const path=url.pathname.replace("/v2/","");
    if(path==="accounts/acct")return response(account);
    if(path==="comments/posts")return response({data:[post],meta,pagination});
    if(path==="conversations")return response({data:[conversation],meta,pagination});
    if(path==="comments")return response({data:[{...comment,...change}],meta:{platform:"instagram",postId:post.id},pagination});
    if(path.endsWith("/messages"))return response({sortApplied:"sent-desc",data:[message],pagination});
    throw Error("unexpected request");
  };
}
test("read-only integration classifies fresh comments and DMs, no private payload leaves report",async()=>{
  const calls=[];const r=await dryRun({accountRoutes:[route],env,now,fetcher:mock(calls)});
  assert.equal(r.sent,0);assert.equal(r.coverage,"sample-not-backlog");assert.equal(r.accounts[0].comments.intents.download,1);assert.equal(r.accounts[0].dm.intents.pricing,1);
  for(const s of ["secret-post","secret-person","secret-message","secret-conversation","test-private-key","Сколько стоит приложение"])assert.ok(!JSON.stringify(r).includes(s));
  const f=formatFeedback(r);assert.equal(f.commentIntents,1);assert.equal(f.dmIntents,1);assert.equal(f.sent,0);assert.equal(f.requests,calls.length);assert.ok(!JSON.stringify(f).includes("@owned"));
});
test("owner reply excluded from candidates",async()=>{
  const r=await scanRoute(route,{env,now,fetcher:mock([],{replyCount:1,replies:[{from:{isOwner:true}}]})});assert.equal(r.comments.answered,1);assert.equal(r.comments.intents.download,0);
});
test("old or missing date cannot qualify",async()=>{for(const createdAt of ["2026-11-01T00:00:00Z",undefined]){const r=await scanRoute(route,{env,now,fetcher:mock([],{createdTime:createdAt})});assert.equal(r.comments.skipped,1);assert.equal(r.comments.intents.download,0);}});
test("missing credential never calls provider",async()=>{const r=await scanRoute(route,{env:{},now,fetcher:async()=>{throw Error("unexpected")}});assert.equal(r.status,"missing-key");assert.equal(r.requests,0);});
test("429 prevents subsequent calls and same-group scan",async()=>{let n=0;const r=await dryRun({accountRoutes:[route,{...route,account:"@other"}],env,now,fetcher:async()=>{n++;return {ok:false,status:429}}});assert.equal(n,1);assert.ok(r.accounts.every(a=>a.status==="rate-limited"));});
test("TikTok does not read message history even when listing succeeds",async()=>{const calls=[];const r=await scanRoute({...route,platform:"tiktok"},{env,now,fetcher:async(url,opts)=>{calls.push(url.pathname);assert.equal(opts.method,"GET");return response(url.pathname.includes("/accounts/")?{...account,platform:"tiktok"}:{data:[],meta,pagination});}});assert.equal(r.dm.coverage,"not-supported-or-unverified");assert.ok(!calls.some(x=>x.endsWith("/messages")));});
test("incomplete list is not zero backlog or complete coverage",async()=>{const r=await scanRoute(route,{env,now,fetcher:async(url,opts)=>url.pathname.endsWith("/comments/posts")?response({data:[],meta,pagination:{hasMore:true,nextCursor:"repeat"}}):mock([])(url,opts)});assert.equal(r.comments.coverage,"incomplete");assert.equal(formatFeedback({mode:"test",coverage:"sample-not-backlog",accounts:[r]}).unverified,1);});
test("request budget is bounded and errors never echo provider payload",async()=>{let n=0;const r=await scanRoute(route,{env,now,fetcher:async()=>{n++;throw Error("secret-provider-payload")}});assert.ok(n<=18);assert.ok(!JSON.stringify(r).includes("secret-provider-payload"));});
