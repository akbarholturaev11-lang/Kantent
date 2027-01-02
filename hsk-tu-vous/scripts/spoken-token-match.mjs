/**
 * Spoken-token equivalence for the exact word-timestamp gate (audit V-10/V-11).
 *
 * Real 2026-11-08 run: the Tajik audio was correct, but STT wrote "У" for
 * "Ӯ", "чи" for "чӣ", "қад баландтар" for "қадбаландтар" and the Mandarin
 * 比/很 as Cyrillic "би"/"ҳен", so the strict gate rejected a good take.
 *
 * Only POSITION-ALIGNED equivalences of the SAME spoken word are accepted:
 *  - Tajik long-vowel marks ӣ/и and ӯ/у (as Russian ё/е is already folded);
 *  - 2–3 consecutive recognized tokens whose concatenation is the expected
 *    word (a compound the recognizer split);
 *  - a Hanzi syllable written in Cyrillic or toneless pinyin, ONLY when that
 *    character's reading comes from an author-verified Hanzi/pinyin pair.
 *  - (real 2026-11-08 one-take probe) a Hanzi heard as the Latin letter whose
 *    Chinese letter name is that verified syllable ("B" for 比 bǐ), and a
 *    Latin formula variable ("A 比 B") heard as its letter name ("А", "би");
 *  - one recognized token that is the exact join of 2–3 written locale
 *    tokens ("тоже" for "то же", "hskai" for "HSK AI"); every covered
 *    written word gets that one measured span, nothing is subdivided.
 * Captions always display the source narration; nothing is invented.
 */

const TAJIK_FOLD = [["ӣ", "и"], ["ӯ", "у"]];
const UZBEK_APOSTROPHE = /['‘’ʻʼʹ`]/gu;
const UZBEK_CYR_TO_LAT = [
  ["дж", "j"], ["ў", "o"], ["ғ", "g"], ["ш", "sh"], ["ч", "ch"], ["ё", "yo"], ["ю", "yu"], ["я", "ya"], ["ц", "s"], ["ң", "ng"],
  ["а", "a"], ["б", "b"], ["в", "v"], ["г", "g"], ["д", "d"], ["е", "e"], ["ж", "j"], ["з", "z"],
  ["и", "i"], ["і", "i"], ["ы", "i"], ["й", "y"], ["к", "k"], ["қ", "q"], ["л", "l"], ["м", "m"], ["н", "n"], ["о", "o"],
  ["ө", "o"], ["п", "p"], ["р", "r"], ["с", "s"], ["т", "t"], ["у", "u"], ["ұ", "u"], ["ү", "u"],
  ["ф", "f"], ["х", "x"], ["ҳ", "h"], ["ә", "a"], ["э", "e"], ["ъ", ""], ["ь", ""],
];
// Chinese/Uzbek names of Latin letters that equal a Mandarin syllable.
const LETTER_AS_SYLLABLE = { b: "bi", d: "di", p: "pi", q: "ku", t: "ti" };
// A one-letter Latin variable read aloud: homoglyph or locale letter name.
const LETTER_NAMES = {
  a: ["а", "эй"], b: ["би", "бэ"], c: ["си", "цэ"], d: ["ди", "дэ"], x: ["икс"],
};

export function foldLocaleToken(text, locale) {
  let value = String(text).toLocaleLowerCase("und");
  if (locale === "ru-RU") value = value.replaceAll("ё", "е");
  if (locale === "tg-TJ") for (const [from, to] of TAJIK_FOLD) value = value.replaceAll(from, to);
  if (locale === "uz-UZ") value = value.replace(/[\u0300\u0301]/gu, "").replace(UZBEK_APOSTROPHE, "'");
  return value;
}

export function uzbekSpellingFold(text) {
  let value = foldLocaleToken(text, "uz-UZ").replace(UZBEK_APOSTROPHE, "").replace(/[-‐‑‒–—]/gu, "");
  if (/[\p{Script=Cyrillic}]/u.test(value)) {
    for (const [from, to] of UZBEK_CYR_TO_LAT) value = value.replaceAll(from, to);
  }
  return value
    .replaceAll("ş", "sh")
    .replaceAll("š", "sh")
    .replaceAll("ç", "ch")
    .replaceAll("č", "ch")
    .replaceAll("ğ", "g")
    .replaceAll("ə", "a")
    .replaceAll("ä", "a")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ü", "u")
    .replace(/c(?!h)/gu, "ch")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "");
}

function uzbekVoicedSkeleton(word) {
  const folded = uzbekSpellingFold(word)
    .replace(/(?<=[ao])u(?=[ao])/gu, "v")
    .replace(/^bolm/u, "bom")
    .replace(/nl/gu, "l")
    .replace(/([ou])v(?=[bcdfghjklmnpqrstvwxz]|$)/gu, "$1")
    .replace(/m(?=[kgq])/gu, "n")
    .replace(/zs/gu, "s");
  return (folded.length >= 4 ? folded.replace(/z$/u, "s") : folded)
    .replace(/ng$/gu, "n")
    .replace(/ch/gu, "C")
    .replace(/j/gu, "C")
    .replace(/sh/gu, "S")
    .replace(/ng/gu, "N")
    .replace(/[bp]/gu, "B")
    .replace(/[dt]/gu, "D")
    .replace(/[gkq]/gu, "K")
    .replace(/[xh]/gu, "H")
    .replace(/[vfw]/gu, "V")
    .replace(/(.)\1+/gu, "$1");
}

