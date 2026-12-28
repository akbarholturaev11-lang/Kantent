// Exact existing production pronunciation transforms, extracted unchanged so
// a private supervisor can independently bind approved TTS chunk hashes.
export function formatRussianFishTtsPronunciation(text) {
 return String(text ?? "")
  .replace(/[\u0300\u0301]/gu, "")
  .replace(/\bhskai\.app\b/giu, "эйч-эс-кей эй-ай точка эпп")
  .replace(/\bHSK\s*AI\b/gu, "Эйч-Эс-Кей Эй-Ай")
  .replace(/\bAI\s+Voice\b/gu, "Эй-Ай Войс")
  .replace(/\bHSK\b/gu, "Эйч-Эс-Кей")
  .replace(/\bAI\b/gu, "Эй-Ай");
}
export function formatUzbekTtsPronunciation(text) {
 return String(text ?? "")
  .replace(/\bhskai\.app\b/giu, "eych-es-key ey-ay nuqta app")
  .replace(/\bHSK\s*AI\b/gu, "eych-es-key ey-ay")
  .replace(/\bAI\s+Voice\b/gu, "ey-ay voys")
  .replace(/\bHSK\b/gu, "eych-es-key")
  .replace(/\bAI\b/gu, "ey-ay");
}
export function canonicalSpokenTtsText(raw,locale,isFish){
 return locale==="ru-RU"?(isFish?formatRussianFishTtsPronunciation(raw):String(raw??"").replace(/[\u0300\u0301]/gu,"")):locale==="uz-UZ"?formatUzbekTtsPronunciation(raw):raw;
}
