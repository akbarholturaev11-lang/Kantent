import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { STAGE_SFX_IDS, renderStageSfx } from "./build-stage-sfx.mjs";
import {
  checkWords,
  clipOverlaps,
  hash,
  read,
  shotKey,
} from "./studio/base.mjs";
import { clauses, draftStory, readings } from "./studio/draft.mjs";
import {
  actorAt,
  ease,
  glide,
  LENS,
  lensAt,
  project,
  PROPS,
  propAt,
  stageOf,
  VERBS,
} from "./studio/performance.mjs";
import {
  findStory,
  storyRequired,
  studioStageActive,
  studioStagePlan,
  withoutCta,
} from "./studio/production.mjs";
import { footfalls, soundArgs, trainSounds } from "./studio/sound.mjs";
import { direct, locate } from "./studio/stage-plan.mjs";
import {
  calmAngles,
  genuineCapture,
  inspectStory,
} from "./studio/storyboard.mjs";

// The look itself. SHOP, films and the private review path have their own tests.
const authored = readdirSync(new URL("../content/studio/", import.meta.url))
  .filter((f) => /\.(ru|tg|uz)\.json$/.test(f))
  .map((f) => read("content/studio/" + f))
  .filter((s) => s.set === "stage");
// Even timing is enough to exercise motion. Real cues come from the voice.
const staged = (story, hold = 45) =>
  stageOf({
    ...story,
    track: story.shots.map((s, i) => ({
      ...s,
      bubble: s.say?.[0],
      from: i * hold,
      at: i * hold,
      to: (i + 1) * hold,
      speech: new Array(hold).fill(0.4),
    })),
  });