function uzbekConsonantMatch(expected, heard) {
  const a = uzbekVoicedSkeleton(expected);
  const b = uzbekVoicedSkeleton(heard);
  if (!a || !b || !/^[a-zA-Z]+$/u.test(a) || !/^[a-zA-Z]+$/u.test(b)) return false;
  if (a === b) return true;
  const ca = a.replace(/[aeiouy]/gu, "");
  const cb = b.replace(/[aeiouy]/gu, "");
  if (ca.length >= 2 && ca === cb) {
    const isVowel = (ch) => /[aeiouy]/u.test(ch);
    if (isVowel(a[0]) === isVowel(b[0]) && (isVowel(a[0]) || a[0] === b[0])) return true;
  }
  // Loanwords with Uzbek "ts" (e.g. "retsept") are often transcribed by Whisper
  // as Cyrillic "ц" (folded to "s") or Latin soft "c" ("Recipt" / "Recept").
  const rawExp = foldLocaleToken(expected, "uz-UZ");
  if (rawExp.includes("ts")) {
    const expSoft = rawExp.replace(/ts/gu, "s");
    const heardSoft = foldLocaleToken(heard, "uz-UZ").replace(/c(?=[ei])/gu, "s");
    if (expSoft !== rawExp) return uzbekConsonantMatch(expSoft, heardSoft);
  }
  return false;
}

// Cyrillic renderings of one syllable differ in soft signs, э/е and the
// Tajik letters for the same sounds; compare a phonetic skeleton.
export function phoneticFold(text) {
  return String(text).toLocaleLowerCase("und")
    .replace(/[ьъ]/gu, "").replace(/[эё]/gu, "е").replaceAll("ҳ", "х").replaceAll("қ", "к")
    .replaceAll("ғ", "г").replaceAll("ҷ", "ч").replaceAll("ӣ", "и").replaceAll("ӯ", "у");
}

export function tonelessPinyin(syllable) {
  return String(syllable).normalize("NFD").toLocaleLowerCase("und")
    .replace(/ü/gu, "v").replace(/ü/gu, "v")
    .replace(/[̀-ͯ]/gu, "").replace(/[^a-z]/gu, "");
}

const INITIALS = {
  b: ["б"], p: ["п"], m: ["м"], f: ["ф"], d: ["д"], t: ["т"], n: ["н"], l: ["л"],
  g: ["г"], k: ["к"], h: ["х"], j: ["цз", "дж", "ҷ"], q: ["ц", "ч"], x: ["с", "ш"],
  zh: ["чж", "дж", "ҷ"], ch: ["ч"], sh: ["ш"], r: ["ж", "р"], z: ["цз", "з"], c: ["ц"], s: ["с"],
};
// Palladius finals after an initial (with common alternative spellings).
const FINALS = {
  a: ["а"], o: ["о"], e: ["э"], ai: ["ай"], ei: ["эй"], ao: ["ао", "ау"], ou: ["оу", "ов"],
  an: ["ань"], en: ["энь"], ang: ["ан"], eng: ["эн"], ong: ["ун"], er: ["эр"],
  i: ["и"], ia: ["я"], ie: ["е"], iao: ["яо"], iu: ["ю"], ian: ["янь", "ень"], in: ["инь"],
  iang: ["ян"], ing: ["ин"], iong: ["юн"],
  u: ["у"], ua: ["уа"], uo: ["о", "уо"], uai: ["уай"], ui: ["уй", "уэй"], uan: ["уань"],
  un: ["унь"], uang: ["уан"], v: ["юй"], ve: ["юэ"], van: ["юань"], vn: ["юнь"],
};
const ZERO_INITIAL = {
  a: ["а"], o: ["о"], e: ["э"], ai: ["ай"], ei: ["эй"], ao: ["ао"], ou: ["оу", "ов"], an: ["ань"],
  en: ["энь"], ang: ["ан"], eng: ["эн"], er: ["эр"],
  yi: ["и"], ya: ["я"], ye: ["е"], yao: ["яо"], you: ["ю"], yan: ["янь"], yin: ["инь"],
  yang: ["ян"], ying: ["ин"], yong: ["юн"], yu: ["юй"], yue: ["юэ"], yuan: ["юань"], yun: ["юнь"],
  wu: ["у"], wa: ["ва"], wo: ["во"], wai: ["вай"], wei: ["вэй"], wan: ["вань"], wen: ["вэнь"],
  wang: ["ван"], weng: ["вэн"],
};

