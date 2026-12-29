import { latestCoverage, incompleteAccounts } from "./coverage.mjs";
import { platformAdvice } from "./platform-adaptation.mjs";
// Scripts for the cartoon format: what the stage can play, what earlier videos
// suggest, and whether a new draft can be acted before a voice is paid for.
import fs from "node:fs";
import path from "node:path";
import {
  addCalendarDays,
  contentTypeOf,
  expectedContentSlot,
  nextFullCalendarWeek,
} from "../content-schedule.mjs";
import { loadObservations } from "../feedback-analyzer.mjs";
import { check, hash, norm, read, root as here } from "./base.mjs";
import { draftStory, readings } from "./draft.mjs";
import { LOCATIONS, PROPS, VERBS } from "./performance.mjs";
import {
  contentTypeOf as typeOfEpisode,
  findStory,
  withoutCta,
} from "./production.mjs";
import {
  followUp,
  lookResult,
  leads,
  missedPosts,
  readingsDue,
  scriptResults,
} from "./results.mjs";
import { locate } from "./stage-plan.mjs";
import { checkStory } from "./storyboard.mjs";
import { readTimelines } from "./timelines.mjs";
import {
  playable,
  sceneOf,
  sentences,
  spoken,
  tokens,
  TRAITS,
  traitsOf,
} from "./traits.mjs";

