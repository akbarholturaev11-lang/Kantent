// Read-only server-side adapter for the existing Zernio receipt. Never creates,
// edits, uploads, reschedules or publishes. Expected records/credentialResolver
// are from the authenticated owner's private controller, never from MCP args.
const roots=Object.freeze({v1:'https://zernio.com/api/v1',v2:'https://api.zernio.com/v2'});
const id=x=>typeof x==='string'&&/^[0-9a-f]{24}$/.test(x);
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const fail=()=>{throw Error('publication_readback_unverified')};
const time=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT/.test(x)&&Number.isFinite(Date.parse(x));
const normalize=s=>String(s).replace(/^@/,'').toLowerCase();
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),c=>c.toString(16).padStart(2,'0')).join('');
const stamp=(x,y)=>time(x)&&time(y)&&Date.parse(x)===Date.parse(y);
const statuses=new Set(['scheduled','published','processing','pending','failed']);
async function read(fetcher,url,secret,signal){
 try{
  const r=await fetcher(url,{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+secret},redirect:'manual',signal});
  if(r.status!==200||!r.body||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')??''))fail();
  const reader=r.body.getReader(),buf=new Uint8Array(262144);let size=0;
  try{for(;;){const p=await reader.read();if(p.done)break;if(size+p.value.byteLength>buf.length){await reader.cancel();fail()}buf.set(p.value,size);size+=p.value.byteLength}}finally{reader.releaseLock()}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,size)));
 }catch{fail()}
}
export async function verifyZernioPublicationReadback({authority,loadExpected,resolveCredential,guard,fetcher=fetch,clock=Date.now}={}){
 try{
  if(!authority||!sha(authority.jobDigest)||!sha(authority.snapshotDigest)||typeof guard!=='function'||typeof loadExpected!=='function'||typeof resolveCredential!=='function')fail();
  const assertGuard=async()=>{if(await guard(authority)!==true)fail()};
  await assertGuard();
  const {version,language,target,approved,exported,issued}=await loadExpected(authority);
  if(!Object.hasOwn(roots,version)||!['ru','tg','uz'].includes(language)||!target||!id(target.accountId)||!['instagram','facebook','tiktok','youtube','threads'].includes(target.platform)||
    typeof target.accountName!=='string'||!target.accountName||!approved||!['now','scheduled'].includes(approved.mode)||!time(approved.approvedAt)||!exported||!sha(exported.videoSha256)||!sha(exported.contentHash)||
    !issued||!id(issued.postId)||issued.approvalConfirmed!==true||issued.accountId!==target.accountId||issued.platform!==target.platform||
    issued.videoSha256!==exported.videoSha256||!sha(issued.approvedCaptionSha256)||typeof target.caption!=='string'||issued.approvedCaptionSha256!==await hash(target.caption))fail();
  // Id is admitted only from an actual prior issued/provider record tied by
  // the loader to this approved snapshot, not a proposed MCP result.
  if(!['provider-create-journal','verified-prior-receipt','verified-connected-media-handoff'].includes(issued.provenance))fail();
  if(issued.provenance==='verified-connected-media-handoff'&&typeof issued.verifySourceMedia!=='function')fail();
  if(issued.contentHash!==undefined&&issued.contentHash!==exported.contentHash)fail();
  const route=await resolveCredential({language,platform:target.platform,accountId:target.accountId});
  if(!route||route.accountId!==target.accountId||normalize(route.expectedUsername)!==normalize(target.accountName)||typeof route.secret!=='string'||!route.secret.trim())fail();
  const api=roots[version],d=await read(fetcher,api+'/posts/'+issued.postId,route.secret,AbortSignal.timeout(10000));
  const post=version==='v2'?d:(d?.post??d);
  if((post?.id??post?._id)!==issued.postId||!Array.isArray(post.platforms))fail();
  const legs=post.platforms.filter(l=>l?.platform===target.platform&&(typeof l.accountId==='string'?l.accountId:l.accountId?._id??l.accountId?.id)===target.accountId);
  if(legs.length!==1)fail();
  const leg=legs[0],single=post.platforms.length===1;
  // Batch state cannot establish which of several legs was published/failed.
  const status=single?(post.status==='partial'?leg.status:post.status??leg.status):leg.status;
  if(!statuses.has(status)||(single&&leg.status&&((status==='published'&&leg.status!=='published')||(leg.status==='failed'&&status!=='failed')||(leg.status==='published'&&status!=='published'))))fail();
  const scheduledFor=leg.scheduledFor??post.scheduledFor,publishedAt=leg.publishedAt??(single?post.publishedAt:undefined),now=clock();
  if(!Number.isSafeInteger(now)||Date.parse(approved.approvedAt)>now||
     (approved.mode==='scheduled'&&!stamp(scheduledFor,target.scheduledFor??approved.scheduledFor))||
     (approved.mode==='now'&&(status==='scheduled'||scheduledFor!=null))||
     (status==='published'&&(!time(publishedAt)||Date.parse(publishedAt)<Date.parse(approved.approvedAt)||Date.parse(publishedAt)>now)))fail();
  if(leg.platformPostId!=null&&(typeof leg.platformPostId!=='string'||leg.platformPostId.length<6||leg.platformPostId.length>100))fail();
  if(typeof post.content==='string'&&single&&await hash(post.content)!==issued.approvedCaptionSha256)fail();
  if(issued.provenance==='verified-connected-media-handoff'&&(!single||typeof post.content!=='string'||await hash(post.content)!==issued.approvedCaptionSha256||await issued.verifySourceMedia(post,leg)!==true))fail();
  await assertGuard();
  return{platform:target.platform,accountId:target.accountId,accountName:target.accountName,postId:issued.postId,
    ...(leg.platformPostId?{platformPostId:leg.platformPostId}:{}),status,...(status==='published'?{publishedAt}:{}),
    ...(approved.mode==='scheduled'?{scheduledFor}:{}),verifiedAt:new Date(now).toISOString(),resultVerifiedBy:'Zernio GET /'+version+'/posts/{id}'};
 }catch{fail()}
}
