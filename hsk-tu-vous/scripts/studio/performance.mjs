// What an actor does on a cue, as data. A story names verbs and props; this
// file turns them into a continuous pose for any frame. It has no clock and no
// randomness, so a single shot can be rendered again on its own.
import { SERIAL_CAST, isSerialHuman, humanHandY } from "./serial-cast.mjs";
export const HIP = {
  panda: 104,
  monkey: 105,
  rabbit: 106,
  crane: 108,
  ...Object.fromEntries(SERIAL_CAST.map((c) => [c.id, 174])),
};
export const RIGGED = Object.keys(HIP);
export const LOCATIONS = {
  cafe: { table: true, ground: 1330, edge: [-6, 1100] },
  desk: { table: true, ground: 1330, edge: [-6, 1100] },
  taxi: { table: true, ground: 1330, edge: [-50, 1150] },
  street: { table: false, ground: 1345, edge: [-380, 1480] },
  carriage: { table: false, ground: 1345, edge: [-480, 1540] },
  exhibition: { table: true, ground: 1360, edge: [-480, 1540] },
  library: { table: true, ground: 1360, edge: [-480, 1540] },
  bookshop: { table: true, ground: 1360, edge: [-480, 1540] },
  practice: { table: true, ground: 1360, edge: [-480, 1540] },
  warehouse: { table: true, ground: 1360, edge: [-480, 1540] },
};
export const PROPS =
  "menu cup teapot glass bill coins card book phone timer pencil notebook product bag ticket pass bowl laptop film horse brain bolt tile tone chair crate contract".split(
    " ",
  );
const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, p) => a + (b - a) * p;
export const smooth = (u) => {
  const v = clamp(u);
  return v * v * (3 - 2 * v);
};
/** Damped spring response at t frames: quick, one small overshoot, settled. */
export function settle(t, fps = 30) {
  if (t <= 0) return 0;
  const w = TAU * 2.1,
    z = 0.72,
    d = w * Math.sqrt(1 - z * z),
    s = t / fps;
  return (
    1 -
    Math.exp(-z * w * s) * (Math.cos(d * s) + ((z * w) / d) * Math.sin(d * s))
  );
}

/**
 * Follows a list of targets without ever breaking speed. Each segment is solved
 * exactly from the position and velocity in which the previous one ended, so a
 * cut that comes early continues the movement instead of restarting it.
 */
export function glide(segments, f, { hz, damping }, fps = 30) {
  const w = TAU * hz,
    z = Math.min(damping, 0.999),
    d = w * Math.sqrt(1 - z * z);
  let x = segments[0].value,
    v = 0;
  for (let i = 0; i < segments.length; i++) {
    const { from, value } = segments[i];
    if (i && from > f) break;
    const end = Math.min(f, segments[i + 1]?.from ?? Infinity),
      t = Math.max(0, end - from) / fps,
      e = x - value,
      k = (v + z * w * e) / d,
      fall = Math.exp(-z * w * t),
      c = Math.cos(d * t),
      n = Math.sin(d * t);
    x = value + fall * (e * c + k * n);
    v = fall * ((k * d - z * w * e) * c - (e * d + z * w * k) * n);
  }
  return x;
}
/**
 * The same path with weight in it: averaging the last frames turns the first
 * push of a move into a gradual start.
 */
export function ease(segments, f, law) {
  let sum = 0;
  for (let k = 0; k < law.weight; k++)
    sum += glide(segments, Math.max(0, f - k), law);
  return sum / law.weight;
}
export const POSE = { hz: 1.3, damping: 0.92, weight: 4 };
export const LENS = { hz: 0.82, damping: 0.999, weight: 9 };

