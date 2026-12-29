import {validateSocialFeedback} from '../../scripts/social-inbox-feedback.mjs';
// A private service read between owner projects. No URLs, credentials, date or D1 queries accepted from the caller.
const ENDPOINT='https://hsk-ai-support.hskaiiapp.workers.dev/internal/kantent/feedback/weekly';
export async function readSupportWeekly({token,fetcher=fetch,now=Date.now()}={}){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('support_weekly_unavailable');
 let r;try{r=await fetcher(ENDPOINT,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});}catch{throw Error('support_weekly_unavailable')}
 if(r.status!==200||!(r.headers.get('content-type')||'').toLowerCase().includes('application/json')||!r.body||Number(r.headers.get('content-length')||0)>200000)throw Error('support_weekly_unavailable');
 const reader=r.body.getReader(),parts=[];let n=0;try{
  for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>200000){await reader.cancel();throw Error('over_limit')}parts.push(v.value);}
  const b=new Uint8Array(n);let i=0;for(const p of parts){b.set(p,i);i+=p.byteLength}
  const report=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b)),end=Math.floor((now-3*3600000)/86400000)*86400000;
  validateSocialFeedback(report,{authenticated:true,expectedEnd:new Date(end).toISOString(),days:7,now});return report;
 }catch{throw Error('support_weekly_unavailable')}finally{reader.releaseLock();}
}
