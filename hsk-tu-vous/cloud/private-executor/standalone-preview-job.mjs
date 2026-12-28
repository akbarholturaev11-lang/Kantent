import {hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {STANDALONE,standalonePath,standaloneProjectOf,standaloneSpec} from './standalone-project-contract.mjs';
const enc=new TextEncoder();
export async function standaloneJobWeb({manifest,epoch,project}){
 const spec=standaloneSpec(project),s=await verifiedSnapshotWeb(manifest);
 if(!spec||!Number.isSafeInteger(epoch)||epoch<0)throw Error('standalone_job');
 const entries=s.value.entries.filter(e=>!e.deleted&&standalonePath(e.path)&&standaloneProjectOf(e.path)===project),prefix='videos/'+project+'/';
 const required=['index.html','package.json','hyperframes.json',...(spec.skill?['scripts/render.mjs']:[])];
 if(required.some(p=>!entries.some(e=>e.path===prefix+p))||!entries.some(e=>e.path.startsWith(prefix+'compositions/'))||!entries.some(e=>e.path.startsWith(prefix+'assets/')))throw Error('standalone_project_not_restored');
 const projectManifestSha256=await hashBytes(enc.encode(JSON.stringify(entries)));
 const request={tag:STANDALONE,ownerId:s.value.ownerId,epoch,project,engine:'hyperframes',version:spec.version,sourceRevision:s.value.sourceRevision,snapshotDigest:s.digest,projectManifestSha256};
 return {...request,digest:await hashBytes(enc.encode(JSON.stringify(request)))};
}