// Hands are in body units from the feet-to-head axis: x grows toward the
// partner, y grows down (head 38, shoulder 72, table edge about 80).
const base = {
  near: [27, 88],
  far: [-27, 88],
  tilt: 0,
  nod: 0,
  crouch: 0,
  look: 1.1,
  up: 0,
  eyes: 0,
  lift: 0,
  expr: "calm",
  seated: 0,
  back: 0,
};
const wave = (t, hz, size) => Math.sin((TAU * hz * t) / 30) * size;
const fade = (t, frames) => clamp(1 - t / frames);
export const VERBS = {
  rest: {},
  wait: {
    near: [19, 82],
    far: [-19, 82],
    look: 1.6,
    live: (t) => ({ nod: wave(t, 0.7, 1.6), tilt: wave(t, 0.35, 1.4) }),
  },
  listen: {
    near: [17, 83],
    far: [-17, 83],
    tilt: 5,
    look: 1.9,
    live: (t) => ({ nod: Math.max(0, wave(t, 0.8, 5)) }),
  },
  enter: { from: "outside", look: 1.7, expr: "happy", far: [-24, 80] },
  leave: { to: "outside", look: 1.7, expr: "happy", near: [48, 34] },
  away: { to: "outside", absent: true },
  call: {
    near: [49, 15],
    far: [-21, 84],
    tilt: 4,
    nod: -5,
    look: 1.9,
    expr: "happy",
    live: (t) => ({ nearX: wave(t, 2.4, 6), tilt: wave(t, 1.2, 1.5) }),
  },
  say: {
    near: [37, 70],
    far: [-22, 84],
    tilt: 5,
    look: 1.8,
    live: (t, amp) => ({ nearY: -9 * amp + wave(t, 1.1, 1.6), nod: -5 * amp }),
  },
  ask: {
    near: [40, 62],
    far: [-20, 82],
    tilt: 7,
    nod: -4,
    look: 1.9,
    live: (t, amp) => ({ nearY: wave(t, 0.9, 2.2) - 6 * amp }),
  },
  demand: {
    near: [52, 63],
    far: [-25, 78],
    tilt: 11,
    nod: 3,
    look: 2,
    live: (t) => ({
      nearX: Math.abs(wave(t, 1.9, 7)),
      crouch: wave(t, 1.9, 1.2),
    }),
  },
  freeze: {
    near: [45, 40],
    far: [-45, 40],
    tilt: -10,
    nod: -6,
    look: 1.9,
    expr: "surprise",
    live: (t) => ({
      lift: 9 * Math.sin(Math.PI * clamp(t / 9)),
      tilt: wave(t, 7, 0.9) * fade(t, 22),
    }),
  },
  stuck: {
    near: [12, 71],
    far: [-20, 84],
    tilt: -4,
    nod: 9,
    look: -0.7,
    up: 1.7,
    expr: "worry",
    live: (t) => ({ look: wave(t, 0.8, 1.3), nearY: wave(t, 1.7, 1.4) }),
  },
  think: {
    near: [11, 67],
    far: [6, 83],
    tilt: -5,
    nod: -7,
    look: -1.5,
    up: -2.1,
    live: (t) => ({ nearY: wave(t, 1.3, 1.2), look: wave(t, 0.33, 0.8) }),
  },
  understand: {
    near: [36, 60],
    far: [-20, 82],
    nod: -5,
    look: 1,
    expr: "happy",
    live: (t) => ({
      nod: Math.abs(wave(t, 1.3, 9)) * fade(t, 46),
      lift: 5 * Math.sin(Math.PI * clamp(t / 10)),
    }),
  },
  yes: {
    near: [20, 80],
    look: 1.6,
    expr: "happy",
    live: (t) => ({ nod: Math.abs(wave(t, 1.4, 12)) * fade(t, 50) }),
  },
  no: {
    near: [42, 60],
    far: [-42, 62],
    expr: "worry",
    live: (t) => ({
      look: wave(t, 1.6, 2.4) * fade(t, 50),
      tilt: wave(t, 1.6, 3) * fade(t, 50),
      nearX: wave(t, 1.6, 4),
      farX: wave(t, 1.6, 4),
    }),
  },
  shrug: {
    near: [43, 62],
    far: [-43, 62],
    tilt: 5,
    nod: 5,
    expr: "worry",
    live: (t) => ({ crouch: -4 * Math.sin(Math.PI * clamp(t / 20)) }),
  },
  bow: {
    near: [9, 82],
    far: [-9, 82],
    tilt: 13,
    nod: 15,
    eyes: 0.9,
    expr: "happy",
  },
  laugh: {
    near: [13, 80],
    far: [-22, 82],
    tilt: -4,
    eyes: 0.9,
    expr: "happy",
    live: (t) => ({ crouch: wave(t, 3.2, 1.6), nod: wave(t, 3.2, 4) }),
  },
  cheer: {
    near: [47, 12],
    far: [-47, 12],
    expr: "happy",
    nod: -5,
    live: (t) => ({
      lift: Math.abs(wave(t, 1.5, 11)) * fade(t, 60),
      nearX: wave(t, 3, 3),
      farX: wave(t, 3, 3),
    }),
  },
  point: {
    near: [54, 50],
    far: [-24, 82],
    tilt: 6,
    look: 2.2,
    live: (t) => ({ nearX: Math.abs(wave(t, 1.4, 3)) * fade(t, 40) }),
  },
  "point-up": {
    near: [46, 2],
    far: [-23, 83],
    nod: -9,
    up: -2.2,
    look: 1,
    live: (t) => ({ nearY: wave(t, 1.4, 2) }),
  },
  hold: {
    near: [17, 72],
    far: [-17, 73],
    up: 1.2,
    nod: 4,
    look: 0.3,
    live: (t) => ({ nearY: wave(t, 0.7, 0.8), farY: wave(t, 0.7, 0.8) }),
  },
  show: {
    near: [41, 63],
    far: [-22, 83],
    tilt: 3,
    look: 0.8,
    expr: "happy",
    live: (t) => ({ nearY: wave(t, 1, 1.6) }),
  },
  read: {
    near: [19, 76],
    far: [-19, 76],
    nod: 10,
    up: 2,
    look: 0,
    live: (t) => ({ look: wave(t, 0.62, 1.9) }),
  },
  shut: {
    near: [12, 78],
    far: [-12, 78],
    nod: 4,
    look: 0,
    expr: "happy",
    live: (t) => ({ nearX: 12 * fade(t, 9), farX: -12 * fade(t, 9) }),
  },
  write: {
    near: [13, 85],
    far: [-20, 87],
    nod: 13,
    up: 2.1,
    look: 0.4,
    live: (t) => ({ nearX: wave(t, 2.3, 3.4), nearY: wave(t, 3.7, 1.1) }),
  },
  drive: {
    near: [19, 88],
    far: [-19, 88],
    look: 0.2,
    live: (t) => ({
      nearY: wave(t, 0.6, 2.4),
      farY: -wave(t, 0.6, 2.4),
      crouch: wave(t, 2.9, 0.5),
    }),
  },
  race: {
    near: [20, 85],
    far: [-20, 85],
    tilt: -6,
    nod: 5,
    look: 0,
    live: (t) => ({
      nearY: wave(t, 1.3, 3.4),
      farY: -wave(t, 1.3, 3.4),
      crouch: wave(t, 4.1, 0.8),
    }),
  },
  reach: {
    near: [55, 77],
    far: [-22, 84],
    tilt: 10,
    nod: 4,
    up: 1.4,
    look: 1.7,
  },
  sit: { seated: 1, crouch: 9, near: [23, 86], far: [-23, 86], look: 1.2 },
  turnback: {
    seated: 1,
    back: 1,
    crouch: 9,
    near: [22, 87],
    far: [-22, 87],
    look: 0,
  },
  one: { near: [32, 45], far: [-22, 86], nod: -3, look: 1.9 },
  withdraw: { near: [11, 86], far: [-23, 88], tilt: -4, nod: 5, look: -0.6 },
  "move-chair": { near: [30, 82], far: [-20, 88], tilt: 9, nod: 5, crouch: 4 },
  give: { near: [56, 70], far: [-22, 84], tilt: 9, look: 1.9, expr: "happy" },
  take: {
    near: [42, 72],
    far: [-22, 84],
    tilt: 6,
    up: 1.2,
    look: 1.7,
    expr: "happy",
  },
  serve: {
    near: [50, 74],
    far: [-24, 80],
    tilt: 9,
    nod: 7,
    up: 1,
    look: 1.7,
    expr: "happy",
  },
  drink: {
    near: [5, 67],
    far: [-20, 84],
    nod: -8,
    eyes: 0.75,
    look: 0,
    expr: "happy",
  },
  eat: {
    near: [10, 70],
    far: [-18, 85],
    nod: 6,
    up: 1.3,
    look: 0,
    expr: "happy",
    live: (t) => ({ nearY: wave(t, 1.6, 7), eyes: 0.3 + wave(t, 1.6, 0.3) }),
  },
};
/** Verbs that carry sound or a mark near the head. */
export const FX = {
  stuck: "sweat",
  freeze: "shock",
  understand: "spark",
  cheer: "spark",
  think: "dots",
};

