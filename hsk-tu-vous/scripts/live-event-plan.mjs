import {scopedUiCaptureError} from "./ui-capture-path.mjs";

/**
 * Live-event motion ("ovoz = ekrandagi tirik voqea"), owner request 2026-12-07.
 *
 * Every spoken idea is proven on screen at its own word cue by one large,
 * understandable live visual event (a waveform that plays, a bag that has no
 * ribbon, a cup that pops out, a phone that rings, a button that is pressed,
 * a chart that grows). An author writes a per-episode, per-language event
 * track (`content/live-events/<episode-id>.<lang>.json`); this pure module
 * binds it to the imported word cues and refuses a track that leaves the
 * viewer looking at a frozen picture.
 *
 * Browser-safe (no Node imports): the Remotion renderer imports the same
 * functions. Timestamps come only from imported word cues; nothing is
 * estimated or invented.
 */

export const LIVE_EVENT_STYLE_ID = "live-event-v1";

/** Stage components src/live-event/Stages.tsx draws, with required props. */
export const LIVE_STAGE_TYPES = {
  hanzi: ["text"],
  chat: ["messages"],
  audio: [],
  book: ["chars"],
  phone: [],
  object: ["kind"],
  swap: ["kind"],
  route: ["from", "to"],
  choice: ["options", "answer"],
  screen: ["image", "crop"],
  link: ["left", "right"],
  progress: ["label"],
  logo: [],
  point: [],
  question: [],
  buttons: ["items"],
  icons: ["items"],
  scene: ["place"],
};

export const LIVE_CAST_IDS = ["panda", "dragon", "crane", "monkey", "rabbit"];
export const LIVE_CAST_MOODS = ["idle", "talk", "correct", "wrong", "celebrate", "proud", "dismissive", "one-heart", "loading"];
/**
 * Places the `scene` stage draws (src/live-event/Scenes.tsx) with the props
 * each can show: a scenario's setting with HSK AI actors and speech bubbles.
 */
export const LIVE_SCENE_PLACES = ["taxi", "cafe", "desk", "street", "station"];
export const LIVE_SCENE_ITEMS = {
  taxi: ["button", "sign", "station"],
  cafe: ["menu", "cup", "water", "register"],
  desk: ["notebook", "pencil", "clock"],
  street: ["sign"],
  station: ["sign", "train"],
};
/** Actor positions inside each place. */
export const LIVE_SCENE_SLOTS = {
  taxi: ["driver", "passenger"],
  cafe: ["staff", "customer"],
  desk: ["writer"],
  street: ["left", "right"],
  station: ["left", "right"],
};
/** Objects drawn as full live illustrations; other kinds use the meaning-icon lexicon. */
export const LIVE_HERO_OBJECTS = ["bag", "cup", "gift", "train", "shop", "book", "phone"];
/** Where the `point` stage's arrow aims: the platform's own UI (channel name, username) sits outside the safe band. */
export const LIVE_POINT_TARGETS = ["bottom-left", "bottom-right", "bottom"];
/** Genuine captures: product screens (promo-captures) and the owner-supplied platform-route screenshots (cta). */
const GENUINE_CAPTURE = /^(promo-captures|cta)\//u;

