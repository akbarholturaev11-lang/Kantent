import { Img, staticFile } from "remotion";
import { Actor } from "./Actor";
import { Location, Table, frameBox } from "./Location";
import { stepSpring } from "./liquid-glass/spring";
import { LIVE, FONT, HANZI_FONT, easeOut, clamp01 } from "../live-event/theme";

export type Shot = {
  id: string;
  action: string;
  angle: string;
  title: string;
  bubble: string;
  pinyin?: string;
  from: number;
  at: number;
  to: number;
  speech: number[];
  words: { text: string; frame: number }[];
  pages: { from: number; to: number }[];
};
export type Scene = {
  shot: Shot;
  cast: string[];
  image: string | null;
  set: string;
  f: number;
};
const paper = "#fffae9",
  ink = "#242637",
  teal = "#177875",
  gold = "#ffbf55";
function Cafe({ shot, cast, f }: Scene) {
  const a = shot.action,
    t = Math.max(0, f - shot.at),
    p = easeOut(t / 12),
    breathe = Math.sin(f / 10) * 4;
  const server = shot.angle === "reverse",
    close = shot.angle === "speaker",
    stuck = a === "stuck";
  const speaking = [
    "speak",
    "option",
    "demand",
    "repeat",
    "settle",
    "call",
  ].includes(a);
  const mood = stuck
    ? t < 7
      ? "talk"
      : "wrong"
    : a === "think"
      ? "loading"
      : a === "understand"
        ? "correct"
        : speaking
          ? "talk"
          : "idle";
  const words = ["чай", "чашка", "вода", "ещё", "можно"];
  const shelf = ["pick", "shelf", "sort", "combine"].includes(a);
  const insert =
    shot.angle === "insert" || (a === "link" && shot.angle === "wide");
  const notebook = ["read", "close"].includes(a);
  const haveBill =
    ["bill", "serve", "settle"].includes(a) && cast[1] === "monkey";
  return (
    <svg
      viewBox={frameBox}
      width="100%"
      height="100%"
      style={{ fontFamily: FONT }}
    >
      <Location f={f} shot={shot} />
      {!insert && (
        <>
          <Actor
            f={f}
            shot={shot}
            id={cast[1]}
            mood={
              a === "freeze" || a === "coins"
                ? "wrong"
                : a === "serve"
                  ? "correct"
                  : "idle"
            }
            x={server ? 532 : close ? 685 : 608}
            h={server ? 560 : close ? 337 : 455}
            y={690 + (a === "freeze" ? -38 * Math.sin(Math.PI * p) : breathe)}
            tilt={a === "freeze" ? -9 * p : a === "serve" ? -5 * p : 0}
          />
          <Actor
            f={f}
            shot={shot}
            id={cast[0]}
            mood={mood}
            wave={
              a === "call"
                ? (-108 + 21 * Math.sin(t * 0.42)) * easeOut(t / 7)
                : 0
            }
            x={close ? 301 : server ? 146 : 222}
            y={693 + (stuck ? 13 * p : breathe)}
            h={close ? 574 : server ? 330 : 466}
            tilt={
              a === "call"
                ? Math.sin(t * 0.4) * 6
                : stuck
                  ? -8 * p
                  : a === "finish"
                    ? 6 * (1 - p)
                    : 0
            }
          />
        </>
      )}
      {a === "call" && (
        <g
          stroke="#b53b29"
          strokeWidth="13"
          strokeLinecap="round"
          transform={`translate(334 482) rotate(${Math.sin(t * 0.45) * 18})`}
        >
          <path d="M0 0l33 -27M13 34l52 -8M17 67l30 12" />
        </g>
      )}
      <Table y={608} />
      <ellipse
        cx="223"
        cy="680"
        rx="146"
        ry="41"
        fill={paper}
        stroke="#d1cab9"
        strokeWidth="8"
      />
      <ellipse
        cx="223"
        cy="680"
        rx="101"
        ry="24"
        fill="none"
        stroke="#e7dec7"
        strokeWidth="4"
      />
      <path
        d="M112 642l215 59M112 630l218 62"
        stroke="#5f3927"
        strokeLinecap="round"
        strokeWidth="8"
      />
      <g transform={`translate(${449} 641)`}>
        <ellipse rx="71" ry="19" fill="#5f3325" opacity=".5" />
        <ellipse
          cx="47"
          cy="-41"
          rx="27"
          ry="21"
          fill="none"
          stroke={paper}
          strokeWidth="14"
        />
        <path d="M-55 -75H55Q55 8 0 7Q-55 8 -55 -75" fill={paper} />
        <ellipse
          cy="-74"
          rx="54"
          ry="13"
          fill="#60321e"
          stroke={paper}
          strokeWidth="8"
        />
        <path
          d={`M0 -96q${22 * Math.sin(f / 6)} -19 0 -44t3 -38`}
          fill="none"
          stroke="white"
          strokeWidth="7"
          opacity=".68"
        />
      </g>
      {a === "serve" && !haveBill && (
        <g transform={`translate(${717 - 150 * p} 670)`}>
          <path
            d="M-51 -132H51L39 0H-39Z"
            fill="#e3fcff"
            stroke="#9acccf"
            strokeWidth="5"
          />
          <path d="M-41 -91H41L34 -6H-34Z" fill="#8ad5ee" />
        </g>
      )}
      {haveBill && (
        <g
          transform={
            insert
              ? `translate(${504 - 96 * p} ${420 + 30 * p}) rotate(${12 - 10 * p}) scale(1.91)`
              : `translate(${659 - 248 * p} ${546 + 76 * p}) rotate(${13 - 22 * p}) scale(.92)`
          }
        >
          <rect x="-78" y="-126" width="156" height="233" rx="9" fill={paper} />
          <text
            y="-76"
            fill={ink}
            fontWeight="800"
            textAnchor="middle"
            fontSize="31"
          >
            СЧЁТ
          </text>
          <path
            d="M-54 -47h108 M-54 -21h79 M-54 5h108M-54 53h108"
            stroke="#937f64"
            strokeWidth="7"
          />
        </g>
      )}
      {a === "coins" &&
        [0, 1, 2].map((i) => (
          <g
            key={i}
            transform={`translate(${522 - 80 * i} ${371 + 230 * easeOut((t - 4 * i) / 13)})`}
          >
            <circle r="45" fill={gold} stroke="#a46014" strokeWidth="7" />
            <text textAnchor="middle" y="19" fontSize="50" fill="#82460b">
              ¥
            </text>
          </g>
        ))}
      {notebook && (
        <g
          transform={`translate(401 466) scale(${a === "close" ? 1 - 0.27 * p : 1})`}
        >
          <path
            d="M-301 -140Q-165 -183 0 -119Q158 -180 301 -140V149Q151 97 0 160Q-170 102 -301 149Z"
            fill={paper}
            stroke={teal}
            strokeWidth="15"
          />
          <path d="M0 -119V160" stroke="#DCD5BB" strokeWidth="6" />
          {[-200, 67].map((x) => (
            <path
              key={x}
              d={`M${x} -63h136m-136 41h154m-154 41h104m-104 41h140`}
              stroke={teal}
              strokeWidth="12"
            />
          ))}
          {a === "close" && (
            <g transform={`scale(${p} 1)`}>
              <rect
                x="-312"
                y="-166"
                width="624"
                height="335"
                rx="15"
                fill="#bb4b2d"
                stroke={ink}
                strokeWidth="7"
              />
              <path d="M-273 -164V167" stroke="#77301c" strokeWidth="12" />
              <path
                d="M-50 -43 Q-25 -62 0 -39 Q25 -62 50 -43 V38 Q25 23 0 45 Q-25 23 -50 38Z"
                fill={paper}
              />
              <path d="M0 -39V44" stroke="#bb4b2d" strokeWidth="6" />
            </g>
          )}
        </g>
      )}
      {shelf && (
        <g transform={`translate(0 ${30 * (1 - p)})`}>
          <rect
            x="36"
            y="352"
            width="744"
            height="330"
            rx="28"
            fill="#643523"
          />
          <path d="M38 507H778" stroke="#c68956" strokeWidth="16" />
          {words.map((w, i) => {
            const active = a === "pick" && t > i * 5;
            return (
              <g
                key={w}
                transform={`translate(${i < 3 ? 172 + 232 * i : 291 + 235 * (i - 3)} ${(i < 3 ? 431 : 597) - (active ? 17 : 0)})`}
              >
                <rect
                  x="-104"
                  y="-53"
                  width="208"
                  height="106"
                  rx="14"
                  fill={active ? gold : paper}
                />
                <text
                  y="14"
                  textAnchor="middle"
                  fontSize="40"
                  fontWeight="800"
                  fill={ink}
                >
                  {w}
                </text>
              </g>
            );
          })}
          {a === "combine" && (
            <g transform={`translate(408 ${688 - 195 * p})`}>
              <rect
                x="-320"
                y="-72"
                width="640"
                height="144"
                rx="32"
                fill={teal}
              />
              <text
                y="16"
                fontSize="49"
                fontWeight="800"
                textAnchor="middle"
                fill="white"
              >
                Можно ещё чая?
              </text>
            </g>
          )}
        </g>
      )}
      {a === "timer" && (
        <g>
          <circle
            cx="412"
            cy="485"
            r="168"
            fill={ink}
            stroke={gold}
            strokeWidth="15"
          />
          <path
            d="M412 485V350M412 485l96 38"
            stroke={paper}
            strokeWidth="16"
            strokeLinecap="round"
            transform={`rotate(${p * 30} 412 485)`}
          />
        </g>
      )}
      {(a === "comment" || a === "link") && (
        <g transform={`translate(405 ${506 - 40 * p})`}>
          <rect
            x="-183"
            y="-183"
            width="366"
            height="366"
            rx="100"
            fill={teal}
            stroke={paper}
            strokeWidth="12"
          />
          {a === "comment" ? (
            <path d="M-118 -79h236v150H-28l-56 51V71h-34Z" fill={paper} />
          ) : (
            <g
              fill="none"
              stroke="white"
              strokeWidth="26"
              transform="rotate(-38)"
            >
              <rect x="-139" y="-58" width="156" height="116" rx="58" />
              <rect x="-17" y="-58" width="156" height="116" rx="58" />
            </g>
          )}
          {a === "comment" && (
            <text
              y="19"
              textAnchor="middle"
              fill={ink}
              fontSize="64"
              fontWeight="900"
            >
              {"HSK".slice(0, Math.floor(t / 3) + 1)}
            </text>
          )}
        </g>
      )}
    </svg>
  );
}