export function marksFor(cast, marks = {}) {
  const seats = (
    cast.every(isSerialHuman)
      ? { 1: [520], 2: [430, 780], 3: [230, 550, 860] }
      : { 1: [500], 2: [292, 762], 3: [210, 525, 850] }
  )[cast.length];
  return Object.fromEntries(cast.map((id, i) => [id, marks[id] ?? seats[i]]));
}
export const scaleFor = (cast) =>
  cast.every(isSerialHuman)
    ? { 1: 4.7, 2: 4.1, 3: 3.6 }[cast.length]
    : { 1: 7.3, 2: 6.35, 3: 5.1 }[cast.length];

function index(track, f) {
  let i = 0;
  while (i + 1 < track.length && track[i + 1].from <= f) i++;
  return i;
}
const doing = (stage, i, id) => stage.track[i]?.does?.[id] ?? "rest";
function target(stage, i, id) {
  const pose = { ...base, ...VERBS[doing(stage, i, id)] };
  if (isSerialHuman(id) && ["enter", "leave"].includes(doing(stage, i, id))) {
    pose.near = [23, 86];
    pose.far = [-23, 86];
    pose.tilt = -2;
    pose.nod = 4;
  }
  if (stage.cinematic) {
    pose.near = [clamp(pose.near[0], -30, 30), pose.near[1]];
    pose.far = [clamp(pose.far[0], -24, 24), pose.far[1]];
    if (doing(stage, i, id) === "freeze") {
      pose.near = [28, 58];
      pose.far = [-24, 60];
    }
  }
  return pose;
}
const outside = (stage, id) => (stage.marks[id] < 540 ? -330 : 1080 + 330);
/** Where the actor stands once the action of shot i has finished. */
function place(stage, i, id) {
  if (i < 0) {
    const first = VERBS[doing(stage, 0, id)];
    return first.from || first.absent ? outside(stage, id) : stage.marks[id];
  }
  return VERBS[doing(stage, i, id)].to ? outside(stage, id) : stage.marks[id];
}
const numeric = [
  "tilt",
  "nod",
  "crouch",
  "look",
  "up",
  "eyes",
  "lift",
  "seated",
  "back",
];
/** Speech loudness without the flicker of single frames. */
function loudness({ speech = [] }, t) {
  const at = (k) => speech[Math.min(speech.length - 1, Math.max(0, k))] ?? 0;
  return (
    (at(t - 2) + 2 * at(t - 1) + 3 * at(t) + 2 * at(t + 1) + at(t + 2)) / 9
  );
}
function baseActorAt(stage, id, f) {
  const i = index(stage.track, f),
    shot = stage.track[i],
    t = f - shot.from;
  const now = target(stage, i, id),
    was = i ? target(stage, i - 1, id) : now;
  const goals = stage.track
    .slice(0, i + 1)
    .map((row, k) => ({ from: row.from, pose: target(stage, k, id) }));
  const follow = (pick) =>
    ease(
      goals.map((g) => ({ from: g.from, value: pick(g.pose) })),
      f,
      POSE,
    );
  const from = place(stage, i - 1, id),
    to = place(stage, i, id);
  const s = stage.scale,
    span = Math.abs(to - from),
    // A comfortable stride for this size of actor, never longer than the shot.
    time = Math.max(12, Math.min(shot.to - shot.from - 2, span / (s * 3.1)));
  const walk = span ? smooth(t / time) : 1;
  const x = mix(from, to, walk);
  const moving = span ? Math.sin(Math.PI * clamp(t / time)) ** 0.5 : 0;
  const amp = shot.voice === id ? loudness(shot, t) : 0;
  // A gesture grows into its rhythm, and the last one fades instead of stopping.
  const grow = smooth(t / 12),
    before = stage.track[i - 1];
  const live = now.live?.(t, amp) ?? {},
    past = (before && t < 12 && was.live?.(f - before.from, 0)) || {};
  const beat = (key) => (live[key] ?? 0) * grow + (past[key] ?? 0) * (1 - grow);
  const others = Object.keys(stage.marks).filter((k) => k !== id);
  const partner = others.length
    ? others.reduce((a, b) =>
        Math.abs(stage.marks[a] - stage.marks[id]) <
        Math.abs(stage.marks[b] - stage.marks[id])
          ? a
          : b,
      )
    : null;
  const side = partner ? Math.sign(stage.marks[partner] - stage.marks[id]) : 1;
  const pose = {};
  for (const key of numeric) pose[key] = follow((g) => g[key]) + beat(key);
  // Eyes close for a moment while the expression changes behind the lids.
  const changed = before && now.expr !== was.expr;
  const blink = changed ? Math.sin(Math.PI * clamp((t - 1) / 9)) : 0;
  pose.eyes = clamp(Math.max(pose.eyes, blink), 0, 0.95);
  const near = [
    follow((g) => g.near[0]) + beat("nearX"),
    follow((g) => g.near[1]) + beat("nearY"),
  ];
  const far = [
    follow((g) => g.far[0]) + beat("farX"),
    follow((g) => g.far[1]) + beat("farY"),
  ];
  const mine = FX[doing(stage, i, id)] ?? null;
  const mark =
    mine ?? (before && t < 9 ? (FX[doing(stage, i - 1, id)] ?? null) : null);
  const hip = stage.ground - HIP[id] * s;
  const hand = ([dx, dy]) => [
    x + side * dx * s,
    hip +
      ((isSerialHuman(id) ? humanHandY(dy) : dy) + pose.crouch - pose.lift) * s,
  ];
  return {
    id,
    x,
    y: stage.ground - pose.lift * s,
    s,
    side,
    absent: Boolean(now.absent) && walk > 0.98,
    walk: moving,
    distance: (Math.sign(to - from || 1) * (x - from)) / s,
    tilt: side * pose.tilt,
    nod: side * pose.nod * 0.62,
    look: side * pose.look,
    up: pose.up,
    crouch: pose.crouch,
    eyes: pose.eyes,
    seated: pose.seated,
    back: pose.back,
    gesture: doing(stage, i, id),
    expr: !changed || t > 5 ? now.expr : was.expr,
    voice: amp,
    near: hand(near),
    far: hand(far),
    head: [x, hip + (isSerialHuman(id) ? 30 : 36) * s - pose.lift * s],
    fx: mark,
    fade: mine || !mark ? 1 : 1 - t / 9,
    age: mine || !mark ? t : f - before.from,
  };
}

