import {nativeRequired} from "./editorial-boundary.mjs";
const editorialPreflight=async (...args)=>(await import("./editorial.mjs")).editorialPreflight(...args);
import {activeLanguage} from "./language-context.mjs";
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { requireFreshGitMain } from './git-freshness.mjs';
import path from "node:path";
import {
  getCalendarItem,
  getPlannedEpisode,
  reviewDir,
  validateEpisode,
  writeJson,
  writeStatus,
} from "./lib.mjs";

const id = process.argv[2];
if (!id)
  throw new Error("Использование: npm run content:draft -- <episode-ID>");
const sourceRevision = requireFreshGitMain();
assertNotPreviouslyPublished(id);
const item = await getCalendarItem(id);
if(nativeRequired(item)){
  console.log(JSON.stringify(await editorialPreflight(id,activeLanguage()),null,2));
  process.exitCode=2;
} else {
const outputPath = path.join(reviewDir(id), "episode.json");
const { episode } = await getPlannedEpisode(item.date);
validateEpisode(episode);
await writeJson(outputPath, episode);
await writeStatus(id, {
  stage: "plan-ready",
  sourceRevision,
  updatedAt: new Date().toISOString(),
});
console.log(`Сценарий скопирован для редактирования: ${outputPath}`);
}
