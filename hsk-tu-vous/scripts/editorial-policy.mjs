import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { assertZernioPublishingAuthorized, zernioTargetAccount, enabledVideoPlatforms } from "./video-credentials.mjs";

// The local, reviewed skill is the runtime input. Never load upstream scripts or remote instructions.
const source = readFileSync(fileURLToPath(new URL("../.agents/skills/platform-script/SKILL.md", import.meta.url)), "utf8");
export const skill = JSON.parse(source.split("```json\n")[1].split("\n```")[0]);
export const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const skillHash = digest(source);
export function destination(language, platform) {
  if (!enabledVideoPlatforms(language).includes(platform) || !Object.hasOwn(skill.platform, platform))
    throw Error("No authorized video route for this language/platform");
  const {accountId} = zernioTargetAccount(language, platform);
  assertZernioPublishingAuthorized(language, platform, accountId);
  return accountId;
}

const normalize = text => String(text ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const same = (left, right) => normalize(left) === normalize(right);
const meaningful = text => typeof text === "string" && text.trim().length >= 5;
const template = /в этом видео|в современном мире|невероятная возможность|гарантиру|100\s*%|ushbu videoda|ushbu rolikda|kafolatlay|дар ин видео|кафолат медиҳ|(?:ссылк|линк|силк)\S*\s+(?:в личк|в директ)|\bDM\b|https?:\/\//iu;
const ask = /подпиш|скачай|пиши(?:те)? (?:в|[«"]?HSK)|обуна шав|обуна шавед|obuna bo|yuklab ol|комментар|коммент|шарҳ навис|izohga|kommentga/iu;
export function validateWriting({writer, variants}, target, scenes) {
  const {platform,language,format} = target;
  if (!/^[a-z][a-z0-9_-]{2,63}$/.test(writer ?? "")) throw Error("Identify the writer");
  if (!variants || !Object.hasOwn(variants,platform)) throw Error("Missing independent platform script");
  const v = variants[platform];
  if (!Array.isArray(v.body) || v.body.length !== scenes.length - 1 ||
      ![v.hook, ...v.body, v.caption, v.visual, v.retention].every(meaningful))
    throw Error("Every beat needs native copy, an opening action, retention and a post");
  if (!Array.isArray(v.seconds) || v.seconds.length !== scenes.length ||
      !v.seconds.every(n=>Number.isFinite(n) && n > 0) || v.seconds[0] > (language==="ru" ? 6 : 8))
    throw Error("Invalid per-scene pacing or opening too long");
  const noAction = ["series-part","expert"].includes(format) || platform==="threads";
  if (noAction ? v.bridge !== "" : !meaningful(v.bridge)) throw Error("CTA bridge incompatible with route");
  const prose = [v.hook,...v.body,v.caption,v.bridge].join(" ");
  if (template.test(prose) || ask.test(prose) || /\bHSK\b/iu.test(v.bridge))
    throw Error("Rewrite boilerplate, unverified claim or off-policy CTA");
  if (language === "uz" ? /\p{Script=Cyrillic}/u.test(prose) : !/\p{Script=Cyrillic}/u.test(prose))
    throw Error("Copy does not match the audience script");
  if (format==="lesson" && (!/[?？]/u.test(prose) || !/\p{Script=Han}/u.test(v.body.join(" "))))
    throw Error("A lesson needs an interactive check and a spoken Chinese answer");
  if (format==="advertisement" && !/HSK AI/u.test([v.hook,...v.body].join(" ")))
    throw Error("Ad missing a spoken HSK AI demonstration");
  if (format==="series-part" && !/[?？]/u.test(v.body.at(-1)))
    throw Error("Finish the serial on an earned story question");
  if (format==="expert" && scenes.at(-1).kind==="brand-closing" && v.body.at(-1)!==scenes.at(-1).narration)
    throw Error("Do not change the Expert brand closing");
  for (const [other,w] of Object.entries(variants)) {
    if (other===platform) continue;
    destination(language,other);
    for (const key of ["hook","body","visual","caption","retention"]) {
      if (same(v[key],w[key])) throw Error("Mechanical cross-post: identical "+key+" on "+platform+" and "+other);
    }
    if (v.bridge && same(v.bridge,w.bridge)) throw Error("Use a specific CTA bridge for "+platform);
  }
  return v;
}

export function reviewTemplate({id,language,platform,scriptHash}) {
  return {schemaVersion:1,id,language,platform,scriptHash,reviewer:"",verdict:"revise",
    checks:Object.fromEntries(Object.keys(skill.audit).map(k=>[k,""]))};
}
export function verifyReview(episode, record, registry) {
  const target = episode.editorial;
  if (!record) throw Error("Independent review required");
  const {signatureBase64,...review} = record;
  const {writer} = target;
  const reviewer = registry.reviewers?.[review.reviewer];
  if (registry.schemaVersion!==1 || !reviewer || review.reviewer===writer || !/^[a-z][a-z0-9_-]{2,63}$/.test(review.reviewer))
    throw Error("Unknown or non-independent reviewer");
  if (reviewer.scope!=="production" && !(reviewer.scope==="pilot" && episode.date>="2026-12-14" && episode.date<="2026-12-20"))
    throw Error("Reviewer out of scope");
  if (review.schemaVersion!==1 || review.verdict!=="pass" ||
      ["id","language","platform","scriptHash"].some(k=>review[k]!==target[k]))
    throw Error("Rejected or stale review: revise and resubmit");
  const evidence = Object.keys(skill.audit).map(k=>review.checks?.[k]);
  if (evidence.some(x=>typeof x!=="string" || normalize(x).length<12) ||
      new Set(evidence.map(normalize)).size!==evidence.length)
    throw Error("Independent review requires distinct concrete observations, not scores");
  const key = createPublicKey(reviewer.key);
  if (key.asymmetricKeyType!=="ed25519" || !verify(null,Buffer.from(JSON.stringify(review)),key,Buffer.from(signatureBase64??"","base64")))
    throw Error("Invalid reviewer signature");
  return true;
}
