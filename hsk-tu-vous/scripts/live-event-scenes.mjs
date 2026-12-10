/**
 * Live-event scene gate (owner rule 2026-12-08,
 * `content/visual-system.json#liveEventMotion.sceneGate`,
 * `content/EDITING_SPEC.md#live-event-motion` item 12).
 *
 * Every number here is computed from the narration and the track; nothing
 * depends on an agent's own judgement. A video passes only when:
 *  1. every frame is drawable (no kind, place, item or icon the renderer lacks);
 *  2. text frames (Hanzi cards, «?», logo, progress, choice, buttons, link) are
 *     at most `maxTextShare` of the story events;
 *  3. every scenario thing the narration names (content/live-event-scenes.json:
 *     taxi, cash desk, notebook, phone...) is drawn — in the event that says it
 *     or an adjacent event of the same narration scene, and somewhere in that scene;
 *  4. no two story events show the same picture (same stage type and content);
 *  5. the CTA belongs to this video: its Hanzi come from this lesson's narration
 *     or story frames and its characters from this video's story;
 *  6. at most `maxSharedShare` of the frames repeat any one of the
 *     `recentVideos` most recent same-language videos.
 * A failure stops preparation before paid voice with a brief that says, with
 * numbers, what to change or which visual to build. Pure functions; loaders
 * take an explicit root.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {LIVE_HERO_OBJECTS, LIVE_SCENE_ITEMS, LIVE_SCENE_PLACES, LIVE_STAGE_TYPES, findCue, normToken} from "./live-event-plan.mjs";
import {MEANING_ICON_KINDS} from "./meaning-visual-plan.mjs";

export const LIVE_SCENES_STAGE = "live-event-scenes-required";
export const LIVE_SCENES_BRIEF = "live-event-scenes-brief.md";
export const SCENE_LEXICON_FILE = "content/live-event-scenes.json";

const CJK = /[㐀-鿿]/gu;
const splitWords = (text) => String(text ?? "").split(/\s+/u).filter(Boolean).map((word) => ({text: word}));

function locate(list, narration, refOf, scene, cta) {
  const words = splitWords(narration);
  const hits = [];
  let cursor = 0;
  (Array.isArray(list) ? list : []).forEach((event, index) => {
    const hit = findCue(words, event?.cue, cursor, event?.occurrence ?? 1);
    if (hit) cursor = hit.end + 1;
    hits.push({event, index, hit});
  });
  return hits.map(({event, index, hit}, i) => {
    const next = hits.slice(i + 1).find((item) => item.hit)?.hit.start ?? words.length;
    const says = hit ? words.slice(hit.start, Math.max(hit.end + 1, next)).map((word) => word.text).join(" ") : "";
    return {ref: refOf(index), scene, cue: event?.cue ?? "", headline: event?.headline ?? "", stage: event?.stage ?? null,
      steps: Array.isArray(event?.steps) ? event.steps : [], cast: event?.cast ?? null, says, cta};
  });
}

/** Every spoken event in narration order: `ref` (`<scene id>#<n>`, CTA `cta<k>#<n>`), its narration words, stage and steps. */
export function trackEvents(episode, plan) {
  const events = [];
  for (const scene of (episode?.scenes ?? []).filter((item) => item.kind !== "cta"))
    events.push(...locate(plan?.scenes?.[scene.id], scene.narration, (i) => `${scene.id}#${i + 1}`, scene.id, false));
  (Array.isArray(plan?.cta) ? plan.cta : []).forEach((entry, k) =>
    events.push(...locate(entry?.events, entry?.copy, (i) => `cta${k + 1}#${i + 1}`, `cta${k + 1}`, true)));
  return events;
}

/** The stage as it looks at its start and after each step. */
export const eventStates = (event) => {
  const states = [event.stage ?? {}];
  for (const step of event.steps ?? []) states.push({...states.at(-1), ...step?.set});
  return states;
};

