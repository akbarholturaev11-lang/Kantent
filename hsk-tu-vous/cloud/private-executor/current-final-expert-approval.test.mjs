// Actual original Expert approval, isolated generated silent media and synthetic
// owner/account/reservation/QA evidence. Never touches an actual provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {CURRENT_STATIC_SOURCE_FILES} from '../../scripts/current-static-source.mjs';
import {loadFinalPackageCandidate,executeFinalPackageApproval} from './current-final-approval.mjs';
import {FINAL_USAGE_PATH,finalUsageBefore,verifyFinalUsageAppend} from './current-final-usage.mjs';
const source=fileURLToPath(new URL('../../',import.meta.url));
const sha=x=>createHash('sha256').update(x).digest('hex');
const id='expert-real-conversation',ownerId='synthetic-expert-owner',epoch=1,sourceRevision=sha('synthetic exact runtime source'),capability='approve_expert_video_package';
const json=async(p,v)=>{await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(v,null,2)+'\n')};
const fixtureProof=async b=>({...b,receiptDigest:sha(JSON.stringify(['synthetic QA only',b])),technicalVerdict:'PASS',visualVerdict:'PASS',fullDecode:true,exactMediaPresented:true});
async function stdio({workspace,name,args}){
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe'],detached:process.platform!=='win32'});
 const lines=createInterface({input:child.stdout});let seq=0,closed=false;const pending=new Map();
 child.stderr.resume();
 function stop(){if(!closed)try{process.platform==='win32'?child.kill('SIGKILL'):process.kill(-child.pid,'SIGKILL')}catch{}}
 function reject(){for(const p of pending.values())p.reject(Error('synthetic native stdio failed'));pending.clear()}
 const exit=new Promise(r=>{child.once('close',()=>{closed=true;reject();r()})});
 child.on('error',reject);child.stdin.on('error',reject);lines.on('line',line=>{try{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}catch{reject();stop()}});
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const timer=setTimeout(()=>{reject();stop()},20000);
 try{
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-owner-expert-review',version:'1'}});
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  const tools=(await rpc('tools/list',{})).tools;assert.equal(tools.filter(t=>t.name===capability).length,1);
  const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);
  return r.structuredContent??JSON.parse(r.content[0].text);
 }finally{clearTimeout(timer);child.stdin.end();stop();await exit;lines.close()}
}
async function inventory(root){
 const out=new Map();
 async function walk(dir){
  for(const f of await fs.readdir(path.join(root,dir),{withFileTypes:true})){
   const rel=dir?dir+'/'+f.name:f.name;if(rel==='node_modules')continue;
   if(f.isDirectory())await walk(rel);else{assert.ok(f.isFile(),rel);out.set(rel,sha(await fs.readFile(path.join(root,rel))))}
  }
 }
 await walk('content');await walk('review');return out;
}
const diff=(a,b)=>[...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k)).sort();
async function fixture(t){
 const w=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-final-expert-test-'));
 t.after(()=>fs.rm(w,{recursive:true,force:true}));
 for(const d of ['scripts','src'])await fs.cp(path.join(source,d),path.join(w,d),{recursive:true});
 for(const rel of CURRENT_STATIC_SOURCE_FILES){await fs.mkdir(path.dirname(path.join(w,rel)),{recursive:true});await fs.copyFile(path.join(source,rel),path.join(w,rel))}
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(w,'node_modules'),'dir');
 // Synthetic account IDs only, with existing credential group names used by
 // the native validator. No provider credentials or actual account readback.
 const destinations={ru:{platforms:{
  instagram:{account:'@synthetic-expert-ig',verifiedAccountId:'1'.repeat(24),credentialGroup:'ru-primary',ownerAuthorized:true,zernioPublishingAuthorized:true},
  tiktok:{account:'@synthetic-expert-tt',verifiedAccountId:'2'.repeat(24),credentialGroup:'tiktok-telegram',ownerAuthorized:true,zernioPublishingAuthorized:true}
 }}};
 await json(path.join(w,'content/publication-destinations.json'),{videoDestinations:destinations});
 await json(path.join(w,'content/feedback/publications.json'),{schemaVersion:1,records:[]});
 const autopilot={publishTimes:{default:{ru:{localTime:'16:00',timezone:'Asia/Shanghai'}}}};
 await json(path.join(w,'content/weekly-autopilot.json'),autopilot);
 const mod=s=>import(pathToFileURL(path.join(w,'scripts',s+'.mjs')).href);
 const lib=await mod('lib'),expSource=await mod('expert-source'),attribution=await mod('content-attribution'),
  schedules=await mod('expert-schedule'),weekly=await mod('weekly-autopilot'),exports=await mod('platform-exports');
 const policy=JSON.parse(await fs.readFile(path.join(w,'content/creative-formats.json'),'utf8')).expertPolicy;
 const now=Date.now(),date=new Date(now+3*86400000+8*3600000).toISOString().slice(0,10),clock=new Date(now).toISOString();
 const calendar={timezone:'Asia/Shanghai',items:[],expertQueue:{sourceFile:'expert-videos-20261202.json',items:[{id,date:null,status:'queued',order:1}]}};
 const planned=schedules.planExpertSlots({calendar,policy,autopilot,destinations,languages:['ru'],dates:[date],now,ledger:[],schedule:weekly.scheduledFor});
 assert.equal(planned.publicationAuthorized,false);const proposal=planned.proposals[0];assert.equal(proposal.contentId,id);assert.equal(proposal.stage,'proposal-only');assert.equal(proposal.targets.length,2);
 const evidence={source:'synthetic fixture only; not provider readback',checkedAt:clock,complete:true,records:[],accountKeys:proposal.targets.map(t=>t.accountKey)};
 const reserved=schedules.reserveExpertSlot({calendar,policy,autopilot,destinations,languages:['ru'],dates:[date],now,ledger:[],schedule:weekly.scheduledFor},
  {id,date,ownerWording:'synthetic test authorization only',evidence});
 const row=reserved.expertQueue.items[0];assert.equal(row.status,'reserved');assert.equal(calendar.expertQueue.items[0].status,'queued');
 for(const t of row.reservation.targets)assert.equal(schedules.assertExpertReservedTarget(reserved,id,'ru',t.platform,t.accountKey.split('/')[1],t.scheduledFor),t);
 await json(path.join(w,'content/calendar.json'),reserved);
 const texts=['Проверь учебный пример.','Произнеси простую фразу.','Повтори её самостоятельно.'];
 const brief={id,editorialStatus:'authored',ru:{hook:texts[0],body:texts.slice(1).join(' ')}};
 await json(path.join(w,'content/expert-videos-20261202.json'),{items:[brief]});
 const ep={id,kind:'expert',date:null,languageCode:'ru-RU',motionDesignStyle:'expert-editorial-v1',motionDesign:false,title:'Synthetic Expert approval fixture',
  briefHash:attribution.sourceHash(brief),editorialStatus:'reviewed',publishingStatus:'draft',
  learningFactSources:[{title:'Synthetic test',url:'https://example.test/fixture',checkedAt:clock.slice(0,10),supports:'No real learning claim; fixture review only'}],
  scenes:texts.map((n,i)=>({id:'scene-'+i,kind:i===0?'hook':'explanation',headline:n,narration:n,
   expertShots:[{id:'shot-'+i,cueText:n,focalSubject:'synthetic shape',action:'static test',assetPath:'lesson-art/'+id+'/shot-'+i+'.jpg'}]}))};
 ep.editorialReview={sourceHash:attribution.sourceHash(ep),reviewer:'synthetic-test-only',checkedAt:clock,languageChecked:true,claimsChecked:true};
 assert.equal(expSource.assertExpertEditorialReady(ep),true);
 expSource.assertExpertSource(ep,row,brief,'ru');
 await json(path.join(w,'content/episodes',id+'.json'),ep);
 const base={...ep,contentIdentity:expSource.expertSourceIdentity(ep,'ru')};
 const folder=lib.reviewDir(id);await json(path.join(folder,'episode.json'),base);
 const identity=exports.noCtaExportIdentity(base),contentHash=lib.episodeContentHash(base),packages={},preview={},targets=[];
 for(const res of row.reservation.targets){
  const platform=res.platform,p=exports.platformPackagePaths(id,platform);
  await fs.mkdir(p.folder,{recursive:true});if(platform!=='instagram')await json(p.episode,base);
  if(platform==='instagram'){
   execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=gray:size=108x192:rate=12','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-t','0.5','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1',p.video]);
   // Independent actual full-stream decode; all frames/audio are synthetic.
   execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-i',p.video,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  }else await fs.copyFile(path.join(folder,'video.mp4'),p.video);
  execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color='+ (platform==='instagram'?'gray':'blue')+':size=108x192','-frames:v','1','-threads','1','-update','1',p.cover]);
  await fs.writeFile(p.captions,'1\n00:00:00,000 --> 00:00:00,500\nSynthetic fixture\n');
  const caption='Synthetic Expert review only: '+platform;
  await fs.writeFile(p.post,caption+'\n\nТема: Synthetic fixture\n');
  const hashes={};for(const k of ['video','post','captions','cover'])hashes[k+'Sha256']=sha(await fs.readFile(p[k]));
  const exact={...identity,contentHash,baseContentHash:contentHash,...hashes};packages[platform]=exact;
  const accountId=res.accountKey.split('/')[1],accountName=res.account,scheduledFor=res.scheduledFor;
  const settings=platform==='instagram'?{instagramSettings:{shareToFeed:true,isAiGenerated:true}}:{tiktokSettings:{privacy_level:'SELF_ONLY',allow_comment:false,allow_duet:false,allow_stitch:false,content_preview_confirmed:true,express_consent_given:true,video_made_with_ai:true,commercialContentType:'none'}};
  targets.push({platform,accountId,accountName,scheduledFor,caption,...settings});preview[platform]={...exact,accountId,scheduledFor,caption};
 }
 const status={stage:'rendered-pending-owner-approval',contentHash,...identity,platformPackages:packages};
 await json(path.join(folder,'status.json'),status);
 const args={contentId:id,language:'ru',publicationIntent:{mode:'scheduled',timezone:'Asia/Shanghai',platforms:targets},exactExpertPreview:preview};
 // Existing canonical measurement must survive append byte-for-byte.
 const oldUsage=JSON.stringify({at:new Date(now-60000).toISOString(),operation:'previous-synthetic',language:'ru',job:sha('prior'),ok:true,reused:false,durationMs:1,ownerMs:null,questions:null,waitMs:null,inputTokens:null,cachedTokens:null,outputTokens:null,spend:null})+'\n';
 await fs.mkdir(path.dirname(path.join(w,FINAL_USAGE_PATH)),{recursive:true});await fs.writeFile(path.join(w,FINAL_USAGE_PATH),oldUsage);
 const inv=await inventory(w),entries=[];
 // Static release assets are not owner overlays. The exact mutable source
 // and per-platform media bytes, however, are all bound into the snapshot.
 for(const [rel,h] of inv)if(!CURRENT_STATIC_SOURCE_FILES.includes(rel)){
  entries.push({path:rel,bytes:(await fs.stat(path.join(w,rel))).size,sha256:h});
 }
 const manifest={version:1,ownerId,sourceRevision,entries},snap=await verifiedSnapshotWeb(manifest);
 const input=async (a=args,overrides={})=>({workspace:w,ownerId,epoch,sourceRevision,capability,args:a,manifest,snapshotDigest:snap.digest,
  actionDigest:await lifecycleDigest({ownerId,name:capability,payload:a}),verifyPresentedQA:fixtureProof,...overrides});
 const requestId='x'.repeat(43),confirmedMs=Date.now(),verifyExactOwnerProof=async q=>({...q,verified:true,requestDigest:sha('synthetic owner proof only'),confirmedMs});
 return{w,folder,base,status,packages,args,inv,snap,input,requestId,verifyExactOwnerProof,mod,date,identity,oldUsage};
}
test('native Expert two-platform exact final package: reviewed source+reservation+noCTA, wrong media/evidence denied, approval only',async t=>{
 const f=await fixture(t),input=await f.input();
 const c=await loadFinalPackageCandidate(input);
 assert.equal(c.kind,'final-expert-platform-package-v1');assert.equal(c.publicationAuthorized,false);assert.equal(c.allowedEffects.length,6);
 assert.equal(c.display.filter(s=>s.includes('Video SHA-256:')).length,2);
 assert.deepEqual(diff(f.inv,await inventory(f.w)),[]);
 const candidate=(a,o)=>f.input(a,o).then(loadFinalPackageCandidate);
 // Same exact snapshot, wrong target/caption/time/hash; build a new action
 // digest so the original native preflight (not just the outer digest) denies.
 for(const key of ['accountId','caption','scheduledFor','videoSha256','coverSha256','captionsSha256','postSha256','contentVersionId']){
  const a=structuredClone(f.args);
  a.exactExpertPreview.tiktok[key]='bad-'+key;
  await assert.rejects(()=>candidate(a),/final-canonical-preflight/,key);
 }
 for(const change of [
  a=>a.publicationIntent.platforms[1].accountId='3'.repeat(24),
  a=>a.publicationIntent.platforms[1].scheduledFor=f.date+'T16:30:00+08:00',
  a=>a.publicationIntent.mode='now',
  a=>a.publicationIntent.platforms[1].caption='Unreviewed caption',
 ]){
  const a=structuredClone(f.args);change(a);await assert.rejects(()=>candidate(a),/final-canonical-preflight/);
 }
 await assert.rejects(()=>candidate(f.args,{verifyPresentedQA:async b=>({...await fixtureProof(b),targetDigest:sha('other target')})}),/final-independent-qa-required/);
 await assert.rejects(()=>candidate(f.args,{verifyPresentedQA:async b=>({...await fixtureProof(b),visualVerdict:'HOLD'})}),/final-independent-qa-required/);
 const cover=path.join(f.folder,'tiktok','cover.jpg'),original=await fs.readFile(cover);
 await fs.appendFile(cover,'tamper');await assert.rejects(()=>candidate(f.args),/final-canonical-preflight|final-archive-receipt/);await fs.writeFile(cover,original);
 assert.deepEqual(diff(f.inv,await inventory(f.w)),[]);assert.equal(JSON.parse(await fs.readFile(path.join(f.folder,'status.json'))).stage,'rendered-pending-owner-approval');
 let calls=0;const callCanonical=async q=>{calls++;return stdio(q)};
 await assert.rejects(()=>executeFinalPackageApproval({candidateInput:input,requestId:f.requestId,
  verifyExactOwnerProof:async q=>({...await f.verifyExactOwnerProof(q),ownerId:'another-owner'}),callCanonical}),/final-owner-proof-invalid/);
 assert.equal(calls,0);assert.deepEqual(diff(f.inv,await inventory(f.w)),[]);
 const result=await executeFinalPackageApproval({candidateInput:input,requestId:f.requestId,verifyExactOwnerProof:f.verifyExactOwnerProof,callCanonical});
 assert.equal(calls,1);assert.equal(result.publicationAuthorized,false);assert.equal(result.value.published,false);
 assert.equal(result.value.approval.state,'approved-for-zernio-publishing');assert.equal(result.value.approval.endingPolicy,'no-cta');
 assert.equal(result.value.approval.ctaExperimentId,undefined);
 assert.equal(result.value.publishing,'nothing uploaded or published');assert.equal(result.ownerProof.actionDigest,input.actionDigest);
 assert.deepEqual(result.value.approval.publicationIntent.platforms,f.args.publicationIntent.platforms);
 assert.equal(JSON.parse(await fs.readFile(path.join(f.folder,'status.json'))).stage,'owner-approved-for-zernio-publishing');
 assert.equal(JSON.parse(await fs.readFile(path.join(f.folder,'episode.json'))).publishingStatus,'approved-for-zernio-publishing');
 // All native writes must match the exact approved adapter effect set.
 const usage=await fs.readFile(path.join(f.w,FINAL_USAGE_PATH));
 assert.ok(usage.subarray(0,Buffer.byteLength(f.oldUsage)).equals(Buffer.from(f.oldUsage)));
 assert.equal(result.usageReceipt.previous,sha(f.oldUsage));assert.equal(result.usageReceipt.sha256,sha(usage));assert.equal(result.usageReceipt.bytes,usage.length);
 const actual=diff(f.inv,await inventory(f.w));
 assert.deepEqual(actual,result.allowedEffects.slice().sort(),
  'Native Expert approval changed undeclared state');
 // Restore the exact approved snapshot in a DIFFERENT private root. The
 // original Expert approval validator recomputes paths/hashes, rather than
 // using old scratch paths as authority.
 const restored=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-final-expert-restore-'));
 t.after(()=>fs.rm(restored,{recursive:true,force:true}));
 for(const d of ['scripts','src','content','review'])await fs.cp(path.join(f.w,d),path.join(restored,d),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(restored,'node_modules'),'dir');
 const m=await import(pathToFileURL(path.join(restored,'scripts/platform-exports.mjs')).href),
  lib=await import(pathToFileURL(path.join(restored,'scripts/lib.mjs')).href);
 const {episode}=await lib.getEpisode(id,{seed:false,requireEditorialReview:true}),newFolder=lib.reviewDir(id);
 const approved=JSON.parse(await fs.readFile(path.join(newFolder,'approval.json'))),status=JSON.parse(await fs.readFile(path.join(newFolder,'status.json')));
 assert.notEqual(newFolder,f.folder);
 await m.requireApprovedPlatformPackages(episode,status,approved);
 await fs.appendFile(path.join(newFolder,'tiktok','cover.jpg'),'tamper');
 await assert.rejects(()=>m.requireApprovedPlatformPackages(episode,status,approved),/cover changed/i);
});

