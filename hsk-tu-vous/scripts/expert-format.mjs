import fs from "node:fs/promises";
import path from "node:path";

const ID = /^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VOICE_QUESTION = "Expert видеолари учун қайси AI овозини ишлатамиз? Овоз номи ёки намунасини юборинг.";
export function validateExpertFoundation(calendar, policy, source) {
  const errors = [];
  if (!calendar?.expertQueue && !policy) return errors; // legacy fixtures
  const queue = calendar?.expertQueue;
  if (!queue || queue.schemaVersion !== 1 || queue.sourceFile !== "expert-videos-20261202.json" || !Array.isArray(queue.items)) return ["Invalid expertQueue"];
  if (!policy || policy.schemaVersion !== 1 || policy.contentType !== "expert" || policy.productionEnabled !== false || policy.publicationEnabled !== false || policy.closing !== "no-cta" || policy.voiceSelection !== "ask-owner-at-first-production" || policy.voiceCloning !== false || policy.newExperiment !== false || policy.autoReplenish !== false || policy.primaryQueuePriority !== true || policy.additionalVideosPerDay !== 1 || policy.minimumGapHours !== 4 || policy.maximumGapHours !== 6 || policy.hookTargetSec !== 3 || JSON.stringify(policy.durationTargetSec) !== "[45,55]" || JSON.stringify(policy.brandMentionOrders) !== "[8,10]") errors.push("Expert foundation must remain disabled and preserve the approved editorial policy");
  if (source?.schemaVersion !== 1 || !Array.isArray(source.items) || source.items.length !== 10 || queue.items.length !== 10) return [...errors, "Expected exactly ten owner-approved expert briefs"];
  const used = new Set((calendar.items ?? []).map(x => x.id));
  for (const [i, row] of queue.items.entries()) {
    const brief = source.items[i];
    if (!ID.test(row?.id ?? "") || used.has(row.id) || row.order !== i + 1 || row.status !== "queued" || row.date !== null || brief?.id !== row.id || brief.order !== row.order) errors.push("Invalid/duplicate or prematurely scheduled expert row " + (i + 1));
    used.add(row?.id);
    const brand = [8,10].includes(i+1);
    if (brief?.closingMode !== (brand ? "natural-brand-mention" : "practical-conclusion-only")) errors.push("Invalid expert ending " + (i+1));
    for (const locale of ["ru","tg"]) {
      const draft = brief?.[locale];
      if (!draft?.hook?.trim() || !draft?.body?.trim() || Boolean(draft.brandClosing?.trim()) !== brand || Object.hasOwn(draft ?? {}, "cta")) errors.push("Incomplete expert draft " + (i+1) + "/" + locale);
    }
  }
  return errors;
}

export function expertPreflight(calendar, policy, source, selector, languages) {
  const errors = validateExpertFoundation(calendar, policy, source);
  if (errors.length) throw Error(errors.join("; "));
  if (!calendar.expertQueue) throw Error("Expert queue is not configured");
  if (!Array.isArray(languages) || !languages.length || languages.some(l => !["ru","tg"].includes(l))) throw Error("Invalid expert languages");
  const rows = calendar.expertQueue.items;
  const row = selector === "today" || selector === "expert" ? rows.find(r => r.status === "queued") : DATE.test(selector) ? rows.find(r => r.date === selector) : rows.find(r => r.id === selector);
  if (!row) return {stage:"expert-slot-unassigned",selector,publishing:"nothing was published",nextAgentAction:"No expert video is registered for this selection. Do not select or replace a primary video."};
  return {stage:"expert-voice-selection-required",contentId:row.id,date:row.date,languages,question:VOICE_QUESTION,
    nextAgentAction:"Ask the owner this question in the video preparation conversation. A sample is a reference, not cloning authorization. Record the answer for later provider/locale capability verification; do not call TTS yet. Production integration remains disabled. Continue primary videos independently.",
    productionEnabled:false,publicationEnabled:false,publishing:"nothing was published"};
}

export async function readExpertPreflight(projectRoot, selector, languages) {
  const read = async file => JSON.parse(await fs.readFile(path.join(projectRoot,"content",file),"utf8"));
  const calendar = await read("calendar.json");
  const formats = await read("creative-formats.json");
  if (!calendar.expertQueue || calendar.expertQueue.sourceFile !== "expert-videos-20261202.json") throw Error("Invalid expert source path");
  return expertPreflight(calendar, formats.expertPolicy, await read(calendar.expertQueue.sourceFile), selector, languages);
}
export const isExpertRequest = value => value === "expert" || ID.test(value ?? "");
