/** Product-owned aggregates. Raw events stay in their own repositories. */
import {validatePublicationMapping} from "./content-attribution.mjs";
import fs from "node:fs";
import path from "node:path";

import {validateAggregate,knownProduct,validCampaignCode as code} from './product-aggregate-contract.mjs';
export {validateAggregate};
export const ratio=(a,b)=>({numerator:a,denominator:b,value:a===null||!b?null:a/b,
  reason:a===null||b===null?"unavailable":!b?"zero-denominator":null});

// Called with an authenticated, product-local binding store. Never use titles, filenames or an MP4 as a key.
export function attribution(refs,bindings){
  const unknown={level:"unknown",campaign:null,source:null};
  if(!Array.isArray(refs)||!refs.length||refs.some(r=>!code(r)))return unknown;
  const candidates=[];
  for(const r of new Set(refs)){
    const rows=bindings.filter(b=>b.link===r);
    if(!rows.length||rows.some(b=>!b.verified||!code(b.campaign)))return unknown;
    candidates.push(...rows);
  }
  const [first]=candidates;
  if(candidates.some(x=>x.campaign!==first.campaign))return unknown;
  const campaign=first.campaign;
  if(candidates.every(x=>x.profile===first.profile&&code(x.profile)))return {level:"profile",campaign,source:first.profile};
  if(candidates.every(x=>!x.profile&&x.platform&&x.account&&x.postId&&x.revision&&code(x.source)&&
      ["postId","platform","account","revision","source"].every(k=>x[k]===first[k])))
    return {level:"post",campaign,source:first.source};
  return {level:"campaign",campaign,source:null};
}

export function outcome(a,product,now=new Date()){
  validateAggregate(a,product);
  const {revision,from,until,asOf,level,campaign,source,counts:c}=a;
  const base={product,revision,from,until,asOf,level,campaign,source};
  if(Date.parse(asOf)>now.valueOf())throw Error("Rejected product aggregate");
  if(!a.complete||asOf<until||now.valueOf()-Date.parse(asOf)>86400000)
    return {...base,outcome:null,reason:"incomplete-or-stale"};
  if(product==="shop"){
    const margin=[c.revenueMinor,c.returnedMinor,c.costMinor].includes(null)?null:c.revenueMinor-c.returnedMinor-c.costMinor;
    if(margin!==null&&!Number.isSafeInteger(margin))throw Error("Rejected product aggregate");
    return {...base,outcome:{...c,conversion:ratio(c.convertedRequests,c.requests),currency:"TJS",marginMinor:margin,
      reason:margin===null?"missing-revenue-refund-or-cost":null}};
  }
  return {...base,outcome:{...c,activation:ratio(c.firstLesson,c.learners),practice:ratio(c.testCompleted,c.firstLesson),
    returnDay7:ratio(c.d7,c.d7Eligible),pro:ratio(c.firstPro,c.learners)}};
}

export function verifiedProductPost(root,result){
  try{
    const registry=JSON.parse(fs.readFileSync(path.join(root,"content","feedback","publications.json"),"utf8"));
    const matches=registry.records.filter(r=>validatePublicationMapping(r).length===0&&r.status==="published"&&r.content?.sourceHash&&r.platformPostId&&
      r.campaignRef===result.campaign&&r.sourceRef===result.source&&r.publishedAt&&r.publishedAt<result.until);
    return matches.length===1;
  }catch{return false;}
}

export function productResult(root,product,now){
  const unavailable=reason=>({product,outcome:null,reason});
  if(!knownProduct(product))return unavailable("invalid-product");
  const file=path.join(root,"review",".ai-control","outcomes",product+".json");
  try{
    const info=fs.lstatSync(file);
    if(!info.isFile()||info.size>4096)return unavailable("invalid-aggregate");
    const record=JSON.parse(fs.readFileSync(file,"utf8"));
    const result=outcome(record,product,now);
    // Never use an arbitrary file as proof of the link to a specific post.
    if(result.level==="post"){
      if(!verifiedProductPost(root,result))return unavailable("post-binding-unverified");
    }
    return result;
  }catch(e){return unavailable(e.code==="ENOENT"?"verified-product-aggregate-required":"invalid-aggregate");}
}
