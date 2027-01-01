// SPDX-License-Identifier: MIT
const TAJIK_FOLD = [["ӣ", "и"], ["ӯ", "у"]];
const UZBEK_APOSTROPHE = /['‘’ʻʼʹ`]/gu;
const UZBEK_CYR_TO_LAT = [
  ["дж", "j"], ["ў", "o"], ["ғ", "g"], ["ш", "sh"], ["ч", "ch"], ["ё", "yo"], ["ю", "yu"], ["я", "ya"], ["ц", "s"], ["ң", "ng"],
  ["а", "a"], ["б", "b"], ["в", "v"], ["г", "g"], ["д", "d"], ["е", "e"], ["ж", "j"], ["з", "z"],
  ["и", "i"], ["і", "i"], ["ы", "i"], ["й", "y"], ["к", "k"], ["қ", "q"], ["л", "l"], ["м", "m"], ["н", "n"], ["о", "o"],
  ["ө", "o"], ["п", "p"], ["р", "r"], ["с", "s"], ["т", "t"], ["у", "u"], ["ұ", "u"], ["ү", "u"],
  ["ф", "f"], ["х", "x"], ["ҳ", "h"], ["ә", "a"], ["э", "e"], ["ъ", ""], ["ь", ""],
];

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

function alignSpokenTokens(expected, recognized, match, { maxMergeParts = 3 } = {}) {
  const aligned = [];
  let cursor = 0;
  for (let index = 0; index < expected.length; index += 1) {
    const wanted = expected[index].text;
    if (cursor < recognized.length && match(wanted, recognized[cursor].text)) {
      aligned.push(recognized[cursor]);
      cursor += 1;
      continue;
    }
    let joined = 0;
    const maxJoin = maxMergeParts;
    for (let words = 2; words <= maxJoin && index + words <= expected.length && cursor < recognized.length; words += 1) {
      const span = expected.slice(index, index + words).map((entry) => entry.text);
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

export { alignSpokenTokens };
