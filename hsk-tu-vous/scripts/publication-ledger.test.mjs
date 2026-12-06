import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import { applyPublicationMappings, validatePublicationMapping } from "./content-attribution.mjs";
import { assertUnpostedComparison, assertReviewMediaMutable, creativeRecord, mergeLedger, reconcileProviderReadbacks, syncPublicationLedger, summarizeLocalPublications, connectedPublicationReceipt } from "./publication-ledger.mjs";

const identity = { id: "les-20261118", type: "lesson", language: "ru", sourceHash: "a".repeat(64) };
const episode = { experiment: { id: "lesson-opening-v1", arm: "A" }, hookExperiment: { id: "h-v2", formatId: "question" },
  storytelling: { pattern: "direct" }, motionDesignStyle: "explain-actions-v1",
  scenes: [{ id: "hook", kind: "hook", narration: "Попробуйте ответить." }, { id: "recap", kind: "example", narration: "Проверьте себя." }] };
const receipt = (over = {}) => ({ platform: "instagram", accountId: "acc1", accountName: "@hskai.app", zernioPostId: "6afbc4294a8ecfab59d2fdd2",
  platformPostId: null, status: "scheduled", approvalConfirmed: true, approvedAt: "2026-11-17T03:02:59.573Z", verifiedAt: "2026-11-17T03:04:11.249Z",
  contentIdentity: identity, videoSha256: "b".repeat(64), ctaExperimentId: "cta-v2", resultVerifiedBy: "Zernio GET /v1/posts/{id}", ...over });

function sandbox(platforms) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-"));
  const dir = path.join(root, "review", identity.id);
  fs.mkdirSync(path.join(root, "content", "feedback"), { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, "content", "experiments.json"), JSON.stringify({ experiments: [{ id: "lesson-opening-v1", arms: [{ id: "A", scriptBrief: "brief A" }] }] }));
  fs.writeFileSync(path.join(dir, "episode.json"), JSON.stringify(episode));
  fs.writeFileSync(path.join(dir, "publications.json"), JSON.stringify({ schemaVersion: 1, records: [{ platforms }] }));
  return root;
}

