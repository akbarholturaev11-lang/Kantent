import assert from "node:assert/strict";
import test from "node:test";
import { withLanguage } from "./language-context.mjs";
import { CALENDAR_PATH, getPlannedEpisode, readJson } from "./lib.mjs";
import { readCtaLab, validateCtaEpisode } from "./cta-lab.mjs";
import { dateInTimezone } from "./self-improvement-check.mjs";

const migration = "2026-11-19";
const candidates = (calendar, registered) => calendar.items.filter(row =>
  row.status === "planned" && row.date >= migration && registered.has(row.id));
const isCurrent = (item, today, strictHistory = false) => strictHistory || item.date >= today;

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
      const today=dateInTimezone(new Date(),calendar.timezone);
      const strictHistory=process.env.HSK_CTA_AUDIT_ALL_PLANNED==="1";
      for (const item of candidates(calendar,registered)) {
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
