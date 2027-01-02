import { FONT } from "../../live-event/theme";

const spines = [
  "#9b5d42",
  "#547c79",
  "#b89b62",
  "#5c6e82",
  "#956458",
  "#69795f",
];
function Shelf({
  x,
  y,
  width = 340,
  rows = 4,
}: {
  x: number;
  y: number;
  width?: number;
  rows?: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x="-10"
        y="-18"
        width={width + 20}
        height={rows * 158 + 35}
        rx="5"
        fill="#4b453e"
      />
      <rect width={width} height={rows * 158} fill="#74634f" />
      {Array.from({ length: rows }, (_, r) => (
        <g key={r} transform={`translate(0 ${r * 158})`}>
          <rect y="132" width={width} height="17" fill="#b38b61" />
          <rect y="149" width={width} height="8" fill="#4e463d" opacity=".5" />
          {Array.from({ length: 10 }, (_, i) => {
            const w = width / 10 - 5,
              h = 83 + ((i * 31 + r * 17) % 43);
            return (
              <g
                key={i}
                transform={`translate(${(i * width) / 10 + 3} ${132 - h}) rotate(${i % 7 === 0 ? -5 : 0})`}
              >
                <rect
                  width={w}
                  height={h}
                  rx="2"
                  fill={spines[(i + r * 2) % spines.length]}
                />
                <path
                  d={`M4 13H${w - 4}M4 19H${w - 4}M4 ${h - 12}H${w - 4}`}
                  stroke="#e6d6b3"
                  strokeWidth="2"
                  opacity=".65"
                />
                <path
                  d={`M3 0V${h}`}
                  stroke="#ffffff"
                  strokeWidth="2"
                  opacity=".15"
                />
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
}
function Window({ morning }: { morning: boolean }) {
  return (
    <g transform="translate(-105 282)">
      <defs>
        <linearGradient id="win-sky" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor={morning ? "#8fbcb8" : "#2f4e60"} />
          <stop offset="0.65" stopColor={morning ? "#cde0d2" : "#4b6d80"} />
          <stop offset="1" stopColor={morning ? "#f3e3be" : "#708088"} />
        </linearGradient>
      </defs>
      <rect width="446" height="618" rx="160" fill="#4f5c5b" />
      <rect
        x="17"
        y="17"
        width="412"
        height="584"
        rx="147"
        fill="url(#win-sky)"
      />
      <circle
        cx="326"
        cy="140"
        r="78"
        fill={morning ? "#fff4cf" : "#f4dfb4"}
        opacity=".24"
      />
      <circle cx="326" cy="140" r="52" fill={morning ? "#fff4cf" : "#f4dfb4"} />
      <path
        d="M18 326L93 268L171 322L244 258L337 313L429 264V601H18Z"
        fill={morning ? "#809e99" : "#486877"}
      />
      {[32, 165, 291].map((x, i) => (
        <g key={x} transform={`translate(${x} ${345 - i * 13})`}>
          <rect width="118" height="180" fill={i % 2 ? "#a8aca0" : "#c0b6a0"} />
          <path d="M-13 0L17 -27H101L131 0Z" fill="#667573" />
          {[15, 56, 88].map((n) => (
            <rect
              key={n}
              x={n}
              y="25"
              width="17"
              height="40"
              fill="#ede1b8"
              opacity=".8"
            />
          ))}
        </g>
      ))}
      <path d="M17 529Q185 475 429 538V601H17Z" fill="#83b0ad" />
      <path
        d="M212 17V601M17 295H429M17 555H429"
        stroke="#506463"
        strokeWidth="14"
      />
      <path
        d="M29 610H418"
        stroke="#d0ba92"
        strokeWidth="24"
        strokeLinecap="round"
      />
    </g>
  );
}
function Poster({ practice = false }: { practice?: boolean }) {
  return (
    <g transform="translate(753 342) rotate(2)">
      <rect
        x="7"
        y="9"
        width="269"
        height="361"
        rx="6"
        fill="#353e3c"
        opacity=".22"
      />
      <rect
        width="269"
        height="361"
        rx="6"
        fill="#e9dfc3"
        stroke="#c3b28e"
        strokeWidth="3"
      />
      <path d="M22 27H247V107H22Z" fill="#597d78" />
      <text
        x="134"
        y="78"
        fill="#fff6df"
        textAnchor="middle"
        fontFamily={FONT}
        fontWeight="700"
        fontSize="33"
      >
        {practice ? "ПРАКТИКА" : "ВЫСТАВКА"}
      </text>
      <path
        d="M40 143H229M40 155H206M40 168H219"
        stroke="#a89978"
        strokeWidth="4"
      />
      <text
        x="134"
        y="254"
        fill="#75614b"
        textAnchor="middle"
        fontFamily={FONT}
        fontWeight="700"
        fontSize="82"
      >
        {practice ? "90 с" : "7"}
      </text>
      <text
        x="134"
        y="301"
        fill="#75614b"
        textAnchor="middle"
        fontFamily={FONT}
        fontSize="27"
      >
        {practice ? "ПРОБУЙ СНОВА" : "ДНЕЙ ДО ВСТРЕЧИ"}
      </text>
      <rect
        x="102"
        y="-8"
        width="64"
        height="21"
        fill="#c7b795"
        opacity=".75"
      />
    </g>
  );
}

function WarehouseRoom({ f }: { f: number }) {
  const rainDrops = Array.from({ length: 18 }, (_, i) => {
    const x = -65 + ((i * 59 + f * 3) % 390);
    const y = 310 + ((i * 113 + f * 17) % 520);
    return { x, y, len: 28 + (i % 3) * 12 };
  });
  return (
    <>
      <defs>
        <linearGradient id="wh-wall" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#2c3a44" />
          <stop offset="0.55" stopColor="#202b34" />
          <stop offset="1" stopColor="#141c23" />
        </linearGradient>
        <linearGradient id="wh-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#465057" />
          <stop offset="0.4" stopColor="#353d43" />
          <stop offset="1" stopColor="#242b30" />
        </linearGradient>
        <linearGradient id="wh-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#374c5b" />
          <stop offset="0.65" stopColor="#4c6472" />
          <stop offset="1" stopColor="#657b86" />
        </linearGradient>
        <linearGradient id="wh-cone" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#ffdfa3" stopOpacity=".36" />
          <stop offset="0.55" stopColor="#ffd791" stopOpacity=".12" />
          <stop offset="1" stopColor="#ffd791" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="wh-bench" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7c664e" />
          <stop offset="0.65" stopColor="#5e4d3b" />
          <stop offset="1" stopColor="#3e3328" />
        </linearGradient>
        <clipPath id="wh-win-clip">
          <rect x="-88" y="299" width="412" height="548" rx="12" />
        </clipPath>
      </defs>
      {/* Cold concrete warehouse shell */}
      <rect x="-1200" y="-1200" width="3500" height="4000" fill="url(#wh-wall)" />
      {/* Subtle concrete wall panel seams */}
      {[-120, 360, 740, 1120].map((x) => (
        <path key={x} d={`M${x} -400V1320`} stroke="#172028" strokeWidth="4" opacity=".55" />
      ))}
      <rect x="-1200" y="1320" width="3500" height="1600" fill="url(#wh-floor)" />
      <path d="M-1200 1314H2300" stroke="#1b232a" strokeWidth="18" />
      {/* Perspective concrete floor expansion joints */}
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 170 - 440} 1320L${(i - 6) * 340 + 540} 2750`}
          stroke="#222a30"
          strokeWidth="3"
          opacity=".48"
        />
      ))}
      {/* Rainy Suzhou industrial window on left */}
      <rect x="-105" y="282" width="446" height="582" rx="18" fill="#1e272e" />
      <g clipPath="url(#wh-win-clip)">
        <rect x="-88" y="299" width="412" height="548" fill="url(#wh-sky)" />
        {/* Misty overcast Suzhou skyline silhouettes */}
        <path
          d="M-88 610H-20V535H52V620H118V495H204V580H268V520H324V850H-88Z"
          fill="#2d3f4c"
          opacity=".75"
        />
        {[14, 146, 224, 286].map((wx, i) => (
          <rect
            key={wx}
            x={wx}
            y={560 + (i % 2) * 34}
            width="16"
            height="24"
            fill="#f2d694"
            opacity=".38"
          />
        ))}
        {/* Deterministic animated rain streaks */}
        {rainDrops.map((d, i) => (
          <line
            key={i}
            x1={d.x}
            y1={d.y}
            x2={d.x - d.len * 0.28}
            y2={d.y + d.len}
            stroke="#c7dde8"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity=".42"
          />
        ))}
      </g>
      {/* Steel window mullions */}
      <path
        d="M50 299V847M188 299V847M-88 480H324M-88 665H324"
        stroke="#222d36"
        strokeWidth="12"
      />
      <rect
        x="-88"
        y="299"
        width="412"
        height="548"
        rx="10"
        fill="none"
        stroke="#1b232a"
        strokeWidth="14"
      />
      {/* Rolled steel warehouse gate in center-back */}
      <g transform="translate(370 545)">
        <rect width="340" height="770" fill="#2a353e" stroke="#182026" strokeWidth="10" />
        {Array.from({ length: 16 }, (_, r) => (
          <line
            key={r}
            x1="8"
            y1={28 + r * 46}
            x2="332"
            y2={28 + r * 46}
            stroke="#1e272e"
            strokeWidth="5"
          />
        ))}
        <rect x="48" y="42" width="244" height="72" rx="6" fill="#1d262d" stroke="#536875" strokeWidth="3" />
        <text
          x="170"
          y="89"
          textAnchor="middle"
          fill="#d6cbb4"
          fontFamily={FONT}
          fontWeight="700"
          fontSize="27"
          letterSpacing="2"
        >
          СКЛАД №4
        </text>
      </g>
      {/* Heavy industrial steel pallet rack on right with stacked boxes */}
      <g transform="translate(744 468)">
        <rect x="0" y="0" width="14" height="852" fill="#3a4a55" />
        <rect x="316" y="0" width="14" height="852" fill="#3a4a55" />
        {[178, 424, 670].map((ry, tier) => (
          <g key={ry}>
            <rect x="0" y={ry} width="330" height="16" fill="#9c5637" />
            <rect x="0" y={ry + 16} width="330" height="7" fill="#1b232a" opacity=".6" />
            {/* Stacked corrugated cardboard crates on rack */}
            <g transform={`translate(22 ${ry - 116})`}>
              <rect width="128" height="116" rx="4" fill="#96744f" stroke="#3c2d20" strokeWidth="4" />
              <path d="M0 32H128M52 0V32" stroke="#54402d" strokeWidth="4" />
              <rect x="78" y="54" width="36" height="26" fill="#e5d9be" opacity=".75" />
            </g>
            <g transform={`translate(164 ${ry - (tier === 1 ? 132 : 108)})`}>
              <rect
                width="140"
                height={tier === 1 ? 132 : 108}
                rx="4"
                fill={tier === 0 ? "#856544" : "#a37e56"}
                stroke="#3c2d20"
                strokeWidth="4"
              />
              <path d="M0 30H140" stroke="#54402d" strokeWidth="4" />
              {/* Damp dark corner stain on lower boxes */}
              {tier >= 1 && (
                <path
                  d="M0 78Q44 70 68 108H0Z"
                  fill="#403125"
                  opacity=".45"
                />
              )}
            </g>
          </g>
        ))}
      </g>
      {/* Hanging industrial cage lamp with warm tungsten spotlight cone */}
      <g transform="translate(540 0)">
        <path d="M0 -300V256" stroke="#182026" strokeWidth="7" />
        <path d="M-86 312L-32 248H32L86 312Z" fill="#2d3b43" stroke="#182026" strokeWidth="5" />
        <ellipse cy="312" rx="84" ry="12" fill="#f5d48a" />
        <path d="M-76 316L76 316L480 1320L-480 1320Z" fill="url(#wh-cone)" />
      </g>
      {/* Subtle floating warehouse dust motes inside the tungsten light */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle
          key={i}
          cx={310 + ((i * 97) % 460) + Math.sin(f * 0.012 + i) * 9}
          cy={470 + ((i * 173) % 580) - (f % 260) * 0.03}
          r={1.6 + (i % 2)}
          fill="#ffe4ad"
          opacity=".3"
        />
      ))}
    </>
  );
}

/** Reusable rooms in the existing stage, with a common floor and contact plane. */
export function BookRoom({ place, f }: { place: string; f: number }) {
  if (place === "warehouse") return <WarehouseRoom f={f} />;
  const library = place === "library",
    shop = place === "bookshop",
    practice = place === "practice";
  const morning = !practice;
  return (
    <>
      <defs>
        <linearGradient id="film-wall" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={practice ? "#4d6168" : "#dfd3b7"} />
          <stop offset="0.55" stopColor={practice ? "#334b56" : "#c5c3ac"} />
          <stop offset="1" stopColor={practice ? "#1f323d" : "#98a99e"} />
        </linearGradient>
        <linearGradient id="film-floor" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#9d9076" />
          <stop offset="0.35" stopColor="#b5a385" />
          <stop offset="1" stopColor="#cdb28e" />
        </linearGradient>
        <linearGradient id="film-wood" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#c79e6e" />
          <stop offset="0.6" stopColor="#a77f54" />
          <stop offset="1" stopColor="#775c43" />
        </linearGradient>
        <linearGradient id="film-sunbeam" x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#fff3cc" stopOpacity=".24" />
          <stop offset="0.65" stopColor="#ffeec2" stopOpacity=".09" />
          <stop offset="1" stopColor="#ffeec2" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="film-light">
          <stop stopColor="#ffedc6" stopOpacity=".72" />
          <stop offset="0.55" stopColor="#ffedc6" stopOpacity=".24" />
          <stop offset="1" stopColor="#ffedc6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect
        x="-1200"
        y="-1200"
        width="3500"
        height="4000"
        fill="url(#film-wall)"
      />
      <rect
        x="-1200"
        y="1320"
        width="3500"
        height="1600"
        fill="url(#film-floor)"
      />
      <path d="M-1200 1310H2300" stroke="#7b8070" strokeWidth="22" />
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 150 - 490} 1320L${(i - 7) * 350 + 540} 2800`}
          stroke="#8f806b"
          strokeWidth="2"
          opacity=".35"
        />
      ))}
      {[1450, 1660, 1930, 2250].map((y) => (
        <path
          key={y}
          d={`M-1200 ${y}H2300`}
          stroke="#8f806b"
          strokeWidth="2"
          opacity=".25"
        />
      ))}
      <Window morning={morning} />
      {shop && (
        <g>
          <path
            d="M-105 805V1320H341V805"
            fill="#90aba5"
            stroke="#506463"
            strokeWidth="14"
          />
          <path d="M-90 870H325V1294H-90Z" fill="#afc3b8" opacity=".65" />
          <path
            d="M294 1040V1120"
            stroke="#6f6f59"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path d="M-116 1320H353" stroke="#d6c49c" strokeWidth="18" />
        </g>
      )}
      {library || shop ? (
        <>
          <Shelf x={400} y={464} width={322} rows={5} />
          <Shelf x={751} y={shop ? 622 : 464} width={322} rows={shop ? 4 : 5} />
          {shop && (
            <g transform="translate(761 451)">
              <rect width="300" height="117" rx="5" fill="#496f69" />
              <text
                x="150"
                y="75"
                textAnchor="middle"
                fill="#eee4c8"
                fontFamily={FONT}
                fontSize="28"
                fontWeight="700"
              >
                КНИЖНАЯ ЛАВКА
              </text>
            </g>
          )}
          <path d="M392 445H1098" stroke="#e2ceac" strokeWidth="16" />
        </>
      ) : (
        <>
          <Shelf x={412} y={958} width={274} rows={2} />
          <Poster practice={practice} />
        </>
      )}
      <g transform="translate(558 0)">
        <path d="M0 -300V286" stroke="#4a514e" strokeWidth="6" />
        <path d="M-78 331L-29 271H29L78 331Z" fill="#5e7770" />
        <ellipse cy="331" rx="78" ry="11" fill="#ead6a4" />
        <ellipse
          cy="554"
          rx="356"
          ry="300"
          fill="url(#film-light)"
          opacity={practice ? 0.62 : 0.28}
        />
      </g>
      <g transform="translate(53 1180)">
        <path d="M0 30L16 135H90L106 30Z" fill="#a97757" />
        {[-1, 0, 1].map((n, i) => (
          <path
            key={n}
            d={`M53 37Q${10 + n * 60} ${-30 - i * 18} ${32 + n * 69} ${-120 - i * 22}Q${112 + n * 34} ${-53 - i * 10} 53 37Z`}
            fill={i % 2 ? "#4a7060" : "#63826a"}
          />
        ))}
      </g>
      {morning && (
        <path
          d="M-80 420L325 585L1140 1620L-450 1540Z"
          fill="url(#film-sunbeam)"
        />
      )}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle
          key={i}
          cx={180 + ((i * 137) % 620) + Math.sin(f * 0.009 + i) * 7}
          cy={510 + ((i * 197) % 620) - (f % 240) * 0.025}
          r={1.5 + (i % 2)}
          fill="#ffeed0"
          opacity=".35"
        />
      ))}
    </>
  );
}
export function BookTable({
  top = 1242,
  warehouse = false,
}: {
  top?: number;
  warehouse?: boolean;
}) {
  return (
    <g transform={`translate(0 ${top - 1242})`}>
      <ellipse
        cx="540"
        cy="1460"
        rx="490"
        ry="49"
        fill={warehouse ? "#0d1317" : "#293b38"}
        opacity={warehouse ? ".38" : ".2"}
      />
      <path
        d="M100 1266L107 1510H142L151 1266M925 1266L940 1510H975L974 1266"
        fill={warehouse ? "#2c343b" : "#594e40"}
      />
      <path
        d="M95 1240H978V1334H95Z"
        fill={warehouse ? "#473c31" : "#8c7757"}
      />
      <path
        d="M80 1217L953 1192L1001 1243L107 1272Z"
        fill={warehouse ? "url(#wh-bench)" : "url(#film-wood)"}
        stroke={warehouse ? "#312820" : "#6e5b44"}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M110 1270L999 1242V1263L110 1291Z"
        fill={warehouse ? "#4d3f31" : "#8b6c4a"}
      />
      <path d="M110 1291L999 1263V1276L110 1304Z" fill="#231c15" opacity=".32" />
      <path
        d="M84 1218L951 1193"
        stroke={warehouse ? "#c9b392" : "#f7e3be"}
        strokeWidth="3.5"
        opacity={warehouse ? ".3" : ".45"}
      />
      <path
        d="M112 1240L963 1215M251 1225L269 1266M702 1200L729 1253"
        stroke={warehouse ? "#877259" : "#ead0a2"}
        strokeWidth="2"
        opacity=".34"
      />
    </g>
  );
}