test("exact speech anchors, actor continuity, alternative shot keys and closing boundary", () => {
  const words = [
    { text: "Привет", startMs: 40, endMs: 590 },
    { text: "Панда", startMs: 750, endMs: 1310 },
  ];
  const take = {
    words,
    narration: "Привет, Панда!",
    frames: 48,
    audioSha256: "a".repeat(64),
    liveEvents: { fps: 30 },
  };
  const story = {
    direction: "hsk-ai",
    language: "ru",
    id: "example",
    set: "stage",
    location: "cafe",
    cast: ["panda", "monkey"],
    props: { cup: { kind: "cup" } },
    ideas: {
      hello: {
        cause: "Панда видит официанта",
        action: "Машет ему лапой",
        effect: "Официант подходит",
      },
    },
    scriptHash: hash(take.narration),
    shots: [
      { cue: "Привет", angle: "wide", idea: "hello", does: { panda: "call" } },
      {
        cue: "Панда",
        angle: "close:panda",
        idea: "hello",
        does: { panda: "listen", monkey: "enter" },
        props: { cup: "table:left" },
      },
    ],
  };
  checkWords(take.narration, words, 1600);
  const a = direct(story, take).track,
    b = direct(story, take, { camera: { 1: a[1].choices[1] } }).track;
  assert.deepEqual(
    a.map((s) => [s.from, s.at, s.to]),
    [
      [0, 1, 23],
      [23, 23, 48],
    ],
  );
  assert.equal(a[0].continuity, a[1].continuity);
  assert.equal(shotKey("base", a[0]), shotKey("base", b[0]));
  assert.notEqual(shotKey("base", a[1]), shotKey("base", b[1]));
  assert.throws(
    () => direct(story, { ...take, narration: "Другая фраза" }),
    /script changed/,
  );
  assert.throws(
    () => direct({ ...story, cast: ["panda", "panda"] }, take),
    /invalid cast|author-required/,
  );
  assert.throws(() => locate([...words, ...words], "Панда"), /ambiguous/);
  assert.throws(() => checkWords("Привет", words, 1600), /mismatch/);
  assert.throws(
    () => checkWords(take.narration, words, 1200),
    /invalid measured/,
  );
});
test("stage foley is original, reproducible and laid under the measured cues", () => {
  const { files } = read("public/sfx/stage/manifest.json");
  assert.deepEqual(
    Object.keys(files).sort(),
    STAGE_SFX_IDS.map((id) => id + ".wav").sort(),
  );
  for (const id of STAGE_SFX_IDS) {
    const sha = createHash("sha256").update(renderStageSfx(id)).digest("hex");
    assert.equal(sha, files[id + ".wav"], id);
  }
  // Six steps cover the platform, and a resting actor makes none.
  assert.equal(footfalls(0, 45, 104, 33).length, 6);
  assert.deepEqual(footfalls(0, 45, 0, 33), []);
  const first = {
    board: 8,
    seat: 47,
    ask: 127,
    sit: 344,
    depart: 371,
    claim: 450,
    release: 303,
    crane: 413,
  };
  const sound = trainSounds(first, 522);
  assert.equal(sound.bed.from, first.depart);
  assert.ok(
    sound.hits.every(
      (h, i, all) => h.at < 522 && (!i || h.at >= all[i - 1].at),
    ),
  );
  assert.equal(sound.hits.find((h) => h.sfx === "bag").at, first.release);
  const args = soundArgs("voice.mp3", sound, 522, 30);
  assert.ok(
    args
      .at(-3)
      .includes("[0:a]aresample=48000,aformat=channel_layouts=mono[v]"),
  );
  assert.ok(
    !/\[0:a\][^;]*volume/.test(args.at(-3)),
    "the voice level is never touched here",
  );
});
test("the carriage lens rests clear of the brand mark and never jumps", () => {
  const lenses = read("src/studio/train/framing.json");
  const { layout } = read("content/visual-system.json").liveEventMotion;
  const logo = [layout.logoTopPx, layout.logoTopPx + layout.logoSizePx];
  for (const name of ["window.uz", "ticket.uz"]) {
    const { shots } = read("content/studio/" + name + ".json");
    for (const [, , action] of shots) {
      if (action === "board") continue;
      const [x, y, z] = lenses[action];
      const middle = 975 + z * (398 - y),
        half = 50 * z,
        centre = 507 + z * (505 - x),
        wide = 122 * z;
      assert.ok(
        middle + half <= logo[0] ||
          middle - half >= logo[1] ||
          centre + wide <= 400 ||
          centre - wide >= 585,
        action + " rests on the brand mark",
      );
    }
    const path = shots
      .filter((s) => s[2] !== "board")
      .map((s, i) => ({ from: i * 24, aim: lenses[s[2]] }));
    const lens = (f) => {
      const [x, y, z] = [0, 1, 2].map((k) =>
        ease(
          path.map((p) => ({ from: p.from, value: p.aim[k] })),
          f,
          LENS,
        ),
      );
      return [507 + z * (540 - x), 975 + z * (1000 - y)];
    };
    for (let f = 1; f < path.length * 24; f++)
      assert.ok(
        Math.hypot(...lens(f).map((v, k) => v - lens(f - 1)[k])) < 34,
        name + " jumps at " + f,
      );
  }
  // The second part has to open exactly where the first one rests.
  assert.deepEqual(lenses.challenge, lenses.doubt);
});
test("lens, bodies and hands keep their speed across every cut", () => {
  // The law itself: an early cut continues the movement instead of restarting it.
  const law = { hz: 1, damping: 0.9 },
    path = [
      { from: 0, value: 0 },
      { from: 10, value: 100 },
      { from: 16, value: -50 },
    ];
  const speed = (f) => glide(path, f + 0.01, law) - glide(path, f, law);
  assert.equal(glide(path, 5, law), 0);
  assert.ok(Math.abs(speed(16) - speed(15.99)) < 0.01, "speed breaks at a cut");
  assert.ok(Math.abs(glide(path, 90, law) + 50) < 0.1);
  for (const story of authored) {
    const hold = 34,
      stage = staged(story, hold);
    const name = story.id + "." + story.language;
    let lens = null,
      step = null;
    const bodies = {};
    for (let f = 0; f < story.shots.length * hold; f++) {
      const now = project(lensAt(stage, f), [540, 1000]);
      if (lens) {
        const move = [now[0] - lens[0], now[1] - lens[1]];
        assert.ok(Math.hypot(...move) < 34, `${name} lens jumps at ${f}`);
        if (step)
          assert.ok(
            Math.hypot(move[0] - step[0], move[1] - step[1]) < 7,
            `${name} lens jerks at ${f}`,
          );
        step = move;
      }
      lens = now;
      for (const id of story.cast) {
        const a = actorAt(stage, id, f);
        const pose = [a.near[0] - a.x, a.near[1], a.far[0] - a.x, a.far[1]].map(
          (v) => v / stage.scale,
        );
        if (bodies[id])
          pose.forEach((v, k) =>
            assert.ok(
              Math.abs(v - bodies[id][k]) < 9,
              `${name} ${id} snaps at ${f}`,
            ),
          );
        bodies[id] = pose;
      }
    }
  }
});
test("a short shot stays with a picture that already shows the actor", () => {
  const row = (angle, voice) => ({ angle, voice, cue: "x" });
  const names = (rows, frames) => calmAngles(rows, frames).map((r) => r.angle);
  const rows = [
    row("wide"),
    row("close:panda"),
    row("wide"),
    row("prop:bill"),
    row("close:crane", "crane"),
  ];
  // Twenty frames are too short for a new aim, sixty are enough.
  assert.deepEqual(names(rows, [0, 60, 80, 130, 190]), [
    "wide",
    "wide",
    "wide",
    "prop:bill",
    "close:crane",
  ]);
  assert.deepEqual(names(rows, [0, 60, 120, 180, 240]), [
    "wide",
    "close:panda",
    "wide",
    "prop:bill",
    "close:crane",
  ]);
  // A close-up of one actor never stands in for the other one speaking.
  assert.deepEqual(
    names([row("close:panda"), row("close:crane", "crane")], [0, 20]),
    ["close:panda", "close:crane"],
  );
});
test("every authored story passes the stage gate and moves without a jump", () => {
  assert.ok(authored.length >= 7);
  assert.deepEqual([...new Set(authored.map((s) => s.language))].sort(), [
    "ru",
    "tg",
    "uz",
  ]);
  assert.deepEqual([...new Set(authored.map((s) => s.direction))].sort(), [
    "hsk-ai",
    "professional",
    "shop",
  ]);
  for (const story of authored) {
    assert.deepEqual(inspectStory(story), [], story.id + "." + story.language);
    const stage = staged(story),
      end = story.shots.length * 45;
    for (const id of story.cast) {
      let last = null;
      for (let f = 0; f < end; f++) {
        const a = actorAt(stage, id, f);
        for (const v of [a.x, a.y, a.tilt, a.nod, ...a.near, ...a.far])
          assert.ok(Number.isFinite(v), `${story.id} ${id} ${f}`);
        // A hand may be quick, but it cannot teleport inside or between shots.
        if (last)
          for (const hand of ["near", "far"])
            assert.ok(
              Math.hypot(
                a[hand][0] - last[hand][0],
                a[hand][1] - last[hand][1],
              ) <
                26 * stage.scale,
              `${story.id}.${story.language} ${id} ${hand} jumps at ${f}`,
            );
        last = a;
      }
    }
  }
});
test("a foot carries weight while it walks and rests when the actor stands", () => {
  const stage = staged(
    authored.find(
      (s) => s.id === "maidan-bill-cafe-20270106" && s.language === "ru",
    ),
  );
  const walk = Array.from({ length: 45 }, (_, i) =>
    actorAt(stage, "monkey", 45 + i),
  );
  assert.ok(
    walk[0].x > 1100 && Math.abs(walk.at(-1).x - stage.marks.monkey) < 1,
  );
  assert.ok(walk.every((a, i) => !i || a.distance >= walk[i - 1].distance));
  assert.ok(walk.some((a) => a.walk > 0.8) && walk.at(-1).walk < 0.05);
});
test("a held object stays in the paw and the lens keeps faces and bubbles in the free band", () => {
  for (const story of authored) {
    const stage = staged(story);
    for (const [i, shot] of stage.track.entries()) {
      const f = shot.from + 30,
        lens = lensAt(stage, f, shot);
      for (const id of Object.keys(story.props)) {
        const p = propAt(stage, id, f);
        const spot = p?.spot.split(/[:.]/);
        if (!p || !story.cast.includes(spot[0]) || spot[1] === "both") continue;
        const hand = actorAt(stage, spot[0], f)[
          spot[1] === "far" ? "far" : "near"
        ];
        assert.ok(
          Math.hypot(p.x - hand[0], p.y - hand[1]) < 2,
          `${id} leaves the paw in shot ${i}`,
        );
      }
      const [left, right] = stage.edge;
      assert.ok(
        project(lens, [left, 0])[0] <= 1 &&
          project(lens, [right, 0])[0] >= 1079,
        "empty edge in shot " + i,
      );
      const [kind, who] = shot.angle.split(":");
      if (kind !== "close") continue;
      const [x, y] = project(lens, actorAt(stage, who, f).head);
      assert.ok(
        x > 200 && x < 860 && y > 470 && y < 1150,
        `${story.id}.${story.language} face of ${who} in shot ${i}`,
      );
    }
  }
});
test("the gate returns an unfinished stage to its author instead of rendering it", () => {
  const good = authored.find((s) => s.language === "uz");
  const broken = (change) => {
    const copy = structuredClone(good);
    change(copy);
    return inspectStory(copy).join("; ");
  };
  assert.match(
    broken((s) => (s.shots[0].does.panda = "teleport")),
    /no such action/,
  );
  assert.match(
    broken((s) => (s.location = "moon")),
    /unknown location/,
  );
  assert.match(
    broken((s) => (s.cast[1] = "dragon")),
    /no movable artwork/,
  );
  assert.match(
    broken((s) => (Object.values(s.ideas)[0].effect = "")),
    /has no effect/,
  );
  assert.match(
    broken((s) => s.shots.splice(1, 0, structuredClone(s.shots[0]))),
    /nothing changes/,
  );
  assert.match(
    broken((s) => s.shots.find((r) => r.say)?.say.splice(1)),
    /without pinyin/,
  );
  assert.match(
    broken((s) => (s.shots[0].props = { ghost: "panda" })),
    /undeclared prop/,
  );
  for (const v of Object.values(VERBS))
    assert.ok(!v.near || v.near.length === 2);
  assert.ok(PROPS.includes("bill"));
});
test("a new script proposes its own scenes and names what it cannot show", () => {
  const say = (list) =>
    list.map(([text, startMs]) => ({ text, startMs, endMs: startMs + 300 }));
  const words = say([
    ["Panda", 0],
    ["taksiga", 400],
    ["kirdi.", 800],
    ["Haydovchi", 1500],
    ["so‘raydi:", 2000],
    ["几号门？", 2600],
    ["Eshik", 4000],
    ["raqami", 4400],
    ["kerak!", 4800],
  ]);
  const draft = draftStory({
    id: "example-20270109",
    language: "uz",
    direction: "hsk-ai",
    words,
    endMs: 5600,
    narration: words.map((w) => w.text).join(" "),
    pinyin: readings({ cards: [{ hanzi: "几号门？", pinyin: "jǐ hào mén?" }] }),
  });
  assert.equal(draft.status, "author-required");
  assert.equal(draft.approval, null);
  assert.equal(draft.story.location, "taxi");
  assert.deepEqual(draft.story.cast, ["panda", "monkey"]);
  assert.equal(draft.story.shots[0].does.panda, "enter");
  const line = draft.story.shots.find((s) => s.say);
  assert.deepEqual(
    [line.voice, ...line.say],
    ["monkey", "几号门", "jǐ hào mén?"],
  );
  assert.ok(draft.open.some((o) => o.includes("Eshik raqami kerak")));
  assert.ok(draft.blockedBy.length, "an unanswered draft cannot be rendered");
  const long = clauses(
    say([
      ["bir", 0],
      ["ikki", 1500],
      ["uch", 3000],
      ["to‘rt", 4500],
    ]),
    { minFrames: 9, maxHoldMs: 3500, fps: 30, endMs: 6000 },
  );
  assert.ok(long.length >= 2);
});
test("overlapping measured words give captions that never overlap", () => {
  const words = [
    { text: "yubordi!", startMs: 6700, endMs: 7440 },
    { text: "Xitoyda", startMs: 7420, endMs: 7700 },
    { text: "服务员", startMs: 8000, endMs: 8600 },
    { text: "买单", startMs: 8000, endMs: 8900 },
  ];
  const clipped = clipOverlaps(words);
  assert.deepEqual(
    clipped.map((w) => w.startMs),
    words.map((w) => w.startMs),
  );
  assert.deepEqual(
    clipped.map((w) => w.endMs),
    [7420, 7700, 8600, 8900],
  );
});
test("the cartoon look starts on the approved date and stops a lesson without a story", () => {
  const shipped = read("content/visual-system.json").studioStage;
  assert.equal(shipped.ownerApproval, "2026-12-29");
  const calendar = read("content/calendar.json");
  const lesson = (item, language) => ({
    id: item.id,
    date: item.date,
    contentType: item.contentType,
    languageCode: { ru: "ru-RU", tg: "tg-TJ", uz: "uz-UZ" }[language],
    scenes: [],
    captions: [{ text: "x", startMs: 0, endMs: 300 }],
  });
  const booked = calendar.items.filter(
    (i) => i.date >= "2026-12-28" && i.date <= "2027-01-03",
  );
  assert.ok(
    booked.length === 7 &&
      booked.every((i) => !studioStageActive(lesson(i, "uz"), shipped)),
    "booked videos keep their look",
  );
  const next = calendar.items.find((i) => i.date === "2027-01-04");
  assert.equal(studioStageActive(lesson(next, "ru"), shipped), true);
  assert.equal(storyRequired(lesson(next, "ru"), shipped), true);
  const ad = calendar.items.find((i) => i.date === "2027-01-05");
  assert.equal(storyRequired(lesson(ad, "ru"), shipped), false);
  // A type that may wait keeps the approved look, a lesson never falls back.
  assert.equal(
    studioStagePlan(lesson(ad, "ru"), 10, { policy: shipped }),
    null,
  );
  assert.throws(
    () =>
      studioStagePlan(
        lesson({ ...next, id: "missing-lesson-20270104" }, "ru"),
        10,
        { policy: shipped },
      ),
    (e) =>
      e.stage === "studio-story-required" && /no staged story/.test(e.message),
  );
  assert.equal(
    studioStageActive(
      { id: "expert-100day-006", languageCode: "ru-RU" },
      shipped,
    ),
    true,
  );
  assert.equal(
    storyRequired({ id: "expert-100day-006", languageCode: "ru-RU" }, shipped),
    false,
  );
  assert.equal(
    studioStageActive(lesson(next, "ru"), { ...shipped, enabled: false }),
    false,
  );
  // A review sample of a booked item is never picked up by production.
  assert.equal(findStory("expert-active-vocabulary", "ru"), null);
  const story = findStory("maidan-bill-cafe-20270106", "uz");
  const cut = withoutCta(story);
  assert.ok(cut.shots.length === story.shots.length - 2 && !cut.ideas.close);
  assert.throws(() => withoutCta(cut), /closing idea/);
});
test("app screens are genuine captures in the language of the video", () => {
  assert.equal(
    genuineCapture(
      "promo-captures/ru/hsk-dictionary-search-20261221.png",
      "ru",
    ),
    true,
  );
  assert.equal(
    genuineCapture(
      "promo-captures/ru/hsk-dictionary-search-20261221.png",
      "uz",
    ),
    false,
  );
  assert.equal(genuineCapture("promo-captures/ru/invented.png", "ru"), false);
  assert.equal(genuineCapture("../secrets.png", "ru"), false);
});
