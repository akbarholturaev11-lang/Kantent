// Exact existing native measured(approve-package.mjs) side effect. Approval
// can append one bounded non-sensitive observation; never rewrite history,
// synthesize measurements or permit generic changes to the AI journal.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
export const FINAL_USAGE_PATH='review/.ai-control/usage.jsonl';
const MAX=16*1024*1024,ROW_MAX=4096;
const fail=()=>{throw Error('final-usage-effect-invalid')};
const sha=b=>createHash('sha256').update(b).digest('hex');
const fields=['at','operation','language','job','ok','reused','durationMs','ownerMs','questions','waitMs','inputTokens','cachedTokens','outputTokens','spend'];
async function read(root){
 for(const rel of ['review','review/.ai-control',FINAL_USAGE_PATH]){
  const p=path.join(root,rel),st=await fs.lstat(p).catch(e=>{if(e.code==='ENOENT')return null;throw e});
  if(!st)return {exists:false,bytes:Buffer.alloc(0)};
  if(st.isSymbolicLink()||await fs.realpath(p)!==p||rel===FINAL_USAGE_PATH&&(!st.isFile()||st.size>MAX)||
     rel!==FINAL_USAGE_PATH&&!st.isDirectory())fail();
  if(rel===FINAL_USAGE_PATH)return {exists:true,bytes:await fs.readFile(p)};
 }
 fail();
}
export async function finalUsageBefore(root,manifest){
 const entry=manifest.entries.find(e=>e.path===FINAL_USAGE_PATH),{bytes,exists}=await read(root);
 if(entry&&!entry.deleted?(!exists||bytes.length!==entry.bytes||sha(bytes)!==entry.sha256):exists)fail();
 if(bytes.length&&bytes.at(-1)!==10||bytes.length>MAX-ROW_MAX)fail();
 return {bytes,sha256:entry&&!entry.deleted?entry.sha256:null};
}
export async function verifyFinalUsageAppend({root,before,id,language,startedMs,completedMs=Date.now()}){
 if(!Number.isSafeInteger(startedMs)||!Number.isSafeInteger(completedMs)||completedMs<startedMs)fail();
 const {bytes:after,exists}=await read(root),prior=before.bytes;
 if(!exists||!Buffer.isBuffer(prior)||after.length<=prior.length||after.length-prior.length>ROW_MAX||
    !after.subarray(0,prior.length).equals(prior))fail();
 const text=after.subarray(prior.length).toString('utf8');
 if(!text.endsWith('\n')||text.slice(0,-1).includes('\n')||text.includes('\r'))fail();
 let row;try{row=JSON.parse(text)}catch{fail()}
 // Check the exact original serialization; duplicate keys, malformed UTF-8,
 // unknown fields and extra disclosure are not accepted as accounting.
 if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).join()!==fields.join()||
    Buffer.from(JSON.stringify(row)+'\n').compare(after.subarray(prior.length))!==0)fail();
 const at=Date.parse(row.at);
 if(!Number.isFinite(at)||new Date(at).toISOString()!==row.at||at<startedMs||at>completedMs||
    row.operation!=='approve-package.mjs'||row.language!==language||row.job!==sha(JSON.stringify(['approve-package.mjs',id,language]))||
    row.ok!==true||row.reused!==false||!Number.isSafeInteger(row.durationMs)||row.durationMs<0||row.durationMs>completedMs-startedMs+1000||
    fields.slice(7).some(k=>row[k]!==null))fail();
 return {path:FINAL_USAGE_PATH,previous:before.sha256,bytes:after.length,sha256:sha(after)};
}
