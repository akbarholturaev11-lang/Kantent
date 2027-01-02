import test from "node:test";
import assert from "node:assert/strict";
import {
  actorAt,
  propAt,
  stageAt,
  stageOf,
  lensAt,
  project,
} from "./performance.mjs";
import { professionalBrief } from "./professional-program.mjs";
import { inspectStory } from "./storyboard.mjs";
import { planProduction, startProduction } from "./production-control.mjs";
import { hash } from "./base.mjs";
import { draftStory } from "./draft.mjs";
import { SERIAL_CAST } from "./serial-cast.mjs";

const source = () => professionalBrief("expert-serial-001");
function playable() {
  const { story } = source();
  const track = story.shots.map((s, i) => ({
    ...s,
    id: String(i),
    from: i * 90,
    at: i * 90,
    to: (i + 1) * 90,
    speech: new Array(90).fill(0.5),
  }));
  return { story, track, stage: stageOf({ ...story, track }) };
}
test("the complete production serial V5 uses scene-local warehouse cast and valid storyboard", () => {
  const { story, episode } = source();
  assert.ok(episode.scenes.length >= 25);
  assert.ok(story.shots.length >= 50);
  assert.deepEqual(inspectStory(story), []);
  const { stage, track } = playable();
  const solo = track.find((s) => s.scene?.cast?.length === 1);
  const at = stageAt(stage, solo.from + 30);
  assert.deepEqual(at.visibleCast, ["akbar"]);
  assert.equal(at.location, "warehouse");
  assert.equal(propAt(at, "deal", solo.from + 30), null);
  assert.equal(at.track[0].id, solo.id);
  const confrontation = track.find((s) => s.scene?.cast?.length === 3);
  assert.deepEqual(stageAt(stage, confrontation.from).visibleCast, [
    "akbar",
    "farid",
    "seller",
  ]);
});
test("a prop transfer stays attached to its supporting hand on every before/on/after frame", () => {
  const { stage, track } = playable(),
    transfer = track.find((s) => s.cue === "Я вскрываю первую");
  const room = stageAt(stage, transfer.from);
  for (let f = transfer.from; f < transfer.to; f++) {
    const item = propAt(room, "one", f),
      actor = actorAt(room, "akbar", f);
    assert.ok(item && item.opacity > 0);
    assert.deepEqual(actor.near, [item.x, item.y]);
    assert.ok(Number.isFinite(actor.near[0]) && Number.isFinite(actor.near[1]));
  }
});
test("the actual final shot gives Akbar active speaking voice while Xiaoyu reacts silently", () => {
  const { stage, track } = playable(),
    last = track.at(-1),
    room = stageAt(stage, last.from);
  assert.equal(actorAt(room, "akbar", last.to - 1).absent, false);
  assert.equal(actorAt(room, "xiaoyu", last.to - 1).absent, false);
  assert.ok(actorAt(room, "akbar", last.from + 30).voice > 0);
  assert.equal(actorAt(room, "xiaoyu", last.from + 30).voice, 0);
});

test("wide and pair production shots keep moving feet clear of the subtitle slot", () => {
  const { stage, track } = playable();
  for (const shot of track.filter((s) => ["wide", "pair"].includes(s.angle))) {
    for (const f of [shot.from, shot.from + 24, shot.to - 1]) {
      const room = stageAt(stage, f),
        lens = lensAt(room, f, shot);
      assert.ok(project(lens, [540, room.ground])[1] <= 1360.01);
    }
  }
});

test("the pencil traces the actual paper and the three drawn boxes survive pickup and next scene", () => {
  const synth = {
    location: "exhibition",
    cast: ["akbar"],
    marks: { akbar: 430 },
    props: {
      pen: { kind: "pencil", scale: 0.55, grip: [39, -87] },
      check: { kind: "card", flat: true, boxes: 3, scale: 1.1 },
    },
    track: [
      {
        id: "0",
        from: 0,
        at: 0,
        to: 90,
        angle: "pair",
        does: { akbar: "write" },
        props: { pen: "akbar", check: "table:mid" },
        contact: { pen: { actor: "akbar", hand: "near" } },
        scene: {
          location: "exhibition",
          cast: ["akbar"],
          marks: { akbar: 430 },
          spots: { left: 448, mid: 642, right: 800 },
        },
        speech: new Array(90).fill(0.5),
      },
      {
        id: "1",
        from: 90,
        at: 90,
        to: 180,
        angle: "pair",
        does: { akbar: "give" },
        props: { pen: "table:left", check: "akbar" },
        speech: new Array(90).fill(0.5),
      },
    ],
  };
  const stage = stageOf(synth);
  const room = stageAt(stage, 0);
  const points = [];
  for (let f = 0; f < 36; f++) {
    const nib = propAt(room, "pen", f),
      paw = actorAt(room, "akbar", f).near,
      paper = propAt(room, "check", f);
    assert.ok(
      paw[1] < nib.y - 20,
      "the hand holds the pencil barrel above its tip",
    );
    assert.ok(Math.hypot(paw[0] - nib.x, paw[1] - nib.y) < 45);
    assert.ok(
      Math.abs(nib.x - paper.x) < 130 && Math.abs(nib.y - paper.y) < 110,
    );
    points.push([nib.x, nib.y]);
  }
  assert.ok(
    new Set(points.map((p) => p.map((n) => n.toFixed(1)).join(","))).size > 20,
  );
  assert.ok(propAt(stageAt(stage, 90), "check", 120).drawAge >= 36);
});
test("scene gates reject a camera or contact with an actor from another room", () => {
  const { story } = source(),
    solo = story.shots.findIndex((s) => s.scene?.cast?.length === 1);
  for (const edit of [
    { angle: "close:farid" },
    { contact: { box: { actor: "farid" } } },
    { does: { farid: "say" } },
  ]) {
    const changed = structuredClone(story);
    Object.assign(changed.shots[solo], edit);
    assert.ok(inspectStory(changed).some((r) => /outside|contact/.test(r)));
  }
});

