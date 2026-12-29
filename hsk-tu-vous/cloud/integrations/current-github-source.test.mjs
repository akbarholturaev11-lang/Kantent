import test from 'node:test';import assert from 'node:assert/strict';
import {attestCurrentGitHubSource as attest} from './current-github-source.mjs';
import {requireVerifiedCloudPreviewSource} from '../../scripts/git-freshness.mjs';
const m='1'.repeat(40),h='a'.repeat(40),rd='b'.repeat(64),sd='c'.repeat(64),branch='draft/current-acceptance',now=1770000000000;
const config={branch,releaseCommit:h,releaseDigest:rd},expected={mode:'private-preview',releaseCommit:h,releaseDigest:rd,snapshotDigest:sd};
function run(v={}){const calls=[];return{calls,clock:()=>now,fetcher:async(u,o)=>{calls.push(u);assert.equal(o.redirect,'manual');assert.ok(!o.headers.Authorization);assert.ok(u.startsWith('https://api.github.com/repos/akbarholturaev11-lang/Kantent/'));
 if(u.endsWith('/git/ref/heads/main'))return Response.json({ref:'refs/heads/main',object:{type:'commit',sha:v.m||m}});
 if(u.endsWith('/git/ref/heads/'+branch))return Response.json({ref:'refs/heads/'+branch,object:{type:'commit',sha:v.h||h}});
 if(u.includes('/compare/'))return v.compare||Response.json({status:'ahead',ahead_by:1,behind_by:0,base_commit:{sha:m},merge_base_commit:{sha:m}});
 throw Error('external URL')
}}}
test('direct canonical preview guard: exact evidence, no publication, snapshot+expiry binding',async()=>{const r=run(),p=await attest({expected,config,...r});assert.equal(r.calls.length,3);assert.equal(requireVerifiedCloudPreviewSource({expected,verifyGitHubSource:()=>p,now}).publicationAuthorized,false);assert.throws(()=>requireVerifiedCloudPreviewSource({expected:{...expected,snapshotDigest:'d'.repeat(64)},verifyGitHubSource:()=>p,now}),/stale/);assert.throws(()=>requireVerifiedCloudPreviewSource({expected,verifyGitHubSource:()=>p,now:now+300001}),/stale/)});
test('main checks one fixed ref; stale branch/divergence/redirect all rejected',async()=>{const r=run({m:h});assert.equal((await attest({config:{...config,branch:'main'},expected,...r})).remoteMainSha,h);assert.equal(r.calls.length,1);for(const v of [{h:m},{compare:Response.json({status:'diverged',behind_by:1,ahead_by:1,base_commit:{sha:m},merge_base_commit:{sha:h}})},{compare:new Response(null,{status:302,headers:{location:'https://invalid'}})}])await assert.rejects(attest({config,expected,...run(v)}),/unverified/)});
test('invalid local pins never permit even one network call',async()=>{for(const v of [{config:{...config,branch:'../wrong'}},{expected:{...expected,releaseCommit:m}}]){const r=run();await assert.rejects(attest({config,expected,...r,...v}),/unverified/);assert.deepEqual(r.calls,[])}});
