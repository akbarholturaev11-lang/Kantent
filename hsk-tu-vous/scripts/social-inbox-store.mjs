// PostgreSQL optimistic CAS adapter. A reservation is committed BEFORE the caller can send.
// A fresh load + revision-conditional UPDATE is atomic across processes/concurrent runners.
// No application DB credentials, automatic migrations, state reset, or default live connection.
import {isSafeState} from "./social-inbox-state.mjs";
const REV=/^(0|[1-9][0-9]{0,18})$/;
const MAX_BYTES=16*1024*1024;
const MAX_CONFLICTS=8;
const readSql="SELECT revision::text AS revision, payload FROM social_inbox.state WHERE singleton = 1";
const updateSql="UPDATE social_inbox.state SET payload = $1::jsonb, revision = revision + 1 WHERE singleton = 1 AND revision = $2::bigint RETURNING revision::text AS revision";

function safeError(){return new Error("private state unavailable or invalid");}
function checkPayload(s){
  if(!isSafeState(s))throw safeError();
  const str=JSON.stringify(s);
  if(Buffer.byteLength(str)>MAX_BYTES)throw safeError();
  return str;
}
export function createPostgresStore({query,privateDeploymentVerified=false}={}){
  if(typeof query!=="function"||privateDeploymentVerified!==true)throw safeError();
  async function read(){
    let r;
    try{r=await query(readSql,[]);}catch{throw safeError();}
    if(!Array.isArray(r?.rows)||r.rows.length!==1)throw safeError();
    const row=r.rows[0];
    if(typeof row.revision!=="string"||!REV.test(row.revision))throw safeError();
    checkPayload(row.payload);
    return {revision:row.revision,state:row.payload};
  }
  return Object.freeze({
    durablePrivateVerified:true,
    async transact(fn){
      for(let i=0;i<MAX_CONFLICTS;i++){
        const old=await read();
        const result=fn(structuredClone(old.state));
        if(!result||typeof result!=="object"||typeof result.status!=="string")throw safeError();
        if(!Object.hasOwn(result,"state"))return result;
        const payload=checkPayload(result.state);
        let updated;
        try{updated=await query(updateSql,[payload,old.revision]);}catch{throw safeError();}
        if(!Array.isArray(updated?.rows))throw safeError();
        if(updated.rows.length===0)continue; // conflict, re-read and re-evaluate
        if(updated.rows.length!==1||String(updated.rows[0].revision)!==(BigInt(old.revision)+1n).toString())throw safeError();
        return result; // DB committed; only now may caller proceed
      }
      throw safeError();
    },
  });
}
