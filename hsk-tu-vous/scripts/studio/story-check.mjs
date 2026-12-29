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
/** Every reason this story cannot be staged yet, for its author. */
export function inspectStoryboard(story, cards, genuineCapture) {
  const why = [];
  const need = (ok, reason) => ok || why.push(reason);
  const { cast = [], props = {}, shots = [], ideas = {} } = story;
  need(Object.hasOwn(LOCATIONS, story.location), "unknown location: " + story.location);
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
  for (const id of cast)
    need(
      cards.some((c) => c.id === id),
      "outside the approved cast: " + id,
    );
  need(shots.length, "no action to stage");
  const used = new Set();
  const spots = Object.fromEntries(
    Object.keys(props).map((id) => [id, "none"]),
  );
  const doing = Object.fromEntries(cast.map((id) => [id, "rest"]));
  let last = "";
  shots.forEach((row, i) => {
    const at = `shot ${i} «${row.cue}»: `;
    need(row.cue, at + "no spoken cue");
    need(Object.hasOwn(ideas, row.idea), at + "no idea explains it");
    used.add(row.idea);
    need(angleOk(row.angle ?? "", story), at + "unknown angle " + row.angle);
    for (const [id, verb] of Object.entries(row.does ?? {})) {
      need(cast.includes(id), at + "not in the cast: " + id);
      need(Object.hasOwn(VERBS, verb), at + "no such action: " + verb);
      doing[id] = verb;
    }
    for (const id of cast) if (!row.does?.[id]) doing[id] = "rest";
    for (const [id, spot] of Object.entries(row.props ?? {})) {
      need(Object.hasOwn(props, id), at + "undeclared prop " + id);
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
