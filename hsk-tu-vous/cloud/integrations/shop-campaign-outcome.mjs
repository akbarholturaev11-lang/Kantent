import {validateAggregate} from '../../scripts/product-aggregate-contract.mjs';

const url='https://shop.hskai.app/internal/kantent/campaign-outcomes/';
const unavailable=()=>{throw Error('shop_campaign_outcome_unavailable')};

export async function readShopCampaignOutcome({experimentId,token,fetcher=fetch,now=Date.now()}={}) {
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||typeof experimentId!=='string'||!/^exp_[A-Za-z0-9_-]{6,60}$/.test(experimentId))return unavailable();
 try {
  const r=await fetcher(url+experimentId,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(r.status!==200||!(r.headers.get('content-type')||'').toLowerCase().startsWith('application/json')||!r.body||Number(r.headers.get('content-length')||0)>4096)return unavailable();
  const rd=r.body.getReader();let n=0;const raw=new Uint8Array(4096);
  try {for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>raw.byteLength){await rd.cancel();return unavailable()}raw.set(value,n-value.byteLength)}}finally{rd.releaseLock()}
  const a=validateAggregate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(0,n))),'shop');
  // This source only attests campaign-level summaries for a completed experiment.
  if(a.level!=='campaign'||a.source!==null||a.asOf<a.until||Date.parse(a.asOf)>now)return unavailable();
  return {source:'shop',experimentId,aggregate:a,freshness:now-Date.parse(a.asOf)>86400000?'historical':'current'};
 }catch{return unavailable()}
}
