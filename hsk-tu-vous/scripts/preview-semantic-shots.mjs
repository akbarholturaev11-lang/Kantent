import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suggestSemanticShots } from "./semantic-shot-adviser.mjs";
import { getPlannedEpisode, reviewDir } from "./lib.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const [id, ...flags]=process.argv.slice(2);
if(!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || flags.length>1 || flags.some(flag=>flag!=="--motion-v2"))
  throw Error("Usage: npm run content:semantic-plan -- <planned-episode-id> [--motion-v2]");
const contentDir=path.join(root,"content");
const calendar=JSON.parse(fs.readFileSync(path.join(contentDir,"calendar.json"),"utf8"));
const item=calendar.items.find(entry=>entry.id===id);
if(!item) throw Error("Episode ID not present in canonical calendar: "+id);
if(!/^episodes\/[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(item.episodeFile??""))
  throw Error("Unsafe episode file reference in calendar");
const { episode } = await getPlannedEpisode(item.date);
if(episode.id!==item.id || episode.date!==item.date)
  throw Error("Calendar identity mismatch");
const statusPath=path.join(reviewDir(id),"status.json");
const status=fs.existsSync(statusPath) ? JSON.parse(fs.readFileSync(statusPath,"utf8")) : {stage:"planned"};
const eligibility=item.status==="planned" ? status.stage : item.status;
const result=suggestSemanticShots(episode,{eligibility,motionVersion:flags.includes("--motion-v2")?2:1});
process.stdout.write(JSON.stringify(result,null,2)+"\n");
// Read-only: never create a working review file, alter a lesson, or publish.
