import fs from "node:fs/promises";
import path from "node:path";
import {APPROVED_PUBLICATION_PLATFORMS} from "./publication-policy.mjs";
const PREFIX=".cloud-typography-v1";
const RANDOM=/^[a-f0-9]{32}$/u;
const verifiedPlans=new WeakSet();
const fail=message=>{throw Error("Cloud typography workspace: "+message);};
const stat=async file=>{try{return await fs.lstat(file);}catch(error){if(error.code==="ENOENT")return null;throw error;}};
const canonicalPath=value=>typeof value==="string"&&path.isAbsolute(value)&&path.normalize(value)===value&&!value.endsWith(path.sep);
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
async function directory(file,optional=false){
  const current=await stat(file);
  if(!current&&optional)return null;
  if(!current||!current.isDirectory()||current.isSymbolicLink()||await fs.realpath(file)!==file)fail("not a real contained directory: "+file);
  return current;
}
async function absent(file){
  if(await stat(file))fail("destination already exists or is a symlink: "+file);
}
/** Only resource knobs needed by the isolated parity job. Reject overrides of
 * props, output, overwrite, environment, public dirs, codec and frame ranges.
 */
export function validateCloudRenderOptions(options){
  if(!Array.isArray(options))fail("render options must be an array");
  const seen=new Set(), safe=[];
  for(let i=0;i<options.length;i++){
    if(typeof options[i]!=="string")fail("invalid render option");
    const match=/^--(concurrency|log)(?:=(.+))?$/u.exec(options[i]);
    if(!match||seen.has(match[1]))fail("unsupported or duplicate render option");
    const value=match[2]??options[++i];
    if(typeof value!=="string"||(match[1]==="concurrency"?!/^[1-4]$/u.test(value):!/^(error|warn|info|verbose|trace)$/u.test(value)))fail("invalid render option value");
    seen.add(match[1]);safe.push("--"+match[1]+"="+value);
  }
  return safe;
}
/** Validate every caller-controlled path before any write. The caller must
 * provide an unpredictable fresh 128-bit root name, not an existing folder.
 * Paths are absolute and exactly the expected canonical spelling.
 */
export async function planCloudTypographyWorkspace({projectRoot,workDir,outputs,platforms,renderOptions=[]}){
  const root=await fs.realpath(projectRoot);
  const review=path.join(root,"review"), base=path.join(review,PREFIX);
  if(!canonicalPath(workDir)||path.basename(workDir)!=="work")fail("workDir must be the dedicated absolute work directory");
  const session=path.dirname(workDir), id=path.basename(session), artifacts=path.join(session,"artifacts");
  if(!RANDOM.test(id)||path.dirname(session)!==base)fail("expected fresh review/"+PREFIX+"/<32 lowercase hex>/work");
  if(!Array.isArray(platforms)||!platforms.includes("instagram")||new Set(platforms).size!==platforms.length||
     platforms.some(p=>!APPROVED_PUBLICATION_PLATFORMS.includes(p)))fail("invalid platform keys");
  if(!outputs||typeof outputs!=="object"||Array.isArray(outputs)||Object.keys(outputs).length!==platforms.length||
     platforms.some(p=>!Object.hasOwn(outputs,p)))fail("outputs must match platform keys exactly");
  const expected=Object.fromEntries(platforms.map(p=>[p,path.join(artifacts,p+".mp4")]));
  for(const p of platforms)if(!canonicalPath(outputs[p])||outputs[p]!==expected[p])fail("output must be its exact dedicated artifact path: "+p);
  const safeOptions=validateCloudRenderOptions(renderOptions);
  // A dangling symlink also counts as an existing path. Reject ancestor
  // symlinks before touching the namespace, and reject *any* prior session.
  await directory(review,true);await directory(base,true);await absent(session);
  const plan=Object.freeze({root,review,base,session,workDir,artifacts,outputs:Object.freeze(expected),renderOptions:Object.freeze(safeOptions)});
  verifiedPlans.add(plan);
  return plan;
}
/** Claim a new isolated directory exclusively; never reuse a prior attempt.
 * Keep exact directory identities and re-check before each candidate operation.
 * This prevents ordinary races / replaced aliases; execution is still trusted
 * same-process orchestration, not a security sandbox against same-UID code.
 */
export async function claimCloudTypographyWorkspace(plan){
  if(!verifiedPlans.has(plan))fail("claim requires the exact validated plan");
  const ensure=async file=>{
    try{await fs.mkdir(file,{mode:0o700});}
    catch(error){if(error.code!=="EEXIST")throw error;}
    return directory(file);
  };
  await directory(plan.root);
  const review=await ensure(plan.review);
  const base=await ensure(plan.base);
  if(!same(await directory(plan.review),review))fail("review directory changed before claim");
  await absent(plan.session);
  // mkdir without recursive/existing allowance is the single attempt claim.
  await fs.mkdir(plan.session,{mode:0o700});
  const session=await directory(plan.session);
  await fs.mkdir(plan.workDir,{mode:0o700});
  await fs.mkdir(plan.artifacts,{mode:0o700});
  const work=await directory(plan.workDir), artifacts=await directory(plan.artifacts);
  const check=async()=>{
    for(const [file,original] of [[plan.review,review],[plan.base,base],[plan.session,session],[plan.workDir,work],[plan.artifacts,artifacts]]){
      if(!same(await directory(file),original))fail("directory identity changed: "+file);
    }
  };
  const assertFresh=async file=>{
    if(!canonicalPath(file)||![plan.workDir,plan.artifacts].includes(path.dirname(file)))fail("outside isolated attempt directories");
    if(path.dirname(file)===plan.artifacts&&!Object.values(plan.outputs).includes(file))fail("unknown artifact target");
    await check();await absent(file);
  };
  const assertFile=async file=>{
    if(!canonicalPath(file)||![plan.workDir,plan.artifacts].includes(path.dirname(file)))fail("outside isolated attempt directories");
    await check();
    const entry=await stat(file);
    if(!entry||!entry.isFile()||entry.isSymbolicLink()||entry.nlink!==1||await fs.realpath(file)!==file)fail("expected exclusive regular output file: "+file);
  };
  return Object.freeze({check,assertFresh,assertFile});
}
