/** Shared strict product-owned aggregate contract: no filesystem or network. */
const names={
  shop:["requests","convertedRequests","sales","refunds","revenueMinor","returnedMinor","costMinor"],
  "hsk-ai":["learners","firstLesson","testCompleted","d7Eligible","d7","firstPro","renewals"],
};
const levels=["post","campaign","profile","unknown"];
const fail=()=>{throw Error("Rejected product aggregate");};
const exact=(v,keys)=>{
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail();
};
const code=v=>typeof v==="string"&&/^[a-z][a-z0-9-]{1,39}$/.test(v)&&!/[0-9]{6}/.test(v);
const utc=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function validateAggregate(a,product){
  if(!Object.hasOwn(names,product))fail();
  exact(a,["version","product","revision","from","until","asOf","campaign","source","level","counts","complete"]);
  if(a.version!==1||a.product!==product||!Number.isSafeInteger(a.revision)||a.revision<1||
     ![a.from,a.until,a.asOf].every(utc)||a.from>=a.until||a.asOf<a.from||
     typeof a.complete!=="boolean"||!levels.includes(a.level)||
     (a.level==="unknown"?(a.campaign!==null||a.source!==null):
       (!code(a.campaign)||(a.level==="campaign"?a.source!==null:!code(a.source)))))fail();
  exact(a.counts,names[product]);
  for(const n of Object.values(a.counts))if(n!==null&&(!Number.isSafeInteger(n)||n<0))fail();
  const c=a.counts;
  const pairs=product==="shop"?[["convertedRequests","requests"],["convertedRequests","sales"]]:
    [["firstLesson","learners"],["testCompleted","firstLesson"],["d7","d7Eligible"],["d7Eligible","learners"],["firstPro","learners"]];
  if(pairs.some(([n,d])=>c[n]!==null&&c[d]!==null&&c[n]>c[d]))fail();
  return a;
}

export const knownProduct=product=>Object.hasOwn(names,product);
export {code as validCampaignCode};
