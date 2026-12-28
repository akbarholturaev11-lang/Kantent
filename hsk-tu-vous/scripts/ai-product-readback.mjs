/** The invoking agent authenticates the product read. Only its aggregate enters Kantent. */
import path from "node:path";
import {validateAggregate,productResult,verifiedProductPost} from "./ai-outcomes.mjs";
import {atomicJson,optionalJson,withPublicationLock} from "./publication-control.mjs";
import {digest} from "./ai-operations.mjs";
import {validatePublicationMapping} from "./content-attribution.mjs";

export function publicationCoverage(records,{from,until}){
  const inside=r=>Date.parse(r.publishedAt)>=Date.parse(from)&&Date.parse(r.publishedAt)<Date.parse(until);
  const rows=records.filter(r=>r.status==="published"&&inside(r));
  const mapped=rows.filter(r=>validatePublicationMapping(r).length===0&&r.campaignRef&&r.sourceRef);
  return {from,until,published:rows.length,mapped:mapped.length,unknown:rows.length-mapped.length};
}
export async function saveProductReadback(root,product,aggregate,{authenticated=false,now=new Date()}={}){
  if(authenticated!==true)throw Error("Authenticated product read required");
  validateAggregate(aggregate,product);
  if(Date.parse(aggregate.asOf)>now.valueOf())throw Error("Product result is from the future");
  const dir=path.join(root,"review/.ai-control/outcomes"),name=path.join(dir,product+".json");
  return withPublicationLock(dir,async()=>{
    const prior=optionalJson(name);
    if(prior){
      if(digest(prior)===digest(aggregate))return {status:"unchanged",result:productResult(root,product,now)};
      if(prior.asOf>aggregate.asOf)throw Error("Older product readback");
      if(prior.asOf===aggregate.asOf)throw Error("Conflicting product readback");
      if(prior.from===aggregate.from&&prior.until===aggregate.until&&prior.campaign===aggregate.campaign&&prior.revision>aggregate.revision)
        throw Error("Older product revision");
    }
    if(aggregate.level==="post"&&!verifiedProductPost(root,aggregate))throw Error("Product post binding unverified");
    atomicJson(name,aggregate);
    return {status:"saved",result:productResult(root,product,now)};
  },{recover:true});
}
