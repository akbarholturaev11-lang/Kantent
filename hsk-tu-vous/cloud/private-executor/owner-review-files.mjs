// Fixed preparation for the original owner review. A clean decode is not a visual verdict.
import fs from 'node:fs/promises';import {createReadStream} from 'node:fs';import path from 'node:path';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {createHash} from 'node:crypto';
const run=promisify(execFile),H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),sha=v=>createHash('sha256').update(v).digest('hex');
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const mime=(role,p)=>{const e=path.extname(p).toLowerCase();const t={video:{'.mp4':'video/mp4'},audio:{'.mp3':'audio/mpeg','.wav':'audio/wav'},cover:{'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'},captions:{'.srt':'text/plain','.vtt':'text/plain'},post:{'.txt':'text/plain','.md':'text/plain'}};return t[role]?.[e]};
export function ownerReviewItem(role,label,f){
 const type=mime(role,f.path);if(!type||!H(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>512*1024**2||typeof label!=='string'||!/^[A-Za-z0-9 _.-]{1,80}$/.test(label))throw Error('invalid-owner-review-item');
 return {role,label,path:f.path,sha256:f.sha256,bytes:f.bytes,mime:type};
}
export async function exactTechnicalReview(workspace,bind,files){
 const ref=files.video;const p=path.join(workspace,ref.path);
 if(!p.startsWith(workspace+path.sep)||await fs.realpath(p)!==p||(await fs.stat(p)).size!==ref.bytes)throw Error('review-video-path');
 const opts={timeout:90000,maxBuffer:512*1024,env:{PATH:process.platform==='darwin'?'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin':'/usr/local/bin:/usr/bin:/bin',LANG:'C',HOME:workspace},windowsHide:true};
 const args=['-v','error','-protocol_whitelist','file,pipe'];
 const {stdout}=await run('ffprobe',[...args,'-show_entries','stream=codec_type,codec_name,width,height:format=duration,format_name','-of','json',p],opts);
 const report=JSON.parse(stdout),video=report.streams?.filter(x=>x.codec_type==='video'),audio=report.streams?.filter(x=>x.codec_type==='audio');
 if(!report.format?.format_name?.split(',').includes('mp4')||!(+report.format.duration>0)||video?.length!==1||audio?.length!==1||video[0].width<1||video[0].height<1)throw Error('review-video-streams');
 await run('ffmpeg',['-nostdin',...args,'-xerror','-i',p,'-map','0:v:0','-map','0:a:0','-threads','2','-f','null','-'],opts);
 const check=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(p)){bytes+=chunk.length;check.update(chunk);}
 if(bytes!==ref.bytes||check.digest('hex')!==ref.sha256)throw Error('review-video-identity');
 return {...bind,technicalVerdict:'PASS',visualVerdict:'AWAITING_OWNER_REVIEW',fullDecode:true,exactMediaPresented:false,receiptDigest:sha(JSON.stringify(sorted({version:1,kind:'canonical-final-owner-review',bind,videoSha256:ref.sha256,fullDecode:true})))};
}

// Process-local opt-in. A JSON tool argument can never opt into owner presentation.
export const OWNER_REVIEW_CHANNEL=Symbol('fixed-owner-review-channel');
