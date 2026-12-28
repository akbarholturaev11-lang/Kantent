/** Read the existing authenticated Support export. No messages or replies. */
import path from "node:path";
import fs from "node:fs";
import {validateSocialFeedback} from "./social-inbox-feedback.mjs";
import {atomicJson,optionalJson} from "./publication-control.mjs";
import {digest} from "./ai-operations.mjs";

const DAY=86400000;
const file=root=>path.join(root,"review/.ai-control/support/weekly.json");
export function supportWindow(now=new Date()){
  const end=Math.floor((now.valueOf()-3*3600000)/DAY)*DAY;
  const expectedEnd=new Date(end).toISOString();
  return {expectedEnd,days:7,objectKey:"private-social-feedback/v1/weekly/"+new Date(end-DAY).toISOString().slice(0,10)+".json"};
}
export function saveSupportReadback(root,report,{authenticated=false,now=new Date()}={}){
  const window=supportWindow(now);
  validateSocialFeedback(report,{authenticated,expectedEnd:window.expectedEnd,days:7,now:now.valueOf()});
  const previous=optionalJson(file(root)),key=digest(report);
  if(previous?.key===key)return {status:"unchanged"};
  if(previous&&(previous.report.generatedAt>report.generatedAt||
    (previous.report.generatedAt===report.generatedAt&&previous.key!==key)))throw Error("Conflicting Support export");
  atomicJson(file(root),{version:1,key,objectKey:window.objectKey,report});
  return {status:"saved"};
}
export function readSupportFeedback(root,now=new Date()){
  try{
    const name=file(root),stat=fs.lstatSync(name);
    if(!stat.isFile()||stat.size>200000)throw Error("Invalid local report");
    const entry=optionalJson(name),window=supportWindow(now);
    if(entry.version!==1||entry.objectKey!==window.objectKey||entry.key!==digest(entry.report))throw Error("Stale local report");
    const validation={authenticated:true,expectedEnd:window.expectedEnd,days:7,now:now.valueOf()};
    validateSocialFeedback(entry.report,validation);
    return {report:entry.report,validation};
  }catch{return null;}
}
