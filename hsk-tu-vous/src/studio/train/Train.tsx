import { FONT, HANZI_FONT, LIVE, clamp01 } from "../../live-event/theme";
import type { Shot } from "../Stage";
import { ease as carry, LENS } from "../../../scripts/studio/performance.mjs";
import { Cast, arc, between, mix, tween, type XY } from "./Cast";
import { Cabin, Foreground, Paint } from "./World";
import { Bag, Platform, Ticket } from "./Props";
type Stage = { shot: Shot; f: number };
const ease = (f: number, s: number, length: number) => tween(f, s, s + length);
function Board({ f, shot }: Stage) {
  const u = tween(f, 0, shot.to - 2);
  const x = 201 + 465 * u;
  const rise = ease(f, 13, 8) + ease(f, 22, 8) + ease(f, 32, 9);
  const y = 1270 - rise * 47;
  const s = 5.15 - 0.67 * u;
  const d = (x - 201) / s;
  const walk = arc(f, -10, shot.to + 8) ** 0.45;
  const swing = Math.cos(d * 0.19);
  const bag: XY = [x - 124 + 21 * swing, y - 198 + 10 * swing];
  return (
    <>
      <Platform open={ease(f, 8, 20)} />
      <Cast
        id="panda"
        x={x}
        y={y}
        s={s}
        f={f}
        walk={walk}
        distance={d}
        look={1.7}
        up={-1.1}
        nod={-3 + swing * 4}
        tilt={5 * walk}
        left={bag}
        right={between(
          [x + 152, y - 138 + 35 * swing],
          [870, y - 274],
          ease(f, 28, 10),
        )}
        prop={<Bag at={bag} spin={swing * 9} />}
      />
    </>
  );
}

