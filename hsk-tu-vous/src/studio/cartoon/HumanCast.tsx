import type { Actor, XY } from "../../../scripts/studio/performance.mjs";
import { humanStyle } from "../../../scripts/studio/serial-cast.mjs";
import { footPose } from "../train/Cast";

const ink = "#2b2523";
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

function mixHex(hex: string, target: [number, number, number], t: number): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lerp = (a: number, c: number) =>
    Math.max(0, Math.min(255, Math.round(a + (c - a) * t)))
      .toString(16)
      .padStart(2, "0");
  return `#${lerp(r, target[0])}${lerp(g, target[1])}${lerp(b, target[2])}`;
}

function elbow(a: XY, b: XY, l1: number, l2: number, bend: number): XY {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    raw = Math.hypot(dx, dy),
    d = Math.max(0.01, Math.min(raw, l1 + l2 - 0.01));
  const ux = dx / Math.max(0.01, raw),
    uy = dy / Math.max(0.01, raw);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return [
    a[0] + ux * along + bend * uy * height,
    a[1] + uy * along - bend * ux * height,
  ];
}

/**
 * 3D-foreshortened, gravity-natural human elbow solver:
 * - Shortens projected 2D segment length when the hand sits close to the torso
 *   (foreshortening toward camera), preventing diamond "chicken wings".
 * - Chooses the elbow candidate that hangs lower (+Y) and outside the ribcage,
 *   preventing arms from folding backward across the chest.
 */
function naturalElbow(start: XY, goal: XY, side: number): XY {
  const d = Math.hypot(goal[0] - start[0], goal[1] - start[1]);
  const seg =
    d > 60 ? d * 0.505 : Math.min(30, Math.max(13.5, d * 0.53 + 2.5));
  const c1 = elbow(start, goal, seg, seg, 1);
  const c2 = elbow(start, goal, seg, seg, -1);
  const score = (c: XY) => {
    const out = c[0] * side;
    // Gravity keeps a human elbow below the shoulder whenever the hand isn't high overhead.
    const aboveShoulderPenalty =
      goal[1] >= start[1] - 18 && c[1] < start[1] + 2 ? -90 : 0;
    const spineCrossPenalty = out < 4 ? -45 : 0;
    return (
      c[1] * 2.1 +
      Math.min(24, out) * 0.55 +
      aboveShoulderPenalty +
      spineCrossPenalty
    );
  };
  return score(c1) >= score(c2) ? c1 : c2;
}

