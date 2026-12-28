// Exact owner voice decisions. Stage from verified immutable candidate bytes,
// never agent words alone. Execute only after trusted native Passkey proof.
// Authoritative D1 commit must atomically consume that proof.
import {ownerReviewItem,OWNER_REVIEW_CHANNEL} from './owner-review-files.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {verifiedSnapshotWeb,dataPath} from './canonical-snapshot-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),T=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x),LANG=['ru','tg','uz'];
const SHA=x=>createHash('sha256').update(x).digest('hex'),fail=x=>{throw Error(x)},mod=(root,p)=>import(pathToFileURL(path.join(root,p)).href);
const kinds=Object.freeze({approve_voice_profile:'reviewed-voice-profile-v1',approve_voice_model_for_sample:'exact-voice-model-candidate-v1',record_expert_voice_choice:'exact-expert-voice-candidate-v1',authorize_expert_voice_sample:'exact-expert-sample-candidate-v1',approve_expert_voice_sample:'reviewed-expert-sample-v1'});
const allowed={approve_voice_profile:['language','confirmation'],approve_voice_model_for_sample:['language','confirmation','ttsModel','episodeId','ownerWording'],record_expert_voice_choice:['language','ownerWording','reference','voiceName','provider','ttsModel','transport'],authorize_expert_voice_sample:['language','episodeId','ownerWording','evidence'],approve_expert_voice_sample:['language','confirmation','ownerWording','audioSha256','captionsSha256']};
const text=x=>typeof x==='string'&&x.trim()&&x.length<=3000;
async function digestFile(p){const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(p)){bytes+=b.length;h.update(b)}return{sha256:h.digest('hex'),bytes}}
async function reader(workspace,manifest){
 if(!path.isAbsolute(workspace)||await fs.realpath(workspace)!==workspace)fail('voice-candidate-workspace');
 const entries=new Map(manifest.entries.map(e=>[e.path,e])),refs=new Map();
 async function exact(p){let entry=entries.get(p);
  const pinned=p==='content/creative-formats.json'; // immutable release policy, never operational owner state
  if(pinned){
   if(entry)fail('voice-candidate-pinned-overlay');
   const authored=await fs.readFile(new URL('../../content/creative-formats.json',import.meta.url));
   entry={bytes:authored.length,sha256:SHA(authored)};
  }
  if((!pinned&&!dataPath(p))||!entry||entry.deleted||entry.bytes<1)fail('voice-candidate-material-unavailable');
  const f=path.join(workspace,p);if(await fs.realpath(f)!==f)fail('voice-candidate-material-link');const s=await fs.lstat(f);if(!s.isFile()||s.isSymbolicLink()||s.size!==entry.bytes)fail('voice-candidate-material-size');
  const h=await digestFile(f);if(h.sha256!==entry.sha256||h.bytes!==entry.bytes)fail('voice-candidate-material-hash');
  refs.set(p,{path:p,...h});return{file:f,path:p,...h};
 }
 return{exact,refs,json:async p=>{const r=await exact(p);if(r.bytes>4*1024*1024)fail('voice-candidate-json-size');return JSON.parse(await fs.readFile(r.file,'utf8'))}};
}
function configDisplay(p){return ['Voice: '+(p.voiceName??'(reference only)'), 'Provider: '+(p.provider??'(not selected)'), 'Model: '+(p.ttsModel??'(not selected)'),'Locale: '+p.locale,'State: '+p.status]}
function validateArgs(cap,a){
 if(!allowed[cap]||!a||!LANG.includes(a.language)||Object.keys(a).some(k=>!allowed[cap].includes(k)))fail('voice-candidate-args');
 if(cap.startsWith('approve_')&&a.confirmation!=='Tasdiqlayman')fail('voice-candidate-confirmation-shape');
 if(['record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample'].includes(cap)&&!text(a.ownerWording))fail('voice-candidate-wording');
}
export async function loadCurrentVoiceCandidate({workspace,manifest,ownerId,epoch,capability,args,actionDigest,snapshotDigest,sourceRevision,verifyProviderEvidence,verifyAuditionPresentation,ownerReviewChannel}){
 validateArgs(capability,args);const snap=await verifiedSnapshotWeb(manifest);
 if(ownerId!==snap.value.ownerId||snapshotDigest!==snap.digest||sourceRevision!==snap.value.sourceRevision||!Number.isSafeInteger(epoch)||epoch<0||actionDigest!==await lifecycleDigest({name:capability,ownerId,payload:args}))fail('voice-candidate-binding');
 const lang=args.language,root=lang==='ru'?'content':'content/locales/'+lang,primaryPath=root+'/voice-profile.json',expertPath=root+'/expert-voice-profile.json';
 const rd=await reader(workspace,snap.value),primary=await rd.json(primaryPath),lib=await mod(workspace,'scripts/lib.mjs'),language=await mod(workspace,'scripts/language-context.mjs'),expert=await mod(workspace,'scripts/expert-audition.mjs'),voice=await mod(workspace,'scripts/expert-voice.mjs');
 const isExpert=['record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample'].includes(capability),profile=isExpert?await rd.json(expertPath):primary;
 const policy=isExpert?(await rd.json('content/creative-formats.json')).expertPolicy:null;
 const target=isExpert?expertPath:primaryPath,display=['Exact voice action: '+capability,...configDisplay(profile)];
 const presentation=[];
 const evidence={profilePath:target,providerReceipt:null,auditionReceipt:null};
 const verifyAudition=async(sample)=>{
  const a=await rd.exact(sample.sampleAudio),c=await rd.exact(sample.sampleCaptions),meta=await rd.exact(sample.metadataPath);
  const handle=await fs.open(a.file,'r');const header=Buffer.alloc(4);let n;
  try{n=(await handle.read(header,0,4,0)).bytesRead}finally{await handle.close()}
  if(n!==4||!(header.toString('ascii',0,3)==='ID3'||header[0]===255&&(header[1]&224)===224))fail('voice-audition-audio-format');
  const {parseWordCaptions}=await mod(workspace,'scripts/word-caption-parser.mjs');
  if(!parseWordCaptions(await fs.readFile(c.file,'utf8')).length)fail('voice-audition-captions-format');
  if(a.sha256!==sample.audioSha256||c.sha256!==sample.captionsSha256||(typeof verifyAuditionPresentation!=='function'&&ownerReviewChannel!==OWNER_REVIEW_CHANNEL))fail('voice-audition-presentation-required');
  const ask={ownerId,epoch,capability,snapshotDigest,sourceRevision,audioSha256:a.sha256,captionsSha256:c.sha256,metadataSha256:meta.sha256};
  const p=typeof verifyAuditionPresentation==='function'?await verifyAuditionPresentation(ask):{...ask,verified:true,receiptDigest:SHA(JSON.stringify({kind:'owner-audition-material-v1',ask}))};
  presentation.push(ownerReviewItem('audio',lang,a),ownerReviewItem('captions',lang,c));
  if(p?.verified!==true||!H(p.receiptDigest)||Object.entries(ask).some(([k,v])=>p[k]!==v))fail('voice-audition-presentation-unverified');
  evidence.auditionReceipt=p.receiptDigest;display.push('Exact sample audio SHA-256: '+a.sha256,'Exact captions SHA-256: '+c.sha256,'Confirm only if you listened to this exact preserved sample. This does not publish content.');
 };
 await language.withLanguage(lang,async()=>{
  if(capability==='record_expert_voice_choice'){
   const {language:discard,...input}=args,next=expert.recordExpertVoiceChoice(profile,lang,input);
   display.push('Proposed candidate: '+JSON.stringify({voiceName:next.voiceName??null,provider:next.provider??null,ttsModel:next.ttsModel??null,reference:next.reference??null,transport:next.transport??null}),'Owner wording to confirm: '+args.ownerWording,'No sample generation or series approval.');
  }else if(capability==='approve_voice_model_for_sample'){
   if(args.ttsModel!==profile.ttsModel||!text(args.ttsModel))fail('voice-model-candidate-mismatch');
   if(lang==='uz'&&profile.status==='selected-unverified'){
    if(!text(args.episodeId)||!text(args.ownerWording))fail('voice-model-sample-required');
    const epPath=path.relative(workspace,lib.reviewDir(args.episodeId))+'/episode.json';await rd.exact(epPath);
    const {episode}=await lib.getEpisode(args.episodeId,{seed:false});const v=await mod(workspace,'scripts/voice-language.mjs');
    v.authorizeUzbekPrimarySample(profile,episode,{ttsModel:args.ttsModel,ownerWording:args.ownerWording});
    display.push('Designated sample episode: '+args.episodeId,'Owner wording to confirm: '+args.ownerWording);
   }else if(profile.status!=='pending-owner-approval'||profile.modelDecisionRequired!==true)fail('voice-model-no-pending-decision');
   display.push('Approve exact model for the designated sample only: '+args.ttsModel);
  }else if(capability==='authorize_expert_voice_sample'){
   const candidate=voice.resolveExpertCandidate(profile,primary,lang);
   if(typeof verifyProviderEvidence!=='function'||args.evidence?.configHash!==candidate.configHash)fail('voice-provider-evidence-required');
   const asked={ownerId,epoch,capability,snapshotDigest,sourceRevision,configHash:candidate.configHash,evidence:args.evidence};
   const p=await verifyProviderEvidence(asked);
   if(p?.verified!==true||!H(p.receiptDigest)||Object.entries(asked).some(([k,v])=>JSON.stringify(p[k])!==JSON.stringify(v)))fail('voice-provider-evidence-unverified');
   evidence.providerReceipt=p.receiptDigest;expert.authorizeExpertAudition(profile,primary,lang,args.episodeId,policy,args.evidence,args.ownerWording);
   await rd.exact(path.relative(workspace,lib.reviewDir(args.episodeId))+'/episode.json');await lib.getEpisode(args.episodeId,{seed:false,requireEditorialReview:true});
   display.push('Designated Expert sample: '+args.episodeId,'Exact config SHA-256: '+candidate.configHash,'Verified capability evidence: '+args.evidence.finding,'Owner wording to confirm: '+args.ownerWording,'No automatic TTS or publication.');
  }else if(capability==='approve_expert_voice_sample'){
   if(profile.status!=='pending-owner-approval')fail('voice-sample-no-pending-decision');
   voice.requireExpertVoiceReview(profile,primary,lang,profile.sampleEpisodeId,policy);
   const review=path.relative(workspace,lib.reviewDir(profile.sampleEpisodeId));await rd.exact(review+'/episode.json');
   const {episode}=await lib.getEpisode(profile.sampleEpisodeId,{seed:false});const sample=await expert.verifyExpertAudition({projectRoot:workspace,profile,episode,language:lang});
   if(sample.audioSha256!==args.audioSha256||sample.captionsSha256!==args.captionsSha256)fail('voice-sample-hash-mismatch');
   await rd.exact('public/'+episode.audioSrc);await rd.exact(review+'/gemini-word-timestamps.vtt');await verifyAudition(sample);
   display.push('Owner wording to confirm: '+args.ownerWording);
  }else if(capability==='approve_voice_profile'){
   if(profile.status!=='pending-owner-approval'||profile.modelDecisionRequired||!profile.sampleAudio||!profile.sampleCaptions)fail('voice-profile-no-pending-sample');
   const a=await rd.exact(profile.sampleAudio),c=await rd.exact(profile.sampleCaptions),metadataPath=path.posix.dirname(profile.sampleAudio)+'/metadata.json',m=await rd.json(metadataPath);
   if(!profile.sampleAudio.endsWith('.mp3')||m.sampleOnly!==true||m.status!=='ready-for-owner-audition'||m.provider!==profile.provider||m.ttsModel!==profile.ttsModel||m.voice!==profile.voiceName||
      (lang!=='ru'&&(m.languageCode!==profile.locale||m.voiceProfileId!==profile.profileId||m.episodeId!==profile.sampleEpisodeId)))fail('voice-profile-sample-mismatch');
   if(lang==='uz'&&(m.transcriptionTransport!=='whisper'||m.transcriptMismatchCount||!(m.captionWordCount>0)||m.mp3Sha256!==a.sha256||m.captionsSha256!==c.sha256||profile.sampleAudioSha256!==a.sha256||profile.sampleCaptionsSha256!==c.sha256))fail('voice-profile-whisper-sample-mismatch');
   await verifyAudition({sampleAudio:a.path,sampleCaptions:c.path,metadataPath,audioSha256:a.sha256,captionsSha256:c.sha256});
  }
 });
 for(const ref of [...rd.refs.values()])await rd.exact(ref.path);
 const evidenceDigest=SHA(JSON.stringify({version:1,capability,actionDigest,snapshotDigest,sourceRevision,refs:[...rd.refs.values()].sort((a,b)=>a.path.localeCompare(b.path)),evidence}));
 return{kind:kinds[capability],ownerId,epoch,capability,actionDigest,snapshotDigest,sourceRevision,evidenceDigest,display,presentation,allowedEffects:[target],publicationAuthorized:false};
}
// Caller passes no proof via action args. It must be separately verified by
// the authoritative owner-exact approval service for this same candidate.
export async function executeCurrentVoiceApproval({candidateInput,requestId,verifyExactOwnerProof,callCanonical}){
 if(!T(requestId)||typeof verifyExactOwnerProof!=='function'||typeof callCanonical!=='function')fail('voice-exact-owner-proof-required');
 const c=await loadCurrentVoiceCandidate(candidateInput);
 const query={requestId,ownerId:c.ownerId,epoch:c.epoch,capability:c.capability,actionDigest:c.actionDigest,snapshotDigest:c.snapshotDigest,sourceRevision:c.sourceRevision,evidenceDigest:c.evidenceDigest};
 const verify=async()=>{const p=await verifyExactOwnerProof(query);if(p?.verified!==true||!H(p.requestDigest)||!Number.isSafeInteger(p.confirmedMs)||p.confirmedMs>Date.now()||Object.entries(query).some(([k,v])=>p[k]!==v))fail('voice-exact-owner-proof-invalid');return p};
 const before=await verify();
 const value=await callCanonical({workspace:candidateInput.workspace,name:c.capability,args:candidateInput.args});
 const after=await verify();if(after.requestDigest!==before.requestDigest||after.confirmedMs!==before.confirmedMs)fail('voice-exact-owner-proof-changed');
 if(!value?.profile||value.profile.locale!==candidateInput.args.language+'-'+({ru:'RU',tg:'TJ',uz:'UZ'}[candidateInput.args.language]))fail('voice-canonical-approval-output');
 return{value:{...value,publicationAuthorized:false},allowedEffects:c.allowedEffects,ownerProof:{...query,requestDigest:before.requestDigest,confirmedMs:before.confirmedMs}};
}
