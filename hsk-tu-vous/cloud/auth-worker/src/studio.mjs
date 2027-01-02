// Pure, authenticated authoring on the Worker. No runner wake-up or paid API.
import { z } from "zod";
import { planDraft } from "../../../scripts/studio/draft-core.mjs";
import { inspectStoryboard } from "../../../scripts/studio/story-check.mjs";
import { castForStory } from "../../../scripts/studio/serial-cast.mjs";
import characters from "../../../content/characters/hsk-ai-characters.json" with {type:"json"};
import lexicon from "../../../content/studio/action-lexicon.json" with {type:"json"};
import visual from "../../../content/visual-system.json" with {type:"json"};

const readOnly = {readOnlyHint:true, destructiveHint:false, openWorldHint:false};
const lang = z.enum(["ru","tg","uz"]);
const direction = z.enum(["hsk-ai","shop","professional"]);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const key = z.string().regex(/^[a-z0-9-]{1,120}\.(ru|tg|uz)$/);
const text = z.string().trim().min(1).max(200);
const record = z.record(z.string().regex(/^[a-z0-9_-]{1,50}$/i), z.unknown());
const word = z.strictObject({text, startMs:z.number().int().min(0), endMs:z.number().int().max(600000)});
const normalize = s => s.toLowerCase().replaceAll("ё","е").replace(/[^\p{L}\p{N}]/gu,"");
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
// Edge clients cannot assert that a private screen capture exists.
const inspect = story => inspectStoryboard(story,castForStory(story,characters.characters),()=>false);
export const studioReady = env => !!env.ARTIFACTS && sha.safeParse(env.KANTENT_STUDIO_INDEX_SHA256).success;

export async function studioReview(env, {story, revision, direction, language} = {}) {
  if (!studioReady(env) || (revision && !story)) throw Error("review_unavailable");
  const pin = env.KANTENT_STUDIO_INDEX_SHA256;
  const index = await env.ARTIFACTS.get("studio/review/"+pin+".json");
  if (!index || index.size > 192*1024) throw Error("missing_review_index");
  const bytes = await index.arrayBuffer();
  if (await digest(bytes) !== pin) throw Error("changed_review_index");
  const catalog = JSON.parse(new TextDecoder().decode(bytes));
  if (catalog.version !== 1 || !Array.isArray(catalog.entries) || !catalog.entries.length) throw Error("invalid_review_index");
  const selected = catalog.entries.filter(row => (!direction || row.direction === direction) &&
    (!language || row.language === language) && (!story || row.story === story));
  if (story && (selected.length!==1 || revision && revision!==selected[0].revision)) throw Error("review_changed");
  return {index:pin, receiptMode:"technical-review", dispatchAuthorized:false,
    entries:selected.map(({story:name,revision,direction,language,frames,fps,shots,master,voice,scriptHash})=>({
      story:name, revision, direction, language, frames, fps, shotCount:shots.length,
      ...(story ? {master, voice, scriptHash, shots} : {})
    }))};
}
export async function studioDraft({words, narration, id, language, direction, pinyin}) {
  if (normalize(words.map(w=>w.text).join(" "))!==normalize(narration) ||
      words.some((w,i)=>!normalize(w.text)||w.endMs<=w.startMs||w.startMs<(words[i-1]?.startMs??0)))
    throw Error("invalid_measured_cues");
  const scriptHash = await digest(new TextEncoder().encode(JSON.stringify(narration)));
  return planDraft({words, id, language, direction, pinyin, lexicon, scriptHash,
    policy:visual.liveEventMotion, inspectStory:inspect, endMs:Math.max(...words.map(w=>w.endMs))});
}
export function registerStudio(mcp, env, guard) {
  if (!studioReady(env)) return;
  const tool = (name,description,inputSchema,fn) => mcp.registerTool(name,
    {description,inputSchema,annotations:readOnly},guard(fn));
  tool("studio.review","Read private, hash-pinned technical receipts. Supply story for its measured cues and shot list. No publication approval.",
    z.strictObject({story:key.optional(),revision:sha.optional(),language:lang.optional(),direction:direction.optional()}),
    args=>studioReview(env,args));
  tool("studio.draft","Stage a single original narration from its measured word timings. Returns a draft for the author, no provider or file writes.",
    z.strictObject({id:z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),language:lang,direction,
      narration:z.string().min(1).max(5000),words:z.array(word).min(1).max(180),
      pinyin:z.record(text,text).optional()}),studioDraft);
  tool("studio.check","Run the cartoon storyboard gate. Product captures require local source verification. Never approves a render or post.",
    z.strictObject({id:z.string().regex(/^[A-Za-z0-9_-]{1,120}$/).optional(),presentation:z.literal("professional-serial").optional(),direction,language:lang,location:text,cast:z.array(text).min(1).max(8),props:record,
      ideas:record,shots:z.array(record).min(1).max(80)}),
    async args=>{
      const reasons=inspect(args);
      return {status:reasons.length?"author-required":"structure-valid", reasons, dispatchAuthorized:false};
    });
}
