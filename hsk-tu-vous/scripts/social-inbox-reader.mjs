// Provider-scoped, bounded reads. No CLI, logging, persistence or send API.
import {getJson} from "./social-inbox-probe.mjs";
const validId = x => typeof x === "string" && x.length > 0;
const failure = status => ({status,items:[]});

export async function collectPages(read,{field="data",cursorField="nextCursor",validate=()=>true,maxPages=20}={}){
  if(!Number.isInteger(maxPages)||maxPages<1||maxPages>100) return failure("invalid-page-budget");
  const items=new Map(),seenCursors=new Set();
  let cursor;
  for(let n=0;n<maxPages;n++){
    const response=await read(cursor);
    if(response.status!=="ok") return failure(response.status);
    const d=response.data;
    if(!Array.isArray(d?.[field])||typeof d.pagination?.hasMore!=="boolean"||!validate(d))
      return failure("unverified-page");
    for(const item of d[field]){
      if(!validId(item?.id)) return failure("invalid-item");
      if(items.has(item.id) && JSON.stringify(items.get(item.id))!==JSON.stringify(item))
        return failure("changed-during-pagination");
      items.set(item.id,item);
    }
    if(!d.pagination.hasMore) return {status:"complete",items:[...items.values()],nextUpdatedSince:d.sync?.nextUpdatedSince??null};
    cursor=d.pagination[cursorField];
    if(!validId(cursor)||seenCursors.has(cursor)) return failure("missing-or-repeated-cursor");
    seenCursors.add(cursor);
  }
  return failure("page-budget-exhausted");
}
function scopedList(d,route){
  return d.meta?.accountsQueried===1&&d.meta.accountsFailed===0&&
    !d.meta.accountsSkipped?.length&&
    d.data.every(x=>x.accountId===route.verifiedAccountId&&x.platform===route.platform);
}
const request=(path,query,key,fetcher,cursor)=>getJson(path,{...query,...(cursor===undefined?{}:{cursor})},key,fetcher);

export function readCommentedPosts(route,key,{fetcher=fetch,maxPages=20,since}={}){
  const query={accountId:route.verifiedAccountId,platform:route.platform,limit:50,sortOrder:"desc",sortBy:"date",minComments:1,...(since?{since}:{})};
  return collectPages(c=>request("inbox/comments",query,key,fetcher,c),{maxPages,validate:d=>scopedList(d,route)&&d.data.every(x=>!x.isAd)});
}
export function readConversations(route,key,{fetcher=fetch,maxPages=20,updatedSince}={}){
  // TikTok availability must be proven separately; v1 documented list support is ambiguous.
  if(!["instagram","facebook"].includes(route.platform)) return Promise.resolve(failure("dm-not-verified"));
  const query={accountId:route.verifiedAccountId,platform:route.platform,limit:100,...(updatedSince?{updatedSince}:{})};
  return collectPages(c=>request("inbox/conversations",query,key,fetcher,c),{maxPages,validate:d=>scopedList(d,route)});
}
export function readPostComments(route,postId,key,{fetcher=fetch,maxPages=20,commentId}={}){
  if(!validId(postId)||postId==="undefined"||postId==="null") return Promise.resolve(failure("invalid-post"));
  if(commentId!==undefined&&(!validId(commentId)||!["instagram","facebook","tiktok"].includes(route.platform))) return Promise.resolve(failure("reply-thread-unsupported"));
  const query={accountId:route.verifiedAccountId,limit:50,view:"full",...(commentId?{commentId}:{})};
  return collectPages(c=>request("inbox/comments/"+encodeURIComponent(postId),query,key,fetcher,c),{
    field:"comments",cursorField:"cursor",maxPages,
    validate:d=>d.status==="success"&&d.meta?.accountId===route.verifiedAccountId&&d.meta?.platform===route.platform&&d.meta?.postId===postId&&!d.meta?.adComments&&(!d.comment||d.comment.id===commentId),
  });
}
export async function publicReplyStatus(route,postId,comment,key,options={}){
  if(!validId(comment?.id)||!comment.from?.id||comment.isHidden||comment.canReply!==true||comment.from.isOwner===true)
    return "skip";
  let replies=Array.isArray(comment.replies)?comment.replies:[];
  if(replies.some(r=>r.from?.isOwner===true)) return "answered";
  if(comment.repliesHasMore===true||!Number.isInteger(comment.replyCount)||comment.replyCount>replies.length){
    if(!["instagram","facebook","tiktok"].includes(route.platform)) return "unknown";
    const result=await readPostComments(route,postId,key,{...options,commentId:comment.id});
    if(result.status!=="complete") return "unknown";
    replies=result.items;
    if(replies.some(r=>r.from?.isOwner===true)) return "answered";
    // Hidden/deleted or inaccessible replies make the absence of an owner reply uncertain.
    if(!Number.isInteger(comment.replyCount)||comment.replyCount>replies.length) return "unknown";
  }
  if(replies.some(r=>!r.from?.id)) return "unknown";
  return "candidate";
}
export function readMessages(route,conversationId,key,{fetcher=fetch,maxPages=20}={}){
  if(!["instagram","facebook"].includes(route.platform)) return Promise.resolve(failure("dm-not-verified"));
  if(!validId(conversationId)) return Promise.resolve(failure("invalid-conversation"));
  return collectPages(c=>request("inbox/conversations/"+encodeURIComponent(conversationId)+"/messages",{accountId:route.verifiedAccountId,limit:100,sortOrder:"desc"},key,fetcher,c),{
    field:"messages",maxPages,
    validate:d=>d.status==="success"&&d.messages.every(m=>m.accountId===route.verifiedAccountId&&m.platform===route.platform&&m.conversationId===conversationId&&["incoming","outgoing"].includes(m.direction)&&Number.isFinite(Date.parse(m.createdAt))),
  });
}
export function latestInbound(messages){
  if(!Array.isArray(messages)||!messages.length) return {status:"unknown"};
  if(messages.some(m=>!["incoming","outgoing"].includes(m.direction)||!Number.isFinite(Date.parse(m.createdAt)))) return {status:"unknown"};
  const sorted=[...messages].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const latest=sorted[0],time=Date.parse(latest.createdAt);
  if(sorted.slice(1).some(m=>Date.parse(m.createdAt)===time&&m.direction!==latest.direction)) return {status:"unknown"};
  if(latest.direction==="outgoing") return {status:["failed","deleted"].includes(latest.deliveryStatus)||latest.isDeleted?"unknown":"answered"};
  if(latest.isDeleted||latest.contentNotRetained||latest.noRenderableContent||typeof latest.message!=="string"||!latest.message.trim()||latest.attachments?.length) return {status:"human-review"};
  return {status:"candidate",message:latest};
}
