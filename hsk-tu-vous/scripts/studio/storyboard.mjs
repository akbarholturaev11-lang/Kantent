// The gate between an authored story and the renderer. It answers one
// question for every spoken idea: who does what, why, and what changes.
import fs from "node:fs";
import path from "node:path";
import { check, read, root } from "./base.mjs";
import { LOCATIONS, PROPS, RIGGED, VERBS } from "./performance.mjs";

const PAPER = ["overflow", "center", "one", "two", "three", "margin", "next"];
const spotOk = (spot, cast) => {
  if (/^(none|front(:left|:right)?)$/.test(String(spot))) return true;
  const [place, detail] = String(spot).split(/[:.]/);
  return place === "table"
    ? [undefined, "left", "mid", "right"].includes(detail)
    : cast.includes(place) &&
        [undefined, "near", "far", "both"].includes(detail);
};
const angleOk = (angle, story) => {
  const [kind, id] = angle.split(":");
  return (
    angle === "wide" ||
    angle === "pair" ||
    (kind === "close" && story.cast.includes(id)) ||
    (kind === "prop" && Boolean(story.props?.[id])) ||
    (kind === "paper" && story.location === "desk" && PAPER.includes(id))
  );
};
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
    const special = kind === "prop" || kind === "paper";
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
/** Every reason this story cannot be staged yet, for its author. */
export function inspectStory(story) {
  const why = [];
  const need = (ok, reason) => ok || why.push(reason);
  const { cast = [], props = {}, shots = [], ideas = {} } = story;
  need(LOCATIONS[story.location], "unknown location: " + story.location);
  need(cast.length > 0 && cast.length < 4, "use one to three actors");
  for (const id of cast) need(RIGGED.includes(id), "no movable artwork: " + id);
  for (const [id, spec] of Object.entries(props)) {
    need(PROPS.includes(spec?.kind), "no drawing for prop: " + id);
    if (spec?.capture)
      need(
        genuineCapture(spec.capture, story.language),
        "not a genuine app screen for this language: " + id,
      );
  }
  const cards = read("content/characters/hsk-ai-characters.json").characters;
  for (const id of cast)
    need(
      cards.some((c) => c.id === id),
      "outside the approved cast: " + id,
    );
  const used = new Set();
  const spots = Object.fromEntries(
    Object.keys(props).map((id) => [id, "none"]),
  );
  const doing = Object.fromEntries(cast.map((id) => [id, "rest"]));
  let last = "";
  shots.forEach((row, i) => {
    const at = `shot ${i} «${row.cue}»: `;
    need(row.cue, at + "no spoken cue");
    need(ideas[row.idea], at + "no idea explains it");
    used.add(row.idea);
    need(angleOk(row.angle ?? "", story), at + "unknown angle " + row.angle);
    for (const [id, verb] of Object.entries(row.does ?? {})) {
      need(cast.includes(id), at + "not in the cast: " + id);
      need(VERBS[verb], at + "no such action: " + verb);
      doing[id] = verb;
    }
    for (const id of cast) if (!row.does?.[id]) doing[id] = "rest";
    for (const [id, spot] of Object.entries(row.props ?? {})) {
      need(props[id], at + "undeclared prop " + id);
      need(spotOk(spot, cast), at + "nowhere to put " + id + ": " + spot);
      spots[id] = spot;
    }
    if (row.say) {
      need(cast.includes(row.voice), at + "a line needs its speaker");
      need(
        !/[㐀-鿿]/u.test(row.say[0]) || row.say[1],
        at + "Chinese without pinyin",
      );
    }
    const [kind, id] = String(row.angle).split(":");
    if (kind === "prop")
      need(spots[id] !== "none", at + "the lens finds no " + id);
    if (kind === "close")
      need(
        !VERBS[doing[id]]?.absent && !VERBS[doing[id]]?.to,
        at + id + " has left the frame",
      );
    need(
      !(
        (row.say || row.think) &&
        Object.values(spots).some((x) => String(x).startsWith("front"))
      ),
      at + "a line and an object in front want the same place",
    );
    const picture = JSON.stringify([
      row.angle,
      doing,
      spots,
      row.say,
      row.think,
    ]);
    need(picture !== last, at + "nothing changes on screen");
    last = picture;
  });
  for (const [name, idea] of Object.entries(ideas)) {
    need(used.has(name), "idea is never shown: " + name);
    for (const key of ["cause", "action", "effect"])
      need(
        String(idea?.[key] ?? "").trim().length > 5,
        `idea ${name} has no ${key}`,
      );
  }
  const text = shots.filter((s) => String(s.angle).startsWith("prop")).length;
  need(
    !shots.length || text / shots.length <= 0.4,
    "too many object close-ups, show the actors acting",
  );
  return why;
}
export function checkStory(story) {
  const why = inspectStory(story);
  check(!why.length, "author-required: " + why.slice(0, 6).join("; "));
}
