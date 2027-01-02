import type { Actor, XY } from "../../../scripts/studio/performance.mjs";
import { humanStyle } from "../../../scripts/studio/serial-cast.mjs";
import { footPose } from "../train/Cast";

const ink = "#303334";
const radians = (d: number) => (d * Math.PI) / 180;
const rotate = (p: XY, angle: number, pivot: XY): XY => {
  const a = radians(angle),
    x = p[0] - pivot[0],
    y = p[1] - pivot[1];
  return [
    pivot[0] + x * Math.cos(a) - y * Math.sin(a),
    pivot[1] + x * Math.sin(a) + y * Math.cos(a),
  ];
};
function elbow(a: XY, b: XY, l1: number, l2: number, side: number): XY {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    d = Math.max(0.01, Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01));
  const u: XY = [
    dx / Math.max(0.01, Math.hypot(dx, dy)),
    dy / Math.max(0.01, Math.hypot(dx, dy)),
  ];
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return [
    a[0] + u[0] * along + side * u[1] * height,
    a[1] + u[1] * along - side * u[0] * height,
  ];
}

/** Original adult story characters. Human face features are never constructed. */
export function HumanCast({
  actor: a,
  layer,
  f,
  part,
}: {
  actor: Actor;
  layer: "body" | "limbs" | "hands";
  f: number;
  part?: "near" | "far";
}) {
  const style = humanStyle(a.id);
  if (!style) throw Error("Missing independent serial character " + a.id);
  const root = a.y - 174 * a.s,
    crouch = a.crouch;
  const back = a.back > 0.5;
  const walking = a.walk;
  const bounce =
    -1.4 * walking * Math.sin((a.distance / 72) * Math.PI * 2) ** 2;
  const breath = 0.28 * Math.sin(f * 0.1) + a.voice * 0.45;
  const lean = a.tilt + (a.gesture === "write" ? 7 : 0);
  const pivot: XY = [0, 110 + crouch + bounce];
  const shoulder = (side: number) =>
    rotate([side * 18, 62 + crouch + bounce], lean, pivot);
  const local = (p: XY): XY => [(p[0] - a.x) / a.s, (p[1] - root) / a.s];
  const goals = [a.side > 0 ? a.far : a.near, a.side > 0 ? a.near : a.far].map(
    local,
  );
  const arms = [-1, 1].map((side, i) => {
    const start = shoulder(side),
      goal = goals[i],
      // Relaxed arms hang alongside the thighs. Raised hands bend the elbow
      // down, rather than forming the lesson mascot's high triangular pose.
      bend =
        goal[1] < 100 || Math.abs(goal[0] - start[0]) > 20
          ? -Math.sign(goal[0] - start[0] || side)
          : side,
      joint = elbow(start, goal, 34, 34, bend);
    return { side, start, goal, joint, near: side === a.side };
  });
  const selectedArms = arms.filter(
    (a) => !part || a.near === (part === "near"),
  );
  const hair = style.hair;
  const id = "serial-skin-" + a.id;
  return (
    <g
      transform={`translate(${a.x} ${root}) scale(${a.s})`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {layer === "body" && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2=".4">
              <stop stopColor={style.skin} />
              <stop offset=".52" stopColor={style.skin} />
              <stop offset="1" stopColor="#987559" />
            </linearGradient>
          </defs>
          <ellipse cy="175" rx="24" ry="3.8" fill="#263536" opacity=".20" />
          {[-1, 1].map((side) => {
            const step = footPose(a.distance, side, walking, 72);
            const hip: XY = [side * 10, 110 + crouch + bounce];
            const ankle: XY = [
              side * (back ? 13 : 11) + step.x,
              168 - step.lift,
            ];
            const walkingKnee = elbow(hip, ankle, 31, 31, side);
            const knee =
              a.seated > 0.5
                ? ([side * 21, 144] as XY)
                : ([
                    side * 10.5 + (walkingKnee[0] - side * 10.5) * walking,
                    (hip[1] + ankle[1]) / 2 +
                      (walkingKnee[1] - (hip[1] + ankle[1]) / 2) * walking,
                  ] as XY);
            return (
              <g key={side}>
                <path
                  d={`M${hip[0]} ${hip[1]}L${knee[0]} ${knee[1]}L${ankle[0]} ${ankle[1]}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="14"
                />
                <path
                  d={`M${hip[0]} ${hip[1]}L${knee[0]} ${knee[1]}L${ankle[0]} ${ankle[1]}`}
                  fill="none"
                  stroke={style.trousers}
                  strokeWidth="11"
                />
                <path
                  d={`M${knee[0] - 3} ${knee[1]}l5 1`}
                  stroke="#ffffff"
                  strokeWidth=".7"
                  opacity=".2"
                />
                <g
                  transform={`translate(${ankle[0]} ${ankle[1]}) rotate(${step.turn * 0.32})`}
                >
                  <path
                    d={`M-6 -3Q0 -6 5 -1L${back ? 7 : 10} 2Q13 5 8 6H-7Z`}
                    fill={style.shoes}
                    stroke={ink}
                    strokeWidth="1.6"
                  />
                  <path d="M-7 5H9" stroke="#afa38c" strokeWidth="1.5" />
                </g>
              </g>
            );
          })}
          <g
            transform={`rotate(${lean} ${pivot[0]} ${pivot[1]}) translate(0 ${crouch + bounce})`}
          >
            <path
              d="M-6 47H6V65H-6Z"
              fill={style.skin}
              stroke={ink}
              strokeWidth="1.1"
            />
            <path
              d="M-8 55Q-18 56 -22 66L-17 111Q0 115 17 111L22 66Q18 56 8 55Z"
              fill={style.jacket}
              stroke={ink}
              strokeWidth="1.8"
            />
            {!back ? (
              <>
                <path d="M-7 58H7L9 110H-9Z" fill={style.shirt} />
                <path
                  d="M-7 56L-12 68L-3 73L-9 109M7 56L12 68L3 73L9 109"
                  fill="none"
                  stroke={ink}
                  strokeWidth="1.2"
                />
                <path
                  d="M-17 91L-10 89M10 89L17 91"
                  stroke={ink}
                  strokeWidth="1.1"
                />
                <path
                  d="M0 67V104"
                  stroke="#f8f1dd"
                  strokeWidth=".8"
                  opacity=".45"
                />
              </>
            ) : (
              <>
                <path
                  d="M-16 67Q0 72 16 67M0 70V109"
                  fill="none"
                  stroke={ink}
                  strokeWidth="1"
                  opacity=".5"
                />
                <path d="M-12 108H-4M4 108H12" stroke={ink} strokeWidth="1.2" />
              </>
            )}
            {style.apron && !back && (
              <g>
                <path
                  d="M-12 75H12L17 113H-17Z"
                  fill="#d1c1a0"
                  stroke={ink}
                  strokeWidth="1.2"
                />
                <path
                  d="M-9 57L-8 76M9 57L8 76"
                  stroke="#d1c1a0"
                  strokeWidth="2.8"
                />
                <path
                  d="M-7 91H7V101H-7Z"
                  fill="#bcaa87"
                  stroke="#8c7c60"
                  strokeWidth=".8"
                />
              </g>
            )}
            <g
              transform={`translate(${a.side * 0.45} ${29 + breath}) rotate(${a.nod * 0.55})`}
            >
              {style.hairStyle === "long" && (
                <path
                  d="M-15 -12Q-17 -23 0 -22Q18 -23 16 -7L18 29L-18 29Z"
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.5"
                />
              )}
              <ellipse
                cx="-12"
                cy="0"
                rx="2.5"
                ry="4.4"
                fill={style.skin}
                stroke={ink}
                strokeWidth=".9"
              />
              <ellipse
                cx="12"
                cy="0"
                rx="2.5"
                ry="4.4"
                fill={style.skin}
                stroke={ink}
                strokeWidth=".9"
              />
              <path
                d="M-12 -10Q-11 -19 0 -19Q12 -18 12 -8L10 10Q7 18 0 18Q-8 16 -11 9Z"
                fill={`url(#${id})`}
                stroke={ink}
                strokeWidth="1.2"
              />
              {back ? (
                <path
                  d="M-12 -8Q-14 -20 0 -21Q16 -20 13 -6L10 11Q0 16 -10 10Z"
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.2"
                />
              ) : (
                <path
                  d={
                    style.hairStyle === "long"
                      ? "M-13 -3Q-18 -23 1 -22Q18 -22 14 -1L9 -13Q-2 -7 -9 -9L-11 4Z"
                      : style.hairStyle === "side-part"
                        ? "M-13 2Q-18 -17 -3 -21Q12 -24 16 -10L12 3L8 -10Q-2 -4 -10 -7L-11 3Z"
                        : style.hairStyle === "cropped"
                          ? "M-13 -1Q-16 -21 0 -22Q16 -21 14 -1L11 4L9 -11Q0 -13 -9 -10L-11 4Z"
                          : "M-13 -3L-15 -11L-11 -18L-13 -23L-4 -20L2 -24L7 -20L14 -17L15 -8L12 0L8 -10Q-1 -6 -8 -10L-11 2Z"
                  }
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.2"
                />
              )}
              <path
                d="M-7 -17Q1 -20 7 -16"
                fill="none"
                stroke="#ffffff"
                strokeWidth=".8"
                opacity=".1"
              />
            </g>
          </g>
        </>
      )}
      {layer === "limbs" &&
        selectedArms.map(({ side, start, joint, goal }) => (
          <g key={side}>
            <path
              d={`M${start[0]} ${start[1]}L${joint[0]} ${joint[1]}L${goal[0]} ${goal[1]}`}
              fill="none"
              stroke={ink}
              strokeWidth="12.5"
            />
            <path
              d={`M${start[0]} ${start[1]}L${joint[0]} ${joint[1]}L${goal[0]} ${goal[1]}`}
              fill="none"
              stroke={style.jacket}
              strokeWidth="9.4"
            />
            <path
              d={`M${joint[0] - 1.5} ${joint[1] - 2}l3 1`}
              fill="none"
              stroke="#ffffff"
              strokeWidth=".7"
              opacity=".2"
            />
          </g>
        ))}
      {layer === "hands" &&
        selectedArms.map(({ side, goal, near }) => {
          const one = near && a.gesture === "one",
            open = near && ["no", "ask", "shrug"].includes(a.gesture);
          return (
            <g key={side} transform={`translate(${goal[0]} ${goal[1]})`}>
              <path
                d="M-4 -5Q0 -7 4 -3L4 4Q1 8 -3 5L-5 0Z"
                fill={style.skin}
                stroke={ink}
                strokeWidth="1"
              />
              {one && (
                <path
                  d="M0 -3V-15Q2 -18 4 -15V-2"
                  fill={style.skin}
                  stroke={ink}
                  strokeWidth="1"
                />
              )}
              {open &&
                [-3, -0.7, 1.6, 3.6].map((x, i) => (
                  <path
                    key={x}
                    d={`M${x} -1V${-10 + (i === 0 || i === 3 ? 2 : 0)}`}
                    stroke={style.skin}
                    strokeWidth="2.1"
                  />
                ))}
              {!open && (
                <path
                  d="M-1 -2Q2 -4 4 -1M-1 1Q2 -1 4 2M-1 4L2 4"
                  fill="none"
                  stroke="#866c56"
                  strokeWidth=".7"
                />
              )}
              <path
                d="M-3 1Q-7 -2 -6 -4Q-4 -6 -1 -1"
                fill={style.skin}
                stroke={ink}
                strokeWidth=".9"
              />
            </g>
          );
        })}
    </g>
  );
}