const PUNCT = /[«»"“”„'‘’ʻʼ.,!?;:…—–\-()[\]{}？！，。：；、·]/gu;
const CJK = /[㐀-鿿]/u;

/** Comparable form of a spoken or written token (case, ё, punctuation). */
export function normToken(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().replace(/ё/gu, "е")
    .replace(/[\u0300\u0301]/gu, "").replace(PUNCT, "").replace(/\s+/gu, "");
}

export const hasCjk = (text) => CJK.test(String(text ?? ""));

const msToFrame = (ms, fps) => Math.round((ms * fps) / 1000);

/** First index ≥ from where consecutive words spell `cue` exactly. */
export function findCue(words, cue, from = 0, occurrence = 1) {
  const target = normToken(cue);
  if (!target) return null;
  let seen = 0;
  for (let i = Math.max(0, from); i < words.length; i++) {
    let acc = "";
    for (let j = i; j < words.length; j++) {
      acc += normToken(words[j].text);
      if (acc === target) {
        seen++;
        if (seen === occurrence) return { start: i, end: j };
        break;
      }
      if (!target.startsWith(acc)) break;
    }
  }
  return null;
}

/** A headline token matches a spoken word exactly, or as an inflected stem (≥4 letters). */
function tokenMatches(token, word) {
  const a = normToken(token), b = normToken(word);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  return shorter >= 4 && !hasCjk(a) && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3;
}

const ICON_TOKEN = /^\{([a-z-]+)\}$/u;

export function liveEventPolicy(visualSystem) {
  const policy = visualSystem?.liveEventMotion;
  if (!policy || policy.styleId !== LIVE_EVENT_STYLE_ID) throw Error("visual-system.json#liveEventMotion is missing or not " + LIVE_EVENT_STYLE_ID);
  return policy;
}

/** Canvas width the layout tokens refer to (1080 x 1920). */
export const LIVE_CANVAS_W = 1080;
const HEADLINE_SCALES = [1, .86, .74, .64, .56];

/**
 * Largest headline size at which every word fits the safe column
 * (layout.stageLeftPx .. canvas - stageRightPx) in at most headlineMaxLines
 * lines above the stage. Width is estimated conservatively (bold sans 0.62 em,
 * CJK 1 em, an icon chip 1.25 em, word gap 0.26 em). Null when even the
 * smallest size does not fit: the headline must be shortened.
 */
export function headlineFit(tokens, layout) {
  const width = Math.min(layout.headlineMaxWidthPx, LIVE_CANVAS_W - layout.stageLeftPx - layout.stageRightPx);
  const room = layout.stageTopPx - layout.headlineTopPx - 12;
  const items = tokens.map((token) => typeof token === "string" ? {text: token.match(ICON_TOKEN) ? "" : token, icon: ICON_TOKEN.test(token)} : token);
  for (const scale of HEADLINE_SCALES) {
    const size = layout.headlineFontPx * scale;
    let lines = 1, line = 0;
    for (const item of items) {
      const w = item.icon ? size * 1.25 : [...item.text].reduce((n, ch) => n + (hasCjk(ch) ? 1 : .62) * size, 0);
      const next = line ? line + size * .26 + w : w;
      if (next > width && line) { lines++; line = w; } else line = next;
    }
    const height = lines * size * layout.headlineLineHeight + (lines - 1) * size * .14;
    if (lines <= layout.headlineMaxLines && height <= room) return {size, lines, height};
  }
  return null;
}

/** Comparison key of a spoken CTA copy (case, punctuation and ё ignored). */
export const ctaCopyKey = (copy) => String(copy ?? "").split(/\s+/u).map(normToken).filter(Boolean).join(" ");

/**
 * The track's CTA entry for one spoken CTA copy (owner rule 2026-12-07: the CTA
 * is part of the video, told in this video's context with its own live events;
 * only its verified voice is reused). Entries: plan.cta = [{copy, events}].
 */
export function ctaEntryFor(plan, copy) {
  const key = ctaCopyKey(copy);
  return (Array.isArray(plan?.cta) ? plan.cta : []).find((entry) => ctaCopyKey(entry?.copy) === key) ?? null;
}

/** Production switch: only after the owner's recorded approval and from its date. */
export function liveEventActive(episode, policy) {
  if (!policy?.enabled || !policy.effectiveFromDate) return false;
  if (episode?.kind === "expert" && episode.date === null && !episode?.publishDate) return true;
  const date = String(episode?.date ?? episode?.publishDate ?? "").slice(0, 10);
  return Boolean(date) && date >= policy.effectiveFromDate;
}

function validateStage(stage, where, locale) {
  if (!stage || typeof stage !== "object") throw Error(`${where}: stage is required`);
  const required = LIVE_STAGE_TYPES[stage.type];
  if (!required) throw Error(`${where}: unknown stage type "${stage.type}"`);
  for (const key of required)
    if (stage[key] === undefined || stage[key] === null || stage[key] === "") throw Error(`${where}: stage ${stage.type} needs "${key}"`);
  if (stage.type === "choice" && !stage.options.includes(stage.answer)) throw Error(`${where}: choice answer must be one of its options`);
  if (stage.type === "screen" && !GENUINE_CAPTURE.test(stage.image)) throw Error(`${where}: a screen must be a genuine capture under public/promo-captures or public/cta`);
  if (stage.type === "phone" && stage.screen && !GENUINE_CAPTURE.test(stage.screen)) throw Error(`${where}: a phone screen must be a genuine capture under public/promo-captures or public/cta`);
  const capture = stage.type === "screen" ? stage.image : stage.type === "phone" ? stage.screen : null;
  const captureError = scopedUiCaptureError(capture, locale);
  if (captureError) throw Error(`${where}: ${captureError}`);
  if (stage.type === "point" && stage.toward && !LIVE_POINT_TARGETS.includes(stage.toward)) throw Error(`${where}: point toward must be one of ${LIVE_POINT_TARGETS.join(", ")}`);
  if (stage.type === "scene") validateScene(stage, where);
}

/** A scene: a drawn place, HSK AI cast as its actors, speech bubbles from an actor's slot. */
function validateScene(stage, where) {
  const slots = LIVE_SCENE_SLOTS[stage.place];
  if (!slots) throw Error(`${where}: scene place must be one of ${LIVE_SCENE_PLACES.join(", ")}`);
  for (const actor of stage.actors ?? []) {
    if (!LIVE_CAST_IDS.includes(actor?.id)) throw Error(`${where}: scene actors are HSK AI characters (${LIVE_CAST_IDS.join(", ")})`);
    if (!slots.includes(actor.slot)) throw Error(`${where}: actor slot "${actor.slot}" is not a slot of ${stage.place} (${slots.join(", ")})`);
    if (actor.mood && !LIVE_CAST_MOODS.includes(actor.mood)) throw Error(`${where}: unknown actor mood "${actor.mood}"`);
  }
  for (const line of stage.says ?? [])
    if (!slots.includes(line?.by) || !String(line?.text ?? "").trim()) throw Error(`${where}: each scene bubble needs text and "by" = one of ${slots.join(", ")}`);
  for (const item of [stage.items ?? []].flat())
    if (!LIVE_SCENE_ITEMS[stage.place].includes(item)) throw Error(`${where}: ${stage.place} cannot show "${item}" (${LIVE_SCENE_ITEMS[stage.place].join(", ")})`);
  for (const [slot, glyph] of Object.entries(stage.marks ?? {}))
    if (!slots.includes(slot) || !["✓", "✕", "?", "!"].includes(glyph)) throw Error(`${where}: scene marks are {<slot>: "✓"|"✕"|"?"|"!"} with slots ${slots.join(", ")}`);
  for (const [slot, mood] of Object.entries(stage.moods ?? {}))
    if (!slots.includes(slot) || !LIVE_CAST_MOODS.includes(mood)) throw Error(`${where}: scene moods are {<slot>: <cast mood>} with slots ${slots.join(", ")}`);
}

function validateCast(cast, where) {
  if (!cast) return;
  if (!LIVE_CAST_IDS.includes(cast.id)) throw Error(`${where}: cast must be an HSK AI character (${LIVE_CAST_IDS.join(", ")})`);
  if (cast.mood && !LIVE_CAST_MOODS.includes(cast.mood)) throw Error(`${where}: unknown cast mood "${cast.mood}"`);
}

/** Static checks of one authored event list against the words it is spoken on. */
function validateEventList(authored, narration, where0, policy, errors, locale) {
  const moods = Object.keys(policy.moods);
  const words = String(narration ?? "").split(/\s+/u).filter(Boolean).map((text) => ({ text }));
  let cursor = 0;
  authored.forEach((event, index) => {
    const where = `${where0} event ${index + 1}`;
    try { validateStage(event.stage, where, locale); validateCast(event.cast, where); } catch (error) { errors.push(error.message); }
    if (event.mood && !moods.includes(event.mood)) errors.push(`${where}: unknown mood "${event.mood}"`);
    if (policy.layout && !headlineFit(String(event.headline ?? "").split(/\s+/u).filter(Boolean), policy.layout))
      errors.push(`${where}: headline is too long to fit ${policy.layout.headlineMaxLines} lines in the safe band; shorten it`);
    const hit = findCue(words, event.cue, cursor, event.occurrence ?? 1);
    if (!hit) { errors.push(`${where}: cue "${event.cue}" is not in the narration order`); return; }
    cursor = hit.end + 1;
    let stage = event.stage ?? {};
    for (const step of event.steps ?? []) {
      if (!findCue(words, step.cue, hit.start, step.occurrence ?? 1))
        errors.push(`${where}: step cue "${step.cue}" is not spoken after the event cue`);
      stage = {...stage, ...step.set};
      // A late screen swap must not bypass the same language/path guard.
      if (stage.type === "screen" || (stage.type === "phone" && stage.screen)) {
        try { validateStage(stage, where + " step", locale); }
        catch (error) { errors.push(error.message); }
      }
    }
  });
}

/** Validate the episode's cover plan (`content/EDITING_SPEC.md#video-cover`). */
export function validateLiveEventCover(cover, episode, policy, errors = []) {
  if (!cover || typeof cover !== "object" || Array.isArray(cover)) {
    if (liveEventActive(episode, policy))
      errors.push("cover: missing {kicker, title (1-line intrigue hook <= 24 chars), hanzi, mood, stage, cast} for minimalist video cover");
    return errors;
  }
  const cleanTitle = String(cover.title ?? "").trim();
  if (!cleanTitle || [...cleanTitle].length > 24 || /[\r\n]/u.test(cleanTitle))
    errors.push("cover: title must be a single concise line (1–3 words, <= 24 chars)");
  if (cover.kicker !== undefined && (typeof cover.kicker !== "string" || !cover.kicker.trim() || [...cover.kicker.trim()].length > 36))
    errors.push("cover: kicker must be a concise string (<= 36 chars)");
  if (cover.hanzi !== undefined) {
    if (!Array.isArray(cover.hanzi) || cover.hanzi.length > 2 || cover.hanzi.some((h) => typeof h !== "string" || !h.trim() || [...h.trim()].length > 10))
      errors.push("cover: hanzi must be at most 2 concise tags (<= 10 chars each)");
  }
  if (cover.badIndex !== undefined && (!Number.isInteger(cover.badIndex) || cover.badIndex < 0 || !Array.isArray(cover.hanzi) || cover.badIndex >= cover.hanzi.length))
    errors.push("cover: badIndex must reference an existing cover.hanzi entry");
  if (cover.mood !== undefined && !Object.keys(policy.moods ?? {}).includes(cover.mood))
    errors.push(`cover: unknown mood "${cover.mood}"`);
  try { validateStage(cover.stage, "cover", episode?.languageCode); } catch (error) { errors.push(error.message); }
  if (cover.cast) {
    try { validateCast(cover.cast, "cover"); } catch (error) { errors.push(error.message); }
  } else if (episode?.kind !== "advertisement") {
    errors.push("cover: cast reaction (e.g. {id: \"panda\", mood: \"wrong\"}) is required for lessons, series parts, and expert covers");
  }
  return errors;
}

/**
 * Static checks that need no voice: run before paid TTS. `ctaCopies` are the
 * spoken CTA texts the episode will be rendered with (every platform ending);
 * by default the episode's own CTA scene. Each needs its own CTA events.
 */
export function validateLiveEventSource(episode, plan, policy, { ctaCopies } = {}) {
  const errors = [];
  if (plan?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (plan?.episodeId !== episode.id) errors.push("episodeId does not match the episode");
  if (liveEventActive(episode, policy) || plan?.cover !== undefined) validateLiveEventCover(plan?.cover, episode, policy, errors);
  const scenes = episode.scenes.filter((scene) => scene.kind !== "cta");
  for (const scene of scenes) {
    const authored = plan?.scenes?.[scene.id];
    if (!Array.isArray(authored) || !authored.length) { errors.push(`scene ${scene.id}: no live events`); continue; }
    validateEventList(authored, scene.narration, `scene ${scene.id}`, policy, errors, episode.languageCode);
  }
  for (const id of Object.keys(plan?.scenes ?? {}))
    if (!scenes.some((scene) => scene.id === id)) errors.push(`plan scene ${id} is not a non-CTA scene of the episode`);
  const copies = [...new Set((ctaCopies ?? episode.scenes.filter((scene) => scene.kind === "cta").map((scene) => scene.narration))
    .map((copy) => String(copy ?? "").trim()).filter(Boolean))];
  for (const copy of copies) {
    const entry = ctaEntryFor(plan, copy);
    if (!entry || !Array.isArray(entry.events) || !entry.events.length) { errors.push(`CTA «${copy}»: no live events (the CTA is told in this video's context)`); continue; }
    validateEventList(entry.events, copy, `CTA «${copy.slice(0, 40)}»`, policy, errors, episode.languageCode);
  }
  if (plan?.cta !== undefined && !Array.isArray(plan.cta)) errors.push("cta must be a list of {copy, events}");
  return errors;
}

/**
 * Give every imported word to exactly one scene: the scene whose time range
 * holds its start. A word that starts at most 400 ms before a boundary moves
 * to the next scene only when it is that scene's first narration word (and
 * not also the previous scene's last word).
 */
function assignSceneWords(wordCues, timeScenes, episode) {
  const words = wordCues.filter((word) => String(word.text).trim());
  const owner = words.map((word) => timeScenes.findIndex((scene, i) =>
    word.startMs >= scene.startMs && (i + 1 >= timeScenes.length || word.startMs < timeScenes[i + 1].startMs)));
  const tokens = (sceneId) => String(episode.scenes.find((scene) => scene.id === sceneId)?.narration ?? "")
    .split(/\s+/u).map(normToken).filter(Boolean);
  for (let s = 1; s < timeScenes.length; s++) {
    const nextTokens = tokens(timeScenes[s].sceneId), prevTokens = tokens(timeScenes[s - 1].sceneId);
    const lastIdx = owner.lastIndexOf(s - 1);
    if (lastIdx < 0 || !nextTokens.length) continue;
    const maxLead = Math.min(3, nextTokens.length);
    for (let len = maxLead; len >= 1; len -= 1) {
      const startIdx = lastIdx - len + 1;
      if (startIdx < 0 || owner[startIdx] !== s - 1) continue;
      if (prevTokens.slice(-len).join(" ") === nextTokens.slice(0, len).join(" ")) continue;
      const matches = Array.from({ length: len }, (_, j) =>
        owner[startIdx + j] === s - 1 &&
        normToken(words[startIdx + j].text) === nextTokens[j] &&
        (timeScenes[s].startMs - words[startIdx + j].startMs <= 400 ||
          (Number.isFinite(words[startIdx + j].endMs) && timeScenes[s].startMs - words[startIdx + j].endMs <= 150)),
      ).every(Boolean);
      if (matches) {
        for (let j = 0; j < len; j += 1) owner[startIdx + j] = s;
        break;
      }
    }
  }
  return timeScenes.map((_, s) => words.filter((_, i) => owner[i] === s));
}

/**
 * Bind the authored track to the imported cues. Returns frame-exact events,
 * headline reveal frames, caption words, steps, cast entries and sound cues.
 */
export function compileLiveEvents({ episode, cueTimeline, plan, fps, policy, lessonTextHash }) {
  if (!cueTimeline || cueTimeline.episodeId !== episode.id || cueTimeline.fps !== fps || cueTimeline.voiceTextHash !== episode.voiceTextHash)
    throw Error("Live events need the episode's exact imported cue timeline");
  // The track is bound to the lesson narration (all non-CTA scenes), so every
  // platform variant with its own CTA voice compiles the same track.
  if (!lessonTextHash || plan.lessonTextHash !== lessonTextHash)
    throw Error("Live event track is bound to a different narration; re-author it for the current lesson text");
  const sourceErrors = validateLiveEventSource(episode, plan, policy);
  if (sourceErrors.length) throw Error("Live event track is incomplete:\n- " + sourceErrors.join("\n- "));
  const lead = policy.leadFrames;
  const timeScenes = cueTimeline.scenes;
  const sceneWordLists = assignSceneWords(cueTimeline.wordCues, timeScenes, episode);
  const compiledScenes = [];
  let previousMood = null;
  for (let s = 0; s < timeScenes.length; s++) {
    const timed = timeScenes[s];
    const scene = episode.scenes.find((item) => item.id === timed.sceneId);
    if (!scene) continue;
    const from = msToFrame(timed.startMs, fps), to = msToFrame(timed.endMs, fps);
    const words = sceneWordLists[s];
    const authored = scene.kind === "cta" ? ctaEntryFor(plan, scene.narration)?.events : plan.scenes[scene.id];
    if (!authored?.length) throw Error(`scene ${scene.id}: no live events for «${String(scene.narration ?? "").slice(0, 60)}»`);
    let cursor = 0;
    const events = authored.map((event, index) => {
      const hit = findCue(words, event.cue, cursor, event.occurrence ?? 1);
      if (!hit) throw Error(`scene ${scene.id}: event cue "${event.cue}" has no imported word cue`);
      cursor = hit.end + 1;
      return { event, index, wordIndex: hit.start, cueFrame: msToFrame(words[hit.start].startMs, fps) };
    });
    const compiled = events.map(({ event, index, wordIndex, cueFrame }, i) => {
      const start = i === 0 ? from : Math.max(from, cueFrame - lead);
      const nextStart = i + 1 < events.length ? Math.max(from, events[i + 1].cueFrame - lead) : to;
      const endWord = i + 1 < events.length ? events[i + 1].wordIndex : words.length;
      const range = words.slice(wordIndex, endWord);
      const lead0 = i === 0 ? words.slice(0, wordIndex) : [];
      const rangeAll = [...lead0, ...range];
      const consumed = new Set();
      // Headline: each token is revealed when its own word is spoken.
      const tokens = String(event.headline ?? "").split(/\s+/u).filter(Boolean);
      const highlights = new Set([event.highlight ?? []].flat().flatMap((h) => String(h).split(/\s+/u)).map(normToken).filter(Boolean));
      let pointer = 0, lastFrame = start;
      const headline = tokens.map((text) => {
        const icon = text.match(ICON_TOKEN)?.[1] ?? null;
        let frame = null;
        if (!icon) for (let k = pointer; k < rangeAll.length; k++) if (tokenMatches(text, rangeAll[k].text)) {
          frame = Math.max(start, msToFrame(rangeAll[k].startMs, fps) - lead); consumed.add(rangeAll[k]); pointer = k + 1; break;
        }
        if (frame === null) frame = lastFrame;
        lastFrame = frame;
        return { text: icon ? "" : text, icon, frame, highlight: !icon && highlights.has(normToken(text)) };
      });
      const stageShowsCjk = ["hanzi", "chat", "choice", "book", "link", "logo"].includes(event.stage.type);
      const caption = event.caption === false ? [] : rangeAll
        .filter((word) => !consumed.has(word) && !(stageShowsCjk && hasCjk(word.text)))
        .map((word) => ({ text: String(word.text).trim(), frame: Math.max(start, msToFrame(word.startMs, fps) - lead) }));
      const steps = (event.steps ?? []).map((step) => {
        const hit = findCue(words, step.cue, wordIndex, step.occurrence ?? 1);
        if (!hit) throw Error(`scene ${scene.id}: step cue "${step.cue}" has no imported word cue`);
        const frame = msToFrame(words[hit.start].startMs, fps) - lead;
        if (frame < start || frame >= nextStart) throw Error(`scene ${scene.id}: step "${step.cue}" falls outside its event "${event.cue}"`);
        return { frame, set: step.set ?? {}, sfx: step.sfx ?? null };
      }).sort((a, b) => a.frame - b.frame);
      let cast = null;
      if (event.cast) {
        let castFrame = start;
        if (event.cast.cue) {
          const hit = findCue(words, event.cast.cue, wordIndex, 1);
          if (!hit) throw Error(`scene ${scene.id}: cast cue "${event.cast.cue}" has no imported word cue`);
          castFrame = Math.max(start, msToFrame(words[hit.start].startMs, fps) - lead);
        }
        cast = { id: event.cast.id, mood: event.cast.mood ?? "idle", side: event.cast.side ?? "center", frame: castFrame,
          moods: (event.cast.moods ?? []).map((m) => {
            const hit = findCue(words, m.cue, wordIndex, 1);
            if (!hit) throw Error(`scene ${scene.id}: cast mood cue "${m.cue}" has no imported word cue`);
            return { mood: m.mood, frame: Math.max(start, msToFrame(words[hit.start].startMs, fps) - lead) };
          }) };
      }
      const mood = event.mood ?? previousMood ?? "dark";
      const transition = i === 0 && !compiledScenes.length ? "first" : mood !== previousMood ? "whip" : "blur";
      previousMood = mood;
      return { id: `${scene.id}-${index + 1}`, sceneId: scene.id, from: start, to: nextStart, cueFrame, mood,
        transition, highlightTone: event.highlightTone ?? "brand", highlightStyle: event.highlightStyle ?? "pill",
        headline, caption, stage: event.stage, steps, cast };
    });
    for (let i = 1; i < compiled.length; i++)
      if (compiled[i].from - compiled[i - 1].from < policy.minEventFrames)
        throw Error(`scene ${scene.id}: event "${authored[i].cue}" starts ${compiled[i].from - compiled[i - 1].from} frames after the previous one (minimum ${policy.minEventFrames})`);
    compiledScenes.push({ sceneId: scene.id, cta: scene.kind === "cta", from, to, events: compiled });
  }
  const coverage = liveEventCoverage(compiledScenes, fps);
  if (coverage.maxHoldMs > policy.maxEventHoldMs)
    throw Error(`Live events leave one picture unchanged for ${coverage.maxHoldMs} ms at "${coverage.maxHoldAt}" (maximum ${policy.maxEventHoldMs} ms); add an event or a step on the spoken words there`);
  return { schemaVersion: 1, styleId: LIVE_EVENT_STYLE_ID, episodeId: episode.id, languageCode: episode.languageCode,
    fps, voiceTextHash: episode.voiceTextHash, audioSha256: cueTimeline.audioSha256 ?? null,
    scenes: compiledScenes, sfx: planLiveSfx(compiledScenes, policy), coverage };
}

/** Longest stretch with no new event, step or cast entry (headline/caption words excluded). */
export function liveEventCoverage(scenes, fps) {
  let maxHold = 0, at = null, events = 0, steps = 0;
  for (const scene of scenes) for (const event of scene.events) {
    events++; steps += event.steps.length;
    const marks = [event.from, ...event.steps.map((s) => s.frame), ...(event.cast ? [event.cast.frame, ...event.cast.moods.map((m) => m.frame)] : []), event.to]
      .filter((f) => f >= event.from && f <= event.to).sort((a, b) => a - b);
    for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > maxHold) {
      maxHold = marks[i] - marks[i - 1]; at = event.id;
    }
  }
  return { events, steps, maxHoldMs: Math.round((maxHold * 1000) / fps), maxHoldAt: at };
}

const STEP_SFX = { wrong: "impact", fixed: "chime", correct: "chime", ring: "ring", pick: "click", click: "click", play: "click" };

/** Original synthesized effects on event changes; spaced, quiet, never on every word. */
export function planLiveSfx(scenes, policy) {
  const sound = policy.sound, out = [];
  const push = (frame, id) => {
    const effect = sound.effects[id];
    if (!effect || !sound.enabled) return;
    const lead = effect.leadFrames ?? 0, at = Math.max(0, frame - lead);
    if (out.some((e) => Math.abs(e.frame - at) < sound.minGapFrames)) return;
    out.push({ frame: at, id, file: effect.file, volume: effect.volume, durationFrames: effect.durationFrames });
  };
  for (const scene of scenes) for (const event of scene.events) {
    if (event.transition !== "first") push(event.from, event.transition === "whip" ? "whoosh" : "swish");
    if (event.stage.type === "phone" && event.stage.ring) push(event.from + 6, "ring");
    for (const step of event.steps) {
      const id = step.sfx ?? STEP_SFX[step.set.state] ?? (step.set.pick !== undefined ? "click" : step.set.messages !== undefined || step.set.show !== undefined ? "pop" : null);
      if (id) push(step.frame, id);
    }
  }
  return out.sort((a, b) => a.frame - b.frame);
}

// Keep the screen window fixed. Move the genuine UI and the mark together,
// accounting for ScreenStage's existing scale about the *full* image centre.
function focusCapture(props, event, frame) {
  const {start, duration, height} = event.screenFocus;
  const crop = props.crop, ring = props.ring;
  const u = Math.min(1, Math.max(0, (frame - start) / duration));
  const progress = u * u * (3 - 2 * u);
  const push = 1 + .03 * Math.min(1, Math.max(0, (frame - event.from) / 120));
  const width = crop.sourceWidth;
  const target = {
    x: width / 2 + (ring.x - width / 2) * push,
    y: height / 2 + (ring.y - height / 2) * push,
    width: ring.width * push, height: ring.height * push,
  };
  // Leave room for the stroke and pointer. A full-width result stays readable.
  const zoom = Math.max(1, Math.min(1.10, crop.width / (ring.width * 1.35), crop.height / (ring.height * 1.35)));
  const ratio = 1 - (1 - 1 / zoom) * progress;
  const offset = (span, centre) => Math.min(span, Math.max(0, centre)) * (1 - ratio);
  const dx = offset(crop.width, ring.x + ring.width / 2 - crop.x);
  const dy = offset(crop.height, ring.y + ring.height / 2 - crop.y);
  props.crop = {...crop, x: crop.x + dx, y: crop.y + dy, width: crop.width * ratio, height: crop.height * ratio};
  props.ring = target;
}

/** Merged stage props at a frame, plus when each key last changed. */
export function stageStateAt(event, frame) {
  const props = { ...event.stage }, changed = {};
  for (const key of Object.keys(props)) changed[key] = event.from;
  for (const step of event.steps) {
    if (step.frame > frame) break;
    for (const [key, value] of Object.entries(step.set)) { props[key] = value; changed[key] = step.frame; }
  }
  if (event.screenFocus) focusCapture(props, event, frame);
  return { props, changed };
}

/** Event visible at a frame within a compiled scene (exit overlaps handled by the renderer). */
export function eventAt(scene, frame) {
  let current = scene.events[0];
  for (const event of scene.events) if (event.from <= frame) current = event;
  return current;
}