function Carriage({ shot, f }: Stage) {
  const m = shot.marks!;
  const first = m.board !== undefined;
  const t = first ? f - m.depart : f + m.join;
  const travel =
    t < 0 ? 0 : t < 64 ? t * t * 0.068 : 278.528 + (t - 64) * 8.704;
  const ride = t < 0 ? 0 : Math.sin(t * 0.17) * 1.85 + Math.sin(t * 0.41) * 0.7;
  const arrive = first ? tween(f, m.seat - 6, m.ask - 9) : 1;
  const seat = first ? ease(f, m.sit - 6, 18) : 1;
  const pivot = first ? tween(f, m.turn - 4, m.sit + 2) : 1;
  const deposit = first ? tween(f, m.bag, m.release + 5) : 1;
  const held = first ? 1 - ease(f, m.release + 5, 6) : 0;
  const sink = seat * (12 + (first ? 9 * arc(f, m.sit + 5, m.sit + 23) : 0));
  const px = mix(11, 392, arrive) - 76 * pivot;
  const py = 1369 - seat * 196 + sink + ride;
  const ps = 5.24 - seat * 0.42;
  const steps = (px - 11) / ps;
  const walk = first
    ? (1 - ease(f, m.approach + 8, 18)) * ease(f, m.seat - 6, 16) +
      arc(f, m.turn - 4, m.sit)
    : 0;
  const begin = first ? m.arrive : m.challenge;
  const entering = first ? tween(f, m.crane - 12, m.claim + 7) : 1;
  const leaving = first ? 0 : tween(f, m.leave - 2, m.home + 13);
  const cx = 1400 - entering * 681 + leaving * 600;
  const cs = 6.3;
  const reach = first
    ? 0
    : tween(f, m.reach, m.draw + 3) * (1 - tween(f, m.pocket - 4, m.sorry - 6));
  const get = first ? 0 : tween(f, m.pocket - 2, m.sorry - 6);
  // The pocket hides the paper until the paw has lifted all of it clear.
  const drawn = clamp01(get / 0.58);
  const upright = tween(get, 0.5, 1);
  const wave = first
    ? 0
    : tween(f, m.wave - 6, m.wave + 15) *
      (1 - tween(f, m.reach - 7, m.draw + 10));
  const bow = first
    ? 0
    : arc(f, m.sorry - 4, m.courtesy + 14) + arc(f, m.nod - 12, m.soften + 9);
  const point = first
    ? 0
    : ease(f, m.point + 3, 20) * (1 - ease(f, m.sign + 14, 14));
  const surprise = first ? ease(f, m.claim, 9) : 1 - ease(f, m.reach, 12);
  const smiles = first
    ? ease(f, m.reply + 6, 16) * (1 - ease(f, m.crane, 10))
    : ease(f, m.laugh, 12);
  const grip: XY = [
    px - 146 + 14 * Math.cos(steps * 0.19) * walk,
    py - 229 + walk * 9 * Math.sin(steps * 0.2),
  ];
  const bag: XY = between(grip, [165, 1177], deposit);
  const slip: XY = [bag[0] + 20, bag[1] + 105];
  const low: XY = [px - ps * 22, py - ps * 18];
  const show: XY = [px - 118, py - 114];
  const hand: XY = first
    ? between(low, bag, held)
    : between(between(low, slip, reach), show, get);
  const ask = first
    ? ease(f, m.approach + 7, 21) * (1 - ease(f, m.invite + 5, 17))
    : 0;
  const right: XY = [
    px + 129 + ask * 64 + point * 51,
    py - 95 - ask * 103 - point * 366 - arc(f, begin, begin + 17) * 15,
  ];
  const a = shot.action;
  const amp = shot.speech[f - shot.from] ?? 0;
  const talk = (...actions: string[]) => (actions.includes(a) ? amp : 0);
  const distance = first ? (1400 - cx) / cs : (cx - 719) / cs;
  const walkC = first
    ? arc(f, m.crane - 16, m.claim + 12) ** 0.45
    : arc(f, m.leave - 6, m.home + 19) ** 0.45;
  const dismiss = first ? 0 : arc(f, m.apology - 5, m.leave + 9);
  const laugh = first ? 0 : arc(f, m.laugh - 3, m.apology + 3);
  const study = first
    ? 0
    : tween(f, m.check, m.four) * (1 - ease(f, m.laugh, 11));
  const reveal = first ? 0 : ease(f, m.number, 7);
  const claim = first ? tween(f, m.claim - 6, m.doubt - 6) : 1;
  const indicate = first ? claim : 1 - tween(f, m.wave, m.reach);
  const craneY = 1360 + ride + 4 * walkC * Math.cos(distance * 0.33);
  const flap = first ? 0 : wave * Math.sin((f - m.wave) * 0.43);
  const card: XY = [
    cx - 182 + study * 6 + flap * 21 + leaving * 304,
    craneY -
      217 -
      claim * 68 -
      wave * 62 +
      flap * 38 -
      study * 40 +
      dismiss * 51,
  ];
  const fold: XY = [
    cx + 125 - indicate * 398,
    craneY - 126 - indicate * 66 - study * 40,
  ];
  const hop = first ? arc(f, m.smile, m.reply) : 0;
  // The rabbit gets up, waves and hops down the aisle before the crane enters.
  const rise = first ? ease(f, m.depart - 3, 8) : 0;
  const go = first ? clamp01((f - m.depart - 2) / (m.crane - m.depart - 9)) : 0;
  const bound = Math.abs(Math.sin(Math.PI * 3 * go));
  const rx = 750 + 590 * go;
  const gaze = first
    ? mix(1.65, -1.32, seat) * (1 - surprise) + surprise * 1.35
    : 1.42 - reach * 3 + flap * 0.56 - 2.9 * ease(f, m.home, 19);
  const amused = first ? 0 : arc(f, m.laugh, m.leave);
  return (
    <>
      <Cabin f={f} travel={travel} sink={sink} />
      <clipPath id="pocket">
        <rect x={-900} y={-900} width={3000} height={900 + bag[1] + 100} />
      </clipPath>
      {first && f < m.crane - 6 && (
        <>
          <ellipse
            cx={rx}
            cy={1356}
            rx={128 - 34 * bound}
            ry={18 - 5 * bound}
            fill="#221420"
            opacity={0.27 * rise}
          />
          <Cast
            id="rabbit"
            f={f}
            s={4.58}
            x={rx}
            y={mix(1183 - 10 * hop + ride, 1352, rise) - 82 * bound}
            shadow={rise < 0.05}
            look={-1.52}
            nod={-3 + Math.sin(f * 0.105) * 1.7 + hop * 9}
            up={-0.7}
            seated={1 - rise}
            tilt={9 * rise * Math.cos(Math.PI * 3 * go)}
            crouch={6 * rise * (1 - bound)}
            expression={f >= m.smile + 4 ? "happy" : "calm"}
            eyesClosed={hop * 0.91}
            voice={talk("reply", "invite")}
            left={
              rise > 0.05
                ? [rx - 104, 1352 - 82 * bound - 148]
                : between(
                    [642, 1091],
                    [547, 1043],
                    arc(f, m.reply - 3, m.drop + 20),
                  )
            }
            right={between(
              [856, 1067 + hop * 12],
              [rx + 128, 1352 - 82 * bound - 318 + 24 * Math.sin(f * 0.9)],
              rise,
            )}
          />
        </>
      )}
      <ellipse
        cx={bag[0]}
        cy={1366}
        rx={131}
        ry={22}
        fill="#221420"
        opacity={0.13 + 0.3 * deposit}
      />
      {!held && <Bag at={bag} open={reach} />}
      <Cast
        id="panda"
        x={px}
        y={py}
        s={ps}
        f={f}
        distance={steps}
        walk={walk}
        seated={seat}
        left={hand}
        right={right}
        tilt={walk * 3 - 19 * reach + 4 * ask + 2 * bow - 6 * surprise}
        crouch={
          reach * 12 + bow * 6 + (first ? 3 * arc(f, m.sit - 16, m.sit + 8) : 0)
        }
        look={gaze}
        up={reach * 1.6 - point * 2 + bow * 1.1}
        nod={-ask * 7 - 14 * reach + 11 * bow + 3 * smiles - 6 * point}
        expression={
          surprise > 0.48
            ? "surprise"
            : smiles > 0.6 || bow > 0.35
              ? "happy"
              : "calm"
        }
        eyesClosed={Math.max(
          bow * 0.88,
          first
            ? arc(f, m.sit, m.sit + 23) * 0.83
            : arc(f, m.home + 14, m.home + 40),
        )}
        voice={talk(
          "ask",
          "wait",
          "sorry",
          "courtesy",
          "three",
          "sign",
          "explain",
        )}
        prop={
          held ? (
            <Bag at={bag} spin={(1 - deposit) * Math.sin(steps * 0.18) * 10} />
          ) : !first && f >= m.pocket - 2 ? (
            <g clipPath={drawn < 1 ? "url(#pocket)" : undefined}>
              <Ticket
                at={hand}
                front
                no="03"
                angle={mix(-176, -9, upright)}
                scale={0.72 + 0.1 * upright}
              />
            </g>
          ) : null
        }
      />
      {(!first || f >= m.arrive) && (
        <Cast
          id="crane"
          f={f}
          s={cs}
          x={cx}
          y={craneY}
          face={leaving > 0.11 ? 1 : -1}
          left={leaving > 0.11 ? card : fold}
          right={leaving > 0.11 ? undefined : card}
          distance={distance}
          walk={walkC}
          tilt={-4 * indicate - 11 * study - 14 * dismiss + 4 * walkC}
          look={1.04}
          up={study * 1.5 - 1.4 * point}
          nod={
            -6 * wave +
            22 * study +
            15 * dismiss +
            7 * laugh * Math.sin(f * 0.7)
          }
          crouch={5 * dismiss + 3 * Math.sin(f * 0.72) * laugh}
          eyesClosed={Math.max(amused * 0.85, dismiss * 0.88)}
          expression={
            laugh > 0.15 || dismiss > 0.2
              ? "happy"
              : study > 0.4
                ? "surprise"
                : wave > 0.1
                  ? "worry"
                  : "calm"
          }
          voice={talk("apology")}
          prop={
            <Ticket
              at={card}
              angle={-13 + flap * 27 + study * 14 + leaving * 19}
              front={reveal > 0.46}
              grip={leaving > 0.11 ? -1 : 1}
              no="04"
              scale={0.9 - 0.68 * Math.sin(reveal * Math.PI)}
            />
          }
        />
      )}
      <path d="M-61 340H217L756 1369L498 1408Z" opacity=".055" fill="#fff4a6" />
      {Array.from({ length: 13 }, (_, i) => (
        <circle
          key={i}
          cx={126 + ((i * 29) % 624) + 27 * Math.cos(t * 0.04 + i)}
          cy={514 + ((i * 103) % 829) + 18 * Math.sin(f * 0.06 + i)}
          r={1.7 + (i % 3) * 0.7}
          opacity={0.25 + 0.17 * Math.sin(t * 0.06 + i)}
          fill="#fff7bc"
        />
      ))}
    </>
  );
}