/** A transport action moves the prop and its supporting paw together. */
export function actorAt(stage, id, f) {
  const actor = baseActorAt(stage, id, f);
  const shot = stage.track[index(stage.track, f)];
  for (const [prop, contact] of Object.entries(shot.contact ?? {})) {
    if (contact.actor !== id) continue;
    const at = propAt(stage, prop, f);
    if (!at || at.opacity <= 0) continue;
    const spec = stage.props[prop],
      [dx, dy] = spec.grip ?? [0, 0],
      scale = (spec.scale ?? 1) * (stage.scale / 6.35) * at.scale,
      turn = (at.turn * Math.PI) / 180;
    actor[contact.hand ?? "near"] = [
      at.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * scale,
      at.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * scale,
    ];
  }
  return actor;
}

const SPOTS = { left: 262, mid: 520, right: 792 };
function anchor(stage, where, f, tall = false) {
  if (where === "none" || !where) return null;
  const [place, detail] = where.split(/[:.]/);
  if (place === "offscreen")
    return [detail === "left" ? -280 : 1360, stage.ground - 118];
  if (place === "table")
    return [
      (stage.spots ?? SPOTS)[detail ?? "mid"],
      stage.tableY ?? stage.ground + (stage.table ? -118 : 6),
    ];
  if (place === "floor")
    return [
      (stage.spots ?? SPOTS)[detail] ?? stage.marks[detail],
      stage.ground,
    ];
  if (place === "front")
    return [{ left: 322, right: 738 }[detail] ?? 520, tall ? 1215 : 690];
  const actor = baseActorAt(stage, place, f);
  if (detail === "both")
    return [
      (actor.near[0] + actor.far[0]) / 2,
      (actor.near[1] + actor.far[1]) / 2,
    ];
  return detail === "far" ? actor.far : actor.near;
}
/** A prop is always held, resting or travelling between two such places. */
export function propAt(stage, id, f) {
  const i = index(stage.track, f);
  const where = (n) => {
    for (let k = n; k >= 0; k--)
      if (stage.track[k].props?.[id] !== undefined)
        return { spot: stage.track[k].props[id], k };
    return { spot: "none", k: 0 };
  };
  const now = where(i),
    was = now.k ? where(now.k - 1) : { spot: now.spot };
  const start = stage.track[now.k].from,
    u = now.k ? smooth((f - start) / 19) : 1;
  const tall = Boolean(stage.props?.[id]?.capture);
  const b = anchor(stage, now.spot, f, tall),
    a = anchor(stage, was.spot, f, tall);
  // A chair rests on its legs, not on the tabletop or a carrier's wrist.
  if (stage.props[id]?.kind === "chair") {
    const rise = (136 * (stage.props[id].scale ?? 1) * stage.scale) / 6.35;
    if (b && now.spot.startsWith("floor:")) b[1] -= rise;
    if (a && was.spot.startsWith("floor:")) a[1] -= rise;
  }
  if (!a && !b) return null;
  const p = !a ? b : !b ? a : [mix(a[0], b[0], u), mix(a[1], b[1], u)];
  const far = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  const writes = (row) => Object.values(row.does ?? {}).includes("write");
  let tracing = false;
  if (
    stage.cinematic &&
    stage.props[id]?.kind === "pencil" &&
    writes(stage.track[i])
  ) {
    const paper = Object.entries(stage.props).find(
      ([, spec]) => spec.flat && spec.boxes,
    );
    const page = paper && propAt(stage, paper[0], f);
    if (page) {
      const age = Math.min(page.drawAge, paper[1].boxes * 12 - 0.0001),
        n = Math.min(paper[1].boxes - 1, Math.floor(age / 12)),
        t = age % 12;
      const x = -69 + n * 53;
      const corners = [
        [x, -31],
        [x + 31, -34],
        [x + 38, -10],
        [x + 7, -7],
        [x, -31],
      ];
      const q = clamp(t / 8) * 4,
        k = Math.min(3, Math.floor(q));
      let dx = mix(corners[k][0], corners[k + 1][0], q - k),
        dy = mix(corners[k][1], corners[k + 1][1], q - k);
      if (t > 8 && n < paper[1].boxes - 1) {
        const lift = (t - 8) / 4;
        dx = x + 53 * smooth(lift);
        dy = -31 - 14 * Math.sin(Math.PI * lift);
      }
      const scale = page.scale * (stage.scale / 6.35) * (paper[1].scale ?? 1);
      p[0] = page.x + dx * scale;
      p[1] = page.y + dy * scale;
      tracing = true;
    }
  }
  const draw =
    stage.props[id]?.boxes &&
    stage.track
      .slice(0, i + 1)
      .find(
        (row) => writes(row) && row.props?.[id] && row.props[id] !== "none",
      );
  return {
    x: p[0],
    y: tracing ? p[1] : p[1] - Math.min(80, far * 0.3) * Math.sin(Math.PI * u),
    scale: !a ? 0.72 + 0.28 * smooth((f - start) / 14) : 1,
    opacity: !a
      ? smooth((f - start) / 9)
      : !b
        ? 1 - smooth((f - start) / 8)
        : 1,
    held:
      !/^(table|floor|front|none)/.test(now.spot) ||
      (u < 0.6 && !/^(table|floor|front|none)/.test(was.spot)),
    front: now.spot.startsWith("front"),
    pair: now.spot.startsWith("front:"),
    spot: now.spot,
    age: f - start,
    ...(stage.props[id]?.boxes
      ? { drawAge: draw ? f - draw.from : stage.props[id].boxes * 12 }
      : {}),
    turn: !tracing && far ? 9 * Math.sin(Math.PI * u) : 0,
  };
}

