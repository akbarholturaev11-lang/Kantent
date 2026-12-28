// Read-only, live account/price proof for the existing fixed RU/UZ Fish route.
// No prompts/media, control writes, key management or model execution here.
const MODEL='fish-audio/s3-pro:free', ACCOUNT='https://openrouter.ai/api/v1/key', PRICES='https://openrouter.ai/api/v1/models/fish-audio/s3-pro:free/endpoints';
const H=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,'0')).join('');
async function read(f,url,token){
 const req={method:'GET',redirect:'error',cache:'no-store',headers:{accept:'application/json'},signal:AbortSignal.timeout(7500)};
 if(token) req.headers.authorization='Bearer '+token;
 const r=await f(url,req);
 if(r.status!==200||r.redirected||r.url&&r.url!==url||!r.body)throw Error('provider metadata unavailable');
 const rd=r.body.getReader(),out=[];let n=0;
 try{for(;;){const {value,done}=await rd.read();if(done)break;n+=value.byteLength;if(n>128*1024){await rd.cancel();throw Error('provider metadata too large')}out.push(value)}}finally{rd.releaseLock()}
 const bytes=new Uint8Array(n);let at=0;for(const v of out){bytes.set(v,at);at+=v.length}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).data;
}
export async function readOpenRouterFreeVoiceRoute(env,fetcher=fetch){
 const k=env.OPENROUTER_API_KEY;
 if(env.KANTENT_CURRENT_VOICE_PROVIDER_STAGE!=='1'||typeof k!=='string'||k.trim()!==k||!k)return null;
 try{
  const [a,m]=await Promise.all([read(fetcher,ACCOUNT,k),read(fetcher,PRICES)]);
  const q=a?.free_model_daily_requests;
  if(!q||![q.used,q.remaining,q.limit].every(Number.isSafeInteger)||q.used<0||q.remaining<1||q.limit<1||q.used+q.remaining!==q.limit)return null;
  if(m?.id!==MODEL||!Array.isArray(m.endpoints)||!m.endpoints.length||m.endpoints.length>64)return null;
  // Model cannot select a billable endpoint: require zero for *every* advertised price.
  if(!m.endpoints.some(x=>x?.status===0)||!m.endpoints.every(x=>{
   const p=x?.pricing;if(!p||typeof p!=='object'||Array.isArray(p)||!Object.hasOwn(p,'prompt')||!Object.hasOwn(p,'completion'))return false;
   return Object.entries(p).every(([field,v])=>field==='discount'?typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1:((typeof v==='number'&&v===0)||(typeof v==='string'&&/^0(?:\.0+)?$/.test(v))));
  }))return null;
  const now=Date.now(),credentialFingerprint=await H(k),accountDigest=await H('openrouter-existing-key/'+credentialFingerprint);
  const routeEvidenceDigest=await H('fixed-provider-v1/openrouter/audio/speech/'+MODEL+'/zero-all-endpoints/no-paid-fallback');
  const receiptSha256=await H(JSON.stringify([accountDigest,credentialFingerprint,routeEvidenceDigest]));
  const providerReadbackSha256=await H(JSON.stringify({receiptSha256,time:now,used:q.used,limit:q.limit,remaining:q.remaining}));
  return {kind:'verified-existing-openrouter-zero-incremental-cost-v1',proofSource:'existing-provider-account-readback',existingAuthorized:true,accountDigest,credentialFingerprint,providerReadbackSha256,receiptSha256,checkedAtMs:now,expiresMs:now+90000,routes:['ru-RU','uz-UZ'].map(locale=>({locale,model:MODEL,method:'openrouter-tts-v1',maximumAdditionalCostMicros:0,routeEvidenceDigest}))};
 }catch{return null}
}
