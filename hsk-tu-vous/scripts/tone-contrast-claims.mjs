import {pinyinSyllables} from "./spoken-token-match.mjs";

const toneMarks = new Map([["\u0304", 1], ["\u0301", 2], ["\u030c", 3], ["\u0300", 4]]);
const countWords = new Map([
  ["1", 1], ["2", 2], ["3", 3], ["4", 4],
  ["один", 1], ["два", 2], ["три", 3], ["четыре", 4], ["обоих", 2],
  ["як", 1], ["ду", 2], ["се", 3], ["чор", 4],
  ["bir", 1], ["bitta", 1], ["ikki", 2], ["ikkala", 2], ["uch", 3], ["to'rt", 4],
]);
// Deliberately only authored comparison statements. Not a general text classifier.
const claimPatterns = {
  ru: [
    /(?<![\p{L}\p{N}])(один|два|три|четыре|[1-4])\s+тон(?:а|ов)?(?=\s+в\s+китайском\s*[-–—]|\s*[-–—]|\s+(?:меняет|меняют|разницы|отличия))/gu,
    /(?<!\p{L})тоны\s+(обоих)\s+слогов\s+различаются/gu,
  ],
  tg: [
    /(?<![\p{L}\p{N}])(як|ду|се|чор|[1-4])\s+оҳанг(?=\s+дар\s+забони\s+чинӣ\s*[-–—]|\s*[-–—])/gu,
    /(?<!\p{L})фарқи\s+(як|ду|се|чор|[1-4])\s+оҳанг(?!\p{L})/gu,
    /(?<!\p{L})оҳанги\s+ҳар\s+(ду)\s+ҳиҷо\s+фарқ\s+мекунад/gu,
  ],
  uz: [
    /(?<![\p{L}\p{N}])(bir|bitta|ikki|uch|to'rt|[1-4])\s+ton(?=\s*[-–—]|\s+farqi)/gu,
    /(?<!\p{L})(ikkala)\s+bo'g'inida\s+ham\s+ton\s+farq\s+qiladi/gu,
  ],
};

// Dictionary tones from authored marked pinyin, not spoken surface tones.
// All marks and exactly one unambiguous syllable per Hanzi are required.
function dictionaryPattern({hanzi, pinyin}) {
  if (typeof hanzi !== "string" || !/^\p{Script=Han}{1,4}$/u.test(hanzi) ||
      typeof pinyin !== "string" || pinyin.length > 40 ||
      !/^[a-zÀ-ɏ\u0300-\u036f\s'’]+$/iu.test(pinyin)) return null;
  const syllables = pinyinSyllables(pinyin, [...hanzi].length);
  if (!syllables) return null;
  const letters = [...pinyin.normalize("NFD").toLowerCase().matchAll(/[a-z][\u0300-\u036f]*/gu)].map(match => match[0]);
  let offset = 0;
  const tones = syllables.map(syllable => {
    const group = letters.slice(offset, offset += syllable.length);
    const marks = group.flatMap(letter => [...letter].filter(mark => toneMarks.has(mark)));
    return marks.length === 1 ? toneMarks.get(marks[0]) : null;
  });
  return offset === letters.length && tones.every(Boolean)
    ? {hanzi, spelling: syllables.join(" "), tones}
    : null;
}

function contrastPair(scene) {
  const cards = new Map();
  for (const card of Array.isArray(scene.cards) ? scene.cards : []) {
    const pattern = dictionaryPattern(card ?? {});
    if (!pattern) continue;
    const key = pattern.hanzi;
    const existing = cards.get(key);
    if (existing && JSON.stringify(existing) !== JSON.stringify(pattern)) return null;
    cards.set(key, pattern);
  }
  if (cards.size !== 2) return null;
  const pair = [...cards.values()];
  if (pair[0].spelling !== pair[1].spelling) return null;
  return {pair, count: pair[0].tones.filter((tone, index) => tone !== pair[1].tones[index]).length};
}

export function toneContrastClaimErrors(episode) {
  const lang = String(episode?.languageCode ?? "").split("-")[0];
  const patterns = claimPatterns[lang];
  if (!patterns || !Array.isArray(episode?.scenes)) return [];
  const errors = [];
  const comparisons = new Map();
  const check = (scope, value, comparison) => {
    if (typeof value !== "string") return;
    const copy = value.normalize("NFC").toLowerCase().replace(/[‘’ʻʼ`]/gu, "'");
    for (const pattern of patterns) for (const claim of copy.matchAll(pattern)) {
      const prefix = copy.slice(0, claim.index);
      const suffix = copy.slice(claim.index + claim[0].length);
      // A correction such as “not one tone” is not a positive one-tone claim.
      if (/(?<!\p{L})(?:не(?:\s+только)?|на(?:\s+танҳо)?)\s+$/u.test(prefix) ||
          /^\s+emas(?!\p{L})/u.test(suffix)) continue;
      const claimed = countWords.get(claim[1]);
      if (claimed !== comparison.count) {
        const pair = comparison.pair.map(({hanzi, tones}) => hanzi + " " + tones.join("+")).join(" / ");
        errors.push(scope + ": claimed " + claimed + ", but " + pair + " differ in " + comparison.count + " dictionary tones");
      }
    }
  };
  for (const scene of episode.scenes) {
    if (!scene || scene.kind === "cta") continue;
    const comparison = contrastPair(scene);
    if (!comparison) continue;
    // Keep distinct alternatives with different verified patterns separate.
    const key = comparison.pair.map(({hanzi, tones}) => [hanzi, ...tones].join(":")).sort().join("/");
    comparisons.set(key, comparison);
    for (const field of ["headline", "narration", "screenCaption"]) check(scene.id + "." + field, scene[field], comparison);
    for (const beat of Array.isArray(scene.motionBeats) ? scene.motionBeats : [])
      check(scene.id + "." + beat?.id + ".visual.title", beat?.visual?.title, comparison);
  }
  if (comparisons.size === 1) {
    const comparison = comparisons.values().next().value;
    for (const field of ["title", "caption"]) check(field, episode[field], comparison);
  }
  return errors;
}

export function assertToneContrastClaims(episode) {
  const errors = toneContrastClaimErrors(episode);
  if (errors.length) throw Error("TONE_CONTRAST_MISMATCH (" + episode.id + "/" + episode.languageCode + "):\n" + errors.join("\n"));
}
