import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readOpenRouterFreeVoiceRoute } from '../../cloud/private-executor/openrouter-live-free-route.mjs';
import { synthesizeOpenRouterWav } from '../openrouter-voice.mjs';
import { transcribeWithWhisper } from '../whisper-stt.mjs';
import { hash, durationMs, fileHash, checkWords } from './base.mjs';
import { direct } from './stage-plan.mjs';
import { render } from './renderer.mjs';
const evidence=process.env.PROOF_EVIDENCE;
if (!evidence || process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_RUN_ATTEMPT !== '1' || process.env.GITHUB_REF !== 'refs/heads/test/github-live-voice-e2e-20261230') throw Error('single isolated synthetic CI run only');
fs.mkdirSync(evidence,{recursive:true});
const samples=[
 {locale:'ru-RU',lang:'ru',text:'Панда читает книгу. Потом он улыбается.',first:'Панда',second:'Потом',profile:'content/voice-profile.json'},
 {locale:'uz-UZ',lang:'uz',text:"Panda kitob o'qiydi. Keyin kuladi.",first:'Panda',second:'Keyin',profile:'content/locales/uz/voice-profile.json'}
];
const report={schema:1,syntheticOnly:true,published:false,productionTouched:false,run:process.env.GITHUB_RUN_ID,sha:process.env.GITHUB_SHA,tajik:'HOLD: zero-price route not independently verified',locales:[]};
const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(report,null,2));
save();
for (const s of samples) {
 const r={locale:s.locale,stage:'preflight',providerCalls:0};
 report.locales.push(r);save();
 const dir=path.join(evidence,s.lang);fs.mkdirSync(dir,{recursive:true});
 try {
  const profile=JSON.parse(fs.readFileSync(s.profile));
  const model='fish-audio/s3-pro:free';
  const voice=s.lang==='ru'?'48ec28a45588422b977a86460c11977f':'0725e335143c43bd8650b7d858c3badb';
  if (!JSON.stringify(profile).includes(voice)||!JSON.stringify(profile).includes(model)) throw Error('profile mismatch');
  const proof=await readOpenRouterFreeVoiceRoute({...process.env,KANTENT_CURRENT_VOICE_PROVIDER_STAGE:'1'});
  const route=proof?.routes.find(x=>x.locale===s.locale && x.model===model && x.maximumAdditionalCostMicros===0);
  if (!route||proof.expiresMs<=Date.now()) {r.stage='HOLD-free-quota-or-zero-price-unverified';continue;}
  r.zeroCost={kind:proof.kind,checkedAtMs:proof.checkedAtMs,expiresMs:proof.expiresMs,model,maximumAdditionalCostMicros:0};r.stage='voice';save();
  const wav=await synthesizeOpenRouterWav({apiKey:process.env.OPENROUTER_API_KEY,model,voice,text:s.text,speed:1.12,maxAttempts:1,onAttempt:()=>{r.providerCalls++;save()},onUsage:({status,durationMs})=>{r.httpStatus=status;r.providerElapsedMs=Math.round(durationMs);save()}});
  const wavPath=path.join(dir,'speech.wav');fs.writeFileSync(wavPath,wav);
  r.voice={sha:fileHash(wavPath),bytes:wav.length};r.stage='whisper';save();
  const audioSrc='generated/voice-e2e-test/'+s.lang+'.mp3';
  const audioPath=path.resolve('public',audioSrc);fs.mkdirSync(path.dirname(audioPath),{recursive:true});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',wavPath,'-ac','1','-ar','24000','-b:a','128k',audioPath]);
  const audioDurationMs=durationMs(audioPath);
  const stt=await transcribeWithWhisper({audioPath,language:s.locale,prompt:s.text,dtw:true});
  const words=stt.wordAnnotations.map(w=>({text:w.text,startMs:Math.round(parseFloat(w.startOffset)*1000),endMs:Math.round(parseFloat(w.endOffset)*1000)}));
  fs.writeFileSync(path.join(dir,'whisper.json'),JSON.stringify({transcript:stt.transcript,words,audioDurationMs},null,2));
  checkWords(s.text,words,audioDurationMs);r.whisper={wordCount:words.length,audioDurationMs,exactAligned:true};r.stage='montage';save();
  const story={direction:'hsk-ai',language:s.lang,id:'ci-voice-proof-'+s.lang,set:'stage',location:'desk',cast:['panda'],props:{book:{kind:'book'}},scriptHash:hash(s.text),ideas:{reading:{cause:'Panda sees a book',action:'Panda reads the book',effect:'Panda understands it'},happiness:{cause:'Panda understands the book',action:'Panda smiles after reading',effect:'Panda shows happiness'}},shots:[{cue:s.first,angle:'wide',idea:'reading',does:{panda:'read'},props:{book:'panda:both'}},{cue:s.second,angle:'close:panda',idea:'happiness',does:{panda:'yes'},props:{book:'table:mid'}}],marks:{panda:360}};
  const take={audioSrc,audioSha256:fileHash(audioPath),audioDurationMs,words,narration:s.text,liveEvents:{fps:30}};
  const plan=direct(story,take);r.montage={shots:plan.track.length,frames:plan.frames};r.stage='render';save();
  const result=await render('ci-live-voice-proof-'+s.lang,{plan,take});
  for(const name of ['video.mp4','captions.srt','direction.json','inputs.json','story.jpg','cover.jpg']) {
   const source=path.join(result.out,name);if(fs.existsSync(source))fs.copyFileSync(source,path.join(dir,name));
  }
  r.mp4={sha:fileHash(path.join(dir,'video.mp4')),bytes:result.bytes,width:result.width,height:result.height,frames:result.frames,videoSeconds:result.videoSeconds,audioSeconds:result.audioSeconds};
  r.captions={sha:fileHash(path.join(dir,'captions.srt'))};r.stage='PASS';
 }catch(e){
  r.failedStage=r.stage;r.stage='FAIL';
  // Provider response body/error may contain sensitive data; do not emit it.
  r.reason=r.failedStage==='voice'?'Provider call failed; use sanitized HTTP status':String(e.message).slice(0,200);
 }finally{save();console.log(JSON.stringify(r));}
}
if(report.locales.some(x=>x.stage!=='PASS')) process.exitCode=1;