export const FRAME = { cx: 507, cy: 975, bubble: [330, 590], top: 470 };
/** Where one shot wants the lens, inside the band the apps leave free. */
function aim(stage, shot) {
  const [kind, id] = shot.angle.split(":");
  const quiet = shot.bubble || shot.think;
  let z = 1.06,
    x = 540,
    y = 958;
  if (kind === "close") {
    const mark = stage.marks[id],
      s = stage.scale;
    const crown = stage.ground - (HIP[id] - (id === "rabbit" ? -14 : 6)) * s;
    // One height for silent and spoken close-ups, so a line never bumps the lens.
    const top = FRAME.bubble[1] + 14;
    // Crown to table front has to end above the caption, whatever the size.
    const floor = stage.table ? 1232 : stage.ground + 8;
    z = Math.min(1.36, (1366 - top) / (floor - crown));
    x = mark + (mark < 540 ? 34 : -34) * (Object.keys(stage.marks).length > 1);
    y = crown - (top - FRAME.cy) / z;
    if (isSerialHuman(id)) {
      // A human reaction is a head-and-torso shot with clean breathing room
      // above the hair and below the top brand badge.
      z = 2.45;
      y = crown + (FRAME.cy - 495) / z;
    }
  } else if (kind === "hand") {
    const actor = actorAt(stage, id, Math.min(shot.to - 1, shot.at + 20));
    z = isSerialHuman(id) ? 2.45 : 1.85;
    x = actor.near[0];
    const crown = actor.y - 174 * actor.s;
    y = isSerialHuman(id)
      ? Math.min(actor.near[1] + 12, crown + (FRAME.cy - 495) / z)
      : actor.near[1] - 45;
  } else if (kind === "prop") {
    const p = propAt(stage, id, Math.min(shot.to - 1, shot.at + 20));
    if (p) {
      z =
        { product: 1.26, menu: 1.45, book: 1.45, notebook: 1.45 }[
          stage.props[id]?.kind
        ] ?? 1.58;
      x = p.x;
      y = p.y - 112;
      if (Object.keys(stage.marks).every(isSerialHuman)) {
        const propKind = stage.props[id]?.kind;
        if (propKind === "bag") {
          z = 2.5;
          y = p.y - 45;
        } else if (propKind === "crate" || propKind === "contract") {
          z = propKind === "contract" ? 2.45 : 2.55;
          y = p.y - 68;
        } else if (propKind === "phone") {
          z = 2.75;
          y = p.y - 95;
        } else {
          z = 3.25;
          y = p.y + 8;
        }
      }
    }
  } else if (kind === "pair") {
    z = 1.16;
    y = quiet ? 945 : 935;
  }
  // The lens may not look past the painted scenery.
  const [left, right] = stage.edge;
  return {
    z,
    x: clamp(x, left + FRAME.cx / z, right - (1080 - FRAME.cx) / z),
    y: clamp(y, FRAME.cy / z - 8, 2100 - (1920 - FRAME.cy) / z),
  };
}
/** A lens that is carried from one aim to the next like a camera on a slider. */
export function lensAt(stage, f, only) {
  const i = index(stage.track, f);
  if (stage.cinematic) {
    const shot = only ?? stage.track[i],
      view = aim(stage, shot);
    if (["wide", "pair"].includes(shot.angle)) {
      // The whole-body shots leave feet above the existing caption slot,
      // including the small push at the end of the shot.
      view.y = Math.max(
        view.y,
        stage.ground - (1360 - FRAME.cy) / (view.z * 1.012),
      );
    }
    const push =
      1 + 0.012 * smooth((f - shot.from) / Math.max(1, shot.to - shot.from));
    return { ...view, z: view.z * push };
  }
  const path = [];
  for (let k = 0; k <= i; k++) {
    const shot = k === i && only ? only : stage.track[k];
    // The page from above is another picture. The room lens waits for it.
    if (!shot.angle.startsWith("paper") || !path.length)
      path.push({
        from: shot.from,
        ...aim(
          stage,
          shot.angle.startsWith("paper") ? { ...shot, angle: "wide" } : shot,
        ),
      });
  }
  const along = (key) =>
    ease(
      path.map((p) => ({ from: p.from, value: p[key] })),
      f,
      LENS,
    );
  const z = along("z") * (1 + 0.004 * Math.sin(f * 0.031)),
    [left, right] = stage.edge;
  return {
    z,
    x: clamp(along("x"), left + FRAME.cx / z, right - (1080 - FRAME.cx) / z),
    y: clamp(along("y"), FRAME.cy / z - 8, 2100 - (1920 - FRAME.cy) / z),
  };
}
export const project = (lens, [x, y]) => [
  FRAME.cx + lens.z * (x - lens.x),
  FRAME.cy + lens.z * (y - lens.y),
];

