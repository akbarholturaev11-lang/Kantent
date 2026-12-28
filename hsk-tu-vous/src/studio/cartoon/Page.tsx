import { HANZI_FONT, clamp01, easeOut } from "../../live-event/theme";
import type { Shot } from "../Stage";

const ink = "#2b2036",
  line = "#6fb0c4",
  red = "#d24a3c",
  green = "#1d7a6c";
const CELL = 432;
const strokes = [
  { y: -112, w: 218 },
  { y: 0, w: 176 },
  { y: 118, w: 312 },
];
const WRITES = ["overflow", "one", "two", "three"];
const DONE: Record<string, number> = {
  overflow: 2,
  center: 0,
  one: 0,
  two: 1,
  three: 2,
  margin: 3,
  next: 3,
};
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** Where the pencil was left at the end of a step. */
function rest(kind: string): readonly [number, number] {
  if (WRITES.includes(kind)) {
    const s = strokes[DONE[kind]];
    return [(kind === "overflow" ? 158 : 0) + s.w / 2, s.y];
  }
  return kind === "center" ? [0, 0] : [330, 330];
}
/** The open page from above. The paw writes the strokes on their own words. */
export function Page({
  shot,
  f,
  kind,
  after,
}: {
  shot: Shot;
  f: number;
  kind: string;
  /** The page step just before this one, so the pencil travels from it. */
  after?: string;
}) {
  const t = Math.max(0, f - shot.at),
    p = easeOut(t / 13);
  const bad = kind === "overflow";
  const done = DONE[kind] ?? 3;
  const writing = WRITES.includes(kind);
  // The pencil lifts, crosses to the next stroke and only then touches down.
  const reach = after ? 9 : 3;
  const u = writing
    ? smooth(
        (t - reach) / Math.min(19, Math.max(7, shot.to - shot.at - reach - 4)),
      )
    : 1;
  const shift = bad ? 158 : 0;
  const now = strokes[done] ?? strokes[2];
  const pan = kind === "next" ? -CELL * 0.78 * smooth(t / 24) : 0;
  const goal: [number, number] = writing
    ? [shift - now.w / 2 + now.w * u, now.y]
    : kind === "center"
      ? [0, 0]
      : kind === "next"
        ? [CELL + 30 * Math.sin(t * 0.1), 40 + 14 * Math.sin(t * 0.07)]
        : [330, 330];
  const start = after ? rest(after) : ([goal[0] + 170, goal[1] + 130] as const);
  const way = smooth(t / (writing ? reach : 18));
  const tip = [
    start[0] + (goal[0] - start[0]) * way,
    start[1] + (goal[1] - start[1]) * way,
  ];
  const lift =
    (writing ? 0 : (7 + 4 * Math.sin(f * 0.13)) * way) +
    26 * Math.sin(Math.PI * way);
  const drift = 1.015;
  return (
    <svg
      viewBox="0 0 1080 1920"
      width="1080"
      height="1920"
      style={{ position: "absolute", inset: 0 }}
    >
      <defs>
        <linearGradient id="desktop" x2=".25" y2="1">
          <stop stopColor="#a65a37" />
          <stop offset=".5" stopColor="#7a3a30" />
          <stop offset="1" stopColor="#3a1f2c" />
        </linearGradient>
        <radialGradient id="lamp" cx=".3" cy=".22" r=".8">
          <stop stopColor="#ffe6a8" stopOpacity=".26" />
          <stop offset="1" stopColor="#ffb562" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1080" height="1920" fill="url(#desktop)" />
      {Array.from({ length: 9 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${120 + i * 224}Q540 ${96 + i * 224 + (i % 3) * 21} 1080 ${128 + i * 224}`}
          stroke="#4c2429"
          strokeWidth="6"
          opacity=".34"
          fill="none"
        />
      ))}
      <g transform={`translate(${507 + pan} 846) rotate(-2.4) scale(${drift})`}>
        <rect
          x={-CELL * 2.5 + 16}
          y="-486"
          width={CELL * 5}
          height="1034"
          rx="20"
          fill="#230f1c"
          opacity=".35"
        />
        <rect
          x={-CELL * 2.5}
          y="-508"
          width={CELL * 5}
          height="1034"
          rx="20"
          fill="#fffaea"
        />
        {[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((n) => (
          <path
            key={n}
            d={`M${n * CELL} -508V526`}
            stroke={line}
            strokeWidth="6"
          />
        ))}
        {[-0.5, 0.5].map((n) => (
          <path
            key={n}
            d={`M${-CELL * 2.5} ${n * CELL}H${CELL * 2.5}`}
            stroke={line}
            strokeWidth="6"
          />
        ))}
        {kind === "next" && (
          <rect
            x={CELL / 2 + 9}
            y={-CELL / 2 + 9}
            width={CELL - 18}
            height={CELL - 18}
            rx="14"
            fill="#ffd66b"
            opacity={0.42 * p + 0.08 * Math.sin(f * 0.2)}
          />
        )}
        {(kind === "center" || after === "center") && (
          <g opacity={kind === "center" ? p : 1 - p}>
            <path
              d={`M0 ${-CELL / 2}V${CELL / 2}M${-CELL / 2} 0H${CELL / 2}`}
              stroke={red}
              strokeWidth="5"
              strokeDasharray="16 13"
            />
            <circle r={13 + 3 * Math.sin(f / 5)} fill={red} />
          </g>
        )}
        {strokes.slice(0, done + (writing ? 1 : 0)).map((s, i) => {
          const live = writing && i === done;
          const w = s.w * (live ? u : 1);
          const over = bad && i === 2;
          return w > 1 ? (
            <g key={i} transform={`translate(${shift - s.w / 2} ${s.y})`}>
              <path
                d={`M0 -4Q${w * 0.5} -15 ${w} -9Q${w + 17} 4 ${w - 6} 15Q${w * 0.5} 8 4 18Q-13 7 0 -4Z`}
                fill={over ? red : ink}
              />
            </g>
          ) : null;
        })}
        {kind === "margin" &&
          [-1, 1].map((side) => (
            <g
              key={side}
              transform={`translate(${side * 186} 0) scale(${side} 1)`}
              opacity={p}
            >
              <path
                d={`M-22 0H${20 * p}M${20 * p - 14} -14L${20 * p + 2} 0L${20 * p - 14} 14`}
                stroke={green}
                strokeWidth="11"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={`M26 ${-150 * p}V${150 * p}`}
                stroke={green}
                strokeWidth="13"
                strokeLinecap="round"
              />
            </g>
          ))}
        {kind === "margin" && (
          <text
            x="0"
            y="352"
            textAnchor="middle"
            fontFamily={HANZI_FONT}
            fontSize="92"
            fontWeight="760"
            fill={ink}
            opacity={0.2 * p}
          >
            三
          </text>
        )}
        {/* The arm comes from the lower corner, like the writer's own view. */}
        <g transform={`translate(${tip[0] + lift} ${tip[1] - lift})`}>
          <g transform="rotate(31)">
            <path
              d="M-21 -52V-330H21V-52L0 0Z"
              fill="#ffc041"
              stroke="#5f3524"
              strokeWidth="7"
              strokeLinejoin="round"
            />
            <path d="M-20 -52H20L0 0Z" fill="#fbe0b6" />
            <path d="M-8 -20H8L0 0Z" fill={ink} />
            <rect
              x="-23"
              y="-366"
              width="46"
              height="42"
              rx="9"
              fill={red}
              stroke="#5f3524"
              strokeWidth="7"
            />
          </g>
          <path
            d="M104 -104Q330 60 520 560L900 760L820 240Q480 -120 190 -196Z"
            fill="#29241f"
          />
          <ellipse
            cx="106"
            cy="-124"
            rx="92"
            ry="80"
            transform="rotate(-24 106 -124)"
            fill="#29241f"
          />
          <path
            d="M44 -148Q62 -128 56 -100M78 -172Q98 -150 92 -120M114 -186Q134 -166 130 -138"
            stroke="#7b6453"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </g>
      <rect width="1080" height="1920" fill="url(#lamp)" />
    </svg>
  );
}
