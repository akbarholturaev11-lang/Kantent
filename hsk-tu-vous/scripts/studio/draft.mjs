// Proposes a stage for a script from its own measured words. It never renders
// and never fills a gap with a guess: whatever it cannot show goes back to the
// author by name, and the story gate stays closed until that is answered.
import fs from "node:fs";
import path from "node:path";
import { atomicJson } from "../publication-control.mjs";
import { check, hash, read, root } from "./base.mjs";
import { LOCATIONS, VERBS } from "./performance.mjs";
import { inspectStory } from "./storyboard.mjs";

const HANZI = /[㐀-鿿]/u;
const plain = (t) =>
  t
    .toLowerCase()
    .replace(/[ʻʼ’'`]/gu, "‘")
    .replace(/[^\p{L}\p{N}‘]/gu, "");
const starts = (word, stems) =>
  stems.some((s) =>
    s.startsWith("=") ? word === plain(s) : word.startsWith(plain(s)),
  );
export function matches(words, table, language) {
  return Object.entries(table)
    .map(([id, by]) => ({
      id,
      hits: words.filter((w) => starts(plain(w.text), by[language])).length,
    }))
    .filter((m) => m.hits)
    .sort((a, b) => b.hits - a.hits)
    .map((m) => m.id);
}
/** Clauses of the narration, each long enough to act and short enough to hold. */
export function clauses(words, { minFrames, maxHoldMs, fps, endMs }) {
  const at = (w) => Math.round((w.startMs * fps) / 1000);
  const groups = [];
  words.forEach((w, i) => {
    const open = groups.at(-1);
    const prev = words[i - 1];
    const long = open && at(w) - at(open[0]) >= minFrames * 2;
    const turn =
      !open ||
      HANZI.test(w.text) !== HANZI.test(prev.text) ||
      (long && /[.!?…,:;—»]$/u.test(prev.text));
    if (turn && (!open || at(w) - at(open[0]) >= minFrames)) groups.push([w]);
    else open.push(w);
  });
  // A hold longer than the limit is divided at its most central word.
  for (let i = 0; i < groups.length; i++) {
    const end = groups[i + 1]?.[0].startMs ?? endMs;
    const g = groups[i];
    if (end - g[0].startMs <= maxHoldMs || g.length < 2) continue;
    const middle = (g[0].startMs + end) / 2;
    const cut = g
      .map((w, k) => [Math.abs(w.startMs - middle), k])
      .slice(1)
      .sort((a, b) => a[0] - b[0])[0][1];
    groups.splice(i, 1, g.slice(0, cut), g.slice(cut));
    i--;
  }
  return groups;
}
export function draftStory({
  id,
  language,
  direction,
  words,
  narration,
  canonicalSource,
  pinyin = {},
  endMs = words.at(-1).endMs,
  lexicon = read("content/studio/action-lexicon.json"),
  policy = read("content/visual-system.json").liveEventMotion,
}) {
  const open = [];
  const places = matches(words, lexicon.places, language);
  const location = places[0] ?? null;
  if (!location) open.push("choose where the story happens");
  const named = matches(words, lexicon.cast, language).filter(
    (c) => c !== "panda",
  );
  const cast = ["panda", ...named.slice(0, 2)];
  if (cast.length === 1) open.push("name the partner who reacts to Panda");
  const kinds = matches(words, lexicon.props, language).slice(0, 5);
  const props = Object.fromEntries(kinds.map((k) => [k, { kind: k }]));
  const seen = {};
  let next = "panda";
  const shown = new Set();
  const shots = clauses(words, {
    minFrames: policy.minEventFrames,
    maxHoldMs: policy.maxEventHoldMs - 100,
    fps: 30,
    endMs,
  })
    .map((group, i) => {
      const first = group[0].text;
      const key = plain(first);
      // The cue has to be unique, so it grows until the narration has it once.
      let size = 1;
      const count = (n) => {
        const target = group.slice(0, n).map((w) => plain(w.text));
        return words.filter((_, k) =>
          target.every((t, j) => plain(words[k + j]?.text ?? "") === t),
        ).length;
      };
      while (count(size) > 1 && size < Math.min(4, group.length)) size++;
      const row = {
        cue: group
          .slice(0, size)
          .map((w) => w.text)
          .join(" ")
          .replace(/[.,!?:;…«»—]/gu, "")
          .trim(),
      };
      if (count(size) > 1) {
        const target = group.slice(0, size).map((w) => plain(w.text));
        row.occurrence = words
          .slice(0, words.indexOf(group[0]) + 1)
          .filter((_, k) =>
            target.every((t, j) => plain(words[k + j]?.text ?? "") === t),
          ).length;
      }
      // Whoever is named first in the clause does what it says, and the last
      // one named speaks next.
      const names = group
        .flatMap((w) => matches([w], lexicon.cast, language))
        .filter((c) => cast.includes(c));
      const subject = names[0] ?? next;
      next = names.at(-1) ?? next;
      const partner = cast.find((c) => c !== subject);
      const does = Object.fromEntries(cast.map((c) => [c, "listen"]));
      const chinese = group
        .filter((w) => HANZI.test(w.text))
        .map((w) => w.text.replace(/[^\p{L}]/gu, ""));
      row.angle = i % 2 ? "close:" + subject : "wide";
      if (chinese.length) {
        const line = chinese.join("，");
        does[subject] = "say";
        row.voice = subject;
        const reading =
          pinyin[line] ??
          pinyin[chinese.join("")] ??
          chinese
            .map((c) => pinyin[c])
            .filter(Boolean)
            .join(", ");
        row.say = [line, reading];
        if (!reading)
          open.push(`«${row.cue}»: add verified pinyin for ${line}`);
        seen[line] = (seen[line] ?? 0) + 1;
      } else {
        const verb = matches(group, lexicon.actions, language).find(
          (v) => VERBS[v],
        );
        if (verb) {
          does[subject] = verb;
          if (partner && ["call", "ask", "demand"].includes(verb))
            does[partner] = "listen";
          if (partner && verb === "freeze") does[partner] = "stuck";
        } else {
          does[subject] = "rest";
          open.push(
            `«${group.map((w) => w.text).join(" ")}»: which action shows this?`,
          );
        }
      }
      row.idea = "idea-" + (Math.floor(i / 4) + 1);
      row.does = does;
      const fresh = matches(group, lexicon.props, language).find(
        (k) => props[k] && !shown.has(k),
      );
      if (fresh) {
        shown.add(fresh);
        row.props = { [fresh]: ["timer"].includes(fresh) ? "front" : subject };
      }
      return key || chinese.length ? row : null;
    })
    .filter(Boolean);
  const ideas = Object.fromEntries(
    [...new Set(shots.map((s) => s.idea))].map((name) => {
      open.push(`${name}: write its cause, action and effect`);
      return [name, { cause: "", action: "", effect: "" }];
    }),
  );
  const story = {
    direction,
    language,
    id,
    canonicalSource,
    scriptHash: hash(narration),
    set: "stage",
    location: location ?? "cafe",
    cast,
    props,
    ideas,
    shots,
  };
  if (LOCATIONS[story.location].table === undefined) open.push("unknown stage");
  return {
    status: "author-required",
    open: [...new Set(open)],
    blockedBy: inspectStory(story),
    coverage: {
      shots: shots.length,
      staged: shots.filter((s) =>
        Object.values(s.does).some((v) => !["rest", "listen"].includes(v)),
      ).length,
    },
    approval: null,
    story,
  };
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
