// Foley and room tone for a staged story. Every sound comes from the measured
// spoken cues or from the walk itself, and sits under the saved narration.
import path from "node:path";
import { check, fileHash, read, root } from "./base.mjs";
import { actorAt, propAt, stageAt, VERBS } from "./performance.mjs";

const smooth = (f, a, b) => {
  const u = Math.min(1, Math.max(0, (f - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Frames where a foot takes weight, for a walk that covers `units`. */
export function footfalls(from, to, units, stride) {
  const hits = [];
  let last = 0;
  for (let f = Math.ceil(from) + 1; f <= to; f++) {
    const count = Math.floor((units * smooth(f, from, to) * 2) / stride);
    if (count > last) hits.push(f);
    last = count;
  }
  return hits;
}
const steps = (frames, gain) =>
  frames.map((at, i) => ({ at, sfx: i % 2 ? "step-b" : "step-a", gain }));

export function trainSounds(m, frames) {
  const first = m.board !== undefined;
  const list = first
    ? [
        { at: 8, sfx: "door", gain: 0.2 },
        ...steps(footfalls(0, 45, 104, 33), 0.26),
        ...steps(footfalls(m.seat - 6, m.ask - 9, 72.7, 33), 0.22),
        { at: m.release, sfx: "bag", gain: 0.34 },
        { at: m.sit + 7, sfx: "cushion", gain: 0.3 },
        ...[0, 1, 2].map((i) => ({
          at: Math.round(
            m.depart + 2 + ((i + 1) / 3) * (m.crane - m.depart - 9),
          ),
          sfx: "step-b",
          gain: 0.2,
        })),
        ...steps(footfalls(m.crane - 12, m.claim + 7, 108, 38), 0.2),
        { at: m.claim + 1, sfx: "paper-wave", gain: 0.2 },
      ]
    : [
        ...[8, 23, 38, 52]
          .map((n) => m.wave + n)
          .filter((at) => at < m.reach - 4)
          .map((at) => ({ at, sfx: "paper-wave", gain: 0.2 })),
        { at: m.pocket, sfx: "paper-draw", gain: 0.27 },
        { at: m.number - 1, sfx: "paper-wave", gain: 0.27 },
        ...steps(footfalls(m.leave - 2, m.home + 13, 95, 38), 0.2),
      ];
  const start = first ? m.depart : 0;
  return {
    hits: list
      .filter((s) => s.at >= 0 && s.at < frames)
      .sort((a, b) => a.at - b.at),
    // The carriage only rolls after the words that say it has left.
    bed: { sfx: "rolling", from: start, gain: 0.075, fadeIn: first ? 50 : 6 },
  };
}
const LANDING = {
  bag: ["bag", 0.32],
  menu: ["paper-wave", 0.24],
  book: ["paper-wave", 0.24],
  bill: ["paper-wave", 0.26],
  card: ["paper-wave", 0.2],
  notebook: ["paper-draw", 0.26],
  ticket: ["paper-draw", 0.26],
  product: ["paper-draw", 0.26],
  pass: ["paper-draw", 0.24],
  tile: ["paper-wave", 0.2],
  tone: ["paper-wave", 0.2],
  laptop: ["bag", 0.16],
  horse: ["step-a", 0.3],
};
/** Foley for a data-driven story, read back from the same poses it draws. */
export function stageSounds(stage, frames) {
  if (!stage.visibleCast && stage.track.some((s) => s.scene)) {
    const segments = stage.track
      .filter((s) => s.scene)
      .map((s) => stageSounds(stageAt(stage, s.from), frames));
    return {
      hits: segments.flatMap((s) => s.hits).sort((a, b) => a.at - b.at),
      bed: segments[0].bed,
    };
  }
  const hits = [];
  const gap = (at, sfx) =>
    hits.every((h) => h.sfx !== sfx || Math.abs(h.at - at) >= 12);
  for (const id of Object.keys(stage.marks))
    for (const shot of stage.track) {
      const verb = VERBS[shot.does?.[id] ?? "rest"];
      if (!verb.from && !verb.to) continue;
      let last = 0;
      for (let f = shot.from; f < shot.to; f++) {
        const n = Math.floor((actorAt(stage, id, f).distance * 2) / 33);
        if (n > last)
          hits.push({ at: f, sfx: n % 2 ? "step-a" : "step-b", gain: 0.2 });
        last = n;
      }
    }
  for (const shot of stage.track) {
    for (const [id, spot] of Object.entries(shot.props ?? {})) {
      const kind = stage.props?.[id]?.kind;
      const [sfx, gain] = LANDING[kind] ?? ["step-b", 0.16];
      const at = shot.from + 9;
      if (spot !== "none" && propAt(stage, id, shot.from + 1) && gap(at, sfx))
        hits.push({ at, sfx, gain });
    }
    if (Object.values(shot.does ?? {}).includes("write"))
      for (let f = shot.at + 4; f < shot.to - 6; f += 17)
        if (gap(f, "paper-wave"))
          hits.push({ at: f, sfx: "paper-wave", gain: 0.13 });
  }
  return {
    hits: hits.filter((h) => h.at < frames).sort((a, b) => a.at - b.at),
    bed: {
      sfx: { carriage: "rolling", taxi: "engine" }[stage.location] ?? "room",
      from: 0,
      gain: { carriage: 0.075, taxi: 0.06 }[stage.location] ?? 0.03,
      fadeIn: 8,
    },
  };
}
export function stageFile(id) {
  check(/^[a-z-]+$/.test(id), "invalid stage sound");
  const files = read("public/sfx/stage/manifest.json").files;
  const file = path.join(root, "public/sfx/stage", id + ".wav");
  check(
    files[id + ".wav"] && fileHash(file) === files[id + ".wav"],
    "stage sound changed: " + id,
  );
  return file;
}
/** FFmpeg arguments that lay the foley under the narration, at unity gain. */
export function soundArgs(
  source,
  { hits, bed },
  frames,
  fps,
  { voice = true } = {},
) {
  const ids = [...new Set(hits.map((h) => h.sfx))];
  const input = ["-i", source];
  for (const id of ids) input.push("-i", stageFile(id));
  input.push("-stream_loop", "-1", "-i", stageFile(bed.sfx));
  const seconds = (frames / fps).toFixed(4);
  const graph = [
      "[0:a]aresample=48000,aformat=channel_layouts=mono" +
        (voice ? "" : ",volume=0") +
        "[v]",
    ],
    names = ["[v]"];
  ids.forEach((id, n) => {
    const uses = hits.filter((h) => h.sfx === id);
    graph.push(
      `[${n + 1}:a]asplit=${uses.length}` +
        uses.map((_, i) => `[s${n}_${i}]`).join(""),
    );
    uses.forEach((h, i) => {
      const ms = Math.round((h.at * 1000) / fps);
      graph.push(`[s${n}_${i}]volume=${h.gain},adelay=${ms}[h${n}_${i}]`);
      names.push(`[h${n}_${i}]`);
    });
  });
  const from = bed.from / fps;
  graph.push(
    `[${ids.length + 1}:a]atrim=0:${(frames / fps - from).toFixed(4)},volume=${bed.gain},afade=t=in:d=${(bed.fadeIn / fps).toFixed(3)},adelay=${Math.round(from * 1000)}[bed]`,
  );
  names.push("[bed]");
  graph.push(
    `${names.join("")}amix=inputs=${names.length}:normalize=0:duration=longest,apad,atrim=0:${seconds}[mix]`,
  );
  return [...input, "-filter_complex", graph.join(";"), "-map", "[mix]"];
}
