import test from "node:test";
import assert from "node:assert/strict";
import {collectPages,readCommentedPosts,readPostComments,publicReplyStatus,readConversations,readMessages,latestInbound} from "./social-inbox-reader.mjs";
const route={platform:"instagram",verifiedAccountId:"account"};
const ok=data=>({status:"ok",data});
const response=data=>({ok:true,json:async()=>data});
const meta={accountsQueried:1,accountsFailed:0,accountsSkipped:[]};
test("empty intermediate page follows exact opaque cursor and dedupes",async()=>{
  const seen=[];
  const r=await collectPages(async c=>{seen.push(c);return c?ok({data:[{id:"a"},{id:"a"}],pagination:{hasMore:false}}):ok({data:[],pagination:{hasMore:true,nextCursor:"a/+?"}})});
  assert.deepEqual(seen,[undefined,"a/+?"]);assert.deepEqual(r.items,[{id:"a"}]);
});
test("repeated or missing cursor and budget exhaustion are not complete",async()=>{
  for(const c of [undefined,"same"]){
    const r=await collectPages(async()=>ok({data:[],pagination:{hasMore:true,nextCursor:c}}));assert.equal(r.status,"missing-or-repeated-cursor");
  }
  assert.equal((await collectPages(async()=>ok({data:[],pagination:{hasMore:true,nextCursor:"next"}}),{maxPages:1})).status,"page-budget-exhausted");
});
test("page error discards partial candidates",async()=>{
  const r=await collectPages(async c=>c?{status:"http-429"}:ok({data:[{id:"a"}],pagination:{hasMore:true,nextCursor:"next"}}));assert.deepEqual(r,{status:"http-429",items:[]});
});
test("changed duplicate fails closed",async()=>{
  const r=await collectPages(async c=>ok({data:[{id:"a",value:c?2:1}],pagination:c?{hasMore:false}:{hasMore:true,nextCursor:"next"}}));assert.equal(r.status,"changed-during-pagination");
});
test("comment list rejects cross-account records and incomplete account coverage",async()=>{
  for(const data of [{data:[{id:"x",accountId:"wrong",platform:"instagram"}],meta},{data:[],meta:{...meta,accountsQueried:0}}]){
    const r=await readCommentedPosts(route,"secret",{fetcher:async()=>response({...data,pagination:{hasMore:false}})});assert.equal(r.status,"unverified-page");
  }
});
test("comment thread uses pagination.cursor not nextCursor",async()=>{
  const seen=[];
  const r=await readPostComments(route,"post","key",{fetcher:async url=>{seen.push(url.searchParams.get("cursor"));return response({status:"success",comments:[],meta:{accountId:"account",platform:"instagram",postId:"post"},pagination:seen.length===1?{hasMore:true,cursor:"opaque /"}:{hasMore:false}})}});
  assert.equal(r.status,"complete");assert.deepEqual(seen,[null,"opaque /"]);
});
test("owner reply even on additional page suppresses candidate",async()=>{
  const c={id:"comment",from:{id:"user"},canReply:true,replyCount:1,replies:[],repliesHasMore:true};
  let n=0;
  const status=await publicReplyStatus(route,"post",c,"key",{fetcher:async url=>{assert.equal(url.searchParams.get("commentId"),"comment");n++;return response({status:"success",comments:n===1?[]:[{id:"reply",from:{id:"owner",isOwner:true}}],meta:{accountId:"account",platform:"instagram",postId:"post"},pagination:n===1?{hasMore:true,cursor:"next"}:{hasMore:false}})}});
  assert.equal(status,"answered");
});
test("unknown reply coverage never becomes a candidate",async()=>{
  const c={id:"c",from:{id:"u"},canReply:true,replyCount:4,replies:[]};
  assert.equal(await publicReplyStatus({...route,platform:"youtube"},"p",c,"k"),"unknown");
  assert.equal(await publicReplyStatus(route,"p",c,"k",{fetcher:async()=>({ok:false,status:403})}),"unknown");
});
test("only a complete known empty reply set qualifies",async()=>{
  const c={id:"c",from:{id:"u"},canReply:true,replyCount:0};
  assert.equal(await publicReplyStatus(route,"p",c,"k"),"candidate");
  assert.equal(await publicReplyStatus(route,"p",{...c,isHidden:true},"k"),"skip");
});
test("incremental sync cursor only on complete conversation list",async()=>{
  const r=await readConversations(route,"k",{updatedSince:"2026-12-10T00:00:00Z",fetcher:async url=>{assert.equal(url.searchParams.get("updatedSince"),"2026-12-10T00:00:00Z");return response({data:[],meta,pagination:{hasMore:false},sync:{nextUpdatedSince:"next"}})}});
  assert.equal(r.nextUpdatedSince,"next");
});
test("TikTok history not read until support and read-state side effect verified",async()=>{
  const f=async()=>{throw Error("unexpected call")};
  assert.equal((await readConversations({...route,platform:"tiktok"},"k",{fetcher:f})).status,"dm-not-verified");
  assert.equal((await readMessages({...route,platform:"tiktok"},"c","k",{fetcher:f})).status,"dm-not-verified");
});
test("message history scoped and opaque conversation encoded",async()=>{
  const r=await readMessages(route,"c/a","k",{fetcher:async url=>{assert.ok(url.pathname.includes("c%2Fa"));return response({status:"success",messages:[{id:"m",accountId:"wrong",platform:"instagram",conversationId:"c/a",direction:"incoming",createdAt:"2026-12-10"}],pagination:{hasMore:false}})}});
  assert.equal(r.status,"unverified-page");
});
test("latest inbound selection ignores page order and blocks uncertain or answered history",()=>{
  const m={direction:"incoming",createdAt:"2026-12-10T10:00:00Z",message:"HSK"};
  const sent={direction:"outgoing",createdAt:"2026-12-10T10:01:00Z",deliveryStatus:"sent"};
  assert.equal(latestInbound([m,sent]).status,"answered");
  assert.equal(latestInbound([m,{...sent,deliveryStatus:"failed"}]).status,"unknown");
  assert.equal(latestInbound([m,{...sent,createdAt:m.createdAt}]).status,"unknown");
  assert.equal(latestInbound([{...m,contentNotRetained:true}]).status,"human-review");
  assert.equal(latestInbound([m]).status,"candidate");
});
