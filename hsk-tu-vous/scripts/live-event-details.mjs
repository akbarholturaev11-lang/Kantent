/**
 * Live-event detail gate (owner rule 2026-12-07,
 * `content/visual-system.json#liveEventMotion.detailGate`,
 * `content/EDITING_SPEC.md#live-event-motion` item 12).
 *
 * Every video release stops until the AI agent that prepares it (Codex,
 * Claude Code, Antigravity or any other producing agent) has confirmed, event
 * by event, that the frame shows the concrete detail its own narration names.
 * A detail the library cannot draw yet is recorded as `fit: "missing"` with
 * the component it needs; preparation then stops with a build brief, the agent
 * builds the component into the shared library and continues. Two
 * deterministic checks keep videos unique: a cap on generic frames (logo,
 * bare question mark) and a cap on frames repeated from recent videos.
 *
 * The audit lives in the track as `detailAudit`
 *   {auditedBy, trackHash, events: [{ref, says, shows, fit, need?}]}
 * and is bound to the hash of the track's events, so any edit of an event
 * needs a fresh audit. A kind or icon the renderer cannot draw is refused
 * whatever the audit says. Pure functions; the loaders take an explicit root.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {LIVE_HERO_OBJECTS, LIVE_STAGE_TYPES, findCue, normToken} from "./live-event-plan.mjs";
import {MEANING_ICON_KINDS} from "./meaning-visual-plan.mjs";

export const LIVE_DETAILS_STAGE = "live-event-details-required";
export const LIVE_DETAILS_BRIEF = "live-event-details-brief.md";
export const DETAIL_FITS = ["exact", "missing"];

/** Key-sorted JSON, so equal objects always give equal text. */
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

/** SHA-256 of the track's spoken events (scenes and CTA); cover and the audit itself are excluded. */
export function trackDetailHash(plan) {
  return crypto.createHash("sha256").update(stableJson({scenes: plan?.scenes ?? {}, cta: plan?.cta ?? []}), "utf8").digest("hex");
}

/** What a frame looks like, for repetition checks: the whole stage, key-sorted. */
export const stageSignature = (stage) => stableJson(stage ?? null);

const splitWords = (text) => String(text ?? "").split(/\s+/u).filter(Boolean).map((word) => ({text: word}));

function locate(list, narration, refOf, cta) {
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
    return {ref: refOf(index), cue: event?.cue ?? "", headline: event?.headline ?? "", stage: event?.stage ?? null,
      steps: Array.isArray(event?.steps) ? event.steps : [], says, cta};
  });
}

/**
 * Every spoken event of the track in narration order, with a stable `ref`
 * (`<scene id>#<n>`, CTA entries `cta<k>#<n>`) and the narration words it covers.
 */
export function trackEvents(episode, plan) {
  const events = [];
  for (const scene of (episode?.scenes ?? []).filter((item) => item.kind !== "cta"))
    events.push(...locate(plan?.scenes?.[scene.id], scene.narration, (i) => `${scene.id}#${i + 1}`, false));
  (Array.isArray(plan?.cta) ? plan.cta : []).forEach((entry, k) =>
    events.push(...locate(entry?.events, entry?.copy, (i) => `cta${k + 1}#${i + 1}`, true)));
  return events;
}

/** Skeleton audit for the producing agent: `says` is filled from the narration, `shows`/`fit` are its own judgement. */
export function detailAuditTemplate(episode, plan, auditedBy = "<agent>") {
  return {
    auditedBy,
    trackHash: trackDetailHash(plan),
    events: trackEvents(episode, plan).map((event) => ({ref: event.ref, says: event.says, shows: "", fit: ""})),
  };
}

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

/**
 * Kinds and icons an event names that the renderer cannot draw: the frame
 * would show an empty tile (or a bag) instead of the detail its words name.
 */
export function undrawableDetails(stage, steps = []) {
  const states = [stage ?? {}, ...steps.map((step) => ({...stage, ...step?.set}))];
  const bad = new Set();
  for (const state of states) {
    if (state.type === "object" && !DRAWABLE_OBJECTS.has(state.kind)) bad.add(`object kind «${state.kind}»`);
    if (state.type === "swap" && !SWAP_KINDS.has(state.kind)) bad.add(`swap kind «${state.kind}» (the swap stage only draws bags)`);
    if (state.type === "hanzi" && Array.isArray(state.objects))
      for (const kind of state.objects) if (!MEANING_ICON_KINDS.includes(kind)) bad.add(`hanzi object icon «${kind}»`);
    for (const icon of iconNames(state)) if (!MEANING_ICON_KINDS.includes(icon)) bad.add(`icon «${icon}»`);
  }
  return [...bad];
}

