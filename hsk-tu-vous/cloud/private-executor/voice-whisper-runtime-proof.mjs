// Actual local model load on the verified private Linux image only. Tiny
// synthetic silence exercises model runtime without sending owner audio,
// contacting a provider, or reporting speech accuracy.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
const PINNED_MODEL='394221709cd5ad1f40c46e6031ca61bce88931e6e088c294c6d5a55ffa7e2';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),fail=x=>{throw Error(x)};
async function digest(p){if(!path.isAbsolute(p)||await fs.realpath(p)!==p||!(await fs.lstat(p)).isFile())fail('whisper-runtime-path');const h=createHash('sha256');for await(const b of createReadStream(p))h.update(b);return h.digest('hex')}
function silence(){const pcm=Buffer.alloc(32000),b=Buffer.alloc(44+pcm.length);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(pcm.length,40);pcm.copy(b,44);return b}
export function createPrivateWhisperRuntimeVerifier({release,workspace,deadlineMs}){
 const promises=new Map();
 return async({locale,releaseDigest})=>{
  if(!['ru-RU','uz-UZ','tg-TJ'].includes(locale)||releaseDigest!==release.sourceRevision||!H(releaseDigest)||Date.now()+1000>=deadlineMs)fail('whisper-runtime-binding');
  if(!promises.has(locale))promises.set(locale,(async()=>{
   const bin=release.runtime?.HSK_AI_WHISPER_BIN,model=release.runtime?.HSK_AI_WHISPER_MODEL;
   if(typeof bin!=='string'||typeof model!=='string')fail('whisper-runtime-missing');
   // Image verifier already fingerprints these paths; recheck actual bytes for
   // this proof. No downloaded or substitute model is accepted.
   const binSha256=await digest(bin),modelSha256=await digest(model);if(modelSha256!==PINNED_MODEL)fail('whisper-runtime-model-hash');
   const dir=await fs.mkdtemp(path.join(workspace,'.whisper-proof-')),wav=path.join(dir,'silence.wav'),prefix=path.join(dir,'actual');
   try{
    await fs.writeFile(wav,silence(),{flag:'wx',mode:0o600});
    await new Promise((resolve,reject)=>{
     const child=spawn(bin,['-ng','-m',model,'-f',wav,'-l',locale==='ru-RU'?'ru':locale==='uz-UZ'?'uz':'tg','-ml','1','-sow','-ojf','-of',prefix],{cwd:dir,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:dir,TMPDIR:dir,LANG:'C.UTF-8'},stdio:['ignore','ignore','ignore']});
     const timer=setTimeout(()=>child.kill('SIGKILL'),Math.max(1,Math.min(120000,deadlineMs-Date.now())));
     child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('whisper-runtime-model-load'))});
    });
    const result=JSON.parse(await fs.readFile(prefix+'.json','utf8'));if(!result||!Array.isArray(result.transcription))fail('whisper-runtime-result');
    return{verified:true,locale,releaseDigest,binSha256,modelSha256,actualModelLoadVerified:true};
   }finally{await fs.rm(dir,{recursive:true,force:true})}
  })());
  return promises.get(locale);
 };
}