const DRAWABLE_OBJECTS = new Set([...LIVE_HERO_OBJECTS, ...MEANING_ICON_KINDS]);
/** The swap stage draws two bags whatever its kind says (src/live-event/Stages.tsx#SwapStage). */
const SWAP_KINDS = new Set(["bag"]);

function iconNames(value, found = []) {
  if (Array.isArray(value)) value.forEach((item) => iconNames(item, found));
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) {
      if (key === "icon" && typeof item === "string") found.push(item);
      else iconNames(item, found);
    }
  return found;
}

/** Kinds, places, items and icons the renderer cannot draw (the frame would be empty or wrong). */
export function undrawableDetails(stage, steps = []) {
  const bad = new Set();
  for (const state of eventStates({stage, steps})) {
    if (state.type && !Object.hasOwn(LIVE_STAGE_TYPES, state.type)) bad.add(`stage type «${state.type}»`);
    if (state.type === "object" && !DRAWABLE_OBJECTS.has(state.kind)) bad.add(`object kind «${state.kind}»`);
    if (state.type === "swap" && !SWAP_KINDS.has(state.kind)) bad.add(`swap kind «${state.kind}» (the swap stage only draws bags)`);
    if (state.type === "scene") {
      if (!LIVE_SCENE_PLACES.includes(state.place)) bad.add(`scene place «${state.place}»`);
      else for (const item of [state.items ?? []].flat()) if (!LIVE_SCENE_ITEMS[state.place].includes(item)) bad.add(`«${item}» in scene place «${state.place}»`);
    }
    if (state.type === "hanzi" && Array.isArray(state.objects))
      for (const kind of state.objects) if (!MEANING_ICON_KINDS.includes(kind)) bad.add(`hanzi object icon «${kind}»`);
    for (const icon of iconNames(state)) if (!MEANING_ICON_KINDS.includes(icon)) bad.add(`icon «${icon}»`);
  }
  return [...bad];
}

const plain = (text) => normToken(text);
const texts = (list, key = "text") => (Array.isArray(list) ? list : []).map((item) => (typeof item === "string" ? item : item?.[key] ?? "")).map(plain);

/** What a frame shows, for repetition checks: type + its content, ignoring decoration (pinyin, meaning, mood, timing). */
export function contentKey(event) {
  const s = eventStates(event).at(-1);
  const parts = [s.type];
  switch (s.type) {
  case "hanzi": parts.push(plain(s.text)); break;
  case "chat": parts.push(...(s.messages ?? []).map((m) => `${m.side}:${plain(m.text)}`)); break;
  case "scene": parts.push(s.place, ...[s.items ?? []].flat().sort(), ...(s.says ?? []).map((m) => `${m.by}:${plain(m.text)}`), plain(s.sign),
    plain(s.char), ...texts(s.menu), ...texts(s.signs)); break;
  case "object": parts.push(s.kind, s.state ?? ""); break;
  case "book": parts.push(...texts(s.chars), s.state ?? ""); break;
  case "phone": parts.push(s.screen ?? "", s.ring ? "ring" : "", s.call ? "call" : "", plain(s.typing?.pinyin), ...texts(s.typing?.candidates)); break;
  case "screen": parts.push(s.image ?? "", JSON.stringify(s.crop ?? {}), JSON.stringify(s.ring ?? {})); break;
  case "choice": case "buttons": parts.push(...texts(s.options ?? s.items).sort()); break;
  case "link": parts.push(...[s.left, s.right].map((side) => plain(typeof side === "string" ? side : side?.hanzi ?? side?.text))); break;
  case "route": parts.push(plain(s.from), plain(s.to)); break;
  case "icons": parts.push(...texts(s.items, "icon")); break;
  case "progress": parts.push(plain(s.label), ...texts(s.items)); break;
  case "logo": parts.push(...texts(s.tiles)); break;
  case "point": parts.push(s.toward ?? "", plain(s.label)); break;
  default: break;
  }
  return parts.join("|");
}

