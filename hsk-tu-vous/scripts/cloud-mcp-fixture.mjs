// Local loopback fixture only, NOT a deployable OAuth resource server.
// Wire subsets: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
// and https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
// Production must provide real issuer/signature/audience/revocation verification,
// resource metadata, durable rate limits and independently verified client auth.
import {validateJobRequest} from './cloud-job-protocol.mjs';
const LEGACY='2025-11-25', MODERN='2026-07-28';
const VERSIONS=[MODERN,LEGACY];
const MAX_BYTES=8192, MAX_OWNER=128, MAX_GLOBAL=120, MAX_PER_OWNER=30, WINDOW=60000;
const INFO={name:'kantent-cloud-fixture',version:'0.1.0'};
const META={'io.modelcontextprotocol/serverInfo':INFO};
const CAPABILITIES={tools:{listChanged:false}};
const CACHE={ttlMs:0,cacheScope:'private'};
const READ='jobs.read', PREPARE='jobs.prepare';
const HASH='^[a-f0-9]{64}$', GIT_HASH='^[a-f0-9]{40}$';
const OWNER=/^[a-zA-Z0-9_-]{1,96}$/;
const STATUS=new Set(['queued','running','paused','blocked','cancelled','review-ready']);
const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
const match=(x,r)=>typeof x==='string' && r.exec(x)?.[0]===x;
const strict=(x,req,opt=[])=>object(x) && req.every(k=>Object.hasOwn(x,k)) &&
  Object.keys(x).every(k=>req.includes(k)||opt.includes(k));
