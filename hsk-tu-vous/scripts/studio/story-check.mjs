import { LOCATIONS, PROPS, RIGGED, VERBS } from "./performance.mjs";
import { independentSerial } from "./serial-cast.mjs";

const PAPER = ["overflow", "center", "one", "two", "three", "margin", "next"];
const spotOk = (spot, cast) => {
  if (/^offscreen:(left|right)$/.test(String(spot))) return true;
  if (/^(none|front(:left|:right)?)$/.test(String(spot))) return true;
  const [place, detail] = String(spot).split(/[:.]/);
  if (place === "floor")
    return ["left", "mid", "right", ...cast].includes(detail);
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
    (["close", "hand"].includes(kind) && story.cast.includes(id)) ||
    (kind === "prop" && Boolean(story.props?.[id])) ||
    (kind === "paper" && story.location === "desk" && PAPER.includes(id))
  );
};
/** Every reason this story cannot be staged yet, for its author. */
export function inspectStoryboard(story, cards, genuineCapture) {
  const why = [];
  const need = (ok, reason) => ok || why.push(reason);
  const { cast = [], props = {}, shots = [], ideas = {} } = story;
  const serial =
    story.direction === "professional" &&
    /^expert-serial-\d{3}$/.test(story.id ?? "");
  if (serial || story.presentation === "professional-serial")
    need(
      independentSerial(story),
      "independent serial needs its own professional-serial presentation",
    );
  need(new Set(cast).size === cast.length, "duplicate story character");
  need(
    Object.hasOwn(LOCATIONS, story.location),
    "unknown location: " + story.location,
  );
  const multiScene = shots.some((s) => s.scene);
  if (multiScene)
    need(
      Boolean(shots[0]?.scene),
      "a multi-scene story must establish its first scene",
    );
  need(
    cast.length > 0 && cast.length <= (multiScene ? RIGGED.length : 3),
    "use one to three actors per scene",
  );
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
  let visible = cast;
  shots.forEach((row, i) => {
    const at = `shot ${i} «${row.cue}»: `;
    if (row.scene) {
      need(
        Object.hasOwn(LOCATIONS, row.scene.location),
        at + "unknown scene location",
      );
      need(
        row.scene.cast?.length > 0 &&
          row.scene.cast.length <= 3 &&
          new Set(row.scene.cast).size === row.scene.cast.length &&
          row.scene.cast.every((id) => cast.includes(id)),
        at + "invalid scene cast",
      );
      visible = row.scene.cast ?? [];
      need(
        Object.entries(row.scene.marks ?? {}).every(
          ([id, n]) => visible.includes(id) && Number.isFinite(n),
        ),
        at + "invalid scene marks",
      );
      need(
        Object.entries(row.scene.spots ?? {}).every(
          ([id, n]) =>
            ["left", "mid", "right"].includes(id) &&
            Number.isFinite(n) &&
            n >= 0 &&
            n <= 1080,
        ),
        at + "invalid table positions",
      );
      for (const id of Object.keys(props)) spots[id] = "none";
    }
    need(row.cue, at + "no spoken cue");
    need(Object.hasOwn(ideas, row.idea), at + "no idea explains it");
    used.add(row.idea);
    need(angleOk(row.angle ?? "", story), at + "unknown angle " + row.angle);
    for (const [id, verb] of Object.entries(row.does ?? {})) {
      need(cast.includes(id), at + "not in the cast: " + id);
      if (multiScene)
        need(visible.includes(id), at + "actor outside this scene: " + id);
      need(Object.hasOwn(VERBS, verb), at + "no such action: " + verb);
      doing[id] = verb;
    }
    for (const id of cast) if (!row.does?.[id]) doing[id] = "rest";
    for (const [id, spot] of Object.entries(row.props ?? {})) {
      need(Object.hasOwn(props, id), at + "undeclared prop " + id);
      need(spotOk(spot, cast), at + "nowhere to put " + id + ": " + spot);
      if (multiScene) {
        const [place, detail] = String(spot).split(/[:.]/);
        const holder = place === "floor" ? detail : place;
        need(
          !cast.includes(holder) || visible.includes(holder),
          at + "prop actor outside this scene: " + holder,
        );
      }
      spots[id] = spot;
    }
    for (const [id, contact] of Object.entries(row.contact ?? {})) {
      need(
        Object.hasOwn(props, id) &&
          visible.includes(contact.actor) &&
          [undefined, "near", "far"].includes(contact.hand),
        at + "invalid prop contact",
      );
    }
    if (row.say) {
      need(cast.includes(row.voice), at + "a line needs its speaker");
      need(
        !/[㐀-鿿]/u.test(row.say[0]) || row.say[1],
        at + "Chinese without pinyin",
      );
    }
    const [kind, id] = String(row.angle).split(":");
    if (["close", "hand"].includes(kind) && multiScene)
      need(visible.includes(id), at + "close-up outside the scene");
    if (kind === "prop")
      need(spots[id] !== "none", at + "the lens finds no " + id);
    if (["close", "hand"].includes(kind))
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
