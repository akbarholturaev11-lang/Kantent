/** Keep one unapproved render through normal artifact invalidation. Never cache
 * captions, metadata, a cover or any approval. All final files are reverified. */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {digest} from "./ai-operations.mjs";

async function hash(file){
  const h=createHash("sha256");
  for await(const bytes of createReadStream(file))h.update(bytes);
  return h.digest("hex");
}
async function tree(root,dir,select=()=>true){
  const files=await fs.readdir(path.join(root,dir),{recursive:true,withFileTypes:true});
  const paths=files.filter(f=>!f.isDirectory()&&select(f.name)).map(f=>path.relative(root,path.join(f.parentPath,f.name))).sort();
  const values=[];
  for(const name of paths)values.push([name,await hash(path.join(root,name))]);
  return values;
}
async function host(){
  const run=(name,args)=>execFileSync(name,args,{encoding:"utf8",timeout:10000,stdio:["ignore","pipe","pipe"]});
  const fonts=run("fc-list",["--format","%{file}\\n"]).trim().split("\n");
  if(!fonts[0])throw Error("No font inventory");
  const versions=[];
  for(const f of [...new Set(fonts)].sort()){
    const stat=await fs.stat(f);
    versions.push([f,stat.size,stat.mtimeMs,stat.ctimeMs]);
  }
  const browser=process.env.HSK_REMOTION_BROWSER_EXECUTABLE;
  return [os.release(),process.platform,process.arch,process.version,run("ffmpeg",["-version"]),
    browser?await hash(browser):"remotion-default",versions];
}

export async function renderInputHash(root,props,options,getHost=host){
  // Live-event props are the compiled timeline. The separate cover is absent.
  if(!props.length||!props.every(p=>p.motionVersion===3&&p.liveEvents))return null;
  const references=new Set();
  const scan=value=>{
    if(typeof value==="string"&&/\.(mp3|mp4|wav|m4a|aac|ogg|webm|png|jpe?g|webp|gif|svg|woff2?|ttf|otf)$/i.test(value))
      references.add(value.replace(/^public\//,""));
    else if(value&&typeof value==="object")Object.values(value).forEach(scan);
  };
  scan(props);
  const publicDir=path.join(root,"public"),assets=[];
  for(const name of [...references].sort()){
    const file=path.resolve(publicDir,name);
    if(!file.startsWith(publicDir+path.sep))return null;
    assets.push([name,await hash(file)]);
  }
  const inputs=["package-lock.json","remotion.config.ts","content/visual-system.json","content/meaning-visuals.json",
    "content/semantic-visual-system.json","content/characters/hsk-ai-characters.json"];
  for(const name of inputs)assets.push([name,await hash(path.join(root,name))]);
  return digest([props,options,assets,await getHost(),await tree(root,"src"),
    await tree(root,"scripts",f=>f.endsWith(".mjs")&&!f.endsWith(".test.mjs")),
    await tree(root,"public/branding"),await tree(root,"public/sfx")]);
}

export async function retainDraft(folder,outputs){
  const memo={};
  try{
    const status=JSON.parse(await fs.readFile(path.join(folder,"status.json"),"utf8"));
    if(status.stage!=="rendered-pending-owner-approval"||!status.renderInputSha256||status.publicationAuthorized)return memo;
    const registered=status.platformPackages;
    if(!Object.keys(outputs).every(key=>registered?.[key]?.video===outputs[key]&&/^[\da-f]{64}$/.test(registered[key].videoSha256)))return memo;
    memo.dir=await fs.mkdtemp(path.join(folder,".previous-render-"));
    const files={};
    for(const [platform,video] of Object.entries(outputs)){
      const sha=registered[platform].videoSha256;
      if(!(await fs.lstat(video)).isFile()||await hash(video)!==sha)throw Error("Previous video changed");
      const file=path.join(memo.dir,sha+".mp4");
      if(!Object.values(files).some(f=>f.sha===sha))await fs.copyFile(video,file,fs.constants.COPYFILE_FICLONE);
      files[platform]={file,sha};
    }
    memo.previous={files,key:status.renderInputSha256,renderedAt:status.renderedAt??status.updatedAt};
  }catch{
    // An absent or corrupt draft is a cache miss. Never trust its registration.
    await discardDraft(memo);
  }
  return memo;
}

export async function discardDraft(memo){
  if(memo.dir)await fs.rm(memo.dir,{recursive:true,force:true});
  delete memo.dir;
  delete memo.previous;
}

export async function reuseDraft(memo,key,outputs,verify){
  if(!key||memo.previous?.key!==key)return false;
  try{
    for(const platform of Object.keys(outputs)){
      const {file,sha}=memo.previous.files[platform];
      if(await hash(file)!==sha)return false;
      await verify(file,platform);
    }
  }catch{return false;}
  for(const [platform,dest] of Object.entries(outputs)){
    const {file,sha}=memo.previous.files[platform];
    await fs.mkdir(path.dirname(dest),{recursive:true});
    await fs.copyFile(file,dest,fs.constants.COPYFILE_FICLONE);
    if(await hash(dest)!==sha)throw Error("Restored video changed during copy");
  }
  memo.reused=true;
  memo.renderedAt=memo.previous.renderedAt;
  return true;
}
