// The gate between an authored story and the renderer. It answers one
// question for every spoken idea: who does what, why, and what changes.
import fs from "node:fs";
import path from "node:path";
import { check, read, root } from "./base.mjs";
import { inspectStoryboard } from "./story-check.mjs";
import { castForStory } from "./serial-cast.mjs";

/** The other picture an editor can choose for the same words. */
export function alternative(row, story) {
  const lead =
    row.voice ??
    story.cast.find((id) => row.does?.[id] && row.does[id] !== "rest") ??
    story.cast[0];
  return row.angle === "wide" ? "close:" + lead : "wide";
}
const HOLD = 48;
/**
 * Keeps the lens on one aim long enough to read it. A short shot stays with the
 * current picture when that picture already shows who acts, and an object or a
 * page still gets its own view.
 */
export function calmAngles(rows, frames) {
  let current = null,
    since = 0;
  const spots = {};
  return rows.map((row, i) => {
    Object.assign(spots, row.props);
    // Something shown in front needs the whole width and room above the heads.
    if (Object.values(spots).some((s) => String(s).startsWith("front"))) {
      if (current !== "wide") since = frames[i];
      current = "wide";
      return { ...row, angle: "wide" };
    }
    const length = (frames[i + 1] ?? frames[i] + HOLD) - frames[i];
    const [kind] = row.angle.split(":");
    const lead = row.voice ?? row.angle.split(":")[1];
    const special = ["prop", "paper", "hand"].includes(kind);
    const shown =
      current === "wide" ||
      current === "pair" ||
      (current?.startsWith("close:") && current === "close:" + lead);
    const early = frames[i] - since < HOLD || length < HOLD * 0.6;
    if (current && !special && shown && early)
      return { ...row, angle: current };
    if (row.angle !== current) since = frames[i];
    current = special ? (kind === "paper" ? null : "wide") : row.angle;
    return row;
  });
}
export function readShot(row, story, camera) {
  const choices = [row.angle, alternative(row, story)];
  const angle = camera ?? row.angle;
  check(choices.includes(angle), "invalid camera");
  return {
    cue: row.cue,
    occurrence: row.occurrence,
    action: Object.values(row.does ?? {}).join("+") || row.angle,
    angle,
    choices,
    title: row.idea,
    does: row.does ?? {},
    props: row.props ?? {},
    bubble: row.say?.[0] ?? "",
    pinyin: row.say?.[1] ?? "",
    think: row.think ?? "",
    voice: row.voice,
    shut: row.shut,
    ...(row.scene ? { scene: row.scene } : {}),
    ...(row.contact ? { contact: row.contact } : {}),
  };
}
/** App screens are real captures in the video's own language, or neutral ones. */
export function genuineCapture(file, language) {
  const at =
    /^promo-captures\/(ru|tg|uz|shared)\/[a-z0-9._-]+\.(png|jpe?g|webp)$/i.exec(
      file,
    );
  return Boolean(
    at &&
    [language, "shared"].includes(at[1]) &&
    fs.existsSync(path.join(root, "public", file)),
  );
}
export function inspectStory(story) {
  return inspectStoryboard(
    story,
    castForStory(
      story,
      read("content/characters/hsk-ai-characters.json").characters,
    ),
    genuineCapture,
  );
}
export function checkStory(story) {
  const why = inspectStory(story);
  check(!why.length, "author-required: " + why.slice(0, 6).join("; "));
}
