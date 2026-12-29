// Node side verified streaming write into a disposable private workspace.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const fail=x=>{throw Error(x)};
export async function writeVerifiedFile({file,source,bytes,sha256,replace=false,maxBytes=512*1024*1024}){
 if(!path.isAbsolute(file)||!Number.isSafeInteger(bytes)||bytes<0||bytes>maxBytes||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))fail('private-file-descriptor');
 const input=source instanceof Uint8Array?[source]:source;
 if(!input||typeof input[Symbol.asyncIterator]!=='function'&&typeof input[Symbol.iterator]!=='function')fail('private-file-source');
 const dir=path.dirname(file);await fs.mkdir(dir,{recursive:true,mode:0o700});
 const tmp=path.join(dir,'.kantent-stream-'+randomUUID()),h=createHash('sha256');let count=0,fd;
 try{
  fd=await fs.open(tmp,'wx',0o600);
  for await(const chunk of input){
   if(!(chunk instanceof Uint8Array)||count+chunk.byteLength>bytes)fail('private-file-size');
   h.update(chunk);count+=chunk.byteLength;await fd.writeFile(chunk);
  }
  if(count!==bytes||h.digest('hex')!==sha256)fail('private-file-hash');
  await fd.close();fd=null;
  // A trusted base file can be replaced only in the ephemeral workspace.
  // Private staged immutable uploads use exclusive hardlink then unlink temp.
  if(replace){const prior=await fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(prior&&(!prior.isFile()||prior.isSymbolicLink()))fail('private-file-boundary');await fs.rename(tmp,file)}
  else await fs.link(tmp,file);
  return {bytes,sha256};
 }finally{if(fd)await fd.close();await fs.unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e})}
}
