// What a script does, read from its own words. The same reading is used for a
// published script and for a new draft, so a lead always means the same thing.
import { read } from "./base.mjs";
import { matches } from "./draft.mjs";
import { LOCATIONS, RIGGED, VERBS } from "./performance.mjs";

export const HANZI = /[㐀-鿿]/u;
// A single quoted word is a topic. A phrase is something a character says.
const LINE = /[㐀-鿿]{3}/u;
const OPENING = ["skipRatePercent", "views"];
const BODY = ["averageWatchRatio", "views"];
const CLOSING = ["goal", "averageWatchRatio"];
/**
 * `judge` names the results a choice can influence. `ways` says what the writer
 * does for each value. `test` lists the values worth trying on purpose.
 */
export const TRAITS = {
  opening: {
    judge: OPENING,
    test: ["line", "action", "question"],
    ways: {
      line: "open on the character's own Chinese line, already heard in the first sentence",
      action: "open on a named character in the middle of an action",
      question: "open on a question that the scene itself raises",
      statement: "open on a plain statement",
    },
  },
  openingLength: {
    judge: OPENING,
    test: ["short", "medium"],
    ways: {
      short: "keep the first sentence to eight words or fewer",
      medium: "use nine to fourteen words in the first sentence",
      long: "use more than fourteen words in the first sentence",
    },
  },
  action: {
    judge: BODY,
    test: ["most"],
    ways: {
      most: "let at least three of four sentences be something a character does or says",
      some: "let the narrator explain more than the characters act",
    },
  },
  partner: {
    judge: BODY,
    test: ["yes"],
    ways: {
      yes: "give Panda a second character who answers or reacts",
      no: "leave Panda alone on the stage",
    },
  },
  lines: {
    judge: BODY,
    test: ["few", "many"],
    ways: {
      few: "use Chinese in up to three places",
      many: "use Chinese in four places or more",
    },
  },
  answer: {
    judge: BODY,
    test: ["opening", "later"],
    ways: {
      opening: "give the useful phrase inside the first scene",
      later: "let the trouble play out before the useful phrase",
    },
  },
  length: {
    judge: BODY,
    test: ["short", "medium"],
    ways: {
      short: "stay under fifty spoken words",
      medium: "use fifty to seventy spoken words",
      long: "use more than seventy spoken words",
    },
  },
  ending: {
    judge: CLOSING,
    test: ["question", "result"],
    ways: {
      question: "end on a question the viewer answers",
      result: "end on the character's success",
    },
  },
  // Read from the staged story, so only cartoon videos count here.
  firstMove: {
    story: true,
    judge: OPENING,
    test: ["active", "still"],
    ways: {
      active: "let the first shot start with a clear action or a spoken line",
      still: "let the first shot start quietly, with a look or a thought",
    },
  },
  pace: {
    story: true,
    judge: BODY,
    test: ["calm", "brisk"],
    ways: {
      calm: "use up to eight shots for each ten seconds",
      brisk: "use more than eight shots for each ten seconds",
    },
  },
  partnerActor: {
    story: true,
    judge: BODY,
    test: [],
    ways: Object.fromEntries(
      RIGGED.filter((id) => id !== "panda").map((id) => [
        id,
        `let ${id} play opposite Panda`,
      ]),
    ),
  },
  setting: {
    story: true,
    judge: BODY,
    test: [],
    ways: Object.fromEntries(
      Object.keys(LOCATIONS).map((id) => [id, `set the story in the ${id}`]),
    ),
  },
};
const STILL = ["rest", "wait", "listen", "think", "away", "read", "hold"];
/** What the staged story adds. Its length comes from the words of the script. */
function stagedTraits(story, seconds) {
  if (!story) return {};
  const closing = Object.keys(story.ideas).filter((k) => story.ideas[k].cta);
  const shots = story.shots.filter((s) => !closing.includes(s.idea));
  return {
    firstMove:
      shots[0].say ||
      Object.values(shots[0].does ?? {}).some((v) => !STILL.includes(v))
        ? "active"
        : "still",
    pace: (10 * shots.length) / seconds > 8 ? "brisk" : "calm",
    partnerActor: story.cast.find((id) => id !== "panda") ?? null,
    setting: story.location,
  };
}

export const sentences = (text) =>
  (text.match(/[^.!?…。！？]+[.!?…。！？]*["»”)]*/gu) ?? [])
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
export const tokens = (text) =>
  text.split(/\s+|(?<=[，、])/u).filter((t) => /[\p{L}\p{N}]/u.test(t));
/** The teaching part in spoken order. The call to action is written elsewhere. */
export const spoken = (source) =>
  (source?.scenes ?? [])
    .filter((s) => s.kind !== "cta" && s.narration)
    .map((s) => ({ id: s.id, text: s.narration }));

/** What the stage finds in one sentence. */
export function sceneOf(
  text,
  language,
  lexicon = read("content/studio/action-lexicon.json"),
) {
  const words = tokens(text).map((t) => ({ text: t }));
  return {
    text,
    cast: matches(words, lexicon.cast, language),
    verbs: matches(words, lexicon.actions, language).filter((v) => VERBS[v]),
    places: matches(words, lexicon.places, language),
    props: matches(words, lexicon.props, language),
    chinese: HANZI.test(text),
  };
}
export const playable = (s) => s.chinese || s.verbs.length > 0;

export function traitsOf(source, language, lexicon, staged) {
  const scenes = spoken(source);
  if (!scenes.length) return null;
  const parts = scenes.map((s) =>
    sentences(s.text).map((t) => sceneOf(t, language, lexicon)),
  );
  const all = parts.flat();
  const [first] = all;
  if (!first) return null;
  const size = tokens(first.text).length;
  const total = tokens(scenes.map((s) => s.text).join(" ")).length;
  const chinese = tokens(scenes.map((s) => s.text).join(" ")).filter((t) =>
    HANZI.test(t),
  ).length;
  const payoff = source.storytelling?.firstPayoff?.sceneId;
  return {
    opening: /\?["»”)]*$/u.test(first.text)
      ? "question"
      : LINE.test(first.text) || (first.chinese && first.cast.length)
        ? "line"
        : first.cast.length && first.verbs.length
          ? "action"
          : "statement",
    openingLength: size <= 8 ? "short" : size <= 14 ? "medium" : "long",
    action: all.filter(playable).length / all.length >= 0.75 ? "most" : "some",
    partner: all.some((s) => s.cast.some((c) => c !== "panda")) ? "yes" : "no",
    lines: chinese <= 3 ? "few" : "many",
    answer: payoff ? (payoff === scenes[0].id ? "opening" : "later") : null,
    length: total < 50 ? "short" : total <= 70 ? "medium" : "long",
    ending: /[?？]["»”)]*$/u.test(scenes.at(-1).text.trim())
      ? "question"
      : "result",
    ...(staged && stagedTraits(staged.story, staged.seconds)),
  };
}
