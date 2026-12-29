import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';import {Miniflare} from 'miniflare';
import {prepareOriginalZernioDispatch} from '../../private-executor/original-zernio-dispatch-plan.mjs';
import {dispatchOriginalZernioWorkflow,createOriginalWorkflowDispatchJournal} from '../../integrations/original-zernio-workflow-dispatch.mjs';
import {lifecycleDigest} from '../../../scripts/cloud-lifecycle-registry.mjs';import {zernioTargetAccount} from '../../../scripts/video-credentials.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',sha=x=>createHash('sha256').update(x).digest('hex'),sourceRevision=sha('fixture source'),snapshotDigest=sha('fixture snapshot'),SOURCE='a'.repeat(40),runId='40552075736',repo='akbarholturaev11-lang/Kantent';
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
async function setup(t){
 const mf=new Miniflare({workers:[{config:{name:'kantent-dispatch-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'dispatch-local'}}}}]});t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS');
 for(const file of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0010_cloud_zernio_workflow_dispatch.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',file),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 await db.prepare('INSERT INTO kantent_canonical_heads(owner,source_revision,snapshot_digest) VALUES(?,?,?)').bind(ownerId,sourceRevision,snapshotDigest).run();
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']};
 const journal=createOriginalWorkflowDispatchJournal({db,actor});return {db,actor,journal};
}
async function fixture({mode='draft',videoChange=false}={}){
 const account=zernioTargetAccount('ru','instagram',{}),caption='Original synthetic dispatch proof',video=Buffer.alloc(12000,7),post=Buffer.from(caption+'\n\nТема: Fixture only\n'),cover=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
 const inputs={review_run_id:runId,language:'ru',platform:'instagram',target_account_id:account.accountId,video_sha256:sha(video),post_sha256:sha(post),mode,
  approved_post_json:JSON.stringify({content:caption,shareToFeed:true,isAiGenerated:true,coverSha256:sha(cover),coverBytes:cover.length,...(mode==='scheduled'?{scheduledFor:new Date(Date.now()+10*3600000).toISOString().slice(0,19)+'+08:00'}:{})}),
  approval_confirmation:mode==='draft'?'SAVE_EXACT_VIDEO_AS_DRAFT':mode==='scheduled'?'APPROVE_EXACT_VIDEO_AND_SCHEDULE':'APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW'};
 const authority={ownerId,epoch:1,jobDigest:sha('job-'+mode),snapshotDigest,sourceRevision,scope:'kantent.manage',fence:1,actionDigest:await lifecycleDigest({name:'schedule_approved_publication',ownerId,payload:inputs})};
 const origin={repository:repo,path:'.github/workflows/video-review.yml',headBranch:'main',event:'workflow_dispatch',conclusion:'success',runId,headSha:SOURCE};
 const manifest={schemaVersion:1,episodeId:'fixture-reviewed-original',sourceCommit:SOURCE,published:false,publicationAuthorized:false,state:'rendered-pending-owner-approval',
 languages:{ru:{instagram:{video:'ru/instagram/video.mp4',sha256:sha(video),postSha256:sha(post),cover:'ru/instagram/cover.jpg',coverSha256:sha(cover),contentHash:'b'.repeat(64),ctaExperimentId:'synthetic-fixture'}}}};
 const guard=async x=>JSON.stringify(x)===JSON.stringify(authority);
 const opts={authority,inputs,guard,verifyOwnerDispatchConsent:guard,loadVerifiedArtifact:async()=>({origin,manifest,videoBytes:videoChange?Buffer.alloc(12000,0):video,postBytes:post,coverBytes:cover})};
 const calls=[];
 const ownerRequest=async(url,request)=>{calls.push([url,request.method]);assert.equal(request.redirect,'manual');
  if(url==='https://api.github.com/user')return Response.json({login:'akbarholturaev11-lang'});
  if(url.endsWith('/actions/runs/'+runId))return Response.json({id:Number(runId),repository:{full_name:repo},path:origin.path,head_branch:'main',event:origin.event,conclusion:'success',head_sha:SOURCE});
  assert.equal(url,'https://api.github.com/repos/'+repo+'/actions/workflows/zernio-approved-publish.yml/dispatches');assert.equal(request.method,'POST');assert.deepEqual(JSON.parse(request.body),{ref:'main',inputs});return new Response(null,{status:204});
 };
 return {opts,calls,ownerRequest,authority};
}
test('existing original package validator + actual Workerd D1 one-shot reservation prevents repeat workflow dispatch',async t=>{
 const {db,actor,journal}=await setup(t),f=await fixture({mode:'scheduled'});
 await assert.rejects(()=>prepareOriginalZernioDispatch({...f.opts,verifyOwnerDispatchConsent:async()=>false}));
 const bad=await fixture({videoChange:true});await assert.rejects(()=>prepareOriginalZernioDispatch(bad.opts));
 const plan=await prepareOriginalZernioDispatch(f.opts);
 const q={authority:f.authority,actor,loadVerifiedPlan:async()=>plan,guard:f.opts.guard,verifyOwnerDispatchConsent:f.opts.guard,journal,ownerRequest:f.ownerRequest,enabled:true};
 await assert.rejects(()=>dispatchOriginalZernioWorkflow({...q,enabled:false}));await assert.rejects(()=>dispatchOriginalZernioWorkflow({...q,verifyOwnerDispatchConsent:async()=>false}));
 const race=await Promise.all([dispatchOriginalZernioWorkflow(q),dispatchOriginalZernioWorkflow(q)]);assert.equal(f.calls.filter(x=>x[1]==='POST').length,1);assert(race.some(x=>x.workflowAcknowledged));assert(race.every(x=>!x.providerPostVerified&&!x.publicationDispatched));
 const replay=await dispatchOriginalZernioWorkflow(q);assert.equal(replay.state,'dispatch-acknowledged');assert.equal(f.calls.filter(x=>x[1]==='POST').length,1);
 const row=await db.prepare('SELECT state FROM kantent_zernio_workflow_dispatch').first();assert.equal(row.state,'dispatch-acknowledged');
});
test('ambiguous workflow transport remains HOLD and no retry; wrong GitHub actor, source or scope cannot dispatch',async t=>{
 const {db,actor,journal}=await setup(t),f=await fixture({mode:'now'}),plan=await prepareOriginalZernioDispatch(f.opts);
 const q={authority:f.authority,actor,loadVerifiedPlan:async()=>plan,guard:f.opts.guard,verifyOwnerDispatchConsent:f.opts.guard,journal,ownerRequest:async(url,init)=>{if(init.method==='POST'){f.calls.push([url,'POST']);throw Error('fixture lost transport after send')}return f.ownerRequest(url,init)},enabled:true};
 await assert.rejects(()=>dispatchOriginalZernioWorkflow({...q,actor:{...actor,scopes:['kantent.read']}}));
 await assert.rejects(()=>dispatchOriginalZernioWorkflow({...q,ownerRequest:async()=>Response.json({login:'not-owner'})}));assert.equal(f.calls.filter(x=>x[1]==='POST').length,0);
 const result=await dispatchOriginalZernioWorkflow(q);assert.equal(result.state,'dispatch-outcome-unknown');assert(result.needsReconciliation);
 const again=await dispatchOriginalZernioWorkflow(q);assert.equal(again.state,'dispatch-outcome-unknown');assert.equal(f.calls.filter(x=>x[1]==='POST').length,1);
 assert.equal((await db.prepare('SELECT state FROM kantent_zernio_workflow_dispatch').first()).state,'dispatch-outcome-unknown');
});
