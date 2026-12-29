// Proposes a stage for a script from its own measured words. It never renders
// and never fills a gap with a guess: whatever it cannot show goes back to the
// author by name, and the story gate stays closed until that is answered.
import fs from "node:fs";
import path from "node:path";
import { atomicJson } from "../publication-control.mjs";
import { check, hash, read, root } from "./base.mjs";
import { inspectStory } from "./storyboard.mjs";
import { planDraft } from "./draft-core.mjs";
export { matches, clauses } from "./draft-core.mjs";

export function draftStory(input) {
  return planDraft({
    ...input,
    lexicon: input.lexicon ?? read("content/studio/action-lexicon.json"),
    policy: input.policy ?? read("content/visual-system.json").liveEventMotion,
    scriptHash: hash(input.narration),
    inspectStory,
  });
}
/** Verified readings that the lesson itself already carries. */
export function readings(episode) {
  const found = {};
  const visit = (node) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") {
      if (typeof node.hanzi === "string" && typeof node.pinyin === "string")
        found[node.hanzi.replace(/[^\p{L}，]/gu, "")] ??= node.pinyin;
      Object.values(node).forEach(visit);
    }
  };
  visit(episode);
  return found;
}
export function saveDraft(name, draft) {
  check(/^[a-z0-9-]+\.(ru|tg|uz)$/.test(name), "invalid draft name");
  const file = path.join(root, "review/studio/drafts", name + ".json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicJson(file, draft);
  return file;
}
