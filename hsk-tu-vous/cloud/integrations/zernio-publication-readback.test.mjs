import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {verifyZernioPublicationReadback as check} from './zernio-publication-readback.mjs';
import {connectedPublicationReceipt} from '../../scripts/publication-ledger.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),p='a'.repeat(24),a='b'.repeat(24),v='c'.repeat(64),c='d'.repeat(64),now=Date.parse('2026-12-28T08:00:00Z'),scheduledFor='2026-12-29T08:00:00Z';
function fix(version='v1'){
 const target={platform:'instagram',accountId:a,accountName:'@sample',caption:'Synthetic caption',scheduledFor},approved={mode:'scheduled',approvedAt:'2026-12-27T06:00:00Z',scheduledFor};
 const e={version,language:'ru',target,approved,exported:{videoSha256:v,contentHash:c,ctaExperimentId:'fixture',video:'instagram/video.mp4'},issued:{postId:p,accountId:a,platform:'instagram',videoSha256:v,approvedCaptionSha256:sha(target.caption),approvalConfirmed:true,provenance:'provider-create-journal'}};
 const calls=[];const post={_id:p,content:target.caption,status:'scheduled',scheduledFor,platforms:[{platform:'instagram',accountId:{_id:a},status:'pending'}]};
 let guardCount=0;
 const ops={authority:{jobDigest:sha('job'),snapshotDigest:sha('snap')},loadExpected:async()=>e,resolveCredential:async x=>({accountId:x.accountId,expectedUsername:'sample',secret:'synthetic-test-only'}),guard:async()=>{guardCount++;return true},clock:()=>now,fetcher:async(u,o)=>{calls.push([u,o]);return Response.json(version==='v1'?{post}:post)}};
 return{e,post,ops,calls,guardCount:()=>guardCount};
}
for(const version of ['v1','v2'])test('verified '+version+' exact GET projects into original connected ledger without publishing',async()=>{
 const {e,ops,calls,guardCount}=fix(version),result=await check(ops);
 assert.equal(calls.length,1);assert.equal(calls[0][1].method,'GET');assert.equal(calls[0][1].redirect,'manual');
 assert.equal(calls[0][0],(version==='v2'?'https://api.zernio.com/v2':'https://zernio.com/api/v1')+'/posts/'+p);
 assert.equal(guardCount(),2);assert.equal(result.resultVerifiedBy,'Zernio GET /'+version+'/posts/{id}');assert.equal(result.verifiedAt,new Date(now).toISOString());
 const saved=connectedPublicationReceipt({result,target:e.target,approval:{approvedAt:e.approved.approvedAt,publicationIntent:{mode:'scheduled',timezone:'Asia/Shanghai',scheduledFor}},exported:e.exported,contentIdentity:'fixture',now});
 assert.equal(saved.zernioPostId,p);assert.equal(saved.videoSha256,v);assert.equal(saved.approvalConfirmed,true);assert.equal(saved.platformPostId,null);assert(!JSON.stringify(result).includes('synthetic-test-only'));
});
test('only exact approved ID/hash/account and trusted same snapshot may be read; never create on error',async()=>{
 for(const mutate of [x=>x.e.issued.videoSha256='0'.repeat(64),x=>x.e.issued.provenance='client-said-posted',x=>x.e.issued.accountId='0'.repeat(24),x=>x.e.issued.approvedCaptionSha256=sha('other'),x=>x.e.issued.approvalConfirmed=false,x=>x.e.target.accountName='@different']){
  const f=fix();mutate(f);await assert.rejects(()=>check(f.ops),/unverified/);assert.equal(f.calls.length,0);
 }
 for(const mutate of [x=>x.post._id='1'.repeat(24),x=>x.post.content='other',x=>x.post.platforms[0].accountId='e'.repeat(24),x=>x.post.scheduledFor='2026-12-28T07:00:00Z',x=>x.post.status='unknown',x=>x.post.platforms.push(x.post.platforms[0]),x=>x.post.status='published',x=>x.post.platforms[0].status='failed']){
  const f=fix();mutate(f);await assert.rejects(()=>check(f.ops),/unverified/);assert.equal(f.calls.length,1);
 }
});
test('post status is not a different account leg; no raw response, redirect, oversized data or check-after-revocation',async()=>{
 const f=fix();f.post.status='partial';f.post.platforms.push({platform:'youtube',accountId:'2'.repeat(24),status:'published'});f.post.platforms[0].status='processing';const r=await check(f.ops);assert.equal(r.status,'processing');assert(!Object.hasOwn(r,'content'));
 for(const fn of [async()=>new Response(null,{status:302,headers:{location:'https://example.invalid'}}),async()=>Response.json({pad:'x'.repeat(262145)}),async()=>{throw Error('synthetic-secret')}]){
  const g=fix();g.ops.fetcher=fn;await assert.rejects(()=>check(g.ops),/^Error: publication_readback_unverified$/);
 }
 const h=fix();let checks=0;h.ops.guard=async()=>++checks===1;await assert.rejects(()=>check(h.ops),/unverified/);assert.equal(checks,2);
});
test('exact prior scheduled post actual published transition preserves provider time and native ID',async()=>{
 const f=fix();f.e.issued.provenance='verified-prior-receipt';f.e.target.scheduledFor=f.e.approved.scheduledFor=f.post.scheduledFor='2026-12-28T07:00:00Z';f.post.status=f.post.platforms[0].status='published';f.post.platforms[0].publishedAt='2026-12-28T07:00:12Z';f.post.platforms[0].platformPostId='native-verified';
 const r=await check(f.ops);assert.equal(r.status,'published');assert.equal(r.publishedAt,'2026-12-28T07:00:12Z');assert.equal(r.platformPostId,'native-verified');delete f.post.platforms[0].publishedAt;await assert.rejects(()=>check(f.ops),/unverified/);
});