const episodeDate = (id) => {
  const match = String(id ?? "").match(/-(\d{4})(\d{2})(\d{2})$/u);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};

/**
 * Event tracks of earlier videos in the same language (newest first), for the
 * repetition check. Only tracks whose episode id carries a date before this one.
 */
export async function recentLiveEventTracks(episode, {root, language, limit}) {
  const dir = path.join(root, "content", "live-events");
  let names = [];
  try { names = await fs.readdir(dir); } catch (error) { if (error?.code !== "ENOENT") throw error; }
  const own = String(episode?.date ?? "").slice(0, 10);
  const items = [];
  for (const name of names) {
    const match = name.match(/^(.+)\.([a-z]{2})\.json$/u);
    if (!match || match[2] !== language || match[1] === episode.id) continue;
    const date = episodeDate(match[1]);
    if (!date || !own || date >= own) continue;
    items.push({episodeId: match[1], date, plan: JSON.parse(await fs.readFile(path.join(dir, name), "utf8"))});
  }
  return items.sort((a, b) => b.date.localeCompare(a.date) || a.episodeId.localeCompare(b.episodeId)).slice(0, limit);
}

/**
 * Reasons the track does not yet show its own scenario's details (empty =
 * ready), plus the components the producing agent recorded as missing.
 */
export function liveEventDetailErrors(episode, plan, policy, {recentTracks = []} = {}) {
  const gate = policy?.detailGate;
  const errors = [], missing = [];
  if (!gate) return {errors, missing};
  const events = trackEvents(episode, plan);
  const story = events.filter((event) => !event.cta);

  // 1. The agent's own audit, bound to the current events.
  const audit = plan?.detailAudit;
  if (!audit || typeof audit !== "object") {
    errors.push("no detailAudit: the producing agent has not confirmed that each frame shows its narration's own detail");
  } else {
    if (typeof audit.auditedBy !== "string" || !audit.auditedBy.trim() || audit.auditedBy.includes("<"))
      errors.push("detailAudit.auditedBy must name the agent that audited the frames (codex, claude-code, antigravity, ...)");
    if (audit.trackHash !== trackDetailHash(plan))
      errors.push(`detailAudit is stale: the events changed after the audit (current trackHash ${trackDetailHash(plan)}); audit them again`);
    const entries = Array.isArray(audit.events) ? audit.events : [];
    const byRef = new Map(entries.map((entry) => [entry?.ref, entry]));
    for (const event of events) {
      const entry = byRef.get(event.ref);
      if (!entry) { errors.push(`${event.ref} «${event.headline}»: not audited`); continue; }
      if (typeof entry.says !== "string" || !entry.says.trim() || normToken(entry.says) !== normToken(event.says))
        errors.push(`${event.ref}: "says" must quote this event's narration words «${event.says}» (--audit-template fills them)`);
      if (typeof entry.shows !== "string" || entry.shows.trim().length < 8)
        errors.push(`${event.ref}: "shows" must describe what the frame concretely shows`);
      if (!DETAIL_FITS.includes(entry.fit))
        errors.push(`${event.ref}: "fit" must be one of ${DETAIL_FITS.join(", ")}`);
      else if (entry.fit === "missing") {
        if (typeof entry.need !== "string" || !entry.need.trim())
          errors.push(`${event.ref}: a missing detail needs "need" (the component to build)`);
        missing.push({ref: event.ref, says: entry.says, shows: entry.shows, need: String(entry.need ?? "").trim()});
        errors.push(`${event.ref}: the frame does not show «${entry.says}» yet — build ${entry.need ?? "the missing component"}`);
      }
    }
    for (const entry of entries)
      if (!events.some((event) => event.ref === entry?.ref)) errors.push(`detailAudit entry ${entry?.ref} is not an event of the track`);
  }

  // 2. A frame must be drawable: an unknown kind or icon renders an empty tile, whatever the audit says.
  for (const event of events)
    for (const item of undrawableDetails(event.stage, event.steps))
      errors.push(`${event.ref}: the renderer cannot draw ${item}, so the frame would be empty; use a drawable kind or build it (brief, step 2)`);

  // 3. Generic frames stand in for no detail at all.
  const generic = story.filter((event) => gate.genericStages.includes(event.stage?.type));
  if (story.length && generic.length / story.length > gate.maxGenericShare)
    errors.push(`${generic.length} of ${story.length} story events are generic frames (${gate.genericStages.join(", ")}: ${generic.map((event) => event.ref).join(", ")}); show the scenario's own objects, places and actions (limit ${Math.round(gate.maxGenericShare * 100)}%)`);

  // 4. Unique inside the video: two story events never show the same picture.
  const seen = new Map();
  for (const event of story) {
    const signature = stageSignature(event.stage);
    if (seen.has(signature)) errors.push(`${event.ref} shows the same picture as ${seen.get(signature)}; give this idea its own frame or make it a step of the earlier event`);
    else seen.set(signature, event.ref);
  }

  // 5. Unique across videos: not mostly the frames of a recent video.
  const own = [...seen.keys()];
  for (const recent of recentTracks) {
    const theirs = new Set(Object.values(recent.plan?.scenes ?? {}).flat().map((event) => stageSignature(event?.stage)));
    const shared = own.filter((signature) => theirs.has(signature));
    if (own.length && shared.length / own.length > gate.maxSharedShare)
      errors.push(`${shared.length} of ${own.length} frames repeat ${recent.episodeId}; this scenario needs its own frames (limit ${Math.round(gate.maxSharedShare * 100)}%)`);
  }
  return {errors, missing};
}