/** Normalized tokens of a text. */
const tokens = (text) => String(text ?? "").split(/[\s\-—–«»"“”„:;,.!?()]+/u).map(plain).filter(Boolean);

export async function loadSceneLexicon(root) {
  return JSON.parse(await fs.readFile(path.join(root, SCENE_LEXICON_FILE), "utf8"));
}

/** Lexicon concepts the text names, with the word that named each. */
export function conceptsIn(text, lexicon, lang) {
  const found = new Map();
  const toks = tokens(text);
  for (const concept of lexicon?.concepts ?? []) {
    const stems = (concept.stems?.[lang] ?? []).map(plain), words = (concept.words?.[lang] ?? []).map(plain);
    const hit = toks.find((tok) => stems.some((stem) => tok.startsWith(stem)) || words.includes(tok));
    if (hit && !found.has(concept.id)) found.set(concept.id, {concept, word: hit});
  }
  return [...found.values()];
}

const matches = (state, pattern) => Object.entries(pattern).every(([key, value]) =>
  Array.isArray(state[key]) ? state[key].includes(value) : state[key] === value);
/** Whether the event (at any step) shows one of the concept's visuals. */
export const showsConcept = (event, concept) => eventStates(event).some((state) => concept.show.some((pattern) => matches(state, pattern)));

const pct = (value) => `${Math.round(value * 100)}%`;
const lessonHanzi = (episode) => new Set((episode?.scenes ?? []).filter((scene) => scene.kind !== "cta").flatMap((scene) => String(scene.narration ?? "").match(CJK) ?? []));
const castIds = (event) => [event.cast?.id, ...eventStates(event).flatMap((state) => [
  ...(state.messages ?? []).map((m) => m.cast), ...(state.actors ?? []).map((a) => a.id)])].filter(Boolean);

/**
 * Whether the scene gate checks this episode: every episode dated on or after
 * `effectiveFromDate` (undated Expert episodes too) except the listed `exempt`
 * ones (already scheduled before the rule; approved history is not re-rendered).
 */
export function sceneGateApplies(episode, policy) {
  const gate = policy?.sceneGate;
  if (!gate) return false;
  if ((gate.exempt ?? []).some((item) => item.episodeId === episode?.id &&
      (!item.languages || !episode?.languageCode || item.languages.includes(episode.languageCode)))) return false;
  const date = String(episode?.date ?? "").slice(0, 10);
  return !date || !gate.effectiveFromDate || date >= gate.effectiveFromDate;
}

/**
 * Reasons the track does not yet show its own scenario (empty = ready) and the
 * visuals it needs, computed from the narration, the track and the lexicon.
 */
export function liveEventSceneErrors(episode, plan, policy, {lexicon, lang, recentTracks = []} = {}) {
  const gate = policy?.sceneGate;
  const errors = [], needs = [];
  if (!gate) return {errors, needs, metrics: null};
  const events = trackEvents(episode, plan);
  const story = events.filter((event) => !event.cta), cta = events.filter((event) => event.cta);

  // 1. Drawable.
  for (const event of events)
    for (const item of undrawableDetails(event.stage, event.steps))
      errors.push(`${event.ref}: the renderer cannot draw ${item}; use a drawable one or build it (brief, «Build»)`);

  // 2. Text share.
  const text = story.filter((event) => gate.textStages.includes(event.stage?.type));
  const textShare = story.length ? text.length / story.length : 0;
  if (textShare > gate.maxTextShare)
    errors.push(`${text.length} of ${story.length} story events (${pct(textShare)}) are text frames (${text.map((event) => `${event.ref} ${event.stage.type}`).join(", ")}); at most ${pct(gate.maxTextShare)} — show the scenario's places, people and objects acting`);

  // 3. Scenario things the narration names are drawn.
  for (const [index, event] of story.entries()) {
    const named = conceptsIn(event.says, lexicon, lang);
    if (!named.length) continue;
    const near = [story[index - 1], event, story[index + 1]].filter((other) => other && other.scene === event.scene);
    const sceneEvents = story.filter((other) => other.scene === event.scene);
    const showText = (concept) => concept.show.map((pattern) => JSON.stringify(pattern)).join(" or ");
    const shownNear = named.filter(({concept}) => near.some((other) => showsConcept(other, concept)));
    for (const {concept, word} of named)
      if (!shownNear.includes(named.find((item) => item.concept === concept)))
        needs.push({ref: event.ref, concept: concept.id, word, says: event.says, show: concept.show, now: event.stage?.type});
    if (!shownNear.length)
      errors.push(`${event.ref} says «${named.map((item) => item.word).join("», «")}» but neither it nor an adjacent event of «${event.scene}» shows it (now: ${event.stage?.type}${event.stage?.kind ? ` ${event.stage.kind}` : ""}); show ${named.map(({concept}) => showText(concept)).join("; ")}`);
    else for (const {concept, word} of named)
      if (!sceneEvents.some((other) => showsConcept(other, concept)))
        errors.push(`${event.ref} says «${word}» but no event of «${event.scene}» shows it; show ${showText(concept)}`);
  }

  // 4. No repeated picture inside the video.
  const seen = new Map();
  for (const event of story) {
    const key = contentKey(event);
    if (seen.has(key)) errors.push(`${event.ref} shows the same ${event.stage?.type} as ${seen.get(key)} (${key.split("|").slice(1).filter(Boolean).join(" ") || "same content"}); give it its own picture or make it a step of ${seen.get(key)}`);
    else seen.set(key, event.ref);
  }

  // 5. The CTA belongs to this video: Hanzi of its narration or of its own story frames.
  const ownHanzi = new Set([...lessonHanzi(episode), ...(JSON.stringify(story.map((event) => [event.stage, event.steps])).match(CJK) ?? [])]);
  const storyCast = new Set(story.flatMap(castIds));
  for (const event of cta) {
    const shown = JSON.stringify([event.stage, event.steps, event.headline]).match(CJK) ?? [];
    const foreign = [...new Set(shown.filter((ch) => !ownHanzi.has(ch) && !String(event.says).includes(ch)))];
    if (foreign.length) errors.push(`${event.ref} shows Hanzi that are not in this lesson (${foreign.join("")}); a CTA frame uses this video's own words`);
    const strangers = [...new Set(castIds(event).filter((id) => storyCast.size && !storyCast.has(id)))];
    if (strangers.length) errors.push(`${event.ref} shows ${strangers.join(", ")}, who is not in this video's story (${[...storyCast].join(", ")}); a CTA frame uses this video's own characters`);
  }

  // 6. Not mostly the frames of a recent video (genuine captures and pointer arrows are shared on purpose).
  const framesOf = (list) => list.filter((event) => event?.stage && !gate.sharedStages.includes(event.stage.type)).map(contentKey);
  const own = [...new Set(framesOf(events))];
  for (const recent of recentTracks) {
    const theirs = new Set(framesOf([...Object.values(recent.plan?.scenes ?? {}).flat(), ...(recent.plan?.cta ?? []).flatMap((entry) => entry?.events ?? [])]));
    const shared = own.filter((key) => theirs.has(key));
    if (own.length && shared.length / own.length > gate.maxSharedShare)
      errors.push(`${shared.length} of ${own.length} frames (${pct(shared.length / own.length)}) repeat ${recent.episodeId}; at most ${pct(gate.maxSharedShare)} — this video needs its own frames`);
  }
  return {errors, needs, metrics: {storyEvents: story.length, textEvents: text.length, textShare}};
}

const episodeDate = (id) => {
  const match = String(id ?? "").match(/-(\d{4})(\d{2})(\d{2})$/u);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};

/**
 * Event tracks of earlier videos in the same language (newest first), for the
 * repetition check. Undated (Expert) episodes compare with the newest tracks.
 */
export async function recentLiveEventTracks(episode, {root, language, limit}) {
  const dir = path.join(root, "content", "live-events");
  let names = [];
  try { names = await fs.readdir(dir); } catch (error) { if (error?.code !== "ENOENT") throw error; }
  const own = String(episode?.date ?? "").slice(0, 10) || "9999-12-31";
  const items = [];
  for (const name of names) {
    const match = name.match(/^(.+)\.([a-z]{2})\.json$/u);
    if (!match || match[2] !== language || match[1] === episode.id) continue;
    const date = episodeDate(match[1]);
    if (!date || date >= own) continue;
    items.push({episodeId: match[1], date, plan: JSON.parse(await fs.readFile(path.join(dir, name), "utf8"))});
  }
  return items.sort((a, b) => b.date.localeCompare(a.date) || a.episodeId.localeCompare(b.episodeId)).slice(0, limit);
}

/** The brief the producing agent works from (pure; tested). */
export function liveEventScenesBrief(episode, plan, {errors, needs, metrics}, {lang, trackFile, policy}) {
  const gate = policy.sceneGate;
  const rows = trackEvents(episode, plan).filter((event) => !event.cta)
    .map((event) => `| ${event.ref} | ${event.says.replaceAll("|", "/")} | ${event.stage?.type ?? ""}${event.stage?.kind ? ` ${event.stage.kind}` : ""}${event.stage?.place ? ` ${event.stage.place}` : ""} |`).join("\n");
  const build = needs.length ? needs.map((need) => `- **${need.ref}** says «${need.word}» (now ${need.now}): show ${need.show.map((p) => `\`${JSON.stringify(p)}\``).join(" or ")}`).join("\n")
    : "- none";
  return `# Live-event scenes to fix — ${episode.id} (${episode.languageCode})

Owner rule 2026-12-08: every frame shows this video's own scenario — its places, people and objects
acting on the spoken word — and the video stays unique. These checks are computed from the narration and
the track (\`scripts/live-event-scenes.mjs\`); no self-assessment can pass them. Preparation stopped before
paid voice. Fix every line below, then pass \`node scripts/live-event-check.mjs ${episode.id} --lang ${lang}\`.

## Why preparation stopped

${errors.map((error) => `- ${error}`).join("\n")}

Story events: ${metrics?.storyEvents ?? 0}; text frames: ${metrics?.textEvents ?? 0} (${pct(metrics?.textShare ?? 0)}, limit ${pct(gate.maxTextShare)}).

## Things the narration names that must be drawn

${build}

## Story events (\`${trackFile}\`)

| ref | narration | stage |
|---|---|---|
${rows}

## How to fix

- Tell the story with a \`scene\` stage: \`{"type":"scene","place":"<${LIVE_SCENE_PLACES.join("|")}>","actors":[{"id":"panda","slot":"..."}],"says":[{"by":"<slot>","text":"<Hanzi>","pinyin":"...","sub":"..."}],"count":0,"items":[...]}\`
  with \`steps\` on later words (\`count\` sends the next bubble, \`marks\` puts ✓/✕/? on an actor, \`moods\` changes faces, \`items\` adds props).
  Places, their slots and items: ${LIVE_SCENE_PLACES.map((place) => `${place} (${LIVE_SCENE_ITEMS[place].join(", ")})`).join("; ")}.
- Other scene stages: \`object\` (hero objects ${LIVE_HERO_OBJECTS.join(", ")} or a meaning icon), \`phone\` (call, ring, \`typing\` with pinyin → candidates),
  \`chat\`, \`route\`, \`swap\`, \`book\`, \`screen\` (genuine capture only). Hanzi cards teach the word; they never stand in for a place or object.
- The CTA reuses this video's own characters and Hanzi (logo \`tiles\`, progress \`items\`), never another video's.

## Build what is not drawable yet

A thing the narration names that no visual can show is added once, with its test and a looked-at still:
1. a new scene \`place\` or \`item\` in \`src/live-event/Scenes.tsx\` + \`LIVE_SCENE_PLACES\`/\`LIVE_SCENE_ITEMS\` (scripts/live-event-plan.mjs);
2. or a hero object in \`src/live-event/Objects.tsx\` + \`LIVE_HERO_OBJECTS\`;
3. then a concept in \`${SCENE_LEXICON_FILE}\` (RU + TG stems → the new visual) so every later video must show it too.
Original vector drawing only; characters only from the HSK AI cast; everything inside the safe band.
`;
}
