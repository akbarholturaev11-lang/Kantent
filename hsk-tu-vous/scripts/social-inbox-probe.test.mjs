import test from "node:test";
import assert from "node:assert/strict";
import {routes,resolveKey,probe,summarizePage,getJson} from "./social-inbox-probe.mjs";

const route={language:"ru",platform:"instagram",account:"@example",verifiedAccountId:"aaaaaaaaaaaaaaaaaaaaaaaa",credentialGroup:"ru-primary"};
const account={id:route.verifiedAccountId,platform:"instagram",username:"example",status:"connected",platformStatus:"active"};
const env={ZERNIO_RU_API_KEY:"test-secret"};
const page={data:[{accountId:route.verifiedAccountId,platform:"instagram",message:"private-data"}],meta:{accountsQueried:1,accountsFailed:0,failedAccounts:[]},pagination:{hasMore:true}};
const response=d=>({ok:true,json:async()=>d});

test("canonical routes including UZ have distinct IDs",()=>{
  const r=routes(); assert.equal(r.length,13); assert.equal(new Set(r.map(x=>x.verifiedAccountId)).size,r.length);
  const uz=r.filter(x=>x.language==="uz"); assert.equal(uz.length,2); assert.ok(uz.every(x=>x.credentialGroup==="uz-instagram-tiktok"));
  assert.equal(resolveKey("uz-instagram-tiktok",{ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY:"test"}).status,"ready");
  assert.equal(resolveKey("uz-instagram-tiktok",{ZERNIO_UZ_API_KEY:"legacy"}).status,"missing-key");
});
test("no cross-group fallback or conflicting keys",()=>{
  assert.equal(resolveKey("tg-primary",env).status,"missing-key");
  assert.equal(resolveKey("ru-primary",{...env,ZERNIO_API_KEY:"different"}).status,"conflicting-keys");
});
test("zero queried or skipped is not successful",()=>{
  for(const meta of [{accountsQueried:0,accountsFailed:0,failedAccounts:[]},{accountsQueried:1,accountsFailed:0,failedAccounts:[],accountsSkipped:[{}]},{accountsQueried:1,accountsFailed:1,failedAccounts:[{}]}]){
    assert.equal(summarizePage({status:"ok",data:{...page,meta}},route.verifiedAccountId).status,"coverage-unverified");
  }
});
test("mismatched account is blocked",async()=>{
  let calls=0;const result=await probe(route,env,async()=>{calls++;return response({...account,username:"other"})});
  assert.equal(result.status,"account-unverified");assert.equal(calls,1);
});
test("all calls GET and output excludes message and secret",async()=>{
  const calls=[];const result=await probe(route,env,async(url,opts)=>{
    calls.push(url.pathname);assert.equal(url.origin,"https://api.zernio.com");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
    return response(url.pathname.includes("/accounts/")?account:page);
  });
  assert.deepEqual(calls,["/v2/accounts/"+route.verifiedAccountId,"/v2/comments/posts","/v2/conversations"]);assert.equal(result.status,"sample-ok");
  assert.equal(result.comments.sampleCount,1);assert.equal(result.comments.hasMore,true);
  assert.ok(!JSON.stringify(result).includes("private-data"));assert.ok(!JSON.stringify(result).includes("test-secret"));
});
test("public-only platforms never query conversations",async()=>{
  let calls=0;const result=await probe({...route,platform:"youtube"},env,async(url)=>{
    calls++;return response(url.pathname.includes("/accounts/")?{...account,platform:"youtube"}:{...page,data:[{...page.data[0],platform:"youtube"}]});
  });
  assert.equal(calls,2);assert.equal(result.dm.status,"not-supported");
});
test("rate limit blocks DM call",async()=>{
  let calls=0;const result=await probe(route,env,async(url)=>{
    calls++;return url.pathname.includes("/accounts/")?response(account):{ok:false,status:429};
  });
  assert.equal(calls,2);assert.equal(result.dm.status,"rate-limited");
});
test("foreign records and unsafe upstream errors stay out of report",async()=>{
  assert.equal(summarizePage({status:"ok",data:{...page,data:[{accountId:"foreign"}]}},route.verifiedAccountId).status,"account-mismatch");
  assert.deepEqual(await getJson("accounts",{},"test-secret",async()=>{throw Error("private-data")}),{status:"transport-or-json-error"});
});