/** The build brief the producing agent works from (pure; tested). */
export function liveEventDetailsBrief(episode, plan, {errors, missing}, {lang, trackFile}) {
  const events = trackEvents(episode, plan);
  const rows = events.map((event) => `| ${event.ref} | ${event.says.replaceAll("|", "/")} | ${String(event.stage?.type ?? "")}${event.stage?.kind ? ` ${event.stage.kind}` : ""} |`).join("\n");
  const build = missing.length
    ? missing.map((item) => `- **${item.ref}** — says «${item.says}»; now shows: ${item.shows}. Build: ${item.need}`).join("\n")
    : "- none recorded yet: audit every event first (below).";
  return `# Live-event details to confirm or build — ${episode.id} (${episode.languageCode})

Owner rule 2026-12-07: every video must show the right details of its own scenario and stay unique.
Preparation stopped before paid voice. **You — the AI agent preparing this video (Codex, Claude Code,
Antigravity or any other) — own this step:** confirm each frame, build what is missing, then continue.

## Why preparation stopped

${errors.map((error) => `- ${error}`).join("\n")}

## Events to audit

| ref | narration it covers | stage |
|---|---|---|
${rows}

## 1. Audit every event (honestly)

Add \`detailAudit\` to \`${trackFile}\`. Print a skeleton with the current \`trackHash\`:
\`node scripts/live-event-check.mjs ${episode.id} --lang ${lang} --audit-template\`

For each event write \`shows\` (what the frame concretely shows) and \`fit\`:
- \`exact\` — the frame shows the specific thing, place, action, person (HSK AI cast) or real screen the words name;
- \`missing\` — it shows something generic or wrong because the library cannot draw it yet; add \`need\`
  (the exact component to build, with its states, e.g. "object kind umbrella: closed → opens on «открывает»").
A logo, a bare «?» or a hanzi card is \`exact\` only when the words are about the brand, a question or that hanzi.

## 2. Build each missing detail (once, into the shared library)

${build}

Choose the smallest fitting extension:
1. **Icon** for a \`kind\` of \`object\`/\`swap\`/\`icons\`/\`route\`: add it to \`MEANING_ICON_KINDS\`
   (scripts/meaning-visual-plan.mjs, ${MEANING_ICON_KINDS.length} kinds now) and draw it in \`src/pro-motion/MeaningIcons.tsx\`.
2. **Large hero object** with states (like ${LIVE_HERO_OBJECTS.join(", ")}): draw it in \`src/live-event/Objects.tsx\`,
   add it to \`LIVE_HERO_OBJECTS\` (scripts/live-event-plan.mjs) and render it from the \`object\` stage.
3. **New stage** for an idea no stage can act out (stages now: ${Object.keys(LIVE_STAGE_TYPES).join(", ")}): add it to
   \`src/live-event/Stages.tsx\`, \`LIVE_STAGE_TYPES\` and \`stageNaturalHeight\`, with a test.
4. **Real app screen**: only a genuine capture saved under \`public/promo-captures/\`; never a fabricated screen.

Rules: original vector drawing; characters only from the HSK AI cast; the picture changes on later words
(\`steps\`); everything inside the safe band; labels in the video's language; no copied brand art.

## 3. Verify and continue

- \`node --test scripts/live-event-*.test.mjs\` and \`npx tsc --noEmit\` pass;
- render a still of the new detail (\`node scripts/live-event-check.mjs ${episode.id} --lang ${lang} --stills\` after voice,
  or \`node scripts/render-live-event-comparison.mjs <saved-dir> --stills <frames>\`) and LOOK at it;
- use the component in the event, set \`fit: "exact"\`, refresh \`trackHash\` (--audit-template prints it), rerun
  \`node scripts/live-event-check.mjs ${episode.id} --lang ${lang}\`, then rerun preparation;
- commit the new component with its test and the track: the next video can reuse it.
`;
}