function Desk({ shot, cast, image, f }: Scene) {
  const a = shot.action,
    t = f - shot.at,
    p = easeOut(t / 12);
  const details = shot.angle === "insert",
    bad = a === "overflow" || a === "edge";
  const result = ["result", "next", "retry"].includes(a);
  const n =
    bad || result || a === "margin"
      ? 3
      : a === "one"
        ? 1
        : a === "two"
          ? 2
          : a === "three"
            ? 3
            : 0;
  const writing = ["one", "two", "three", "overflow"].includes(a),
    progress = writing ? clamp01(t / Math.min(15, shot.to - shot.at - 1)) : 1;
  const x = bad ? 75 : 0,
    shift = a === "next" ? -180 * p : a === "retry" ? -180 : 0;
  const sx = details ? 1 : 0.73,
    lengths = [168, 121, 254];
  const row = Math.max(n - 1, 0),
    tipX = x + lengths[row] * (progress - 0.5);
  return (
    <>
      <svg viewBox={frameBox} width="100%" height="100%">
        <Location f={f} shot={shot} desk />
        <Table y={486} />
        {!(writing && details) && (
          <Actor
            f={f}
            shot={shot}
            id={cast[0]}
            x={details ? 155 : a === "product" ? 137 : 404}
            h={details ? 213 : 405}
            y={details ? 215 : 534}
            mood={
              bad
                ? "wrong"
                : result
                  ? "proud"
                  : a === "product"
                    ? "talk"
                    : "idle"
            }
            tilt={bad ? -9 * p : 4 * Math.sin(f / 20)}
          />
        )}
        {a !== "product" && (
          <g
            transform={`translate(${408 + shift} ${details ? 442 : 589}) scale(${sx})`}
          >
            <rect x="-750" y="-235" width="1500" height="507" fill={paper} />
            {[-2, -1, 0, 1, 2].map((i) => (
              <path
                key={i}
                d={`M${i * 322 - 161} -235v507`}
                stroke="#76abc3"
                strokeWidth="5"
              />
            ))}
            <path
              d="M-750 -161h1500 M-750 161h1500"
              stroke="#76abc3"
              strokeWidth="5"
            />
            {["center", "locate"].includes(a) && (
              <g opacity={a === "center" ? 1 : 0.3 * p}>
                <path
                  d="M0 -161v322 M-161 0h322"
                  stroke={teal}
                  strokeDasharray="9 9"
                  strokeWidth="3"
                />
                <circle r={11 + 6 * Math.sin(f / 6)} fill="#ce443d" />
              </g>
            )}
            {lengths.slice(0, n).map((len, i) => (
              <path
                key={i}
                d={`M${x - len / 2} ${i * 77 - 77}h${len * (i === row ? progress : 1)}`}
                stroke={bad && i === 2 ? "#ce443d" : ink}
                strokeWidth="18"
                strokeLinecap="round"
              />
            ))}
            {a === "margin" &&
              [-1, 1].map((i) => (
                <rect
                  key={i}
                  x={i < 0 ? -156 : 138}
                  width="18"
                  y="-125"
                  height={250 * p}
                  fill={teal}
                  rx="8"
                />
              ))}
            <g
              transform={`translate(${result ? 322 : writing ? tipX : a === "locate" ? 145 * (1 - p) : x} ${writing ? row * 77 - 77 : -10}) rotate(34)`}
            >
              <path
                d="M-23 -51V-268H23V-51L0 0Z"
                fill="#ffc041"
                stroke="#744024"
                strokeWidth="5"
              />
              <path d="M-22 -51H22L0 0Z" fill="#fad9ac" />
              <path d="M-8 -20H8L0 0Z" fill={ink} />
              <rect
                x="-23"
                y="-293"
                width="46"
                height="37"
                rx="6"
                fill="#dc5353"
              />
              <rect x="-23" y="-255" width="46" height="20" fill="#c6d6e0" />
              {writing && (
                <g transform="translate(8 -116) rotate(-34)">
                  <path
                    d="M24 -34 Q99 -83 162 -69 T780 -52 L780 108 Q289 -52 54 22Z"
                    fill="#29241F"
                  />
                  <ellipse rx="53" ry="46" fill="#29241F" />
                  <path
                    d="M-24 7Q-14 15 -11 30 M-3 3Q8 12 9 28"
                    stroke="#72665E"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </g>
          </g>
        )}
      </svg>
      {a === "product" && image && (
        <Img
          src={staticFile(image)}
          style={{
            position: "absolute",
            width: 510,
            height: 510,
            left: 386,
            top: 743,
            borderRadius: 34,
            transform: `translateY(${(1 - p) * 72}px) rotate(${(1 - p) * 7}deg)`,
          }}
        />
      )}
    </>
  );
}

export function StoryStage(scene: Scene) {
  const { shot, f } = scene;
  const active = shot.pages.find((p) => p.from <= f && f < p.to);
  const page = active
    ? shot.words.filter(
        (w) =>
          w.frame >= active.from &&
          w.frame < active.to &&
          !/[㐀-鿿]/u.test(w.text),
      )
    : [];
  const emphasis = page.filter((w) => w.frame <= f).length - 1;
  const age = f - shot.at;
  const bubble =
    shot.bubble && !["comment", "link", "product"].includes(shot.action);
  // Closed-form evaluation from the cue. There is no animation clock to
  // drift between a still, a parallel render worker and a resumed clip.
  const spring = { x: 0, v: 0 };
  stepSpring(spring, 1, 23, 0.76, Math.max(age, 0) / 30);
  const left = LIVE.layout.stageLeftPx,
    width = 1080 - left - LIVE.layout.stageRightPx;
  const tokens = shot.title.split(" ");
  const night = "#100f23";
  return (
    <>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        {scene.set === "desk" ? <Desk {...scene} /> : <Cafe {...scene} />}
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, #0c0b1d55, #15102888 21%, transparent 37%, transparent 68%, #150f20af 73%, #110b1f33 89%),radial-gradient(ellipse 77% 61% at 47% 52%,transparent 53%,#130c2480 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: LIVE.layout.headlineTopPx,
          left,
          width,
          height: 157,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FONT,
          textAlign: "center",
          fontSize:
            shot.title.length > 23 ? 59 : shot.title.length > 15 ? 69 : 79,
          fontWeight: 850,
          lineHeight: 1.04,
          letterSpacing: "-.035em",
          color: paper,
          textShadow: "0 5px 16px #1b091ab8",
        }}
      >
        <div>
          {tokens.map((token, i) => (
            <span
              key={i}
              style={{
                display: "inline-block",
                transform: `translateY(${11 * (1 - easeOut((age - i) / 6))}px)`,
                color: i === tokens.length - 1 ? "#ffda82" : paper,
              }}
            >
              {token}
              {i < tokens.length - 1 ? "\u00a0" : ""}
            </span>
          ))}
        </div>
      </div>
      {bubble && age >= 0 && (
        <div
          style={{
            position: "absolute",
            left,
            top: 522,
            width,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              position: "relative",
              textAlign: "center",
              color: night,
              whiteSpace: "nowrap",
              fontFamily: shot.pinyin ? HANZI_FONT : FONT,
              fontWeight: 820,
              fontSize: shot.pinyin ? 72 : shot.bubble.length > 14 ? 49 : 62,
              padding: "10px 34px 14px",
              lineHeight: 1.11,
              borderRadius: 49,
              border: "3px solid #fffdecdb",
              background:
                "linear-gradient(160deg,#fffffffe,#fff5dfeb 48%,#fae4bcd9)",
              boxShadow:
                "inset 0 3px 2px white,inset 0 -6px 9px #dca56260,0 13px 21px #24152b33",
              transform: `translateY(${22 * (1 - spring.x)}px) scale(${0.79 + 0.21 * spring.x})`,
            }}
          >
            {shot.bubble}
            {shot.pinyin && (
              <div
                style={{
                  fontFamily: FONT,
                  fontSize: 41,
                  fontWeight: 730,
                  marginTop: 4,
                  color: "#136062",
                }}
              >
                {shot.pinyin}
              </div>
            )}
          </div>
        </div>
      )}
      <div
        style={{
          position: "absolute",
          top: 1385,
          left,
          width,
          height: 124,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FONT,
          fontWeight: 720,
          fontSize: page.map((w) => w.text).join(" ").length > 39 ? 39 : 47,
          lineHeight: 1.16,
          textAlign: "center",
          textShadow: "0 2px 8px #190f1f",
          color: "white",
        }}
      >
        <div>
          {page.map((w, i) => (
            <span key={i} style={{ color: i === emphasis ? "#ffda82" : paper }}>
              {w.text}{" "}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