test('final usage contract rejects rewritten prefix, duplicate rows and noncanonical/sensitive fields',async t=>{
 const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-final-usage-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const p=path.join(root,FINAL_USAGE_PATH);await fs.mkdir(path.dirname(p),{recursive:true});
 const old=Buffer.from('{"historical":"preserved"}\n');await fs.writeFile(p,old);
 const manifest={entries:[{path:FINAL_USAGE_PATH,sha256:sha(old),bytes:old.length}]};
 const before=await finalUsageBefore(root,manifest),startedMs=Date.now();
 const row={at:new Date(startedMs).toISOString(),operation:'approve-package.mjs',language:'ru',job:sha(JSON.stringify(['approve-package.mjs',id,'ru'])),ok:true,reused:false,durationMs:1,ownerMs:null,questions:null,waitMs:null,inputTokens:null,cachedTokens:null,outputTokens:null,spend:null};
 const line=JSON.stringify(row)+'\n',check=()=>verifyFinalUsageAppend({root,before,id,language:'ru',startedMs,completedMs:startedMs+1});
 await fs.appendFile(p,line);assert.equal((await check()).previous,sha(old));
 for(const bytes of [Buffer.from(line),Buffer.concat([old,Buffer.from(line+line)]),
  ...[{job:sha('another')},{operation:'render-episode.mjs'},{ok:false},{spend:1},{rawPrompt:'test'},{durationMs:-1},{at:new Date(startedMs-1).toISOString()}].map(change=>Buffer.concat([old,Buffer.from(JSON.stringify({...row,...change})+'\n')]))]){
  await fs.writeFile(p,bytes);await assert.rejects(check,/final-usage-effect-invalid/);
 }
 await fs.writeFile(p,old);await assert.rejects(()=>finalUsageBefore(root,{entries:[]}),/final-usage-effect-invalid/);
 await fs.writeFile(p,'');await assert.rejects(()=>finalUsageBefore(root,{entries:[]}),/final-usage-effect-invalid/);
});

