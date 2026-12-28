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
import {prepareWeeklyExpertStandingApproval,weeklyExpertApprovalJob} from './current-weekly-expert-approval.mjs';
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
 await walk('content');await walk('review');await walk('public');return out;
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
 const autopilot=JSON.parse(await fs.readFile(path.join(source,'content/weekly-autopilot.json'),'utf8'));
 await json(path.join(w,'content/weekly-autopilot.json'),autopilot);
 const mod=s=>import(pathToFileURL(path.join(w,'scripts',s+'.mjs')).href);
 const lib=await mod('lib'),expSource=await mod('expert-source'),attribution=await mod('content-attribution'),
  schedules=await mod('expert-schedule'),weekly=await mod('weekly-autopilot'),exports=await mod('platform-exports');
 const policy=JSON.parse(await fs.readFile(path.join(w,'content/creative-formats.json'),'utf8')).expertPolicy;
 const now=Date.parse('2026-12-27T06:58:00Z'),date='2026-12-29',clock=new Date(now).toISOString();
 const calendar={timezone:'Asia/Shanghai',items:[],expertQueue:{sourceFile:'expert-videos-20261202.json',items:[{id,date:null,status:'queued',order:1}]}};
 const planned=schedules.planExpertSlots({calendar,policy,autopilot,destinations,languages:['ru'],dates:[date],now,ledger:[],schedule:weekly.scheduledFor});
 assert.equal(planned.publicationAuthorized,false);const proposal=planned.proposals[0];assert.equal(proposal.contentId,id);assert.equal(proposal.stage,'proposal-only');assert.equal(proposal.targets.length,2);
 const evidence={source:'synthetic fixture only; not provider readback',checkedAt:clock,complete:true,records:[],accountKeys:proposal.targets.map(t=>t.accountKey)};
 const reserved=schedules.reserveExpertSlot({calendar,policy,autopilot,destinations,languages:['ru'],dates:[date],now,ledger:[],schedule:weekly.scheduledFor},
  {id,date,ownerWording:'synthetic test authorization only',evidence});
 const row=reserved.expertQueue.items[0];assert.equal(row.status,'reserved');assert.equal(calendar.expertQueue.items[0].status,'queued');
 for(const t of row.reservation.targets)assert.equal(schedules.assertExpertReservedTarget(reserved,id,'ru',t.platform,t.accountKey.split('/')[1],t.scheduledFor),t);
 await json(path.join(w,'content/calendar.json'),reserved);
 const texts=['Телефон звонит.','Книга лежит.','Чашка стоит.'];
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
 const base={...ep,scenes:ep.scenes.map((scene,i)=>({...scene,startMs:i*2000,endMs:(i+1)*2000,durationFrames:60})),
  contentIdentity:expSource.expertSourceIdentity(ep,'ru'),voiceProfileId:'fixture-weekly',voiceLocale:'ru-RU',voiceProvider:'openrouter-fish-audio',
  audioSrc:'generated/'+id+'/voice.mp3',audioDurationMs:6000,captionSource:'gemini-word-timestamps',
  captions:texts.flatMap((x,i)=>x.split(' ').map((text,j)=>({text:text.replace(/\.$/,''),startMs:i*2000+j*900+100,endMs:i*2000+j*900+750})))};
 const actualAudio=path.join(w,'public',base.audioSrc);await fs.mkdir(path.dirname(actualAudio),{recursive:true});
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration=6','-c:a','libmp3lame',actualAudio]);
 base.audioSha256=sha(await fs.readFile(actualAudio));base.voiceTextHash=lib.narrationHash(base);
 await json(path.join(w,'content/expert-voice-profile.json'),{status:'approved',profileId:'fixture-weekly',provider:'openrouter-fish-audio',ttsModel:'fish-audio/s3-pro:free'});
 const motion=await mod('live-event-render');
 const stages=[{type:'phone',call:true},{type:'book',chars:['书']},{type:'object',kind:'cup'}];
 await json(path.join(w,'content/live-events',id+'.ru.json'),{schemaVersion:1,episodeId:id,language:'ru-RU',lessonTextHash:motion.lessonTextHash(base),
  cover:{kicker:'Телефон звонит',title:'ТЕЛЕФОН',hanzi:['电话'],mood:'dark',cast:{id:'panda',mood:'wrong'},stage:stages[0]},
  scenes:Object.fromEntries(base.scenes.map((scene,i)=>[scene.id,[{cue:scene.narration.split(' ')[0],mood:'dark',headline:scene.narration,stage:stages[i],cast:{id:'panda',mood:'talk'}}]])),cta:[]});
 const folder=lib.reviewDir(id);await json(path.join(folder,'episode.json'),base);
 const identity=exports.noCtaExportIdentity(base),contentHash=lib.episodeContentHash(base),packages={},preview={},targets=[];
 for(const res of row.reservation.targets){
  const platform=res.platform,p=exports.platformPackagePaths(id,platform);
  await fs.mkdir(p.folder,{recursive:true});if(platform!=='instagram')await json(p.episode,base);
  if(platform==='instagram'){
   execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=gray:size=108x192:rate=12','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-t','6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1',p.video]);
   // Independent actual full-stream decode; all frames/audio are synthetic.
   execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-i',p.video,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  }else await fs.copyFile(path.join(folder,'video.mp4'),p.video);
  execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color='+ (platform==='instagram'?'gray':'blue')+':size=108x192','-frames:v','1','-threads','1','-update','1',p.cover]);
  await fs.writeFile(p.captions,'1\n00:00:00,000 --> 00:00:00,500\nSynthetic fixture\n');
  const caption='Synthetic Expert review only: '+platform;
  await fs.writeFile(p.post,caption+'\n\nТема: Synthetic fixture\n');
  const hashes={};for(const k of ['video','post','captions','cover'])hashes[k+'Sha256']=sha(await fs.readFile(p[k]));
  const exact={...identity,contentHash,baseContentHash:contentHash,...hashes};packages[platform]={...exact,platform};
  const accountId=res.accountKey.split('/')[1],accountName=res.account,scheduledFor=res.scheduledFor;
  const settings=platform==='instagram'?{instagramSettings:{shareToFeed:true,isAiGenerated:true}}:{tiktokSettings:{privacy_level:'SELF_ONLY',allow_comment:false,allow_duet:false,allow_stitch:false,content_preview_confirmed:true,express_consent_given:true,video_made_with_ai:true,commercialContentType:'none'}};
  targets.push({platform,accountId,accountName,scheduledFor,caption,...settings});preview[platform]={...exact,accountId,scheduledFor,caption};
 }
 const status={stage:'rendered-pending-owner-approval',contentHash,...identity,voiceProfileId:'fixture-weekly',updatedAt:'2026-12-27T06:40:00Z',platformPackages:packages};
 const cue=await mod('compile-cue-timeline');
 await json(path.join(folder,'cue-timeline.json'),cue.compileCueTimeline(base,{presentationPolicy:JSON.parse(await fs.readFile(path.join(w,'content/visual-system.json'),'utf8')).lessonPresentation}));
 await json(path.join(folder,'content-identity.json'),{...base.contentIdentity,platform:'instagram',videoSha256:packages.instagram.videoSha256});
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
 return{w,folder,manifest,base,status,packages,args,inv,snap,input,requestId,verifyExactOwnerProof,mod,date,identity,oldUsage,now,settings:Object.fromEntries(targets.map(t=>[t.platform,t.instagramSettings?{instagramSettings:t.instagramSettings}:{tiktokSettings:t.tiktokSettings}]))};
}

