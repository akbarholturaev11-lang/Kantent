import { svgUri } from "../IllustratedLessonScene";
import { clamp01, easeOut } from "../live-event/theme";
import type { Shot } from "./Stage";

// Attach joints to the original HSK vector paths. Never draw a substitute actor.
const joints: Record<
  string,
  { head: string; left: string; right: string; eye: number; neck: number }
> = {
  panda: {
    head: '<circle cx="28" cy="18"',
    left: "M34 70 ",
    right: "M66 70 ",
    eye: 38,
    neck: 65,
  },
  monkey: {
    head: '<circle cx="25" cy="39"',
    left: "M34 70 ",
    right: "M66 70 ",
    eye: 43,
    neck: 62,
  },
  crane: {
    head: '<path d="M53 64 ',
    left: "M42 71 ",
    right: "M59 71 ",
    eye: 25,
    neck: 62,
  },
};
type Pose = {
  id: string;
  mood: string;
  x: number;
  y: number;
  h: number;
  tilt?: number;
  wave?: number;
  f: number;
  shot: Shot;
};

function jointed({ id, mood, shot, f, wave = 0 }: Pose) {
  const raised = id === "panda" && ["correct", "celebrate"].includes(mood);
  const wing = id === "crane" && mood === "celebrate";
  const anchor = raised
    ? { ...joints.panda, left: "M35 69 ", right: "M65 69 " }
    : wing
      ? { ...joints.crane, left: "M48 69 ", right: "M55 69 " }
      : joints[id];
  if (!anchor) return svgUri(id, mood);
  const age = f - shot.at;
  const amp = shot.speech[f - shot.from] ?? 0;
  const stuck = shot.action === "stuck";
  const thinking = shot.action === "think";
  const learner = id === "panda";
  const speaking = learner && (mood === "talk" || (stuck && age < 7));
  const open = speaking && amp > 0.07;
  const uri = svgUri(id, open ? "talk" : mood === "talk" ? "idle" : mood);
  let svg = decodeURIComponent(uri.slice(uri.indexOf(",") + 1));
  const off = svg.indexOf(anchor.head);
  if (off < 0 || !svg.endsWith("</g></svg>"))
    throw Error("Check HSK actor joints: " + id);
  const breath = Math.sin((f + (learner ? 0 : 19)) * 0.104);
  const hesitate = stuck ? easeOut((age - 5) / 7) : 0;
  const reaction =
    shot.action === "freeze" ? Math.sin(Math.PI * clamp01(age / 16)) : 0;
  const give =
    !learner && shot.action === "serve"
      ? Math.sin(Math.PI * clamp01(age / 23))
      : 0;
  const point =
    learner && (shot.action === "demand" || shot.action === "option")
      ? Math.sin(Math.PI * clamp01(age / 22))
      : 0;
  const turn = learner
    ? thinking
      ? -7
      : hesitate * 6 + breath * 1.8 + amp * (speaking ? 3 : 0)
    : 2 * breath - 10 * reaction + 7 * give;
  const gaze = learner ? (stuck ? 1.6 - 3 * hesitate : 1.35) : -1.2;
  const cycle = (f + (learner ? 33 : 71)) % 109;
  const blink = 1 - 0.94 * Math.sin(Math.PI * clamp01((cycle - 1) / 5));
  const lookY = thinking ? -1.4 : hesitate * 1.5;
  let body = svg.slice(0, off),
    head = svg.slice(off, -10);
  const arm = (start: string, x: number, deg: number, extend: number) => {
    const path = '<path d="' + start;
    if (!body.includes(path)) throw Error("Check HSK forearm: " + id);
    body = body.replace(
      path,
      '<path transform="translate(' +
        x +
        " 70) rotate(" +
        deg +
        ") scale(" +
        extend +
        ") translate(" +
        -x +
        ' -70)" d="' +
        start,
    );
  };
  arm(
    anchor.left,
    id === "crane" ? 42 : 34,
    2.2 * breath + give * 36 + reaction * 29,
    1 + give * 0.17,
  );
  arm(
    anchor.right,
    id === "crane" ? 59 : 66,
    wave - breath * 2.3 - point * 43 - reaction * 35,
    1 + Math.min(1, Math.abs(wave) / 62) * 0.36 + point * 0.33,
  );
  const eyeTransform =
    ' transform="translate(' +
    gaze +
    " " +
    (anchor.eye + lookY) +
    ") scale(1 " +
    blink +
    ") translate(0 " +
    -anchor.eye +
    ')"';
  head = head
    .replace(
      /<ellipse class="hc-eye"/g,
      "<ellipse" + eyeTransform + ' class="hc-eye"',
    )
    .replace(
      /<circle (?=cx="\d+" cy="\d+" r="1" fill="#fff")/g,
      "<circle" + eyeTransform + " ",
    );
  if (open)
    head = head.replace(
      '<g class="hc-mouth">',
      '<g class="hc-mouth" transform="translate(0 57) scale(1 ' +
        (0.25 + 0.85 * amp) +
        ') translate(0 -57)">',
    );
  svg =
    body +
    '<g transform="translate(0 ' +
    (breath * 0.7 + hesitate * 2.4 - reaction * 4) +
    ") rotate(" +
    turn +
    " 50 " +
    anchor.neck +
    ')">' +
    head +
    "</g></g></svg>";
  // Allow the paw to move outside the original icon without clipping.
  svg = svg.replace(
    /viewBox="0 0 (\d+) (\d+)"/,
    (_, w, h) =>
      'viewBox="' +
      -Number(w) / 2 +
      " " +
      -Number(h) / 2 +
      " " +
      Number(w) * 2 +
      " " +
      Number(h) * 2 +
      '"',
  );
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
export const Actor = (pose: Pose) => {
  const { id, x, y, h, tilt = 0, f, shot } = pose;
  const age = f - shot.at;
  const walk = id === "monkey" && shot.action === "call" && shot.id === "1";
  const shift = walk ? 104 * (1 - easeOut(age / 16)) : 0;
  const bob =
    walk && age < 16 ? -12 * Math.abs(Math.sin((age * Math.PI) / 8)) : 0;
  const reach =
    shot.action === "serve" && id !== "panda"
      ? Math.sin(Math.PI * clamp01(age / 23))
      : 0;
  return (
    <g
      transform={
        "translate(" +
        (x + shift - reach * 30) +
        " " +
        (y + bob) +
        ") rotate(" +
        tilt +
        ")"
      }
    >
      <ellipse rx={h * 0.29} ry={h * 0.036} fill="#1d1229" opacity={0.28} />
      <image
        href={jointed(pose)}
        transform={id === "crane" ? "scale(-1 1)" : undefined}
        x={-h * (joints[id] ? 1.08 : 0.54)}
        y={-h * (joints[id] ? 1.5 : 1)}
        width={h * (joints[id] ? 2.16 : 1.08)}
        height={h * (joints[id] ? 2 : 1)}
      />
    </g>
  );
};