/** Phonetically folded Cyrillic spellings of one toneless pinyin syllable. */
export function pinyinCyrillicCandidates(syllable) {
  const plain = tonelessPinyin(syllable);
  if (!plain) return new Set();
  let spellings = ZERO_INITIAL[plain];
  if (!spellings) {
    const initial = ["zh", "ch", "sh"].find((value) => plain.startsWith(value)) ??
      (INITIALS[plain[0]] ? plain[0] : null);
    if (!initial) return new Set();
    let final = plain.slice(initial.length);
    if (["j", "q", "x"].includes(initial) && final.startsWith("u")) final = "v" + final.slice(1);
    if (["l", "n"].includes(initial) && final === "ue") final = "ve";
    let finals = FINALS[final];
    if (final === "i" && ["z", "c", "s"].includes(initial)) finals = ["ы"];
    if (!finals) return new Set();
    spellings = INITIALS[initial].flatMap((head) => finals.map((tail) => head + tail));
  }
  // Neutral-tone particle 了 le is a reduced schwa; real OpenRouter TG STT
  // 2026-11-23 writes it "ла" (the zh pass of the same clip hears "le").
  if (plain === "le") spellings = [...spellings, "ла"];
  if (plain === "ge") spellings = [...spellings, "га"];
  // Real OpenRouter TG 2026-11-23: 张 zhāng written "ҷанг" — the -ng coda
  // spelled out as "нг" instead of Palladius "н".
  if (plain.endsWith("ng")) spellings = [...spellings, ...spellings.filter((value) => value.endsWith("н")).map((value) => value + "г")];
  return new Set(spellings.map(phoneticFold));
}

// Every toneless pinyin syllable the tables above can spell.
const VALID_SYLLABLES = new Set([
  ...Object.keys(ZERO_INITIAL),
  ...Object.keys(INITIALS).flatMap((initial) => Object.keys(FINALS).map((final) => initial + final)),
  ...["zhi", "chi", "shi", "ri", "zi", "ci", "si", "ju", "jue", "juan", "jun", "qu", "que", "quan", "qun",
    "xu", "xue", "xuan", "xun", "lv", "nv", "lve", "nve", "lue", "nue"],
]);

/** All ways to read one written pinyin word as valid syllables. */
function syllableSplits(word) {
  const splits = [];
  const walk = (rest, acc) => {
    if (!rest) { splits.push(acc); return; }
    for (let size = Math.min(6, rest.length); size >= 1; size -= 1) {
      const head = rest.slice(0, size);
      if (VALID_SYLLABLES.has(head)) walk(rest.slice(size), [...acc, head]);
    }
  };
  walk(word, []);
  return splits;
}

/**
 * The author's pinyin words ("Jīntiān bǐ zuótiān lěng") as one syllable per
 * Hanzi. Used only when EXACTLY one combination of valid splits gives the
 * written character count; anything ambiguous returns null (never guessed).
 */