/** The carriage lens, carried from aim to aim (framing.json) without a cut. */
function lensOf(shot: Shot, f: number) {
  const other = shot.choices && shot.angle !== shot.choices[0];
  const path = shot.path!.map((p, i) => ({
    from: p.from,
    // The second choice an editor can compare: wider, or closer if it is wide.
    aim:
      other && i === shot.path!.length - 1
        ? p.aim[2] > 1.16
          ? [505, 948, 1.05]
          : [p.aim[0], p.aim[1], p.aim[2] * 1.2]
        : p.aim,
  }));
  const [x, y, z] = [0, 1, 2].map((k) =>
    carry(
      path.map((p) => ({ from: p.from, value: p.aim[k] })),
      f,
      LENS,
    ),
  );
  return { x, y, z };
}
// Crown of the actor who speaks, in carriage units.
const crowns: Record<string, number> = {
  ask: 855,
  reply: 697,
  sorry: 730,
  three: 730,
  explain: 730,
  apology: 790,
};
type LensNow = ReturnType<typeof lensOf>;
function Line({
  shot,
  f,
  lens,
  start = shot.at,
  leave = 0,
}: {
  shot: Pick<Shot, "at" | "action" | "bubble" | "pinyin">;
  f: number;
  lens: LensNow;
  start?: number;
  leave?: number;
}) {
  const age = f - start;
  if (!shot.bubble || age < 0) return null;
  const crown = 975 + lens.z * ((crowns[shot.action] ?? 730) - lens.y);
  const left = LIVE.layout.stageLeftPx;
  const pop = clamp01(age / 12) ** 0.6;
  return (
    <div
      style={{
        position: "absolute",
        // Under the carriage number when it is in view, close to the speaker.
        top: Math.max(lens.z < 1.16 ? 470 : 376, Math.min(900, crown - 232)),
        left,
        width: 1080 - left - LIVE.layout.stageRightPx,
        display: "flex",
        justifyContent: "center",
        opacity: Math.min(clamp01(age / 7), 1 - leave),
      }}
    >
      <div
        style={{
          padding: "12px 40px 16px",
          textAlign: "center",
          borderRadius: "44px 44px 44px 12px",
          border: "4px solid #493033",
          background: "#fffbec",
          boxShadow: "0 10px 0 #43282149",
          transform: `scale(${(0.92 + 0.08 * pop) * (1 - 0.05 * leave)})`,
        }}
      >
        <div
          style={{
            fontFamily: HANZI_FONT,
            color: "#17364a",
            fontSize: 74,
            lineHeight: 1.15,
            fontWeight: 820,
          }}
        >
          {shot.bubble}
        </div>
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 750,
            fontSize: 43,
            color: "#a23720",
            marginTop: 2,
          }}
        >
          {shot.pinyin}
        </div>
      </div>
    </div>
  );
}
function TrainText({ shot, f, lens }: Stage & { lens: LensNow }) {
  const a = shot.action;
  const current = shot.pages.find((p) => p.from <= f && p.to > f);
  const words = shot.words.filter(
    (w) =>
      current &&
      w.frame >= current.from &&
      w.frame < current.to &&
      !/[㐀-鿿]/u.test(w.text),
  );
  const left = LIVE.layout.stageLeftPx,
    width = 1080 - left - LIVE.layout.stageRightPx;
  return (
    <>
      {shot.before && f - shot.from < 8 && (
        <Line
          shot={shot.before}
          f={f}
          lens={lens}
          leave={(f - shot.from) / 8}
        />
      )}
      <Line
        shot={shot}
        f={f}
        lens={lens}
        start={
          a === "explain"
            ? shot.words.find((w) => w.text.includes("不好意思"))?.frame
            : undefined
        }
      />
      <div
        style={{
          position: "absolute",
          left,
          top: 1383,
          width,
          height: 127,
          display: "grid",
          placeItems: "center",
          textAlign: "center",
          fontFamily: FONT,
          fontSize: words.map((w) => w.text).join(" ").length > 36 ? 42 : 51,
          fontWeight: 760,
          letterSpacing: "-.018em",
          lineHeight: 1.14,
          color: "#fffcf2",
          textShadow: "0 2px 5px #152237,0 4px 12px #140e25",
        }}
      >
        <div>
          {words.map((w, i) => (
            <span
              key={i}
              style={{
                color:
                  f >= w.frame && f < (words[i + 1]?.frame ?? shot.to)
                    ? "#ffdc81"
                    : undefined,
              }}
            >
              {w.text}{" "}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
export function Train(props: Stage) {
  const { f, shot } = props;
  const lens = lensOf(shot, f);
  const { x, y, z } = lens;
  const board = shot.action === "board";
  const near =
    board && shot.choices && shot.angle !== shot.choices[0] ? 1.2 : 1;
  const walk = tween(f, 0, 47);
  // The door picture dissolves into the carriage behind it.
  const leaving = shot.before?.action === "board" ? shot.before : null;
  const veil = leaving ? 1 - tween(f, shot.from, shot.from + 14) : 0;
  const view = (inside: boolean) =>
    inside
      ? `translate(507 975) scale(${z}) translate(${-x} ${-y})`
      : `translate(507 975) scale(${(1.05 + 0.05 * walk) * near}) translate(${-(396 + 182 * walk)} ${-(997 - 70 * walk)})`;
  return (
    <>
      <svg
        width="1080"
        height="1920"
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0 }}
      >
        <Paint />
        {!board && (
          <>
            <g transform={view(true)}>
              <Carriage {...props} />
            </g>
            <Foreground shift={(z - 1.05) * 900} f={f} />
          </>
        )}
        {(board || veil > 0) && (
          <g opacity={board ? 1 : veil}>
            <g transform={view(false)}>
              <Board
                f={f}
                shot={leaving ? { ...shot, to: leaving.to } : shot}
              />
            </g>
          </g>
        )}
        <rect width="1080" height="1920" fill="url(#shade)" />
        <rect width="1080" height="1920" fill="url(#scrim)" />
      </svg>
      <TrainText {...props} lens={lens} />
    </>
  );
}
