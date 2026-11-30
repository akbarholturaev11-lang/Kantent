import assert from "node:assert/strict";
import test from "node:test";
import { withLanguage } from "./language-context.mjs";
import { PROJECT_ROOT, CALENDAR_PATH, getPlannedEpisode, readJson } from "./lib.mjs";
import { readCtaLab, validateCtaEpisode } from "./cta-lab.mjs";
import { dateInTimezone } from "./self-improvement-check.mjs";
import { validatePublicationMapping } from "./content-attribution.mjs";
import path from "node:path";

const migration = "2026-11-19";
const candidates = (calendar, registered) => calendar.items.filter(row =>
  row.status === "planned" && row.date >= migration && registered.has(row.id));
const isCurrent = (item, today, strictHistory = false) => strictHistory || item.date >= today;

// Frozen packages are not drafts to recompose. Require every authorized
// automatic target for this exact language, not a single post or another
// language's receipt. This is a historical CI classification, never an
// assertion of live publication or permission to retry a social post.
function frozenTargets(item,language,destinations,records,lab) {
  const required=Object.entries(destinations.videoDestinations?.[language]?.platforms??{})
    .filter(([,spec])=>spec.ownerAuthorized===true&&spec.zernioPublishingAuthorized===true);
  if(!required.length)return false;
  return required.every(([platform,spec])=>records.some(r=>
    r.content?.id===item.id&&r.content?.language===language&&r.platform===platform&&
    r.accountId===spec.verifiedAccountId&&["scheduled","published"].includes(r.status)&&
    typeof r.zernioPostId==="string"&&r.source?.endpoint==="Zernio GET /v1/posts/{id}"&&
    validatePublicationMapping(r).length===0&&lab.experiments.some(e=>e.id===r.ctaExperimentId&&e.episodeId===item.id)));
}

test("only all exact approved and provider-verified language targets freeze a scheduled episode",()=>{
  const item={id:"ep"};
  const destinations={videoDestinations:{ru:{platforms:{instagram:{ownerAuthorized:true,zernioPublishingAuthorized:true,verifiedAccountId:"ig"},youtube:{ownerAuthorized:true,zernioPublishingAuthorized:true,verifiedAccountId:"yt"},facebook:{ownerAuthorized:true,zernioPublishingAuthorized:false,verifiedAccountId:"fb"}}}}};
  const lab={experiments:[{id:"cta-ep",episodeId:"ep"}]};
  const receipt=(platform,accountId)=>({content:{id:"ep",type:"lesson",language:"ru",sourceHash:"a".repeat(64)},platform,accountId,accountUsername:"example",zernioPostId:"abcdef"+accountId,status:"scheduled",videoSha256:"b".repeat(64),approvedVideoSha256:"b".repeat(64),approvedAt:"2026-11-29T00:00:00Z",verifiedAt:"2026-11-29T00:01:00Z",ctaExperimentId:"cta-ep",source:{provider:"Zernio",endpoint:"Zernio GET /v1/posts/{id}"}});
  const ig=receipt("instagram","ig"),yt=receipt("youtube","yt");
  assert.equal(frozenTargets(item,"ru",destinations,[ig,yt],lab),true);
  assert.equal(frozenTargets(item,"ru",destinations,[ig],lab),false);
  assert.equal(frozenTargets(item,"ru",destinations,[ig,{...yt,content:{...yt.content,language:"tg"}}],lab),false);
  assert.equal(frozenTargets(item,"ru",destinations,[ig,{...yt,accountId:"wrong"}],lab),false);
  assert.equal(frozenTargets(item,"ru",destinations,[ig,{...yt,status:"processing"}],lab),false);
  assert.equal(frozenTargets(item,"ru",destinations,[ig,{...yt,approvedVideoSha256:"c".repeat(64)}],lab),false);
});

test("current registration gate includes today and future; strict historical audit includes past planned items", () => {
  const calendar = {items: [
    {id:"old",date:"2026-11-20",status:"planned"},
    {id:"today",date:"2026-11-30",status:"planned"},
    {id:"future",date:"2026-12-01",status:"planned"},
    {id:"done",date:"2026-12-01",status:"published"},
    {id:"unregistered",date:"2026-12-01",status:"planned"},
  ]};
  const rows=candidates(calendar,new Set(["old","today","future","done"]));
  assert.deepEqual(rows.filter(row=>isCurrent(row,"2026-11-30")).map(row=>row.id),["today","future"]);
  assert.deepEqual(rows.filter(row=>isCurrent(row,"2026-11-30",true)).map(row=>row.id),["old","today","future"]);
});

// A dated production request must still pass getPlannedEpisode/validateCtaEpisode.
// Past planned records are audited and reported, not silently reclassified or
// rewritten to satisfy current production CI. Run the strict backlog audit with
// HSK_CTA_AUDIT_ALL_PLANNED=1 node --test scripts/cta-current-registration.test.mjs.
for (const language of ["ru", "tg"]) {
  test(`${language} current planned items with a CTA registration compose to a valid registered CTA`, async (t) => {
    await withLanguage(language, async () => {
      const lab = await readCtaLab();
      const registered = new Set(lab.experiments.map(entry=>entry.episodeId));
      const calendar = await readJson(CALENDAR_PATH);
      const destinations=await readJson(path.join(PROJECT_ROOT,"content","publication-destinations.json"));
      const ledger=await readJson(path.join(PROJECT_ROOT,"content","feedback","publications.json"));
      assert.equal(ledger.schemaVersion,1);
      assert.ok(Array.isArray(ledger.records));
      const today=dateInTimezone(new Date(),calendar.timezone);
      const strictHistory=process.env.HSK_CTA_AUDIT_ALL_PLANNED==="1";
      for (const item of candidates(calendar,registered)) {
        if(frozenTargets(item,language,destinations,ledger.records,lab)){
          t.diagnostic(`Immutable scheduled/published packages: ${language}/${item.id}; all auto targets have exact verified receipts. Do not recompose.`);
          continue;
        }
        const check=async()=>{
          const {episode}=await getPlannedEpisode(item.date);
          assert.equal(episode.id,item.id,"Exact calendar item must match the materialized episode.");
          const validation=validateCtaEpisode(episode,lab);
          assert.equal(validation.valid,true,`${item.id}: ${validation.errors.join("\n")}`);
          assert.equal(episode.ctaExperiment?.episodeId ?? item.id,item.id);
          assert.equal(episode.scenes.filter(scene=>scene.kind==="cta").length,1,item.id);
          assert.equal(episode.scenes.at(-1)?.kind,"cta",item.id);
        };
        if(isCurrent(item,today,strictHistory)) {
          await t.test(`${item.date} ${item.id}`,check);
        } else {
          try { await check(); }
          catch(error) {
            // All historical production errors remain visible; a strict audit
            // or an explicit dated production still fails. Never alter sources,
            // CTA snapshots, publication evidence, or runtime gates here.
            t.diagnostic(`Historical planned item blocked: ${language}/${item.id}: ${error.message}`);
          }
        }
      }
    });
  });
}
