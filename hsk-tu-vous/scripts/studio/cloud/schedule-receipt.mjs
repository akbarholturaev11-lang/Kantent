// Read-only operational check. A manually dispatched run, a different workflow,
// a local rehearsal or a matching HEAD alone is NOT evidence of a scheduled run.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
export function scheduleReceipt(date, records) {
  const day = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+day) || day.toISOString().slice(0,10) !== date) throw Error("invalid UTC day");
  const runs = records.filter(r => r.event === "schedule" && r.head_branch === "main" && r.path === ".github/workflows/studio-factory.yml" && r.created_at?.slice(0,10) === date)
    .map(r => ({ id:r.id, created:r.created_at, commit:r.head_sha, conclusion:r.conclusion, url:r.html_url }));
  return {utcDate:date, expected:[1,3,5].includes(day.getUTCDay())||(date>="2027-01-03"&&day.getUTCDay()===0), status:runs.length ? "scheduled-event-observed" : "no-scheduled-event-observed", runs, outputVerified:false};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const date=process.argv[2] ?? new Date().toISOString().slice(0,10);
  scheduleReceipt(date,[]);
  const args=["api","--paginate","--slurp",`repos/akbarholturaev11-lang/Kantent/actions/workflows/studio-factory.yml/runs?event=schedule&branch=main&created=${date}&per_page=100`];
  const pages=JSON.parse(execFileSync("gh",args,{encoding:"utf8",timeout:60000,maxBuffer:2_000_000}));
  if(!Array.isArray(pages)||!pages.length||!pages.every(p=>Array.isArray(p.workflow_runs)))throw Error("GitHub results unavailable; no verdict");
  console.log(JSON.stringify(scheduleReceipt(date,pages.flatMap(p=>p.workflow_runs)),null,2));
}