test('original weekly standing route runs genuine native --weekly-expert approval with isolated scheduled-run, QA and account fixture; no individual passkey',async t=>{
 const f=await fixture(t),now=f.now,job=await weeklyExpertApprovalJob({manifest:f.manifest,epoch,id,language:'ru',settings:f.settings}),fence=1;
 const authorize=async q=>q.jobDigest===job.digest&&q.ownerId===job.ownerId&&q.scope==='kantent.manage'&&q.snapshotDigest===job.snapshotDigest&&q.fence===fence;
 const verifyStandingRun=async q=>({...q,verified:true,receiptDigest:sha('synthetic scheduled fixture only'),runId:'synthetic-weekly-run',startedAt:'2026-12-27T06:02:00Z'});
 const verifyGate=async q=>({...q,verified:true,passed:true,receiptDigest:sha(JSON.stringify(q))});
 const verifyAccount=async q=>({...q,verified:true,connected:true,slotFree:true,settingsVerified:true,checkedAt:new Date(now-1000).toISOString(),receiptDigest:sha(JSON.stringify(q))});
 // Fixture-only clock for exercising the *unchanged* original Sunday run
 // at its synthetic time; production adapter never injects clocks into CLI.
 const clockFile=path.join(f.w,'fixture-clock.cjs');
 await fs.writeFile(clockFile,'const R=Date;class D extends R{constructor(...a){super(...(a.length?a:['+now+']))}static now(){return '+now+'}};global.Date=D;');
 let calls=0;
 const invokeOriginal=async({workspace,id,language,intent})=>{
  calls++;
  execFileSync(process.execPath,['--require',clockFile,'scripts/approve-package.mjs',id,JSON.stringify(intent),'--weekly-expert'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:language,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:'pipe'});
 };
 const q={workspace:f.w,manifest:f.manifest,job,fence,deadlineMs:now+60000,authorize,verifyStandingRun,verifyGate,verifyAccount,clock:()=>now,invokeOriginal};
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyStandingRun:async()=>({verified:false})}));
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyGate:async()=>({verified:false})}));
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyAccount:async a=>({...await verifyAccount(a),slotFree:false})}));
 assert.equal(calls,0);
 const r=await prepareWeeklyExpertStandingApproval(q);assert.equal(calls,1);assert.equal(r.value.approval.authority,'weekly-expert');assert.equal(r.value.publicationDispatched,false);assert.equal(r.standingReceipt.weeklyBinding,r.value.approval.publicationIntent.weeklyExpert.binding);
 assert(r.allowedEffects.every(p=>p.startsWith('review/'+id+'/')));
});