test("a verified receipt becomes a durable record with what was published and why", () => {
  const root = sandbox([receipt(), receipt({ platform: "tiktok", zernioPostId: "6afbc506660b23b40d686be9" }),
    receipt({ platform: "youtube", zernioPostId: "6afbc4ae86f07caca87ae669", approvalConfirmed: undefined })]);
  try {
    const result = syncPublicationLedger({ root, write: true });
    assert.equal(result.added.length, 2);
    assert.match(result.skipped[0].reason, /approval/u, "no recorded approval → skipped, never assumed");
    const [record] = JSON.parse(fs.readFileSync(path.join(root, "content/feedback/publications.json"), "utf8")).records;
    assert.equal(record.accountUsername, "hskai.app");
    assert.equal(record.platformPostId, null, "the native ID stays null until the provider returns it");
    assert.deepEqual([record.creative.experimentId, record.creative.arm, record.creative.hookText], ["lesson-opening-v1", "A", "Попробуйте ответить."]);
    assert.equal(record.creative.promptSha256.length, 64);
    assert.equal(syncPublicationLedger({ root, write: true }).written, false, "a second run changes nothing");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a post ID is never re-assigned; only its status and native ID are updated", () => {
  const mapping = { content: identity, platform: "instagram", accountId: "acc1", accountUsername: "hskai.app", zernioPostId: "6afbc4294a8ecfab59d2fdd2",
    platformPostId: null, status: "scheduled", videoSha256: "b".repeat(64), approvedVideoSha256: "b".repeat(64),
    approvedAt: "2026-11-17T03:00:00Z", verifiedAt: "2026-11-17T03:04:00Z", source: { provider: "Zernio", endpoint: "GET" } };
  assert.deepEqual(validatePublicationMapping(mapping), []);
  const { registry } = mergeLedger({ records: [] }, [mapping]);
  const updated = mergeLedger(registry, [{ ...mapping, status: "published", platformPostId: "18161263309505221" }]);
  assert.deepEqual([updated.registry.records[0].status, updated.registry.records[0].platformPostId], ["published", "18161263309505221"]);
  assert.throws(() => mergeLedger(registry, [{ ...mapping, videoSha256: "c".repeat(64), approvedVideoSha256: "c".repeat(64) }]), /different content or media/u);
  // An observation is joined by the Zernio post ID, never by date or title.
  const observation = { platform: "instagram", accountUsername: "hskai.app", platformPostId: "18161263309505221", zernioPostId: mapping.zernioPostId };
  assert.deepEqual(applyPublicationMappings([observation], registry.records)[0].content, identity);
  assert.equal(applyPublicationMappings([{ ...observation, zernioPostId: "other0000000" , platformPostId: "x123456" }], registry.records)[0].content, undefined);
});

test("the creative record leaves unknown fields null", () => {
  assert.deepEqual(creativeRecord({ scenes: [] }), { experimentId: null, arm: null, promptSha256: null, hookId: null, hookFormat: null,
    hookText: null, storytellingPattern: null, visualStyle: null, scriptSha256: null });
});

test("provider readback promotes only verified matching posts and replay is idempotent", () => {
  const mapping = { content: identity, platform: "instagram", accountId: "acc1", accountUsername: "hskai.app",
    zernioPostId: "6afbc4294a8ecfab59d2fdd2", platformPostId: null, status: "scheduled",
    videoSha256: "b".repeat(64), approvedVideoSha256: "b".repeat(64),
    approvedAt: "2026-11-17T03:00:00Z", verifiedAt: "2026-11-17T03:04:00Z",
    source: { provider: "Zernio", endpoint: "GET" } };
  const baseline = { schemaVersion: 1, records: [mapping] };
  const readback = { zernioPostId: mapping.zernioPostId, accountId: "acc1", platform: "instagram", status: "published",
    publishedAt: "2026-11-17T13:00:00Z", checkedAt: "2026-11-17T14:00:00Z",
    platformPostId: "18161263309505221", platformPostUrl: "https://www.instagram.com/reel/DFabc1234/",
    providerEndpoint: "analytics_get_analytics" };
  const r = reconcileProviderReadbacks(baseline, [readback]);
  assert.deepEqual(r.updated, [mapping.zernioPostId]);
  assert.equal(r.registry.records[0].content, mapping.content, "approved identity must not be replaced");
  assert.equal(r.registry.records[0].status, "published");
  assert.equal(r.registry.records[0].platformPostId, readback.platformPostId);
  assert.equal(reconcileProviderReadbacks(r.registry, [readback]).updated.length, 0, "same live readback is a no-op");
  const replay = mergeLedger(r.registry, [mapping]);
  assert.equal(replay.registry.records[0].status, "published", "old scheduled package must never downgrade a published post");
  assert.equal(replay.registry.records[0].platformPostId, readback.platformPostId);
  assert.equal(replay.registry.records[0].publishedAt, readback.publishedAt);
  assert.equal(replay.updated.length, 0);
  assert.throws(() => reconcileProviderReadbacks(baseline, [{...readback, accountId:"another"}]), /mismatch/);
  assert.throws(() => reconcileProviderReadbacks(r.registry, [{...readback, platformPostId:"another12345"}]), /conflict/);
  assert.throws(() => reconcileProviderReadbacks(baseline, [{...readback, platformPostUrl:"https://example.invalid/"}]), /URL/);
  assert.throws(() => reconcileProviderReadbacks(baseline, [{...readback, zernioPostId:"not-real"}]), /Unknown Zernio/);
});

test("scheduled provider response leaves ledger unchanged; native ID stays unknown when absent", () => {
  const mapping = { content: identity, platform: "youtube", accountId: "acc1", accountUsername: "hskai_app",
    zernioPostId: "6afbc4ae86f07caca87ae669", platformPostId: null, status: "scheduled",
    videoSha256: "b".repeat(64), approvedVideoSha256: "b".repeat(64),
    approvedAt: "2026-11-17T03:00:00Z", verifiedAt: "2026-11-17T03:04:00Z",
    source: { provider: "Zernio", endpoint: "GET" } };
  const base = { schemaVersion: 1, records: [mapping] };
  const pending = reconcileProviderReadbacks(base, [{zernioPostId:mapping.zernioPostId,accountId:"acc1",platform:"youtube",status:"scheduled"}]);
  assert.equal(pending.updated.length, 0);
  const live = reconcileProviderReadbacks(base, [{
    zernioPostId:mapping.zernioPostId,accountId:"acc1",platform:"youtube",status:"published",
    checkedAt:"2026-11-17T14:00:00Z", publishedAt:"2026-11-17T13:00:00Z",
    platformPostId:null,platformPostUrl:"https://www.youtube.com/watch?v=abc12345",
    providerEndpoint:"Zernio get_post",
  }]);
  assert.equal(live.registry.records[0].status,"published");
  assert.equal(live.registry.records[0].platformPostId,null,"never invent native IDs");
});


test("new publication records preserve prospectively authored discovery identity, level and creative format",()=>{
 const tagged={...episode,level:"HSK 2",creativeFormatId:"problem-fix",hookExperiment:{...episode.hookExperiment,discoveryFormatId:"common-mistake"}};
 const record=creativeRecord(tagged);
 assert.equal(record.discoveryFormatId,"common-mistake");assert.equal(record.hskLevel,"HSK 2");assert.equal(record.creativeFormatId,"problem-fix");
 assert.equal(creativeRecord(episode).discoveryFormatId,undefined);
});


test('serial receipt captures prospectively authored family without guessing history',()=>{
 const tagged={...episode,storytelling:{...episode.storytelling,serialArc:{familyId:'mystery-clue'}}};
 assert.equal(creativeRecord(tagged).serialFamilyId,'mystery-clue');assert.equal(creativeRecord(episode).serialFamilyId,undefined);
});

test("verified cover evidence survives ledger sync without inventing history or platform visibility",()=>{
 const coverSha256="d".repeat(64), coverDelivery="submitted-not-platform-verified";
 const root=sandbox([receipt({coverSha256,coverDelivery}),receipt({platform:"youtube",zernioPostId:"6afbc4ae86f07caca87ae669"}),receipt({platform:"tiktok",zernioPostId:"6afbc506660b23b40d686be9",coverSha256,coverDelivery:"uploaded-not-submitted"})]);
 try{
  const first=syncPublicationLedger({root,write:true});
  assert.equal(first.added.length,2);assert.match(first.skipped[0].reason,/cover receipt/);
  const [record,legacy]=first.registry.records;
  assert.equal(record.coverSha256,coverSha256);assert.equal(record.coverDelivery,coverDelivery);
  assert.equal(legacy.coverSha256,undefined);assert.equal(legacy.coverDelivery,undefined);
  assert.equal(syncPublicationLedger({root,write:true}).written,false);
  const {coverSha256:ignoredHash,coverDelivery:ignoredDelivery,...old}=record;
  const {registry}=mergeLedger({records:[old]},[record]);
  assert.equal(registry.records[0].coverSha256,coverSha256);
  assert.equal(mergeLedger(registry,[old]).registry.records[0].coverDelivery,coverDelivery);
  assert.throws(()=>mergeLedger(registry,[{...record,coverSha256:"e".repeat(64)}]),/Conflicting approved cover hash/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});


test("isolated comparison protects all formats and exact locale despite reset review status",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"motion-publication-guard-"));
 const reviewRoot=path.join(root,"review","example");
 const ledger=path.join(root,"content","feedback","publications.json");
 fs.mkdirSync(path.dirname(ledger),{recursive:true});
 fs.mkdirSync(reviewRoot,{recursive:true});
 const input={root,reviewRoot,id:"example",language:"ru"};
 const write=records=>fs.writeFileSync(ledger,JSON.stringify({schemaVersion:1,records}));
 try{
   write([]);
   assert.equal(assertUnpostedComparison(input),true);
   for(const type of ["lesson","advertisement","series-part","expert"]){
     for(const status of ["scheduled","processing","pending","published"]){
       write([{content:{id:"example",language:"tg",type},status}]);
       assert.equal(assertUnpostedComparison(input),true);
       write([{content:{id:"example",language:"ru",type},status}]);
       assert.throws(()=>assertUnpostedComparison(input),/provider receipt/);
     }
   }
   write([]);
   fs.writeFileSync(path.join(reviewRoot,"status.json"),JSON.stringify({stage:"rendered-pending-owner-approval",publicationRecords:[{status:"scheduled"}]}));
   assert.throws(()=>assertUnpostedComparison(input),/status publication history/);
   fs.writeFileSync(path.join(reviewRoot,"status.json"),JSON.stringify({stage:"zernio-scheduled"}));
   assert.throws(()=>assertUnpostedComparison(input),/protected review status/);
   fs.unlinkSync(path.join(reviewRoot,"status.json"));
   fs.mkdirSync(path.join(reviewRoot,"tiktok"));
   const approval=path.join(reviewRoot,"tiktok","approvals");
   fs.mkdirSync(approval);
   assert.throws(()=>assertUnpostedComparison(input),/existing approval/);
   fs.rmdirSync(approval);
   fs.writeFileSync(path.join(reviewRoot,"approval.json"),"{}");
   assert.throws(()=>assertUnpostedComparison(input),/existing approval/);
   fs.unlinkSync(path.join(reviewRoot,"approval.json"));
   const local=path.join(reviewRoot,"tiktok","publications.json");
   fs.writeFileSync(local,JSON.stringify({schemaVersion:1,records:[{platforms:[]}]}));
   assert.throws(()=>assertUnpostedComparison(input),/local publication history/);
   fs.unlinkSync(local);
   fs.writeFileSync(path.join(reviewRoot,"codex-local-publication-"+"a".repeat(24)+".json"),"{}");
   assert.throws(()=>assertUnpostedComparison(input),/dispatch history/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("media mutation guard protects exact root approval while permitting an independent first TikTok take",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"review-media-protection-"));
 const reviewRoot=path.join(root,"review","example"),ledger=path.join(root,"content","feedback","publications.json");
 const put=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value));};
 const args={root,reviewRoot,id:"example",language:"ru"},tiktok={...args,platform:"tiktok"};
 const approval=platform=>({publicationIntent:{platforms:[{platform}]}});
 try{
  put(ledger,{schemaVersion:1,records:[]});
  assert.equal(assertReviewMediaMutable(args),true);
  assert.equal(assertReviewMediaMutable(tiktok),true);
  put(path.join(reviewRoot,"approval.json"),approval("youtube"));
  assert.throws(()=>assertReviewMediaMutable(args),/existing approval/);
  assert.equal(assertReviewMediaMutable(tiktok),true);
  put(path.join(reviewRoot,"approval.json"),approval("tiktok"));
  assert.throws(()=>assertReviewMediaMutable(tiktok),/root archive/);
  fs.rmSync(path.join(reviewRoot,"approval.json"));
  put(path.join(reviewRoot,"approvals","old.json"),approval("tiktok"));
  assert.throws(()=>assertReviewMediaMutable(tiktok),/root archive/);
  fs.rmSync(path.join(reviewRoot,"approvals"),{recursive:true});
  put(path.join(reviewRoot,"status.json"),{stage:"zernio-publication-failed"});
  assert.throws(()=>assertReviewMediaMutable(args),/protected review status/);
  assert.throws(()=>assertReviewMediaMutable(tiktok),/no exact platform evidence/);
  put(path.join(reviewRoot,"status.json"),{stage:"zernio-scheduled",publicationRecords:[{platform:"youtube"}]});
  assert.equal(assertReviewMediaMutable(tiktok),true);
  put(ledger,{schemaVersion:1,records:[{content:{id:"example",language:"ru"},platform:"tiktok",status:"pending"}]});
  assert.throws(()=>assertReviewMediaMutable(tiktok),/provider receipt/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("ledger uses exact common Instagram production episode, never old root script or isolated candidate",()=>{
 const root=sandbox([]),dir=path.join(root,"review",identity.id);
 const shared={...episode,contentIdentity:identity,ctaPlatform:"instagram",ctaSharedPrivateMessage:true,ctaExperiment:{id:"cta-v2"},
   scenes:[...episode.scenes,{id:"cta",kind:"cta",narration:"HSK in comments"}]};
 const contentHash=createHash("sha256").update(JSON.stringify(shared)).digest("hex");
 const write=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value));};
 try{
  write(path.join(dir,"instagram/production-episode.json"),{...shared,publishingStatus:"scheduled"});
  write(path.join(dir,"instagram/episode.json"),{...shared,ctaReviewOnly:true});
  write(path.join(dir,"publications.json"),{schemaVersion:1,records:[{platforms:[receipt({contentHash})]}]});
  assert.equal(syncPublicationLedger({root}).registry.records[0].creative.scriptSha256,creativeRecord(shared).scriptSha256);
  fs.rmSync(path.join(dir,"instagram/production-episode.json"));
  const stale=syncPublicationLedger({root});
  assert.equal(stale.registry.records.length,1);
  assert.equal(stale.registry.records[0].creative.scriptSha256,null);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("full ledger sync discovers standalone ad locale packages and never overwrites a malformed ledger",()=>{
 const root=sandbox([]),file=path.join(root,"content/feedback/publications.json");
 try{
  const dir=path.join(root,"review/promos/ad-x/tg");
  fs.mkdirSync(dir,{recursive:true});
  const contentIdentity={...identity,id:"ad-x",type:"advertisement",language:"tg"};
  fs.writeFileSync(path.join(dir,"publications.json"),JSON.stringify({schemaVersion:1,records:[{platforms:[receipt({contentIdentity})]}]}));
  assert.equal(syncPublicationLedger({root,write:true}).registry.records[0].content.id,"ad-x");
  fs.writeFileSync(file,"broken");
  assert.throws(()=>syncPublicationLedger({root,write:true}));
  assert.equal(fs.readFileSync(file,"utf8"),"broken");
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("per-platform CTA hashes and secondary accounts retain all local publication records",()=>{
 const ig=receipt({contentHash:"a".repeat(64)}),fb=receipt({platform:"facebook",accountId:"fb",contentHash:"c".repeat(64)});
 const packages={instagram:{contentHash:ig.contentHash},facebook:{contentHash:fb.contentHash}};
 const wrap=(...rows)=>({schemaVersion:1,records:rows.map(r=>({contentHash:r.contentHash,platforms:[r]}))});
 assert.equal(summarizeLocalPublications(wrap(ig),packages).stage,"zernio-publication-partial");
 const both=summarizeLocalPublications(wrap(ig,fb),packages);
 assert.equal(both.stage,"zernio-scheduled");assert.deepEqual(both.publicationRecords,[ig,fb]);
 const secondary={...ig,accountId:"secondary",status:"pending"};
 assert.equal(summarizeLocalPublications(wrap(ig,fb,secondary),packages).stage,"zernio-publication-processing");
 assert.equal(summarizeLocalPublications(wrap(ig,fb,secondary),packages).publicationRecords.length,3);
 assert.throws(()=>summarizeLocalPublications({schemaVersion:1,records:[{}]},packages),/Invalid local publication ledger/);
});

test("connected MCP receipt records exact preview and actual provider GET without inventing timestamps or native IDs",()=>{
 const target={platform:"instagram",accountId:"acc1",accountName:"@hskai.app",caption:"Exact caption",
   scheduledFor:"2026-11-18T19:00:00+08:00",instagramSettings:{shareToFeed:true,isAiGenerated:true}};
 const approval={approvedAt:"2026-11-17T03:00:00Z",publicationIntent:{mode:"scheduled",timezone:"Asia/Shanghai"}};
 const exported={videoSha256:"b".repeat(64),contentHash:"c".repeat(64),postSha256:"d".repeat(64),ctaExperimentId:"cta-v2",video:"instagram/video.mp4"};
 const result={platform:target.platform,accountId:target.accountId,accountName:target.accountName,
   postId:"6afbc4294a8ecfab59d2fdd2",status:"scheduled",scheduledFor:target.scheduledFor,
   verifiedAt:"2026-11-17T03:04:00Z",resultVerifiedBy:"Zernio posts_get"};
 const args={result,target,approval,exported,contentIdentity:identity,now:Date.parse("2026-11-17T03:05:00Z")};
 const saved=connectedPublicationReceipt(args);
 assert.equal(saved.approvalConfirmed,true);assert.equal(saved.zernioPostId,result.postId);assert.equal(saved.platformPostId,null);
 assert.equal(saved.postPreviewSha256,exported.postSha256);
 assert.equal(saved.coverDelivery,undefined);
 assert.throws(()=>connectedPublicationReceipt({...args,result:{...result,verifiedAt:undefined}}),/actual Zernio GET/);
 assert.throws(()=>connectedPublicationReceipt({...args,result:{...result,scheduledFor:undefined}}),/exact approved scheduled/);
 assert.throws(()=>connectedPublicationReceipt({...args,result:{...result,status:"published"}}),/publication time/);
 assert.throws(()=>connectedPublicationReceipt({...args,existing:{...saved,status:"published"}}),/downgrade/);
 assert.throws(()=>connectedPublicationReceipt({...args,existing:{...saved,postId:"1".repeat(24),zernioPostId:"1".repeat(24)}}),/different Zernio post ID/);
 const root=sandbox([saved]);
 try{assert.equal(syncPublicationLedger({root}).registry.records[0].zernioPostId,result.postId);}
 finally{fs.rmSync(root,{recursive:true,force:true});}
});