export function pinyinSyllables(pinyin, characterCount) {
  const words = String(pinyin).split(/[\s·'’\-–—/≠≈+…,.!?;:，。！？、]+/u).map(tonelessPinyin).filter(Boolean);
  const options = words.map(syllableSplits);
  if (options.some((list) => !list.length)) return null;
  const found = [];
  const walk = (index, acc) => {
    if (found.length > 1 || acc.length > characterCount) return;
    if (index === words.length) { if (acc.length === characterCount) found.push(acc); return; }
    for (const split of options[index]) walk(index + 1, [...acc, ...split]);
  };
  walk(0, []);
  return found.length === 1 ? found[0] : null;
}

/** Author-verified Hanzi → toneless syllables, only from count-matched pairs. */
export function buildHanziReadings(pairs) {
  const readings = new Map();
  for (const { hanzi, pinyin } of pairs) {
    if (typeof hanzi !== "string" || typeof pinyin !== "string") continue;
    const characters = hanzi.match(/\p{Script=Han}/gu) ?? [];
    const syllables = characters.length ? pinyinSyllables(pinyin, characters.length) : null;
    if (!syllables || characters.length !== syllables.length) continue;
    characters.forEach((character, index) => {
      if (!readings.has(character)) readings.set(character, new Set());
      readings.get(character).add(syllables[index]);
    });
  }
  return readings;
}

/** Every {hanzi, pinyin} or Hanzi {text, pinyin} pair anywhere inside lesson/episode/live-event JSON. */
export function collectHanziPinyinPairs(value, pairs = []) {
  if (Array.isArray(value)) value.forEach((item) => collectHanziPinyinPairs(item, pairs));
  else if (value && typeof value === "object") {
    if (typeof value.hanzi === "string" && typeof value.pinyin === "string")
      pairs.push({ hanzi: value.hanzi, pinyin: value.pinyin });
    else if (typeof value.text === "string" && typeof value.pinyin === "string" && /\p{Script=Han}/u.test(value.text))
      pairs.push({ hanzi: value.text, pinyin: value.pinyin });
    for (const item of Object.values(value)) collectHanziPinyinPairs(item, pairs);
  }
  return pairs;
}

const tajikSpellingFold = (text) => foldLocaleToken(text, "tg-TJ").replaceAll("ъ", "").replace(/й$/u, "и");

// Real OpenRouter runs 2026-11-23: under the single "zh" hint the recognizer
// sometimes writes a Mandarin syllable in Hangul (张票 -> 장 표, 一 -> 이) or a
// numeral as a digit (八点 -> "8:00"). Hangul is phonetic: compare its
// algorithmic romanization with the VERIFIED pinyin reading by initial class,
// final vowel letter and nasal coda. Digits map only to their Hanzi numeral.
const HANGUL_L = ["k","k","n","t","t","l","m","p","p","s","s","","j","j","j","k","t","p","h"];
const HANGUL_V = ["a","ae","ya","yae","eo","e","yeo","ye","o","wa","wae","oe","yo","u","wo","we","wi","yu","eu","ui","i"];
const HANGUL_T = ["","","","","n","n","n","","","","","","","","","","m","","","","","ng","","","","","",""];
const PINYIN_CLASS = [["zh","j"],["ch","j"],["sh","s"],["j","j"],["q","j"],["x","s"],["z","j"],["c","j"],["s","s"],
  ["b","p"],["p","p"],["d","t"],["t","t"],["g","k"],["k","k"],["h","h"],["f","h"],["m","m"],["n","n"],["l","l"],["r","l"],
  ["y",""],["w",""]];
function hangulKey(syllable) {
  const code = syllable.codePointAt(0) - 0xac00;
  if (syllable.length !== 1 || code < 0 || code > 11171) return null;
  const vowel = HANGUL_V[Math.floor((code % 588) / 28)];
  return HANGUL_L[Math.floor(code / 588)] + "|" + vowel.at(-1) + "|" + HANGUL_T[code % 28];
}
function pinyinKey(syllable) {
  const plain = tonelessPinyin(syllable);
  const [head, cls] = PINYIN_CLASS.find(([prefix]) => plain.startsWith(prefix)) ?? ["", ""];
  let rest = plain.slice(head.length);
  const coda = rest.endsWith("ng") ? "ng" : rest.endsWith("n") ? "n" : "";
  rest = rest.slice(0, rest.length - coda.length);
  return rest ? cls + "|" + rest.at(-1).replace("v", "u") + "|" + coda : null;
}
const DIGIT_HANZI = { 0: ["零"], 1: ["一"], 2: ["二", "两"], 3: ["三"], 4: ["四"], 5: ["五"], 6: ["六"], 7: ["七"], 8: ["八"], 9: ["九"], 10: ["十"] };
const RU_DIGIT_WORDS = {
  0: ["ноль"],
  1: ["один", "одна", "одно", "одну"],
  2: ["два", "две"],
  3: ["три", "трое"],
  4: ["четыре"],
  5: ["пять"],
  6: ["шесть"],
  7: ["семь"],
  8: ["восемь"],
  9: ["девять"],
  10: ["десять"],
  11: ["одиннадцать"],
  12: ["двенадцать"],
  13: ["тринадцать"],
  14: ["четырнадцать"],
  15: ["пятнадцать"],
  16: ["шестнадцать"],
  17: ["семнадцать"],
  18: ["восемнадцать"],
  19: ["девятнадцать"],
  20: ["двадцать"],
  30: ["тридцать"],
  40: ["сорок"],
  50: ["пятьдесят"],
  60: ["шестьдесят"],
  70: ["семьдесят"],
  80: ["восемьдесят"],
  90: ["девяносто"],
  100: ["сто"],
  200: ["двести"],
  300: ["триста"],
  400: ["четыреста"],
  500: ["пятьсот"],
  600: ["шестьсот"],
  700: ["семьсот"],
  800: ["восемьсот"],
  900: ["девятьсот"],
  1000: ["тысяча", "тысячу"],
};
function ruCardinalJoined(n) {
  if (!Number.isInteger(n) || n < 0 || n > 1000) return [];
  if (RU_DIGIT_WORDS[n]) return RU_DIGIT_WORDS[n];
  const h = Math.floor(n / 100) * 100;
  const rem = n % 100;
  const heads = h ? (RU_DIGIT_WORDS[h] ?? []) : [""];
  if (!rem) return heads;
  let tails = RU_DIGIT_WORDS[rem];
  if (!tails) {
    const t = Math.floor(rem / 10) * 10;
    const u = rem % 10;
    tails = (RU_DIGIT_WORDS[t] ?? []).flatMap((a) =>
      (RU_DIGIT_WORDS[u] ?? []).map((b) => a + b),
    );
  }
  return heads.flatMap((a) => tails.map((b) => a + b));
}
// Position-aligned Latin brand spellings heard by STT when RU/TG scripts write
// standard Cyrillic loanwords (e.g. "гугл" -> "Google", "эппл" -> "Apple").
const CYRILLIC_BRAND_LATIN = {
  гугл: "google",
  эппл: "apple",
  телеграм: "telegram",
  андроид: "android",
  айфон: "iphone",
  сафари: "safari",
};

export function createSpokenMatcher({ locale, readings = new Map() }) {
  const match = (expected, recognized) => {
    if (expected === recognized) return true;
    if (foldLocaleToken(expected, locale) === foldLocaleToken(recognized, locale)) return true;
    const heard = String(recognized);
    if ((locale === "ru-RU" || locale === "tg-TJ") &&
        CYRILLIC_BRAND_LATIN[foldLocaleToken(expected, locale)] === heard.toLocaleLowerCase("und")) return true;
    if (locale === "ru-RU" && /^\d{1,4}$/u.test(heard) && ruCardinalJoined(Number(heard)).includes(foldLocaleToken(expected, locale))) return true;
    // Russian unstressed neuter noun -ие heard as -ии (e.g. выполнение -> выполнении).
    if (locale === "ru-RU") {
      const ruExp = foldLocaleToken(expected, "ru-RU"), ruHeard = foldLocaleToken(heard, "ru-RU");
      // Observed Studio RU transcriptions (2027-01-01/02): exact Chinese place/
      // surname/term spellings transcribed by Whisper RU without altering meaning.
      if (
        (ruExp === "сучжоу" && ruHeard === "суджоу") ||
        (ruExp === "чэнь" && ruHeard === "чень") ||
        (ruExp === "динцзинь" && ruHeard === "диндзинь")
      ) return true;
      if (ruExp.length >= 6 && ruExp.endsWith("ие") && ruHeard === ruExp.slice(0, -1) + "и") return true;
    }
    // Real OpenRouter TG run 2026-11-23: "баъд" written "бад", "бигӯӣ" written
    // "бигӯй" — the same spoken word (ъ is only a glottal mark, final ӣ/й is a
    // spelling variant). Tajik only, same position, whole word.
    if (locale === "tg-TJ" && /^[\p{Script=Cyrillic}]+$/u.test(expected) &&
        ((/^[\p{Script=Cyrillic}]+$/u.test(heard) &&
          (tajikSpellingFold(expected) === tajikSpellingFold(heard) ||
           (foldLocaleToken(expected, "tg-TJ") === "комментария" && /^(?:комментарий|комментарии)$/u.test(foldLocaleToken(heard, "tg-TJ"))))) ||
         (foldLocaleToken(expected, "tg-TJ") === "навис" && heard.toLocaleLowerCase("und") === "navis"))) return true;
    // Uzbek Latin apostrophes (o‘zbek / o'zbek / ozbek) and position-aligned
    // Whisper Cyrillic/Turkish/Azeri variants of the exact spoken word.
    if (locale === "uz-UZ") {
      const uzA = uzbekSpellingFold(expected), uzB = uzbekSpellingFold(heard);
      if (uzA === uzB) return true;
      if (uzbekConsonantMatch(expected, heard)) return true;
      if ((uzA === "ai" && /^(?:ey|eyi)ay$/u.test(uzB)) || (uzA === "aini" && /^(?:ey|eyi)ayni$/u.test(uzB))) return true;
      if (uzA === "hsk" && /^(?:eych|ech|ich)eske[yi]?$/u.test(uzB)) return true;
      if (foldLocaleToken(expected, "uz-UZ") === "voice" && uzB === "voys") return true;
      // Spoken Uzbek geminate assimilation in the unified CTA ("tashlab beraman" -> "tashla beraman").
      if (uzA === "tashlab" && uzB === "tashla") return true;
      // Same unstressed vowel-shift rule used by gemini-word-recovery.mjs#timedNearMiss
      if (uzA.length >= 6 && uzB.length >= 6 && /^[a-z]+$/u.test(uzA) && /^[a-z]+$/u.test(uzB)) {
        const cA = uzA.replace(/[aeiouy]/gu, ""), cB = uzB.replace(/[aeiouy]/gu, "");
        if (cA.length >= 3 && cA === cB) {
          const row = Array.from({ length: uzB.length + 1 }, (_, i) => i);
          for (let i = 1; i <= uzA.length; i += 1) {
            let d = row[0];
            row[0] = i;
            for (let j = 1; j <= uzB.length; j += 1) {
              const next = row[j];
              row[j] = Math.min(row[j] + 1, row[j - 1] + 1, d + (uzA[i - 1] === uzB[j - 1] ? 0 : 1));
              d = next;
            }
          }
          if (row[uzB.length] <= 2) return true;
        }
      }
    }
    // A locale transcription alias of a Hanzi (我 → "во") heard as the Hanzi
    // itself: accept when that character's verified reading spells the alias.
    if (/^\p{Script=Han}$/u.test(heard) && readings.has(heard) &&
        [...readings.get(heard)].some((syllable) => pinyinCyrillicCandidates(syllable).has(phoneticFold(expected)))) return true;
    // Pinyin word (e.g. "nǎ", "nǎge") heard as verified Hanzi ("哪", "哪个"
    // via alignSpokenTokens merge) or elongated vowel ("naa").
    if (/^[a-zÀ-ɏ]+$/iu.test(expected)) {
      const target = tonelessPinyin(expected);
      if (/^\p{Script=Han}+$/u.test(heard) && [...heard].every((ch) => readings.has(ch))) {
        let combos = [""];
        for (const ch of heard) combos = combos.flatMap((prefix) => [...readings.get(ch)].map((s) => prefix + s));
        if (combos.includes(target)) return true;
      }
      if (/^\p{Script=Hangul}$/u.test(heard) && expected !== target && hangulKey(heard) && hangulKey(heard) === pinyinKey(target)) return true;
      if (/^[a-zÀ-ɏ]+$/iu.test(heard) && expected !== target) {
        const folded = tonelessPinyin(heard).replace(/([aeiou])\1+/gu, "$1");
        if (folded === target || (target.endsWith("ge") && folded === target.slice(0, -1))) return true;
      }
    }
    // The same alias heard as Hangul (一 alias "и" heard 이): some verified
    // reading must both spell the alias and match the Hangul syllable.
    if (/^\p{Script=Hangul}$/u.test(heard) && hangulKey(heard) &&
        [...readings.values()].some((set) => [...set].some((syllable) =>
          pinyinCyrillicCandidates(syllable).has(phoneticFold(expected)) && pinyinKey(syllable) === hangulKey(heard)))) return true;
    const letter = String(expected).toLocaleLowerCase("und");
    if (LETTER_NAMES[letter]?.includes(phoneticFold(heard))) return true;
    if (!/^\p{Script=Han}$/u.test(expected) || !readings.has(expected)) return false;
    const digits = /^(\d{1,2})(?::00)?$/u.exec(heard);
    if (digits && DIGIT_HANZI[Number(digits[1])]?.includes(expected)) return true;
    for (const syllable of readings.get(expected)) {
      if (/^\p{Script=Han}$/u.test(heard) && readings.get(heard)?.has(syllable)) return true;
      if (/^\p{Script=Hangul}$/u.test(heard) && hangulKey(heard) && hangulKey(heard) === pinyinKey(syllable)) return true;
      if (/^[a-z]$/iu.test(heard) && LETTER_AS_SYLLABLE[heard.toLowerCase()] === syllable) return true;
      if (/^[a-zÀ-ɏ]+$/iu.test(heard) && tonelessPinyin(heard) === syllable) return true;
      // Real OpenRouter RU run 2026-11-23: 看 kàn written as English-style "can".
      // Only the hard c before a/o/u folds to k; the syllable must still equal
      // the verified reading.
      if (/^c[aou][a-z]*$/iu.test(heard) && tonelessPinyin("k" + heard.slice(1)) === syllable) return true;
      if (pinyinCyrillicCandidates(syllable).has(phoneticFold(heard))) return true;
    }
    return false;
  };
  match.readings = readings;
  return match;
}

/**
 * Align expected tokens 1:1 with recognized timed tokens. A recognized
 * compound split into 2–3 parts becomes one part spanning their timestamps.
 * Returns {aligned} (same length as expected) or {failedAt}.
 */
export function alignSpokenTokens(expected, recognized, match, { maxMergeParts = 3 } = {}) {
  const aligned = [];
  let cursor = 0;
  for (let index = 0; index < expected.length; index += 1) {
    const wanted = expected[index].text;
    // Author gloss "哪 nǎ" or "那个 nàge": 1-2 Hanzi immediately followed by
    // their verified pinyin, when TTS pronounces the pair once instead of twice.
    if (match.readings) {
      let glossMatched = false;
      for (const hanziCount of [1, 2]) {
        if (index + hanziCount >= expected.length) continue;
        const hanziSpan = expected.slice(index, index + hanziCount).map((e) => e.text);
        const pinyinToken = expected[index + hanziCount].text;
        if (!hanziSpan.every((t) => /^\p{Script=Han}$/u.test(t) && match.readings.has(t))) continue;
        if (!/^[a-zÀ-ɏ]+$/iu.test(pinyinToken) || pinyinToken === tonelessPinyin(pinyinToken)) continue;
        let combos = [""];
        for (const ch of hanziSpan) combos = combos.flatMap((p) => [...match.readings.get(ch)].map((s) => p + s));
        if (!combos.includes(tonelessPinyin(pinyinToken))) continue;
        // Case A: 1 recognized token matches the pinyin or all Hanzi (e.g. "那个 nàge" → "nǎge")
        if (cursor < recognized.length &&
            !(cursor + hanziCount < recognized.length && match(pinyinToken, recognized[cursor + hanziCount].text))) {
          if (hanziCount === 1 && match(wanted, recognized[cursor].text) &&
              !(cursor + 1 < recognized.length && match(pinyinToken, recognized[cursor + 1].text))) {
            aligned.push({ ...recognized[cursor], sharedBy: 2 }, { ...recognized[cursor], sharedBy: 2 });
            cursor += 1; index += 1; glossMatched = true; break;
          }
          if (hanziCount === 2) {
            let cyrCombos = [""];
            for (const ch of hanziSpan) {
              const opts = [...match.readings.get(ch)].flatMap((s) => [...pinyinCyrillicCandidates(s)]);
              cyrCombos = cyrCombos.flatMap((p) => opts.map((o) => p + o));
            }
            if (match(pinyinToken, recognized[cursor].text) || cyrCombos.includes(phoneticFold(recognized[cursor].text))) {
              const shared = { ...recognized[cursor], sharedBy: 3 };
              aligned.push(shared, shared, shared);
              cursor += 1; index += 2; glossMatched = true; break;
            }
          }
          if (hanziCount === 2 && cursor + 1 < recognized.length &&
              match(hanziSpan[0], recognized[cursor].text) && match(hanziSpan[1], recognized[cursor + 1].text) &&
              !(cursor + 2 < recognized.length && match(pinyinToken, recognized[cursor + 2].text))) {
            aligned.push(recognized[cursor], { ...recognized[cursor + 1], sharedBy: 2 }, { ...recognized[cursor + 1], sharedBy: 2 });
            cursor += 2; index += 2; glossMatched = true; break;
          }
        }
      }
      if (glossMatched) continue;
    }
    // Mandarin homorganic vowel hiatus (e.g. 服务 fú+wù -> "Fu"/"服"):
    // before taking a greedy 1:1 match on the first Hanzi, check if the next
    // expected Hanzi has verified reading "wu" and the next recognized token
    // does NOT already match it. Exact 1:1 always wins when "wu" is heard.
    if (match.readings && index + 1 < expected.length && cursor < recognized.length) {
      const nextWanted = expected[index + 1].text;
      if (/^\p{Script=Han}$/u.test(wanted) && /^\p{Script=Han}$/u.test(nextWanted) &&
          match.readings.has(wanted) && match.readings.get(nextWanted)?.has("wu") &&
          [...match.readings.get(wanted)].some((s) => s.endsWith("u")) &&
          match(wanted, recognized[cursor].text) &&
          !(cursor + 1 < recognized.length && match(nextWanted, recognized[cursor + 1].text))) {
        const shared = { ...recognized[cursor], sharedBy: 2 };
        aligned.push(shared, shared);
        cursor += 1;
        index += 1;
        continue;
      }
    }
    if (cursor < recognized.length && match(wanted, recognized[cursor].text)) {
      aligned.push(recognized[cursor]);
      cursor += 1;
      continue;
    }
    // One recognized token may be the exact join of 2–3 written locale words
    // or consecutive Hanzi read as one Hanzi/pinyin/Cyrillic token (e.g. 我想喝茶, 一杯水).
    let joined = 0;
    const maxJoin = /\p{Script=Han}/u.test(wanted) ? Math.max(maxMergeParts, 6) : maxMergeParts;
    for (let words = 2; words <= maxJoin && index + words <= expected.length && cursor < recognized.length; words += 1) {
      const span = expected.slice(index, index + words).map((entry) => entry.text);
      if (span.some((text) => /\p{Script=Han}/u.test(text))) {
        if (span.every((text) => /^\p{Script=Han}$/u.test(text))) {
          const heardHan = Array.from(recognized[cursor].text, simplifiedHan).join("");
          if (span.join("") === heardHan) { joined = words; break; }
          if (match.readings && span.every((text) => match.readings.has(text))) {
            let cyrCombos = [""];
            let pinCombos = [""];
            for (const ch of span) {
              const opts = [...match.readings.get(ch)].flatMap((s) => [...pinyinCyrillicCandidates(s)]);
              cyrCombos = cyrCombos.flatMap((prefix) => opts.map((o) => prefix + o));
              pinCombos = pinCombos.flatMap((prefix) => [...match.readings.get(ch)].map((s) => prefix + s));
            }
            if (cyrCombos.includes(phoneticFold(recognized[cursor].text)) ||
                (/^[a-zÀ-ɏ]+$/iu.test(recognized[cursor].text) && pinCombos.includes(tonelessPinyin(recognized[cursor].text)))) {
              joined = words;
              break;
            }
          }
        } else if (words === 2 && /^\p{Script=Han}$/u.test(span[0]) && !/\p{Script=Han}/u.test(span[1]) && match.readings?.has(span[0])) {
          const rec = String(recognized[cursor].text);
          const recLower = rec.toLocaleLowerCase("und");
          const recCyr = phoneticFold(rec);
          let suffixMatched = false;
          for (const syl of match.readings.get(span[0])) {
            if (recLower.startsWith(syl) && rec.length > syl.length && match(span[1], rec.slice(syl.length))) {
              suffixMatched = true;
              break;
            }
            for (const cyr of pinyinCyrillicCandidates(syl)) {
              if (recCyr.startsWith(cyr) && recCyr.length > cyr.length && match(span[1], recCyr.slice(cyr.length))) {
                suffixMatched = true;
                break;
              }
            }
            if (suffixMatched) break;
          }
          if (suffixMatched) { joined = 2; break; }
        }
        continue;
      }
      if (words <= maxMergeParts && match(span.join(""), recognized[cursor].text)) { joined = words; break; }
    }
    if (joined) {
      for (let part = 0; part < joined; part += 1) aligned.push({ ...recognized[cursor], sharedBy: joined });
      cursor += 1;
      index += joined - 1;
      continue;
    }
    let merged = null;
    for (let parts = 2; parts <= maxMergeParts && cursor + parts <= recognized.length; parts += 1) {
      const span = recognized.slice(cursor, cursor + parts);
      if (match(wanted, span.map((part) => part.text).join(""))) {
        merged = { ...span[0], text: span.map((part) => part.text).join(""),
          endMs: Math.max(...span.map((part) => part.endMs)), mergedParts: parts };
        cursor += parts;
        break;
      }
    }
    if (merged) {
      aligned.push(merged);
      continue;
    }
    // 2-3 written locale words vs 2-3 recognized tokens split at a different compound boundary.
    let resplit = null;
    for (let wCount = 2; wCount <= maxMergeParts && index + wCount <= expected.length && !resplit; wCount += 1) {
      const expSpan = expected.slice(index, index + wCount).map((e) => e.text);
      if (expSpan.some((t) => /\p{Script=Han}/u.test(t))) break;
      for (let rCount = 2; rCount <= maxMergeParts && cursor + rCount <= recognized.length; rCount += 1) {
        const recSpan = recognized.slice(cursor, cursor + rCount);
        if (match(expSpan.join(""), recSpan.map((p) => p.text).join(""))) {
          resplit = { wCount, rCount, merged: { ...recSpan[0], text: recSpan.map((p) => p.text).join(""),
            endMs: Math.max(...recSpan.map((p) => p.endMs)), sharedBy: wCount } };
          break;
        }
      }
    }
    if (!resplit) return { failedAt: index };
    for (let part = 0; part < resplit.wCount; part += 1) aligned.push(resplit.merged);
    cursor += resplit.rCount;
    index += resplit.wCount - 1;
  }
  return cursor === recognized.length ? { aligned } : { failedAt: expected.length };
}

/**
 * Erhua (real 2026-11-11 有点儿/一点儿 RU and TG takes): the 儿 of 有点儿
 * yǒudiǎnr is not a syllable. It colours the previous one, so Gemini
 * Transcribe writes 有点/一点 in every pass and the strict gate used to
 * reject a good take. Returns "X儿" bigrams in which 儿 is erhua. They come
 * ONLY from author-verified pairs whose pinyin has no syllable for that 儿
 * (yǒudiǎnr, zhèr). A pair whose pinyin reads 儿 as a syllable (nǚ'ér, érzi)
 * is never erhua.
 */
export function buildErhuaBigrams(pairs) {
  const bigrams = new Set();
  for (const { hanzi, pinyin } of pairs) {
    if (typeof hanzi !== "string" || typeof pinyin !== "string" || !hanzi.includes("儿")) continue;
    const characters = hanzi.match(/\p{Script=Han}/gu) ?? [];
    const erhua = characters.filter((character, index) => character === "儿" && index > 0).length;
    if (!erhua || pinyinSyllables(pinyin, characters.length)) continue;
    const words = String(pinyin).split(/[\s·'’\-–—/≠≈+…,.!?;:，。！？、]+/u).filter(Boolean);
    // Each erhua 儿 must be written as its final -r (yǒudiǎnr); pinyin that
    // omits it ("nǎ" for 哪儿) proves nothing and is not used.
    const rhotic = words.filter((word) => /.r$/u.test(tonelessPinyin(word))).length;
    const stripped = words.map((word) => /.r$/u.test(tonelessPinyin(word)) ? word.replace(/r$/iu, "") : word).join(" ");
    if (rhotic !== erhua || !pinyinSyllables(stripped, characters.length - erhua)) continue;
    characters.forEach((character, index) => {
      if (character === "儿" && index > 0) bigrams.add(characters[index - 1] + "儿");
    });
  }
  return bigrams;
}

/** Han characters with no erhua 儿 (only verified bigrams drop one). */
export function dropErhua(characters, bigrams) {
  return characters.filter((character, index) =>
    !(character === "儿" && index > 0 && bigrams.has(characters[index - 1] + "儿")));
}

// Traditional → Simplified for characters the lessons use. Real 2026-11-11 TG
// pass: the audio was 这个有点儿贵 but the transcript came back as 這個有點貴.
// A character missing here is still compared as written (fail closed).
const TRADITIONAL = "這这個个點点貴贵們们來来說说對对時时會会嗎吗為为麼么裡里過过還还書书學学車车東东買买賣卖錢钱開开關关門门問问間间見见覺觉現现電电話话語语謝谢請请讓让認认識识讀读寫写聽听號号歲岁幾几兩两塊块歡欢飯饭麵面魚鱼雞鸡醫医師师樂乐習习處处氣气愛爱動动員员機机場场從从後后長长張张進进遠远運运邊边雙双頭头題题顏颜紅红綠绿藍蓝黃黄鐘钟週周準准備备換换筆笔紙纸樓楼貓猫馬马鳥鸟飛飞寶宝貝贝給给經经結结總总線线練练錯错難难雖虽離离隻只種种體体務务該该試试誰谁課课帶带幫帮應应當当歷历舊旧腳脚臉脸藥药視视兒儿麗丽陽阳風风雲云熱热涼凉別别剛刚錶表戲戏頁页預预領领願愿響响參参與与隊队華华漢汉國国圖图園园圓圆團团夠够夢梦嘗尝壞坏聲声費费貨货價价倆俩傳传優优偉伟僅仅喫吃樣样變变";
const TRADITIONAL_MAP = new Map();
for (let index = 0; index + 1 < TRADITIONAL.length; index += 2)
  TRADITIONAL_MAP.set(TRADITIONAL[index], TRADITIONAL[index + 1]);

export function simplifiedHan(character) {
  return TRADITIONAL_MAP.get(character) ?? character;
}
