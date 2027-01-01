import { createElement, type ReactNode } from "react";
import pack from "../../../content/characters/hsk-ai-characters.json";
import { clamp01 } from "../../live-event/theme";

export type Kind = "panda" | "rabbit" | "crane" | "monkey";
export type XY = [number, number];
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const tween = (f: number, a: number, b: number) => {
  const u = clamp01((f - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const arc = (f: number, a: number, b: number) =>
  Math.sin(Math.PI * tween(f, a, b));
export const between = (a: XY, b: XY, p: number): XY => [
  mix(a[0], b[0], p),
  mix(a[1], b[1], p),
];

// Separate the actual app artwork at its vector joints. Keep the authored
// face and colours, and never evaluate SVG markup from an episode.
function pieces(id: Kind, expression: string, expected?: number) {
  const actor = pack.characters.find((c) => c.id === id)!;
  const xml = (actor.svg as Record<string, string>)[expression];
  const tags = xml.match(/<[^>]*>/g)!;
  if (expected && tags.length !== expected)
    throw Error("Review new character geometry: " + id);
  return tags.map((entry, index) => {
    const shape = entry.match(/^<(path|circle|ellipse) /);
    if (!shape) return null;
    const attrs: Record<string, string> = {};
    for (const [, key, value] of entry.matchAll(/([a-z-]+)="([^"]*)"/g)) {
      if (
        !/^(cx|cy|d|r|rx|ry|transform|stroke|stroke-linecap|stroke-width|opacity|fill)$/.test(
          key,
        )
      )
        continue;
      attrs[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
    return createElement(shape[1], { ...attrs, key: id + expression + index });
  });
}
function layers(
  id: Kind,
  n: number,
  start: number,
  eye: number,
  mouth: number,
) {
  const art = pieces(id, "idle", n);
  const mouthShape = (m: string) => pieces(id, m)[mouth];
  return {
    art,
    head: art.slice(start, eye),
    eyes: art.slice(eye, eye + 4),
    nose: art.slice(eye + 4, mouth),
    smile: mouthShape("correct"),
    worry: mouthShape("wrong"),
    rest: art[mouth],
    talk: pieces(id, "talk").slice(mouth + 1, mouth + 3),
  };
}
const parts = {
  panda: layers("panda", 30, 13, 19, 25),
  rabbit: layers("rabbit", 24, 11, 13, 18),
  crane: layers("crane", 20, 9, 12, 17),
  monkey: layers("monkey", 23, 10, 15, 20),
};
type Pose = {
  id: Kind;
  x: number;
  y: number;
  s: number;
  f: number;
  face?: number;
  walk?: number;
  distance?: number;
  tilt?: number;
  nod?: number;
  look?: number;
  up?: number;
  voice?: number;
  expression?: "happy" | "surprise" | "worry" | "calm";
  eyesClosed?: number;
  left?: XY;
  right?: XY;
  prop?: ReactNode;
  crouch?: number;
  seated?: number;
  shadow?: boolean;
  /** Behind a table the arms are drawn after it, over the body. */
  layer?: "all" | "body" | "arms";
  cinematic?: boolean;
  back?: number;
  gesture?: string;
  gestureLeft?: boolean;
};
const deg = (angle: number) => (angle * Math.PI) / 180;

function Face({ pose }: { pose: Pose }) {
  const {
    f,
    id,
    voice = 0,
    look = 0,
    up = 0,
    expression,
    eyesClosed = 0,
  } = pose;
  const a = parts[id],
    panda = id === "panda",
    bird = id === "crane";
  const [cx, cy, lip] =
    id === "monkey"
      ? [50, 43, 57]
      : bird
        ? [62, 25, 33]
        : panda
          ? [50, 38, 57]
          : [50, 47, 62];
  const blink =
    1 -
    0.95 *
      Math.max(eyesClosed, arc((f + (bird ? 59 : panda ? 14 : 33)) % 87, 0, 5));
  const surprise = expression === "surprise",
    happy = expression === "happy";
  const open =
    voice > 0.045 ? 0.21 + 0.88 * Math.sqrt(voice) : surprise ? 0.6 : 0;
  const bend =
    (pose.nod ?? 0) + 1.35 * Math.sin(f * 0.176) + (voice > 0 ? voice * 2 : 0);
  const stretch = 1 + Math.sin(f * 0.106) * 0.006;
  return (
    <g
      transform={`translate(${cx} 66) rotate(${bend}) scale(1 ${stretch}) translate(${-cx} -66)`}
    >
      {id === "rabbit" &&
        [-1, 1].map((side, i) => (
          <g
            key={i}
            transform={`rotate(${side * ((happy ? 11 : 1) + Math.sin(f * 0.244 + side) * 4)} ${50 + side * 13} 37)`}
          >
            {a.art[3 + i]}
            {a.art[5 + i]}
          </g>
        ))}
      {a.head}
      <g opacity={1 - (pose.back ?? 0)}>
        <g
          transform={`translate(${cx + look} ${cy + up}) scale(${surprise ? 1.14 : 1} ${blink * (surprise ? 1.15 : 1)}) translate(${-cx} ${-cy})`}
        >
          {a.eyes}
        </g>
        {panda && a.art.slice(26, 28)}
        {bird ? (
          <g transform={`rotate(${-8 * open} 71 27)`}>{a.nose}</g>
        ) : (
          a.nose
        )}
        {open ? (
          <g
            transform={`translate(${cx} ${lip}) scale(${surprise ? 0.69 : 1.05 - 0.24 * open} ${open}) translate(${-cx} ${-lip})`}
          >
            {a.talk}
          </g>
        ) : happy ? (
          a.smile
        ) : expression === "worry" ? (
          a.worry
        ) : (
          a.rest
        )}
        {surprise && (
          <g
            stroke={panda ? "#312929" : "#643630"}
            fill="none"
            strokeWidth="1.4"
            strokeLinecap="round"
          >
            {panda ? (
              <path d="M30 23q4 -5 11 -4M59 19q7 -1 11 4" />
            ) : bird ? (
              <path d="M54 14q5 -3 11 -1" />
            ) : null}
          </g>
        )}
      </g>
    </g>
  );
}

// Distance drives the gait. A loaded foot moves backward at travel speed
// relative to the hip, so the contact patch stays still in carriage space.
export function footPose(
  distance: number,
  side: number,
  walk: number,
  stride = 33,
) {
  const phase = (((distance / stride + (side === 1 ? 0.5 : 0)) % 1) + 1) % 1;
  const swing = clamp01((phase - 0.5) * 2);
  const x =
    phase < 0.5
      ? 0.25 - phase
      : mix(-0.25, 0.25, swing * swing * (3 - 2 * swing));
  return {
    x: stride * x * walk,
    lift: Math.sin(Math.PI * swing) * 7 * walk,
    turn: Math.sin(2 * Math.PI * swing) * 16 * walk,
  };
}
export function Cast(pose: Pose) {
  const {
    id,
    x,
    y,
    f,
    s,
    face = 1,
    walk = 0,
    distance = 0,
    seated = 0,
    tilt = 0,
    crouch = 0,
    left,
    right,
    prop,
    shadow = true,
    layer = "all",
  } = pose;
  const a = parts[id],
    bird = id === "crane",
    rabbit = id === "rabbit",
    panda = id === "panda",
    monkey = id === "monkey";
  const stride = bird ? 38 : 33;
  const phase = (distance / stride) * Math.PI * 2;
  const bounce = walk * 2.7 * Math.sin(phase) ** 2;
  const sway = Math.cos(phase) * walk;
  const hipY = bird ? 108 : rabbit ? 106 : monkey ? 105 : 104;
  const lean = tilt + 1.7 * sway;
  const lift = crouch - bounce + 0.42 * Math.sin(f * 0.142);
  const hipX = x,
    hip = y - hipY * s;
  const colors = bird
    ? ["#fffdf6", "#28231f"]
    : rabbit
      ? ["#f8f3e8", "#302a24"]
      : monkey
        ? ["#9d6b35", "#30251e"]
        : ["#29241f", "#29241f"];
  const body = layer !== "arms",
    arms = layer !== "body";
  function hand(side: number, goal?: XY) {
    const sx = 50 + side * (bird ? 11 : 16),
      sy = 72;
    const tx = goal
      ? (goal[0] - x) / (s * face) + 50
      : 50 + side * 26 - sway * 9;
    const ty = goal ? (goal[1] - hip) / s : 88 + lift - Math.abs(sway) * 2;
    const ox =
        50 + (sx - 50) * Math.cos(deg(lean)) - (sy - 80) * Math.sin(deg(lean)),
      oy =
        80 +
        (sy - 80) * Math.cos(deg(lean)) +
        (sx - 50) * Math.sin(deg(lean)) +
        lift;
    // A raised arm bows outward and leaves the face visible.
    const open = layer === "arms" && ty < 58 && side * (tx - 50) > 20 ? 13 : 0;
    const elbow = (ox + tx) / 2 + side * ((goal ? 2 : 4) + open),
      ey = (oy + ty) / 2 + 4;
    const d = `M${ox} ${oy} Q${elbow} ${ey} ${tx} ${ty}`;
    if (pose.cinematic) {
      const dx = tx - ox,
        dy = ty - oy,
        distance = Math.hypot(dx, dy);
      const length = Math.max(16.5, distance / 2 + 0.15);
      const bend = Math.sqrt(
        Math.max(0, length * length - (distance * distance) / 4),
      );
      const direction = dx >= 0 ? 1 : -1;
      const ex =
        distance < 23
          ? (ox + tx) / 2 + side * 6
          : (ox + tx) / 2 - ((direction * dy) / Math.max(1, distance)) * bend;
      const ey =
        distance < 23
          ? (oy + ty) / 2 + 3
          : (oy + ty) / 2 + ((direction * dx) / Math.max(1, distance)) * bend;
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d={`M${ox} ${oy}Q${ex} ${ey} ${tx} ${ty}`}
            fill="none"
            stroke={colors[1]}
            strokeWidth={bird ? 10 : 11}
          />
          {!panda && (
            <path
              d={`M${ox} ${oy}Q${ex} ${ey} ${tx} ${ty}`}
              fill="none"
              stroke={colors[0]}
              strokeWidth={bird ? 7 : 7.5}
            />
          )}
        </g>
      );
    }
    return (
      <g strokeLinecap="round">
        <path
          d={d}
          fill="none"
          stroke={colors[1]}
          strokeWidth={bird ? 12 : 11.6}
        />
        {!panda && (
          <path
            d={d}
            fill="none"
            stroke={colors[0]}
            strokeWidth={bird ? 8.4 : 7.8}
          />
        )}
      </g>
    );
  }
  const sits = !bird && seated > 0.5;
  // Seated, the legs come forward over the cushion with the soles to camera.
  function sole(side: number) {
    const u = (seated - 0.5) * 2;
    const kick = Math.sin(f * 0.11 + side) * 1.6 * u;
    return (
      <g
        key={side}
        transform={`translate(${50 + side * 15} ${hipY - 7 + lift * 0.3}) rotate(${side * (9 + kick)})`}
      >
        <ellipse
          rx={rabbit ? 10 : 10.5}
          ry={6 + 3.4 * u}
          fill={colors[0]}
          stroke={rabbit ? colors[1] : "#5a4c44"}
          strokeWidth={rabbit ? 2 : 0.7}
        />
        <ellipse
          cy="1.8"
          rx={4.6}
          ry={2 + 1.6 * u}
          fill={rabbit ? "#f0c7bd" : "#8a6a5c"}
        />
        {[-5, 0, 5].map((dx) => (
          <circle
            key={dx}
            cx={dx}
            cy={-4.1 * u - (dx ? 0 : 1)}
            r={1.35}
            fill={rabbit ? "#f0c7bd" : "#8a6a5c"}
          />
        ))}
      </g>
    );
  }
  function feet(side: number) {
    const step = footPose(distance, side, walk, stride);
    const fx = 50 + side * (rabbit ? 16 : bird ? 5 : 12) + step.x,
      fy = hipY - step.lift - seated * 3;
    return (
      <g key={side}>
        {bird ? (
          <g
            fill="none"
            stroke="#9E7040"
            strokeWidth="2.6"
            strokeLinecap="round"
          >
            <path
              d={`M${54 + side * 4} ${90 + lift} L${fx + step.lift * 0.52} ${fy - 7} L${fx} ${fy}h12`}
            />
            <path d={`M${fx} ${fy}l-4 -1`} />
          </g>
        ) : (
          <g transform={`translate(${fx} ${fy - 6}) rotate(${step.turn})`}>
            {(panda || monkey) && (
              <path
                d={`M0 0 l${-step.x} ${-9 + step.lift + lift}`}
                stroke={colors[0]}
                strokeWidth="12"
                strokeLinecap="round"
              />
            )}
            <ellipse
              rx={rabbit ? 10 : 9}
              ry={6 + 1.6 * seated}
              fill={colors[0]}
              stroke={colors[1]}
              strokeWidth={rabbit || monkey ? 2 : 0}
            />
            {panda && seated > 0.5 && (
              <ellipse cy="1" rx="5" ry="3.5" fill="#674d43" />
            )}
          </g>
        )}
      </g>
    );
  }
  return (
    <>
      {shadow && body && (
        <ellipse
          cx={x}
          cy={y + 4}
          rx={s * 31}
          ry={s * 4.3}
          opacity=".27"
          fill="#291737"
        />
      )}
      <g
        transform={`translate(${hipX} ${hip}) scale(${s * face} ${s}) translate(-50 0)`}
      >
        {body && monkey && (
          <g transform={`rotate(${4 * Math.sin(f * 0.09)} 72 88)`}>
            {a.art[3]}
          </g>
        )}
        {body && !sits && [-1, 1].map(feet)}
        {arms && layer === "all" && hand(-1, left)}
        {body && (
          <g
            transform={`translate(50 ${80 + lift}) rotate(${lean}) translate(-50 -80)`}
          >
            {panda
              ? a.art.slice(9, 13)
              : monkey
                ? a.art.slice(6, 8)
                : a.art.slice(7, 9)}
          </g>
        )}
        {body && sits && [-1, 1].map(sole)}
        {layer === "arms" && hand(-1, left)}
        {arms && hand(1, right)}
      </g>
      {prop}
      <g
        transform={`translate(${hipX} ${hip}) scale(${s * face} ${s}) translate(-50 0)`}
      >
        {arms &&
          [left, right].map((goal, i) =>
            goal ? (
              <g
                key={i}
                transform={`translate(${50 + (goal[0] - x) / (s * face)} ${(goal[1] - hip) / s})`}
              >
                <ellipse
                  rx="6.2"
                  ry="5.8"
                  fill={colors[0]}
                  stroke={colors[1]}
                  strokeWidth={panda ? 0 : 1.5}
                />
                {pose.cinematic &&
                  pose.gesture === "one" &&
                  i === (pose.gestureLeft ? 0 : 1) && (
                    <path
                      d="M0 -2V-18"
                      stroke={colors[0]}
                      strokeWidth="6.5"
                      strokeLinecap="round"
                    />
                  )}
                <path
                  d="M-1 -3q1 1.7 0 3.2m3 -3q1 2 0 3"
                  stroke={panda ? "#7b6453" : "#cbb79f"}
                  strokeWidth=".85"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>
            ) : null,
          )}
        {body && (
          <g
            transform={`translate(50 ${80 + lift}) rotate(${lean}) translate(-50 -80)`}
          >
            <Face pose={pose} />
          </g>
        )}
      </g>
    </>
  );
}
