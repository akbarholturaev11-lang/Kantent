// Private DO only. No URL, owner, credential or ref from tool input.
const ROOT='https://api.github.com/repos/akbarholturaev11-lang/Kantent';
const git=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v),hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const branch=v=>typeof v==='string'&&v.length<=160&&v.split('/').every(x=>/^[a-z0-9][a-z0-9_-]*$/i.test(x));
const deny=()=>{throw Error('git_source_unverified')};
async function read(fetcher,path,max,signal){
 const r=await fetcher(ROOT+path,{method:'GET',headers:{Accept:'application/vnd.github+json','User-Agent':'Kantent-Private-Source-Check'},redirect:'manual',signal});
 if(r.status!==200||!r.body||!/^application\/(?:vnd\.github\+)?json(?:;|$)/i.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length')||0)>max)deny();
 const s=r.body.getReader(),out=new Uint8Array(max);let n=0;
 try{for(;;){const p=await s.read();if(p.done)break;if(n+p.value.byteLength>max){await s.cancel();deny()}out.set(p.value,n);n+=p.value.byteLength}}finally{s.releaseLock()}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out.subarray(0,n)));
}
export async function attestCurrentGitHubSource({config,expected,fetcher=fetch,clock=Date.now}={}){
 try{
  if(!config||!expected||expected.mode!=='private-preview'||!git(config.releaseCommit)||!branch(config.branch)||!hex(config.releaseDigest)||!hex(expected.snapshotDigest)||
    expected.releaseCommit!==config.releaseCommit||expected.releaseDigest!==config.releaseDigest)deny();
  const signal=AbortSignal.timeout(10000);
  async function ref(b){const r=await read(fetcher,'/git/ref/heads/'+b.split('/').map(encodeURIComponent).join('/'),8192,signal);
   if(r.ref!=='refs/heads/'+b||r.object?.type!=='commit'||!git(r.object.sha))deny();return r.object.sha}
  const m=await ref('main'),h=config.branch==='main'?m:await ref(config.branch);
  if(h!==config.releaseCommit)deny();
  if(m!==h){
   // GitHub only includes the changed-file diff on page one. Never read it.
   const c=await read(fetcher,'/compare/'+m+'...'+h+'?per_page=1&page=2',262144,signal);
   if(c.base_commit?.sha!==m||c.merge_base_commit?.sha!==m||c.status!=='ahead'||c.behind_by!==0||!Number.isSafeInteger(c.ahead_by)||c.ahead_by<1)deny();
  }
  return{kind:'github-main-source-readback',branch:config.branch,remoteMainSha:m,remoteBranchSha:h,releaseCommit:h,releaseDigest:config.releaseDigest,snapshotDigest:expected.snapshotDigest,mainAncestorVerified:true,checkedAtMs:clock()};
 }catch{deny()}
}
