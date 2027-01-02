import { LOCATIONS, VERBS } from "./performance.mjs";
import {
  independentSerial,
  SERIAL_CAST,
  SERIAL_ALIASES,
} from "./serial-cast.mjs";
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
export function planDraft({
  id,
  language,
  direction,
  words,
  canonicalSource,
  pinyin = {},
  endMs = words.at(-1).endMs,
  lexicon,
  policy,
  scriptHash,
  inspectStory,
}) {
  const open = [];
  const serial = independentSerial({
    id,
    direction,
    presentation: "professional-serial",
  });
  const lead = serial ? "akbar" : "panda";
  // Role vocabulary helps the author find candidates; it never chooses the
  // lesson mascot artwork for an independent serial.
  const castLexicon = serial
    ? Object.fromEntries(
        SERIAL_CAST.map((c) => {
          const alias = Object.keys(SERIAL_ALIASES).find(
            (k) => SERIAL_ALIASES[k] === c.id,
          );
          return [
            c.id,
            Object.fromEntries(
              ["ru", "tg", "uz"].map((lang) => [
                lang,
                [
                  c.id,
                  c.role.split(" ")[0],
                  ...(lexicon.cast[alias]?.[lang] ?? []),
                ],
              ]),
            ),
          ];
        }),
      )
    : lexicon.cast;
  const places = matches(words, lexicon.places, language);
  const location = places[0] ?? null;
  if (!location) open.push("choose where the story happens");
  const named = matches(words, castLexicon, language).filter((c) => c !== lead);
  const cast = [lead, ...named.slice(0, 2)];
  if (cast.length === 1) open.push("name the partner who reacts to " + lead);
  const kinds = matches(words, lexicon.props, language).slice(0, 5);
  const props = Object.fromEntries(kinds.map((k) => [k, { kind: k }]));
  const seen = {};
  let next = lead;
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
        .flatMap((w) => matches([w], castLexicon, language))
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
    ...(serial ? { presentation: "professional-serial" } : {}),
    language,
    id,
    canonicalSource,
    scriptHash,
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
