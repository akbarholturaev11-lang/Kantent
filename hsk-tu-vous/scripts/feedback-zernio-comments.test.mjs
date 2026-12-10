import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { eligible, pages, scan, reply, targets } from "./feedback-zernio-comments.mjs";

const target = targets()[0];
const post = {id:"post1",accountId:target.accountId,platform:target.platform};
const comment = {id:"comment1",message:"Great lesson",canReply:true,replyCount:0,from:{isOwner:false}};
const page = (field, items) => ({[field]:items,pagination:{hasMore:false},meta:{accountsQueried:1,accountsFailed:0}});
const account = {_id:target.accountId,platform:target.platform,username:target.expectedUsername,status:"connected"};
const draft = {...target,postId:post.id,commentId:comment.id,commentHash:createHash("sha256").update(comment.message).digest("hex"),reply:"Спасибо!"};

test("canonical accounts remain unique and exclude Telegram", () => {
  assert.equal(new Set(targets().map(x=>x.accountId)).size,targets().length);
  assert.ok(targets().every(x=>x.platform!=="telegram"));
});
test("only clear unanswered comments; no HSK or unknown reply counts", () => {
  assert.equal(eligible(comment,target),true);
  for (const c of [{...comment,replyCount:1},{...comment,replyCount:undefined},{...comment,message:"HSK🔥"},
    {...comment,from:{isOwner:true}},{...comment,message:""},{...comment,canReply:false}]) assert.equal(eligible(c,target),false);
});
test("zero queried accounts is not zero comments", async () => {
  await assert.rejects(pages(async()=>({...page("data",[]),meta:{accountsQueried:0,accountsFailed:0}}),"inbox/comments",{},"data","nextCursor"),/not-queried/);
});
test("cursor is passed unchanged and cap is partial", async () => {
  const calls=[];
  const api=async(_,q)=>{calls.push(q.cursor);return {data:[],pagination:{hasMore:true,nextCursor:"opaque"+calls.length},meta:{accountsQueried:1,accountsFailed:0}}};
  assert.equal((await pages(api,"inbox/comments",{},"data","nextCursor",2)).complete,false);
  assert.deepEqual(calls,[undefined,"opaque1"]);
});
test("reject wrong account and cross-account post", async () => {
  await assert.rejects(scan(async()=>({accounts:[]}),target),/not-verified/);
  await assert.rejects(scan(async p=>p==="accounts"?{accounts:[account]}:page("data",[{...post,accountId:"other"}]),target),/mismatch/);
});
test("reply rechecks, writes once, and reads back", async () => {
  let writes=0;
  const api=async(path,q,body,key)=>{
    if(path==="accounts")return {accounts:[account]};
    if(path==="inbox/comments")return page("data",[post]);
    if(body){writes++;assert.equal(body.commentId,comment.id);assert.ok(key);return {success:true,data:{isReply:true,commentId:"reply1"}};}
    return page("comments",[writes?{...comment,replyCount:1,replies:[{id:"reply1",from:{isOwner:true}}]}:comment]);
  };
  assert.equal((await reply(api,target,draft,"2026-11-10")).status,"verified");
  assert.equal((await reply(api,target,draft,"2026-11-10")).status,"skipped-stale-or-already-replied");
  assert.equal(writes,1);
});
test("ambiguous send is not retried",async()=>{
  let writes=0;
  const api=async(path,q,body)=>{
    if(path==="accounts")return {accounts:[account]};
    if(path==="inbox/comments")return page("data",[post]);
    if(body){writes++;throw Error("transport-error");}
    return page("comments",[comment]);
  };
  await assert.rejects(reply(api,target,draft,"2026-11-10"),/transport-error/);
  assert.equal(writes,1);
});