/** Builds a smoothly tapered polygon limb segment between two joints. */
function sleeveQuad(a: XY, b: XY, rA: number, rB: number): string {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = Math.max(0.01, Math.hypot(dx, dy));
  const nx = -dy / len,
    ny = dx / len;
  const p1: XY = [a[0] + nx * rA, a[1] + ny * rA];
  const p2: XY = [b[0] + nx * rB, b[1] + ny * rB];
  const p3: XY = [b[0] - nx * rB, b[1] - ny * rB];
  const p4: XY = [a[0] - nx * rA, a[1] - ny * rA];
  return `M${p1[0].toFixed(2)} ${p1[1].toFixed(2)}L${p2[0].toFixed(2)} ${p2[1].toFixed(2)}L${p3[0].toFixed(2)} ${p3[1].toFixed(2)}L${p4[0].toFixed(2)} ${p4[1].toFixed(2)}Z`;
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
    rotate([side * 17.5, 62 + crouch + bounce], lean, pivot);
  const local = (p: XY): XY => [(p[0] - a.x) / a.s, (p[1] - root) / a.s];
  const goals = [a.side > 0 ? a.far : a.near, a.side > 0 ? a.near : a.far].map(
    local,
  );
  const arms = [-1, 1].map((side, i) => {
    const start = shoulder(side),
      goal = goals[i],
      joint = naturalElbow(start, goal, side);
    return { side, start, goal, joint, near: side === a.side };
  });
  const selectedArms = arms.filter(
    (arm) => !part || arm.near === (part === "near"),
  );

  // Per-character sculptural lighting palette (warm top-left key light)
  const skinLight = mixHex(style.skin, [255, 240, 224], 0.24);
  const skinShadow = mixHex(style.skin, [106, 62, 42], 0.34);
  const jacketLight = mixHex(style.jacket, [255, 248, 232], 0.16);
  const jacketShadow = mixHex(style.jacket, [28, 30, 34], 0.26);
  const trouserShadow = mixHex(style.trousers, [24, 26, 30], 0.22);
  const hairSheen = mixHex(style.hair, [245, 228, 200], 0.26);
  const hair = style.hair;
  const skinGradId = `serial-skin-${a.id}`;
  const jacketGradId = `serial-jacket-${a.id}`;

  return (
    <g
      transform={`translate(${a.x} ${root}) scale(${a.s})`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {layer === "body" && (
        <>
          <defs>
            <linearGradient id={skinGradId} x1="0.12" y1="0.06" x2="0.92" y2="0.82">
              <stop offset="0" stopColor={skinLight} />
              <stop offset="0.52" stopColor={style.skin} />
              <stop offset="1" stopColor={skinShadow} />
            </linearGradient>
            <linearGradient id={jacketGradId} x1="0.05" y1="0.1" x2="0.95" y2="0.65">
              <stop offset="0" stopColor={jacketLight} />
              <stop offset="0.58" stopColor={style.jacket} />
              <stop offset="1" stopColor={jacketShadow} />
            </linearGradient>
          </defs>
          <ellipse cy="175" rx="25" ry="4.2" fill="#232c2c" opacity=".24" />
          {[-1, 1].map((side) => {
            const step = footPose(a.distance, side, walking, 72);
            const hip: XY = [side * 9.8, 110 + crouch + bounce];
            const ankle: XY = [
              side * (back ? 12.6 : 10.8) + step.x,
              168 - step.lift,
            ];
            const walkingKnee = elbow(hip, ankle, 31, 31, side);
            const knee =
              a.seated > 0.5
                ? ([side * 20, 144] as XY)
                : ([
                    side * 10.3 + (walkingKnee[0] - side * 10.3) * walking,
                    (hip[1] + ankle[1]) / 2 +
                      (walkingKnee[1] - (hip[1] + ankle[1]) / 2) * walking,
                  ] as XY);
            return (
              <g key={side}>
                <path
                  d={`M${hip[0]} ${hip[1]}L${knee[0]} ${knee[1]}L${ankle[0]} ${ankle[1]}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="13.4"
                />
                <path
                  d={`M${hip[0]} ${hip[1]}L${knee[0]} ${knee[1]}L${ankle[0]} ${ankle[1]}`}
                  fill="none"
                  stroke={side > 0 ? trouserShadow : style.trousers}
                  strokeWidth="10.8"
                />
                <path
                  d={`M${hip[0] - 2.2} ${hip[1] + 5}L${knee[0] - 2.2} ${knee[1]}`}
                  fill="none"
                  stroke="#fff5e4"
                  strokeWidth="1.2"
                  opacity=".12"
                />
                <g
                  transform={`translate(${ankle[0]} ${ankle[1]}) rotate(${step.turn * 0.32})`}
                >
                  <path
                    d={`M-6 -3Q0 -6.2 5.5 -1L${back ? 7.2 : 10.2} 2.2Q13 5.2 8 6H-7Z`}
                    fill={style.shoes}
                    stroke={ink}
                    strokeWidth="1.35"
                  />
                  <path d="M-6.8 5.1H9.2" stroke="#c8ba9e" strokeWidth="1.4" />
                </g>
              </g>
            );
          })}
          <g
            transform={`rotate(${lean} ${pivot[0]} ${pivot[1]}) translate(0 ${crouch + bounce})`}
          >
            {/* Neck with warm chin cast-shadow */}
            <path
              d="M-5.6 46H5.6V64H-5.6Z"
              fill={style.skin}
              stroke={ink}
              strokeWidth="1.05"
            />
            <path
              d="M-5.2 46H5.2V53Q0 56 -5.2 53Z"
              fill={skinShadow}
              opacity=".55"
            />
            {/* Sculpted jacket torso */}
            <path
              d="M-8 55Q-18.5 56 -21.5 65.5L-17.2 111.5Q0 115.5 17.2 111.5L21.5 65.5Q18.5 56 8 55Z"
              fill={`url(#${jacketGradId})`}
              stroke={ink}
              strokeWidth="1.4"
            />
            {!back ? (
              <>
                <path
                  d="M-7.2 57.5H7.2L8.8 111H-8.8Z"
                  fill={style.shirt}
                />
                {/* Soft inner shirt depth shadow under right lapel */}
                <path
                  d="M3.5 58H7.2L8.8 111H4.5Z"
                  fill="#2b2523"
                  opacity=".08"
                />
                {/* Clean tailored lapels */}
                <path
                  d="M-7.5 56L-12.2 68L-3.8 73.5L-8.8 110M7.5 56L12.2 68L3.8 73.5L8.8 110"
                  fill="none"
                  stroke={ink}
                  strokeWidth="1.1"
                />
                {/* Subtle sunlit left shoulder highlight & pockets */}
                <path
                  d="M-18.2 65Q-16 58.5 -9.5 57.5"
                  fill="none"
                  stroke="#fff5df"
                  strokeWidth="1.1"
                  opacity=".26"
                />
                <path
                  d="M-16.5 92L-10.2 90.2M10.2 90.2L16.5 92"
                  stroke={ink}
                  strokeWidth="1"
                  opacity=".75"
                />
                <path
                  d="M0 68V105"
                  stroke="#fff6e3"
                  strokeWidth=".85"
                  opacity=".45"
                />
              </>
            ) : (
              <>
                <path
                  d="M-16.5 67Q0 72 16.5 67M0 70V109"
                  fill="none"
                  stroke={ink}
                  strokeWidth="1"
                  opacity=".45"
                />
                <path d="M-12 108H-4M4 108H12" stroke={ink} strokeWidth="1.1" opacity=".7" />
              </>
            )}
            {style.apron && !back && (
              <g>
                <path
                  d="M-12.2 74H12.2L17 113.5H-17Z"
                  fill="#d5c6a7"
                  stroke={ink}
                  strokeWidth="1.1"
                />
                <path
                  d="M4 74H12.2L17 113.5H7Z"
                  fill="#8c7a5c"
                  opacity=".18"
                />
                <path
                  d="M-9 57L-8.2 75M9 57L8.2 75"
                  stroke="#d5c6a7"
                  strokeWidth="2.6"
                />
                <path
                  d="M-7 91H7V101H-7Z"
                  fill="#c2b08d"
                  stroke="#827256"
                  strokeWidth=".85"
                />
              </g>
            )}

            {/* Sculpted natively-faceless head: zero eyes, brows, nose or mouth */}
            <g
              transform={`translate(${a.side * 0.45} ${29 + breath}) rotate(${a.nod * 0.55})`}
            >
              {/* Soft flowing shoulder-length back hair for long hairstyle */}
              {style.hairStyle === "long" && (
                <path
                  d="M-15.5 -10Q-17.5 -24 0 -23.5Q17.5 -24 15.5 -9Q18.5 7 16.5 26Q13 31 9 28L9 14H-9L-9 28Q-13 31 -16.5 26Q-18.5 7 -15.5 -10Z"
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.25"
                />
              )}
              {/* Ears with soft inner shading */}
              <ellipse
                cx="-11.8"
                cy="0.5"
                rx="2.4"
                ry="4.2"
                fill={skinLight}
                stroke={ink}
                strokeWidth=".9"
              />
              <path
                d="M-12.2 -1.2Q-11 0.5 -12.1 2.2"
                fill="none"
                stroke={skinShadow}
                strokeWidth=".7"
                opacity=".55"
              />
              <ellipse
                cx="11.8"
                cy="0.5"
                rx="2.4"
                ry="4.2"
                fill={skinShadow}
                stroke={ink}
                strokeWidth=".9"
              />
              {/* Smooth 3D-lit faceless head oval */}
              <path
                d="M-11.8 -9.5Q-11 -19.2 0 -19.2Q11.5 -18.5 11.8 -8.5L10.2 9.5Q7 18.2 0 18.2Q-7.8 16.8 -10.5 9.2Z"
                fill={`url(#${skinGradId})`}
                stroke={ink}
                strokeWidth="1.15"
              />
              {/* Subtle warm forehead shadow beneath hairline */}
              {!back && (
                <path
                  d="M-10.2 -8Q-1 -4.5 9.8 -7.8Q8 -12 -1 -12.5Q-9 -12 -10.2 -8Z"
                  fill={skinShadow}
                  opacity=".22"
                />
              )}
              {back ? (
                <path
                  d="M-12.2 -8Q-14 -20.5 0 -21.5Q15.5 -20.5 13 -6L10.2 11Q0 16 -10.2 10Z"
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.15"
                />
              ) : (
                <path
                  d={
                    style.hairStyle === "long"
                      ? "M-13.2 -2Q-17.2 -22.5 0.5 -22.2Q17.5 -22 14 -0.5Q11.8 -7.5 8.5 -12.2Q-1.5 -6.5 -9.2 -9.5Q-11.5 -3 -11.2 4.5Z"
                      : style.hairStyle === "side-part"
                        ? "M-13 1.5Q-17.5 -17.5 -2.5 -21.5Q12.5 -24 15.8 -10.5Q14.5 -2 11.8 2.5Q10 -5.5 7.6 -10.5Q-2 -5.2 -9.6 -7.8L-11 2.8Z"
                        : style.hairStyle === "cropped"
                          ? "M-12.8 -0.5Q-15.5 -20.5 0 -21.5Q15.5 -20.5 13.5 -0.5L11.2 3.2Q9.8 -5.5 8.5 -10.5Q0 -12.5 -8.8 -10.2L-10.8 3.2Z"
                          : "M-13 -1.5Q-16.5 -14 -9.5 -20.5Q-1 -24.5 9 -20Q16.2 -16 14.5 -5.5Q13.5 -1 11.6 1.5Q9.8 -5.5 7.8 -10.8Q-1 -6.2 -8.6 -10.4Q-10.8 -4.5 -11 2Z"
                  }
                  fill={hair}
                  stroke={ink}
                  strokeWidth="1.15"
                />
              )}
              {/* Soft sculpted hair gloss arc */}
              <path
                d="M-7.5 -16.5Q0.5 -19.8 7.5 -15.8"
                fill="none"
                stroke={hairSheen}
                strokeWidth="1.4"
                opacity=".45"
              />
            </g>
          </g>
        </>
      )}
      {layer === "limbs" &&
        selectedArms.map(({ side, start, joint, goal }) => {
          const outline = 1.15;
          const upperOut = sleeveQuad(start, joint, 5.2 + outline, 4.4 + outline);
          const lowerOut = sleeveQuad(joint, goal, 4.4 + outline, 3.5 + outline);
          const upper = sleeveQuad(start, joint, 5.2, 4.4);
          const lower = sleeveQuad(joint, goal, 4.4, 3.5);
          const fdx = goal[0] - joint[0],
            fdy = goal[1] - joint[1],
            flen = Math.max(0.01, Math.hypot(fdx, fdy));
          const cuffCenter: XY = [
            goal[0] - (fdx / flen) * 1.2,
            goal[1] - (fdy / flen) * 1.2,
          ];
          const sleeveFill =
            side > 0 ? mixHex(style.jacket, [28, 30, 34], 0.14) : style.jacket;
          return (
            <g key={side}>
              {/* Tapered outer silhouette matching torso line weight cleanly to the wrist */}
              <path
                d={`M${(start[0] - side * 2.2).toFixed(2)} ${(start[1] - 5.2).toFixed(2)}Q${(start[0] + side * 5.4).toFixed(2)} ${(start[1] - 5.2).toFixed(2)} ${(start[0] + side * 5.4).toFixed(2)} ${(start[1] + 0.8).toFixed(2)}`}
                fill="none"
                stroke={ink}
                strokeWidth={(outline * 2).toFixed(2)}
              />
              <path d={upperOut} fill={ink} />
              <circle cx={joint[0]} cy={joint[1]} r={4.4 + outline} fill={ink} />
              <path d={lowerOut} fill={ink} />
              <circle cx={goal[0]} cy={goal[1]} r={3.5 + outline} fill={ink} />
              {/* Tapered jacket sleeve fill blending smoothly into shoulder seam */}
              <circle cx={start[0]} cy={start[1]} r="5.2" fill={sleeveFill} />
              <path d={upper} fill={sleeveFill} />
              <circle cx={joint[0]} cy={joint[1]} r="4.4" fill={sleeveFill} />
              <path d={lower} fill={sleeveFill} />
              {/* Subtle cuff peeking at wrist */}
              <circle
                cx={cuffCenter[0]}
                cy={cuffCenter[1]}
                r="3.2"
                fill={style.shirt}
                stroke={ink}
                strokeWidth=".75"
              />
              {/* Subtle sunlit outer sleeve highlight */}
              <path
                d={`M${(start[0] - 1.4).toFixed(2)} ${(start[1] + 1).toFixed(2)}L${(joint[0] - 1.4).toFixed(2)} ${joint[1].toFixed(2)}`}
                fill="none"
                stroke="#fff6e3"
                strokeWidth="1.05"
                opacity=".18"
              />
            </g>
          );
        })}
      {layer === "hands" &&
        selectedArms.map(({ side, joint, goal, near }) => {
          const one = near && a.gesture === "one",
            open =
              (near && a.gesture === "ask") ||
              ["no", "shrug"].includes(a.gesture);
          const forearmDeg =
            (Math.atan2(goal[1] - joint[1], goal[0] - joint[0]) * 180) /
            Math.PI;
          const handRot = one || open ? 0 : (forearmDeg - 90) * 0.48;
          const flipX = side < 0 ? -1 : 1;
          return (
            <g
              key={side}
              transform={`translate(${goal[0]} ${goal[1]}) rotate(${handRot.toFixed(1)}) scale(${flipX} 1)`}
            >
              {one ? (
                <>
                  {/* Clean raised index finger + tucked fist */}
                  <path
                    d="M-1 -3V-15Q1 -17.5 3 -15V-2Z"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth="1"
                  />
                  <path
                    d="M-4.2 -3.5Q0 -5.5 4.2 -2.2L4.2 3.8Q1 7.2 -3.2 4.8L-4.8 0.5Z"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth="1"
                  />
                  <path
                    d="M-2.8 0.5Q-5.8 -1.8 -4.6 -3.8Q-2.6 -4.6 -0.8 -0.8"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth=".9"
                  />
                </>
              ) : open ? (
                <>
                  {/* Outlined open fingers + palm (zero unstroked skin blobs) */}
                  {[-3, -0.8, 1.4, 3.4].map((fx, i) => (
                    <path
                      key={fx}
                      d={`M${fx - 0.8} -1V${-9.8 + (i === 0 || i === 3 ? 2.1 : 0)}Q${fx} ${-11.2 + (i === 0 || i === 3 ? 2.1 : 0)} ${fx + 0.8} ${-9.8 + (i === 0 || i === 3 ? 2.1 : 0)}V-1Z`}
                      fill={style.skin}
                      stroke={ink}
                      strokeWidth=".85"
                    />
                  ))}
                  <path
                    d="M-4.4 -2.5Q0 -4.2 4.4 -2L4.2 4.2Q1 7.5 -3.4 4.8L-4.8 0.5Z"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth="1"
                  />
                  <path
                    d="M-3.5 1.2Q-7.2 -1.2 -6.2 -3.6Q-4.5 -5.2 -2 -1.4"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth=".9"
                  />
                </>
              ) : (
                <>
                  {/* Natural relaxed / gripping hand aligned with forearm */}
                  <path
                    d="M-4.2 -4.2Q0 -6.4 4.2 -2.6L4.1 4Q1 7.4 -3.2 4.8L-4.8 0.2Z"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth="1"
                  />
                  <path
                    d="M-1 -1.5Q1.8 -3 3.8 -0.6M-1 1.2Q1.8 -0.2 3.8 2M-0.8 3.8L2.2 3.8"
                    fill="none"
                    stroke={skinShadow}
                    strokeWidth=".75"
                  />
                  <path
                    d="M-3.2 0.8Q-6.6 -1.5 -5.6 -3.6Q-3.8 -5 -1.4 -1"
                    fill={style.skin}
                    stroke={ink}
                    strokeWidth=".9"
                  />
                </>
              )}
            </g>
          );
        })}
    </g>
  );
}