const schema=(properties,required=Object.keys(properties))=>({
  type:'object',properties,required,additionalProperties:false,
});
const str=(pattern)=>({type:'string',pattern});
const hashSchema=str(HASH);
const inputFields=schema(Object.fromEntries(['sourceSha256','voiceSha256','profileSha256','cueSha256','assetsSha256'].map(k=>[k,hashSchema])));
const prepareSchema=schema({
  version:{type:'integer',const:1},operation:{const:'prepare-review'},project:{const:'kantent'},
  episodeId:str('^[a-z0-9][a-z0-9-]{0,119}$'),locale:{enum:['ru','tg','uz']},
  sourceCommit:str(GIT_HASH),sourceTree:str(GIT_HASH),pipelineVersion:hashSchema,
  inputs:inputFields,approvalScope:{const:'review-only'},
});
const TOOLS=[
  {name:'health.get',description:'Local test only: no deployment or compute.',inputSchema:schema({}),annotations:{readOnlyHint:true}},
  {name:'jobs.get',description:'Read own preview job status, simulated only.',inputSchema:schema({digest:hashSchema}),annotations:{readOnlyHint:true}},
  {name:'jobs.prepare',description:'Create or reuse own review-only fixture job metadata; never runs or publishes.',inputSchema:prepareSchema,annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}},
];
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json',...extra}});
const error=(status,id,code,message,data)=>json(status,{jsonrpc:'2.0',id,error:{code,message,...(data?{data}:{})}});
const ok=(id,result,modern)=>json(200,{jsonrpc:'2.0',id,result:{...result,...(modern?{_meta:META}:{})}});
const plain=(status,msg,extra={})=>json(status,{error:msg},extra);
const unauthorized=()=>plain(401,'unauthorized',{'WWW-Authenticate':'Bearer realm="kantent-local-fixture"'});
const toolError=(id,modern)=>ok(id,{isError:true,content:[{type:'text',text:'Tool rejected or unavailable.'}]},modern);
const validId=id=>Number.isSafeInteger(id)&&id>=0 || match(id,/^[a-zA-Z0-9_.:-]{1,64}$/);
function publicRow(row) {
  if (!object(row)||!match(row.digest,/^[a-f0-9]{64}$/)||!STATUS.has(row.status)) throw Error('safe_output_invalid');
  // Construct allowlist; never serialize private request, fence, lease, owner,
  // attempts, manifests or worker credentials to an MCP caller.
  return {digest:row.digest,status:row.status,receiptMode:'simulated',executionEnabled:false};
}
async function readBounded(req) {
  const declared=req.headers.get('content-length');
  if (declared!==null && (!match(declared,/^[0-9]{1,8}$/)||Number(declared)>MAX_BYTES)) throw Error('too_large');
  const reader=req.body?.getReader(); if (!reader) throw Error('invalid_json');
  const chunks=[];let total=0;
  try {
    while (true) {
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>MAX_BYTES){void reader.cancel().catch(()=>{});throw Error('too_large');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
  catch{throw Error('invalid_json');}
}
function decodeName(v) {
  if(v?.startsWith('=?base64?')&&v.endsWith('?=')) {
    const encoded=v.slice(9,-2);
    if(!match(encoded,/^[A-Za-z0-9+/]{1,512}={0,2}$/))return null;
    try {
      const binary=atob(encoded);
      if(btoa(binary)!==encoded)return null;
      return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
    }catch{return null;}
  }
  return v;
}
function protocol(header,body) {
  const meta=body.params?._meta;
  const modern=header!==null&&header!==LEGACY || object(meta) && Object.hasOwn(meta,'io.modelcontextprotocol/protocolVersion');
  if(modern){
    if(!object(meta)||header!==meta['io.modelcontextprotocol/protocolVersion']||
        !object(meta['io.modelcontextprotocol/clientCapabilities']))return {error:-32020};
    if(header!==MODERN)return {error:-32022};
    return {modern:true};
  }
  if(body.method==='initialize') {
    if(header!==null&&header!==LEGACY)return {error:-32020};
    return {modern:false};
  }
  if(header!==LEGACY)return {error:-32020};
  return {modern:false};
}

/** Explicit local fixture construction. The injected verifyBearer MUST be a
 * test fixture. It returns already-verified claims; no token parsing/introspection
 * is implemented here. There is deliberately no production flag or default key.
 */
export function createFixtureMcpHandler({fixtureOnly=false, endpoint, expectedIssuer,
  verifyBearer, store, allowedOrigins=[], clock=Date.now}={}) {
  let url;try{url=new URL(endpoint);}catch{}
  const configured=fixtureOnly===true&&url?.protocol==='http:'&&url.hostname==='127.0.0.1'&&
    !!url.port&&url.pathname==='/mcp'&&!url.search&&!url.hash&&!url.username&&!url.password&&
    typeof expectedIssuer==='string'&&expectedIssuer.length>0&&expectedIssuer.length<=256&&
    typeof verifyBearer==='function'&&typeof store?.prepare==='function'&&typeof store?.get==='function'&&
    Array.isArray(allowedOrigins)&&allowedOrigins.every(o=>typeof o==='string'&&o.length<=256);
  let windowStart=-1, total=0,lastTime=0;
  const counts=new Map();
  function limiter(now,key) {
    if(!Number.isSafeInteger(now)||now<lastTime)return false;
    lastTime=now;
    const start=Math.floor(now/WINDOW)*WINDOW;
    if(start!==windowStart){windowStart=start;total=0;counts.clear();}
    if(key===undefined){if(total>=MAX_GLOBAL)return false;total++;return true;}
    if(!counts.has(key)&&counts.size>=MAX_OWNER)return false;
    const count=counts.get(key)||0;
    if(count>=MAX_PER_OWNER)return false;
    counts.set(key,count+1);return true;
  }
  return async req=>{
    if(!configured)return plain(503,'fixture_not_configured');
    if(req.url!==url.href)return plain(404,'not_found');
    const origin=req.headers.get('origin');
    if(origin!==null&&!allowedOrigins.includes(origin))return plain(403,'origin_denied');
    const now=clock();
    if(!limiter(now))return plain(429,'rate_limited',{'Retry-After':'60'});
    const auth=req.headers.get('authorization');
    if(!match(auth,/^Bearer [A-Za-z0-9._~+\/-]{1,2048}={0,2}$/))return unauthorized();
    let claims;
    try{claims=await verifyBearer(auth.slice(7));}catch{return unauthorized();}
    const verifiedTime=clock();
    if(!object(claims)||claims.verified!==true||claims.revoked!==false||
       claims.issuer!==expectedIssuer||claims.audience!==url.href||
       !Number.isSafeInteger(verifiedTime)||verifiedTime<now||
       !Number.isSafeInteger(claims.expiresAtMs)||claims.expiresAtMs<=verifiedTime||
       !match(claims.ownerId,OWNER)||!Array.isArray(claims.scopes)||claims.scopes.length>8||
       !claims.scopes.every(s=>typeof s==='string'&&s.length<=64))return unauthorized();
    if(!limiter(verifiedTime,claims.ownerId))return plain(429,'rate_limited',{'Retry-After':'60'});
    const canRead=claims.scopes.includes(READ),canPrepare=claims.scopes.includes(PREPARE);
    if(!canRead&&!canPrepare)return plain(403,'scope_denied');
    if(req.method!=='POST')return plain(405,'method_not_allowed',{'Allow':'POST'});
    if(req.headers.has('mcp-session-id'))return plain(400,'sessions_not_supported');
    if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
      return plain(415,'content_type_required');
    const accept=(req.headers.get('accept')||'').split(',').map(x=>x.split(';')[0].trim().toLowerCase());
    if(!accept.includes('application/json')||!accept.includes('text/event-stream'))return plain(406,'accept_required');
    let body;
    try{body=await readBounded(req);}catch(e){return e.message==='too_large'?plain(413,'body_too_large'):error(400,null,-32700,'Parse error');}
    if(!strict(body,['jsonrpc','method'],['id','params'])||body.jsonrpc!=='2.0'||typeof body.method!=='string'||
      body.method.length>64||Object.hasOwn(body,'id')&&!validId(body.id)||
      Object.hasOwn(body,'params')&&!object(body.params))return error(400,null,-32600,'Invalid request');
    const id=body.id??null, params=body.params??{};
    const p=protocol(req.headers.get('mcp-protocol-version'),body);
    if(p.error===-32022)return error(400,id,-32022,'Unsupported protocol version',{supported:VERSIONS});
    if(p.error)return error(400,id,p.error,'Header mismatch');
    const modern=p.modern;
    if(modern&&(req.headers.get('mcp-method')!==body.method||
      (body.method==='tools/call'&&decodeName(req.headers.get('mcp-name'))!==params.name)))
      return error(400,id,-32020,'Header mismatch');
    if(!Object.hasOwn(body,'id')){
      if(!modern&&body.method==='notifications/initialized'&&strict(params,[]))
        return new Response(null,{status:202,headers});
      return plain(400,'notification_not_supported');
    }
    const allowedMeta=modern?['_meta']:['_meta']; // metadata ignored for all authority
    switch(body.method) {
      case 'initialize':
        if(modern)return error(404,id,-32601,'Method not found');
        if(!strict(params,['protocolVersion','capabilities','clientInfo'],['_meta'])||
          typeof params.protocolVersion!=='string'||!object(params.capabilities)||!object(params.clientInfo))
          return error(400,id,-32602,'Invalid params');
        return ok(id,{protocolVersion:LEGACY,capabilities:CAPABILITIES,serverInfo:INFO},false);
      case 'server/discover':
        if(!modern)return error(404,id,-32601,'Method not found');
        if(!strict(params,[],allowedMeta))return error(400,id,-32602,'Invalid params');
        return ok(id,{supportedVersions:VERSIONS,capabilities:CAPABILITIES,...CACHE},true);
      case 'tools/list':
        if(!strict(params,[],allowedMeta))return error(400,id,-32602,'Invalid params');
        return ok(id,{tools:TOOLS.filter(t=>t.name==='jobs.prepare'?canPrepare:canRead),
          ...(modern?CACHE:{})},modern);
      case 'tools/call': {
        if(!strict(params,['name'],['arguments','_meta'])||typeof params.name!=='string'||
           Object.hasOwn(params,'arguments')&&!object(params.arguments))return error(400,id,-32602,'Invalid params');
        const arg=params.arguments??{};
        let output;
        try{
          if(params.name==='health.get'&&canRead&&strict(arg,[]))output={fixtureOnly:true,executionEnabled:false};
          else if(params.name==='jobs.get'&&canRead&&strict(arg,['digest'])&&match(arg.digest,/^[a-f0-9]{64}$/))
            output=publicRow(await store.get(claims.ownerId,arg.digest));
          else if(params.name==='jobs.prepare'&&canPrepare)
            output=publicRow(await store.prepare(claims.ownerId,validateJobRequest(arg)));
          else return toolError(id,modern);
        }catch{return toolError(id,modern);}
        return ok(id,{content:[{type:'text',text:JSON.stringify(output)}],structuredContent:output},modern);
      }
      case 'ping':
        if(!modern&&strict(params,[],allowedMeta))return ok(id,{},false);
        return error(404,id,-32601,'Method not found');
      default:return error(404,id,-32601,'Method not found');
    }
  };
}
