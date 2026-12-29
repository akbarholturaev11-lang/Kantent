import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
const report={schema:1,parentRun:'52607908084',reuseCapturedVoice:true,syntheticOnly:true,published:false,productionTouched:false,run:process.env.GITHUB_RUN_ID,sha:process.env.GITHUB_SHA,tajik:'HOLD: zero-price route not independently verified',locales:[]};
const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(report,null,2));
save();
for (const s of samples) {
 const r={locale:s.locale,stage:'preflight',providerCalls:0};
 report.locales.push(r);save();
 const dir=path.join(evidence,s.lang);fs.mkdirSync(dir,{recursive:true});
 try {
  const source=path.resolve('scripts/fixtures/ci-live-voice-proof',s.lang+'-speech.wav');
  const expected=s.lang==='ru'?'2f0842b4132cd43398f4d2296cbaed9c1108e5338cf37e1dd84ec2e38ee5f99d':'63984d38ef8eaf0746b6e2baac12877b8e3d89db730bfb270466bc2658f04c89';
  if(fileHash(source)!==expected)throw Error('captured audio hash mismatch');
  const wavPath=path.join(dir,'speech.wav');fs.copyFileSync(source,wavPath);
  r.voice={sha:fileHash(wavPath),bytes:fs.statSync(wavPath).size};r.stage='whisper';save();
  const audioSrc='generated/voice-e2e-test/'+s.lang+'.mp3';
  const audioPath=path.resolve('public',audioSrc);fs.mkdirSync(path.dirname(audioPath),{recursive:true});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',wavPath,'-ac','1','-ar','24000','-b:a','128k',audioPath]);
  const audioDurationMs=durationMs(audioPath);
  const padded=path.join(dir,'padded-stt-only.wav');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',wavPath,'-af','adelay=350','-ac','1','-ar','16000',padded]);
  const modes=[{name:'original-wav-unprompted',file:wavPath,prompt:'',pad:0},{name:'head-silence-prompted',file:padded,prompt:s.text,pad:350},{name:'head-silence-unprompted',file:padded,prompt:'',pad:350}];
  let words; r.sttAttempts=[];
  for(const mode of modes){
    const stt=await transcribeWithWhisper({audioPath:mode.file,language:s.locale,prompt:mode.prompt,dtw:true});
    const measured=stt.wordAnnotations.map(w=>({text:w.text,startMs:Math.round(parseFloat(w.startOffset)*1000),endMs:Math.round(parseFloat(w.endOffset)*1000)}));
    const mapped=measured.map(w=>({text:w.text,startMs:Math.max(0,w.startMs-mode.pad),endMs:Math.max(0,w.endMs-mode.pad)})).filter(w=>w.endMs>w.startMs);
    const attempt={mode:mode.name,transcript:stt.transcript,wordAnnotations:measured,originalAxisWords:mapped};
    fs.writeFileSync(path.join(dir,mode.name+'.json'),JSON.stringify(attempt,null,2));
    try{checkWords(s.text,mapped,audioDurationMs);words=mapped;r.sttAttempts.push({mode:mode.name,exactAligned:true});break;}catch(e){r.sttAttempts.push({mode:mode.name,exactAligned:false,reason:e.message});save();}
  }
  if(!words)throw Error('captured audio fails exact alignment in every no-provider STT mode');
  r.whisper={wordCount:words.length,audioDurationMs,exactAligned:true};r.stage='montage';save();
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
