import { Img, staticFile } from "remotion";
import { svgUri } from "../IllustratedLessonScene";
import { FONT, HANZI_FONT, easeOut, clamp01 } from "../live-event/theme";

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
// Rotate the original vector forearm at its shoulder, keeping the app artwork intact.
function pose(id: string, mood: string, wave: number) {
  const uri = svgUri(id, mood);
  if (id !== "panda" || !wave) return uri;
  const path = encodeURIComponent('<path d="M66 70 ');
  if (!uri.includes(path)) throw Error("Review new Panda arm geometry");
  return uri.replace(
    path,
    encodeURIComponent(
      `<path transform="rotate(${wave} 66 70) translate(66 70) scale(1.46 1.32) translate(-66 -70)" d="M66 70 `,
    ),
  );
}
const Actor = ({
  id,
  mood,
  x,
  y,
  h,
  tilt = 0,
  wave = 0,
}: {
  id: string;
  mood: string;
  x: number;
  y: number;
  h: number;
  tilt?: number;
  wave?: number;
}) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <ellipse rx={h * 0.29} ry={h * 0.036} fill="#2b170e" opacity={0.25} />
    <image
      href={pose(id, mood, wave)}
      x={-h * 0.54}
      y={-h}
      width={h * 1.08}
      height={h}
    />
  </g>
);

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
        : speaking && Math.sin(t * 0.6) > -0.45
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
      viewBox="0 0 816 790"
      width="100%"
      height="100%"
      style={{ fontFamily: FONT }}
    >
      <defs>
        <linearGradient id="wall" x2="0" y2="1">
          <stop stopColor="#ffdeb1" />
          <stop offset="1" stopColor="#de8d6e" />
        </linearGradient>
        <linearGradient id="glass" x2="0" y2="1">
          <stop stopColor="#65bac8" />
          <stop offset="1" stopColor="#d8f0d4" />
        </linearGradient>
        <linearGradient id="wood" x2="0" y2="1">
          <stop stopColor="#c67a4d" />
          <stop offset="1" stopColor="#8c442d" />
        </linearGradient>
      </defs>
      <rect width="816" height="790" fill="url(#wall)" />
      <g transform={`translate(${close ? 65 * p : server ? -85 * p : 0} 0)`}>
        {[24, 300, 576].map((x, i) => (
          <g key={i}>
            <rect
              x={x - 38}
              y={-40}
              rx={105}
              width={232}
              height={510}
              fill="url(#glass)"
              stroke={paper}
              strokeWidth={17}
            />
            <path
              d={`M${x + 10},258 l94,-94 h32 l-94,94 Z M${x + 57},258 l94,-94 h9 l-94,94 Z`}
              fill="white"
              opacity=".34"
            />
            <path
              d={`M${x - 38},310 h232 M${x + 78},164 v300`}
              stroke={paper}
              strokeWidth="11"
            />
          </g>
        ))}
      </g>
      <rect x="0" y="424" width="816" height="320" fill={teal} />
      <path d="M0 436H816" stroke="#0c5556" strokeWidth="10" />
      {[77, 733].map((x) => (
        <g key={x}>
          <path d={`M${x} 0v106`} stroke={ink} strokeWidth="6" />
          <circle cx={x} cy="125" r="36" fill="#fff8be" />
          <path d={`M${x - 63} 124q63 -122 126 0Z`} fill="#c24b35" />
        </g>
      ))}
      {!insert && (
        <>
          <Actor
            id={cast[1]}
            mood={
              a === "freeze" || a === "coins"
                ? "wrong"
                : a === "serve"
                  ? "correct"
                  : "idle"
            }
            x={server ? 540 : close ? 696 : 602}
            h={server ? 508 : close ? 305 : 402}
            y={690 + (a === "freeze" ? -38 * Math.sin(Math.PI * p) : breathe)}
            tilt={a === "freeze" ? -9 * p : a === "serve" ? -5 * p : 0}
          />
          <Actor
            id={cast[0]}
            mood={mood}
            wave={
              a === "call"
                ? (-63 + 22 * Math.sin(t * 0.42)) * easeOut(t / 7)
                : 0
            }
            x={close ? 301 : server ? 146 : 222}
            y={693 + (stuck ? 13 * p : breathe)}
            h={close ? 510 : server ? 296 : 407}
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
      <path d="M0 608H816V790H0Z" fill="url(#wood)" />
      <path d="M0 632H816M0 737H816" stroke="#8e4628" strokeWidth="3" />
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
      <svg viewBox="0 0 816 790" width="100%" height="100%">
        <rect width="816" height="790" fill="#75bdb7" />
        <path
          d="M-100 476L553 0H840V103L-100 702Z"
          fill="#f5ffda"
          opacity=".37"
        />
        <rect y="486" width="816" height="305" fill="#b86b37" />
        <Actor
          id={cast[0]}
          x={details ? 155 : a === "product" ? 150 : 404}
          h={details ? 213 : 405}
          y={details ? 215 : 534}
          mood={
            bad ? "wrong" : result ? "proud" : a === "product" ? "talk" : "idle"
          }
          tilt={bad ? -9 * p : 4 * Math.sin(f / 20)}
        />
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
            right: 16,
            top: 187,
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
  return (
    <>
      <div
        style={{
          position: "absolute",
          top: 324,
          left: 84,
          width: 816,
          height: 210,
          display: "grid",
          placeItems: "center",
          fontFamily: FONT,
          fontSize: shot.title.length > 22 ? 63 : 75,
          fontWeight: 840,
          letterSpacing: "-.03em",
          lineHeight: 1.04,
          textAlign: "center",
          color: paper,
          transform: `translateY(${14 * (1 - easeOut(age / 6))}px)`,
        }}
      >
        {shot.title}
      </div>
      <div
        style={{
          position: "absolute",
          left: 84,
          top: 558,
          width: 816,
          height: 790,
          borderRadius: 66,
          overflow: "hidden",
          boxShadow: "0 30px 64px #0003",
        }}
      >
        {scene.set === "desk" ? <Desk {...scene} /> : <Cafe {...scene} />}
        {bubble && (
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 30,
              transform: `translateX(-50%) scale(${0.89 + 0.11 * easeOut(age / 8)})`,
              whiteSpace: "nowrap",
              fontFamily: shot.pinyin ? HANZI_FONT : FONT,
              fontWeight: 820,
              fontSize: shot.pinyin ? 76 : shot.bubble.length > 14 ? 51 : 66,
              padding: "12px 34px",
              borderRadius: 42,
              background: paper,
              color: ink,
              boxShadow: "0 9px 0 #0002",
            }}
          >
            {shot.bubble}
            {shot.pinyin && (
              <div
                style={{
                  fontFamily: FONT,
                  fontSize: 43,
                  textAlign: "center",
                  color: teal,
                }}
              >
                {shot.pinyin}
              </div>
            )}
          </div>
        )}
      </div>
      <div
        style={{
          position: "absolute",
          left: 84,
          width: 816,
          top: 1392,
          fontFamily: FONT,
          fontWeight: 660,
          fontSize: 44,
          lineHeight: 1.16,
          textAlign: "center",
          color: "white",
        }}
      >
        {page.map((w, i) => (
          <span key={i} style={{ color: i === emphasis ? "#ffdd93" : "white" }}>
            {w.text}{" "}
          </span>
        ))}
      </div>
    </>
  );
}