const POLICY = "content/studio/scenario-policy.json";
const json = (root, file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
export function readScenarioPolicy(root = here) {
  if (!fs.existsSync(path.join(root, POLICY))) return null;
  const policy = json(root, POLICY);
  return {
    ...policy,
    cartoonFrom: json(root, "content/visual-system.json").studioStage
      ?.effectiveFromDate,
  };
}
export const readWeeks = (root, policy) => json(root, policy.weeks).weeks;
export const scenarioApplies = (item, policy) =>
  Boolean(policy) &&
  policy.types.includes(contentTypeOf(item)) &&
  item.date >= policy.effectiveFromDate;
const episodeOf = (root, id, language) => {
  const { contentRoot } = json(root, "content/languages.json").languages[
    language
  ];
  const file = path.join(root, contentRoot, "episodes", id + ".json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
};

/** The finished story of exactly these words, with their estimated length. */
function stagedOf(source, language, policy) {
  if (!(source.date >= policy.cartoonFrom)) return null;
  const story = findStory(source.id, language);
  if (!story || story.canonicalSource !== hash(source)) return null;
  return {
    story,
    seconds: speak(textOf(source), language, policy).at(-1).endMs / 1000,
  };
}
/** Everything collected before the cutoff, joined to the exact published words. */
export function readEvidence(root = here, { asOf = new Date() } = {}) {
  const policy = readScenarioPolicy(root);
  const lexicon = json(root, "content/studio/action-lexicon.json");
  const data = scriptResults({
    observations: loadObservations(
      path.join(root, "content/feedback/observations"),
    ),
    timelines: readTimelines(root),
    publications: json(root, "content/feedback/publications.json").records,
    sourceOf: (id, language) => episodeOf(root, id, language),
    traits: (source, language) =>
      traitsOf(source, language, lexicon, stagedOf(source, language, policy)),
    policy,
    goals: json(root, "content/creative-formats.json").contentGoals
      .byContentType,
    asOf,
  });
  const incomplete = incompleteAccounts(latestCoverage(root, asOf), asOf);
  for (const s of data.scripts)
    for (const r of s.routes)
      if (incomplete.has(r.accountId)) r.eligible = false;
  return data;
}
export const whatWasMissed = (root = here, now = new Date()) =>
  missedPosts({
    observations: loadObservations(
      path.join(root, "content/feedback/observations"),
    ),
    timelines: readTimelines(root),
    publications: json(root, "content/feedback/publications.json").records,
    policy: readScenarioPolicy(root),
    now,
  });
export function whatIsDue(root = here, now = new Date()) {
  return readingsDue({
    observations: loadObservations(
      path.join(root, "content/feedback/observations"),
    ),
    publications: json(root, "content/feedback/publications.json").records,
    policy: readScenarioPolicy(root),
    now,
  });
}

const size = (lead) => Math.abs(lead.points ?? 0);
/** One clear direction per choice. A choice that helps one result and hurts another is not advice. */
export function advice(rows, rested = new Set()) {
  const clear = rows.filter((r) => ["more", "less"].includes(r.verdict));
  const mixed = clear.filter((r) =>
    clear.some(
      (o) =>
        o.trait === r.trait && o.value === r.value && o.verdict !== r.verdict,
    ),
  );
  const best = new Map();
  for (const row of clear) {
    if (
      mixed.includes(row) ||
      rested.has([row.trait, row.value, row.metric].join("|"))
    )
      continue;
    const seen = best.get(row.trait);
    const better =
      !seen ||
      (row.verdict === "more" && seen.verdict === "less") ||
      (row.verdict === seen.verdict && size(row) > size(seen));
    if (better) best.set(row.trait, row);
  }
  const list = [...best.values()].sort((a, b) => size(b) - size(a)).slice(0, 4);
  return {
    more: list.filter((r) => r.verdict === "more"),
    less: list.filter((r) => r.verdict === "less"),
  };
}
/** The choice from which the next video teaches the most. */
export function nextTest({ rows, elsewhere = [], recent = [], decided }) {
  const options = Object.entries(TRAITS).flatMap(([trait, { test, judge }]) =>
    test.map((value) => {
      const own = rows.filter((r) => r.trait === trait && r.value === value);
      const videos = Math.max(0, ...own.map((r) => r.withIt));
      const near = own.find((r) => r.verdict === "unclear" && r.points >= 15);
      const proven = elsewhere.find(
        (r) => r.trait === trait && r.value === value && r.verdict === "more",
      );
      return { trait, value, metric: judge[0], videos, near, proven };
    }),
  );
  const open = options.filter(
    (o) =>
      !decided.has(o.trait) &&
      !recent.some((r) => r.trait === o.trait && r.value === o.value),
  );
  const rank = (o) => (o.proven ? 0 : o.near ? 1 : 2);
  open.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (b.near?.points ?? 0) - (a.near?.points ?? 0) ||
      a.videos - b.videos,
  );
  const [pick] = open;
  if (!pick) return null;
  return {
    trait: pick.trait,
    value: pick.value,
    why: pick.proven
      ? `it helps in ${pick.proven.language}, nobody has checked it here`
      : pick.near
        ? `${pick.near.withIt} videos lean this way by ${pick.near.points} points, not enough to be sure`
        : pick.videos
          ? `only ${pick.videos} comparable videos so far`
          : "no comparable video yet",
  };
}

/** Which slots are still empty, and which one keeps everything else familiar. */
function testDate(calendar, week, type = "lesson") {
  const frozen = calendar.discoveryWeeks?.find(
    (w) => w.weekStart === week.startDate,
  );
  const free = Array.from({ length: 7 }, (_, i) =>
    addCalendarDays(week.startDate, i),
  ).filter(
    (date) =>
      expectedContentSlot(calendar, date)?.contentType === type &&
      !calendar.items.some((x) => x.date === date),
  );
  // A slot that repeats a known family changes one thing only.
  const order = ["replicate", "retry", "explore"];
  const action = (date) => {
    const at = order.indexOf(
      frozen?.slots.find((s) => s.date === date)?.action,
    );
    return at < 0 ? order.length : at;
  };
  return free.sort((a, b) => action(a) - action(b) || (a < b ? -1 : 1))[0];
}
/**
 * Directions for the next full week. Read-only. Uses only what was known at the
 * Sunday cutoff, so the record can be recomputed and checked later.
 */
export function planScenarioWeek({
  root = here,
  today,
  now = new Date(),
  evidence,
  policy = readScenarioPolicy(root),
}) {
  if (!policy) return null;
  const calendar = json(root, "content/calendar.json");
  const week = nextFullCalendarWeek(today);
  const weeks = readWeeks(root, policy);
  const saved = weeks.find((w) => w.weekStart === week.startDate);
  if (saved) return { ...saved, status: "frozen" };
  const cutoff = new Date(week.anchorDate + "T00:00:00Z");
  const asOf = new Date(Math.min(+now, +cutoff));
  evidence ??= readEvidence(root, { asOf });
  const channelPlans = channelAdvice(
    evidence.scripts,
    policy,
    weeks,
    week.startDate,
  );
  const checks = channelPlans.flatMap((x) =>
    x.followUp.map((c) => ({
      ...c,
      platform: x.platform,
      accountId: x.accountId,
    })),
  );
  // Common creative slots explore one idea. Only the addressed account may
  // reuse a measured result. No pooled platforms or foreign-language votes.
  const languages = Object.fromEntries(
    policy.languages.map((language) => {
      const more = [],
        less = [];
      const date = testDate(calendar, week);
      // Vary the shared script using only its own locale's coverage.
      // A measured winner from any route remains exclusive to that route.
      const native = evidence.scripts.filter((x) => x.language === language);
      const covered = Object.entries(TRAITS).flatMap(([trait, info]) =>
        info.test.map((value) => ({
          trait,
          value,
          withIt: native.filter((x) => x.traits?.[trait] === value).length,
        })),
      );
      const test = nextTest({
        rows: covered,
        recent: weeks
          .slice(-3)
          .map((w) => w.languages[language]?.test)
          .filter(Boolean),
        decided: new Set(), // A single account cannot veto a shared exploration.
      });
      return [
        language,
        {
          videos: evidence.scripts.filter((s) => s.language === language)
            .length,
          more,
          less,
          test: date && test ? { date, ...test } : null,
        },
      ];
    }),
  );
  return {
    weekStart: week.startDate,
    weekEnd: week.endDate,
    cutoff: cutoff.toISOString(),
    evidence: {
      posts: evidence.posts,
      scripts: evidence.scripts.length,
      digest: hash(
        evidence.scripts.map((s) => [s.language, s.id, s.traits, s.routes]),
      ),
    },
    languages,
    channelPlans,
    followUp: checks.filter((c) => c.state !== "waiting"),
    status:
      week.startDate < policy.effectiveFromDate
        ? "before-start"
        : +now < +cutoff
          ? "preview"
          : "ready-to-freeze",
  };
}
export function validateScenarioWeeks(file, policy) {
  check(
    file?.schemaVersion === 1 && Array.isArray(file.weeks),
    "invalid scenario weeks",
  );
  let last = "";
  for (const w of file.weeks) {
    const at = "scenario week " + w.weekStart + ": ";
    check(w.weekStart > last, at + "out of order or repeated");
    last = w.weekStart;
    check(
      w.weekEnd === addCalendarDays(w.weekStart, 6) &&
        w.cutoff === addCalendarDays(w.weekStart, -1) + "T00:00:00.000Z" &&
        /^[a-f0-9]{64}$/.test(w.evidence?.digest ?? ""),
      at + "needs its dates, cutoff and evidence",
    );
    const plans = Object.entries(w.languages ?? {});
    const routes = new Set();
    for (const channel of w.channelPlans ?? []) {
      const key = [channel.language, channel.platform, channel.accountId].join(
        "|",
      );
      check(
        channel.platform && channel.accountId && !routes.has(key),
        at + "missing or duplicate channel",
      );
      routes.add(key);
      plans.push([channel.language, channel]);
    }
    for (const [language, plan] of plans) {
      check(policy.languages.includes(language), at + language);
      for (const row of [...plan.more, ...plan.less, plan.test].filter(Boolean))
        check(
          TRAITS[row.trait]?.ways[row.value],
          at + `unknown choice ${row.trait}=${row.value}`,
        );
      for (const row of [...plan.more, ...plan.less])
        check(
          Math.min(row.withIt, row.without) >= policy.signal.minimumVideos &&
            row.chance <= policy.signal.maximumChance,
          at + "a lead without enough evidence",
        );
    }
  }
  return true;
}
export function freezeScenarioWeek(root, plan, policy) {
  check(
    plan?.status === "ready-to-freeze",
    plan?.status === "frozen"
      ? "this week is already written"
      : "the week can be written after its Sunday cutoff: " + plan?.status,
  );
  const file = json(root, policy.weeks);
  const record = { ...plan };
  delete record.status;
  const next = { ...file, weeks: [...file.weeks, record] };
  validateScenarioWeeks(next, policy);
  const target = path.join(root, policy.weeks);
  fs.writeFileSync(target + ".tmp", JSON.stringify(next, null, 2) + "\n");
  fs.renameSync(target + ".tmp", target);
  return record;
}

const LABEL = {
  views: "views",
  skipRatePercent: "viewers who stay past the first seconds",
  averageWatchRatio: "share of the video watched",
  goal: "the goal of this content type",
};
const said = (row) =>
  `${TRAITS[row.trait].ways[row.value]} (${LABEL[row.metric]}: ${row.points > 0 ? "+" : ""}${row.points} points, ${row.withIt} videos against ${row.without})`;
const percent = (v) => Math.round(100 * v) + "%";
/** What the writer of one slot in one language needs, in reading order. */
export function scenarioBrief({
  root = here,
  date,
  language,
  platform,
  accountId,
  evidence,
  policy = readScenarioPolicy(root),
}) {
  const calendar = json(root, "content/calendar.json");
  const slot = expectedContentSlot(calendar, date);
  const type = slot?.contentType;
  if (!policy?.types.includes(type) || !policy.languages.includes(language))
    return null;
  const formats = json(root, "content/creative-formats.json");
  const lexicon = json(root, "content/studio/action-lexicon.json");
  evidence ??= readEvidence(root);
  const week = readWeeks(root, policy).find(
    (w) => w.weekStart <= date && date <= w.weekEnd,
  );
  const shared = week?.languages[language];
  const available = (
    week?.channelPlans ?? channelAdvice(evidence.scripts, policy, [], date)
  ).filter(
    (x) =>
      x.language === language &&
      (!platform || platform === x.platform) &&
      (!accountId || accountId === x.accountId),
  );
  const channel = platform && available.length === 1 ? available[0] : null;
  const plan = channel
    ? { ...shared, more: channel.more, less: channel.less }
    : shared;
  const selected = channel ? scriptsForRoute(evidence.scripts, channel) : [];
  const mine = calendar.items
    .filter((i) => i.date < date && policy.types.includes(contentTypeOf(i)))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((i) => episodeOf(root, i.id, language))
    .filter(Boolean)
    .slice(0, policy.variety.recentScripts);
  const places = mine.map((s) => placeOf(s, language, lexicon)).filter(Boolean);
  const openings = mine.map((s) => traitsOf(s, language, lexicon)?.opening);
  const ranked = selected
    .filter((s) => s.language === language && Number.isFinite(s.score.views))
    .sort((a, b) => b.score.views - a.score.views);
  const example = (s) =>
    `«${sentences(s.first)[0]}» beat ${percent(s.score.views)} of its neighbours in views` +
    (Number.isFinite(s.score.skipRatePercent)
      ? ` and ${percent(s.score.skipRatePercent)} in keeping the first seconds`
      : "");
  const words = (table) =>
    Object.fromEntries(
      Object.entries(table)
        .map(([id, by]) => [id, by[language] ?? []])
        .filter(([, v]) => v.length),
    );
  const discovery = calendar.discoveryWeeks
    ?.flatMap((w) => w.slots)
    .find((s) => s.date === date);
  const family = formats.discoveryFamilies.find(
    (f) => f.id === discovery?.discoveryFormatId,
  );
  return {
    date,
    language,
    type,
    goal: formats.contentGoals.byContentType[type]?.summary ?? null,
    family: family ? { id: family.id, brief: family.brief } : null,
    shape: formats.storytellingPolicy.characterDrama?.beats ?? null,
    channels: available.map(
      ({ platform, accountId, videos, more, less, adaptations }) => ({
        adaptation: adaptations?.[type] ?? null,
        platform,
        accountId,
        videos,
        keep: more.map(said),
        avoid: less.map(said),
      }),
    ),
    guidance: week ? "written " + week.weekStart : "not written yet",
    keep: (plan?.more ?? []).map(said),
    avoid: (plan?.less ?? []).map(said),
    test:
      plan?.test?.date === date
        ? {
            ...plan.test,
            do: TRAITS[plan.test.trait].ways[plan.test.value],
          }
        : null,
    vary: {
      places: [...new Set(places)],
      openings: [...new Set(openings.filter(Boolean))],
      rule: "Choose another place or another kind of opening than the newest script, and write this language on its own instead of translating another one.",
    },
    learned: {
      videos: ranked.length,
      strongest: ranked.slice(0, 3).map(example),
      weakest: ranked.slice(3).slice(-3).reverse().map(example),
    },
    stage: {
      note: "Write only what these can show. Each sentence is a visible action, a reaction or a spoken Chinese line.",
      places: words(lexicon.places),
      cast: words(lexicon.cast),
      actions: words(lexicon.actions),
      props: PROPS,
      verbs: Object.keys(VERBS),
    },
  };
}
export function placeOf(source, language, lexicon) {
  const where = [
    source.storytelling?.situation?.setting ?? "",
    ...spoken(source).map((s) => s.text),
  ].join(" ");
  const found = sceneOf(where, language, lexicon).places[0];
  return found && LOCATIONS[found] ? found : null;
}
/** Reasons why a draft cannot be acted yet, found from its text alone. */
export function scenarioErrors(
  source,
  item,
  language,
  { policy, lexicon, week, story = null },
) {
  if (!scenarioApplies(item, policy) || !policy.languages.includes(language))
    return [];
  const why = [];
  const scenes = spoken(source).map((s) => ({
    ...s,
    parts: sentences(s.text).map((t) => sceneOf(t, language, lexicon)),
  }));
  if (!scenes.length) return ["Scenario: no spoken scenes"];
  const [first] = scenes[0].parts;
  if (!first || !(first.cast.length || first.chinese))
    why.push(
      `Scenario: nobody is on stage in the first sentence «${first?.text ?? ""}». Name who is in trouble or open with that character's Chinese line`,
    );
  for (const s of scenes)
    if (!s.parts.some(playable))
      why.push(
        `Scenario: scene ${s.id} only explains. Give a character something to do or say in it`,
      );
  if (!placeOf(source, language, lexicon))
    why.push(
      "Scenario: no place the stage can draw. Use one of " +
        Object.keys(LOCATIONS).join(", ") +
        " and name it in the text or in storytelling.situation.setting",
    );
  if (!week)
    why.push(
      "Scenario: the week has no directions yet. Run npm run content:scenario -- freeze --write",
    );
  const test = week?.languages[language]?.test;
  const staged = TRAITS[test?.trait]?.story;
  if (test?.date === item.date && (!staged || story)) {
    const own = traitsOf(
      source,
      language,
      lexicon,
      story && {
        story,
        seconds: speak(textOf(source), language, policy).at(-1).endMs / 1000,
      },
    )?.[test.trait];
    if (own !== test.value)
      why.push(
        `Scenario: this slot tries ${test.trait}=${test.value} (${TRAITS[test.trait].ways[test.value]}), the draft has ${own}`,
      );
  }
  return why;
}
/** The same check for a calendar item, as the reserve and the autopilot run it. */
export function scenarioDraftErrors(root, item, language, source, story) {
  const policy = readScenarioPolicy(root);
  if (!scenarioApplies(item, policy)) return [];
  return scenarioErrors(source, item, language, {
    policy,
    lexicon: json(root, "content/studio/action-lexicon.json"),
    week: readWeeks(root, policy).find(
      (w) => w.weekStart <= item.date && item.date <= w.weekEnd,
    ),
    story,
  });
}

/** Word times from the measured speed of this language's approved voice. */
export function speak(text, language, policy = readScenarioPolicy()) {
  const speed = policy.speech[language];
  let t = 0;
  return tokens(text).map((word) => {
    const hanzi = (word.match(/[㐀-鿿]/gu) ?? []).length;
    const letters = norm(word).length - hanzi;
    const startMs = Math.round(t);
    const spokenMs = speed.word + letters * speed.letter + hanzi * speed.hanzi;
    t += spokenMs;
    if (/[.!?…。！？]["»”)]*$/u.test(word)) t += speed.stop;
    else if (/[,:;—，]["»”)]*$/u.test(word)) t += speed.comma;
    return { text: word, startMs, endMs: Math.round(startMs + spokenMs) };
  });
}
const textOf = (source) =>
  spoken(source)
    .map((s) => s.text)
    .join(" ");
/**
 * Plays a finished story against the estimated voice and throws what the stage
 * refuses. Estimated times can be off, so only a hold far outside the limits
 * stops the author. The exact limits apply to the real voice later.
 */
export function rehearse(source, story, language, policy) {
  const words = speak(textOf(source), language, policy);
  const { ideas, shots } = Object.values(story.ideas).some((i) => i.cta)
    ? withoutCta(story)
    : story;
  checkStory({ ...story, ideas, shots });
  const { minEventFrames, maxEventHoldMs } = read(
    "content/visual-system.json",
  ).liveEventMotion;
  const end = words.at(-1).endMs + 400;
  const starts = shots.map((s, i) =>
    i ? locate(words, s.cue, s.occurrence) : 0,
  );
  const close = [];
  for (const [i, s] of shots.entries()) {
    const hold = (starts[i + 1] ?? end) - starts[i];
    const least = (minEventFrames * 1000) / 30;
    check(hold > 0, `«${s.cue}» comes before the shot in front of it`);
    check(
      hold >= least / 2 && hold <= maxEventHoldMs * 1.6,
      `«${s.cue}» would stay for about ${(hold / 1000).toFixed(1)} s, ${hold < least ? "join it with its neighbour" : "add a shot inside it"}`,
    );
    if (hold < least || hold > maxEventHoldMs) close.push(s.cue);
  }
  return {
    shots: shots.length,
    seconds: Number((end / 1000).toFixed(1)),
    close,
  };
}
/** A first storyboard from the words alone, before any voice exists. */
export function sketch(source, language, policy = readScenarioPolicy()) {
  const narration = textOf(source);
  const words = speak(narration, language, policy);
  return draftStory({
    id: source.id,
    language,
    direction: "hsk-ai",
    words,
    narration,
    canonicalSource: hash(source),
    pinyin: readings(source),
    endMs: words.at(-1).endMs + 400,
  });
}
export const SCENARIO_STAGE = "studio-scenario-required";
/** Runs before a voice is generated: text, directions and a playable story. */
export function scenarioPreflight(episode, language, { root = here } = {}) {
  const policy = readScenarioPolicy(root);
  const item = {
    id: episode.id,
    date: episode.date,
    contentType: typeOfEpisode(episode),
  };
  if (!scenarioApplies(item, policy) || !policy.languages.includes(language))
    return { required: false, ready: true, missing: [] };
  const source = episodeOf(root, episode.id, language);
  const story = findStory(episode.id, language);
  const missing = scenarioDraftErrors(root, item, language, source, story);
  if (!story) missing.push("Scenario: no staged story in content/studio");
  else
    try {
      rehearse(source, story, language, policy);
    } catch (error) {
      missing.push("Scenario: " + error.message);
    }
  return {
    required: true,
    ready: !missing.length,
    missing,
    stage: SCENARIO_STAGE,
    nextAgentAction: `Fix the script, then npm run content:scenario -- sketch ${episode.id} ${language}, finish the story in content/studio and run content:scenario -- check ${episode.id} ${language}. No voice is generated before that.`,
  };
}

export function scriptsForRoute(scripts, { platform, accountId, language }) {
  return scripts
    .filter((x) => x.language === language)
    .flatMap(({ routes, ...script }) =>
      (routes ?? [])
        .filter((r) => r.platform === platform && r.accountId === accountId)
        .map((r) => ({ ...script, ...r })),
    );
}
export function channelAdvice(
  scripts,
  policy,
  weeks = [],
  date = new Date().toISOString().slice(0, 10),
) {
  const unique = new Map();
  for (const { language, routes = [] } of scripts)
    for (const { platform, accountId } of routes)
      unique.set([language, platform, accountId].join("|"), {
        language,
        platform,
        accountId,
      });
  return [...unique.values()].map((route) => {
    const own = scriptsForRoute(scripts, route);
    const old = weeks.flatMap((w) => {
      const plan = w.channelPlans?.find(
        (p) =>
          p.language === route.language &&
          p.platform === route.platform &&
          p.accountId === route.accountId,
      );
      return plan
        ? [{ weekStart: w.weekStart, languages: { [route.language]: plan } }]
        : [];
    });
    const checks = followUp(old, own, policy);
    const rested = new Set(
      checks
        .filter(
          (c) =>
            c.state === "dropped" &&
            date < addCalendarDays(c.since, 7 * policy.followUp.restWeeks),
        )
        .map((c) => [c.trait, c.value, c.metric].join("|")),
    );
    const measured = leads(own, route.language, policy);
    return {
      ...route,
      videos: own.length,
      adaptations: Object.fromEntries(
        policy.types.map((type) => [
          type,
          platformAdvice(
            scripts.filter(
              (s) => s.language === route.language && s.type === type,
            ),
            route,
            policy,
          ),
        ]),
      ),
      ...advice(measured, rested),
      followUp: checks,
      cartoon: lookResult(own, route.language),
    };
  });
}