test("the independent serial cannot inherit the lesson cast, and a lesson cannot opt into serial people", () => {
  const { story } = source();
  assert.equal(story.presentation, "professional-serial");
  assert.deepEqual(story.cast, ["akbar", "farid", "xiaoyu", "seller"]);
  assert.equal(story.characterRevision, hash(SERIAL_CAST));
  for (const change of [
    { presentation: undefined },
    { direction: "hsk-ai" },
    { cast: ["panda", "rabbit"] },
    { id: "ordinary-lesson" },
  ])
    assert.ok(inspectStory({ ...story, ...change }).length > 0);
});

test("the same draft engine offers original serial people while preserving the lesson route", () => {
  const words = ["Акбар", "входит", "в", "магазин.", "Фарид", "ждёт."].map(
    (text, i) => ({ text, startMs: i * 500, endMs: (i + 1) * 500 }),
  );
  const args = {
    id: "expert-serial-001",
    language: "ru",
    direction: "professional",
    words,
    narration: words.map((w) => w.text).join(" "),
  };
  const serial = draftStory(args);
  assert.equal(serial.status, "author-required");
  assert.deepEqual(serial.story.cast, ["akbar", "farid"]);
  assert.equal(serial.story.presentation, "professional-serial");
  assert.equal(
    draftStory({ ...args, id: "lesson", direction: "hsk-ai" }).story.cast[0],
    "panda",
  );
});

test("chair moves stay on the floor and the close camera resolves the narrated detail", () => {
  const chairStage = stageOf({
    location: "exhibition",
    cast: ["farid"],
    props: { chair: { kind: "chair", scale: 2.55 } },
    track: [
      {
        id: "0",
        from: 0,
        at: 0,
        to: 90,
        angle: "wide",
        does: { farid: "move-chair" },
        props: { chair: "floor:farid" },
        contact: { chair: { actor: "farid", hand: "far" } },
        speech: new Array(90).fill(0.5),
      },
    ],
  });
  for (const f of [0, 12, 89]) {
    const room = stageAt(chairStage, f),
      chair = propAt(room, "chair", f);
    const legs = (136 * room.props.chair.scale * room.scale) / 6.35;
    assert.ok(chair.y + legs <= room.ground + 0.01);
    assert.deepEqual(actorAt(room, "farid", f).far, [chair.x, chair.y]);
  }
  const settledRoom = stageAt(chairStage, 89);
  assert.ok(
    Math.abs(
      propAt(settledRoom, "chair", 89).y +
        (136 * settledRoom.props.chair.scale * settledRoom.scale) / 6.35 -
        settledRoom.ground,
    ) < 0.01,
  );
  const { stage, track } = playable();
  const reaction = track.find((s) => s.angle === "close:seller");
  const scene = stageAt(stage, reaction.from),
    f = reaction.from + 24;
  const lens = lensAt(scene, f, reaction),
    actor = actorAt(scene, "seller", f);
  assert.ok(project(lens, actor.head)[1] > 400);
  assert.ok(
    project(lens, [actor.x, scene.ground])[1] > 1920,
    "a reaction must crop to the torso rather than repeat the full-body wide",
  );
});
test("the owner-requested first-episode repair uses the normal dispatch while the remaining rejected program stays held", () => {
  const input = {
    lane: "professional",
    language: "ru",
    week: "2027-01-04",
    storyId: "expert-serial-001",
  };
  const plan = planProduction(input);
  assert.equal(plan.productionPurpose, "owner-requested-visual-repair");
  assert.equal(plan.productionHold, undefined);
  let calls = 0;
  const started = startProduction(
    { ...input, decision: plan.decision, action: "start-private-render" },
    (args) => {
      calls++;
      assert.ok(args.includes("studio-factory.yml"));
      assert.ok(args.includes("main"));
    },
  );
  assert.equal(calls, 1);
  assert.equal(started.publication, false);
  const other = planProduction({ ...input, storyId: "expert-serial-002" });
  assert.equal(other.productionHold, "visual-format-rejected");
  assert.throws(
    () =>
      startProduction(
        {
          ...input,
          storyId: "expert-serial-002",
          decision: other.decision,
          action: "start-private-render",
        },
        () => {
          throw Error("unexpected dispatch");
        },
      ),
    /visual-format-rejected/,
  );
});