/** Everything the renderer needs, from plain story data. */
export function stageOf({ location, cast, marks, props = {}, track }) {
  const first = track[0]?.scene;
  if (first) {
    location = first.location;
    cast = first.cast;
    marks = first.marks;
  }
  const scale = scaleFor(cast),
    human = cast.every(isSerialHuman),
    room = LOCATIONS[location];
  return {
    ...room,
    location,
    marks: marksFor(cast, marks),
    scale,
    ...(human
      ? { tableY: room.ground - (174 - 112) * scale, cinematic: true }
      : {}),
    props,
    track,
  };
}

/** Explicit scene changes reset room state; ordinary shots retain continuity. */
export function stageAt(stage, f) {
  let start = 0,
    scene;
  const active = index(stage.track, f);
  for (let i = 0; i <= active; i++) {
    if (stage.track[i].scene) {
      start = i;
      scene = stage.track[i].scene;
    }
  }
  if (!scene) return stage;
  let end = start + 1;
  while (end < stage.track.length && !stage.track[end].scene) end++;
  const cast = scene.cast;
  const scale = scaleFor(cast),
    human = cast.every(isSerialHuman);
  return {
    ...stage,
    ...LOCATIONS[scene.location],
    location: scene.location,
    marks: marksFor(cast, scene.marks),
    scale,
    ...(human
      ? { tableY: LOCATIONS[scene.location].ground - (174 - 112) * scale }
      : {}),
    cinematic: true,
    sceneStart: stage.track[start].from,
    visibleCast: cast,
    spots: scene.spots,
    track: stage.track.slice(start, end),
  };
}
