import { Img, staticFile } from "remotion";
import { FONT, HANZI_FONT } from "../../live-event/theme";
import { Bag, Ticket } from "../train/Props";
import type { PropSpec } from "../Stage";

const ink = "#3a2230",
  paper = "#fff8e4",
  teal = "#1c7476",
  red = "#cf4a34",
  gold = "#ffc65c";
const hanzi = (t = "") => (/[㐀-鿿]/u.test(t) ? HANZI_FONT : FONT);

function Lines({
  rows,
  x,
  y,
  gap,
  size,
}: {
  rows: string[];
  x: number;
  y: number;
  gap: number;
  size: number;
}) {
  return (
    <>
      {rows.map((row, i) => (
        <text
          key={i}
          x={x}
          y={y + i * gap}
          fontSize={size}
          fontWeight="760"
          fontFamily={hanzi(row)}
          fill={ink}
        >
          {row}
        </text>
      ))}
    </>
  );
}
/** Origin is where the paw holds the object or where it stands on the table. */
export function PropArt({
  spec,
  f,
  age,
  image,
  open = 1,
  held = false,
}: {
  spec: PropSpec;
  f: number;
  age: number;
  image: string | null;
  open?: number;
  held?: boolean;
}) {
  const { kind, text = "", lines = [] } = spec;
  const outline = {
    stroke: ink,
    strokeWidth: 6,
    strokeLinejoin: "round" as const,
  };
  switch (kind) {
    case "menu":
    case "book": {
      const cover = kind === "menu" ? red : teal;
      if (open < 0.45)
        return (
          <g transform="translate(0 -4) rotate(-4)">
            <rect
              x="-73"
              y="-186"
              width="152"
              height="194"
              rx="9"
              fill={paper}
              {...outline}
            />
            <rect
              x="-80"
              y="-194"
              width="152"
              height="194"
              rx="10"
              fill={cover}
              {...outline}
            />
            <path d="M-58 -190V-5" stroke={ink} strokeWidth="5" opacity=".45" />
            <rect x="-36" y="-158" width="84" height="58" rx="8" fill={paper} />
            <text
              x="6"
              y="-117"
              textAnchor="middle"
              fontSize="38"
              fontFamily={HANZI_FONT}
              fontWeight="800"
              fill={ink}
            >
              汉语
            </text>
          </g>
        );
      return (
        <g transform="translate(0 -4)">
          <path
            d={`M0 6L${-146 * open} -14V-196L0 -172L${146 * open} -196V-14Z`}
            fill={cover}
            {...outline}
          />
          <path
            d={`M0 -8L${-132 * open} -27V-182L0 -160L${132 * open} -182V-27Z`}
            fill={paper}
          />
          <path d="M0 -160V-6" stroke="#d9c79d" strokeWidth="5" />
          {open > 0.6 && (
            <g opacity={(open - 0.6) * 2.5}>
              <Lines
                rows={lines.slice(0, 3)}
                x={-118}
                y={-141}
                gap={36}
                size={31}
              />
              <Lines
                rows={lines.slice(3, 6)}
                x={20}
                y={-141}
                gap={36}
                size={31}
              />
              {!lines.length &&
                [-118, 22].map((x) => (
                  <path
                    key={x}
                    d={`M${x} -134h92M${x} -104h74M${x} -74h88`}
                    stroke="#b59d74"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                ))}
            </g>
          )}
        </g>
      );
    }
    case "cup":
      return (
        <g>
          <ellipse cy="2" rx="62" ry="13" fill="#2a1420" opacity=".34" />
          <path
            d="M44 -66q44 -4 40 24q-5 25 -50 20"
            fill="none"
            stroke={ink}
            strokeWidth="20"
          />
          <path
            d="M44 -66q44 -4 40 24q-5 25 -50 20"
            fill="none"
            stroke={paper}
            strokeWidth="10"
          />
          <path
            d="M-54 -84H54Q54 0 0 0Q-54 0 -54 -84Z"
            fill={paper}
            {...outline}
          />
          <path
            d="M-51 -52Q0 -36 51 -52"
            stroke={teal}
            strokeWidth="9"
            fill="none"
          />
          <ellipse cy="-84" rx="54" ry="13" fill="#a4562f" {...outline} />
          {(held ? [] : [-15, 13]).map((x, i) => (
            <path
              key={x}
              d={`M${x} -106q${13 * Math.sin(f / 7 + i)} -18 0 -36t4 -30`}
              fill="none"
              stroke="#fff"
              strokeWidth="7"
              strokeLinecap="round"
              opacity=".6"
            />
          ))}
        </g>
      );
    case "teapot":
      return (
        <g transform="translate(0 -4)">
          <path
            d="M70 -72Q124 -76 128 -128"
            stroke={ink}
            strokeWidth="32"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M70 -72Q124 -76 128 -128"
            stroke="#c65a35"
            strokeWidth="20"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M-74 -100Q-140 -104 -128 -56Q-120 -24 -72 -34"
            fill="none"
            stroke={ink}
            strokeWidth="21"
          />
          <path
            d="M-74 -100Q-140 -104 -128 -56Q-120 -24 -72 -34"
            fill="none"
            stroke="#c65a35"
            strokeWidth="10"
          />
          <ellipse cy="-64" rx="90" ry="66" fill="#d96a3f" {...outline} />
          <path
            d="M-62 -93Q-30 -120 24 -117"
            stroke="#ffb27c"
            strokeWidth="11"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cy="-123" rx="42" ry="13" fill="#b84c2e" {...outline} />
          <circle cy="-143" r="12" fill={gold} {...outline} />
        </g>
      );
    case "glass":
      return (
        <g>
          <path
            d="M-46 -128H46L35 0H-35Z"
            fill="#e8fbff"
            fillOpacity=".78"
            {...outline}
            strokeWidth={5}
          />
          <path d="M-41 -88H41L33 -6H-33Z" fill="#7fd0ee" opacity=".86" />
          <path
            d="M-27 -110L-20 -22"
            stroke="#fff"
            strokeWidth="8"
            strokeLinecap="round"
            opacity=".8"
          />
        </g>
      );
    case "bill":
      return (
        <g transform="translate(0 -4) rotate(-3)">
          <path
            d="M-74 0V-206L-56 -194L-37 -206L-18 -194L0 -206L18 -194L37 -206L56 -194L74 -206V0L56 -11L37 0L18 -11L0 0L-18 -11L-37 0L-56 -11Z"
            fill={paper}
            {...outline}
          />
          <text
            y="-146"
            textAnchor="middle"
            fontSize={text.length > 5 ? 29 : 37}
            fontWeight="850"
            fontFamily={hanzi(text)}
            fill={red}
          >
            {text}
          </text>
          <path
            d="M-50 -120H50M-50 -96H20M-50 -72H42"
            stroke="#b59d74"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M-50 -41H50"
            stroke={ink}
            strokeWidth="8"
            strokeLinecap="round"
          />
        </g>
      );
    case "coins":
      return (
        <g>
          {[0, 1, 2].map((i) => (
            <g
              key={i}
              transform={`translate(${(i - 1) * 47} ${-34 - (i === 1 ? 44 : 0) - 26 * Math.abs(Math.sin(f / 5 + i)) * Math.max(0, 1 - age / 26)})`}
            >
              <circle r="38" fill={gold} {...outline} />
              <circle r="27" fill="none" stroke="#c47f26" strokeWidth="4" />
              <text
                y="15"
                textAnchor="middle"
                fontSize="42"
                fontWeight="850"
                fill="#8a4d12"
              >
                ¥
              </text>
            </g>
          ))}
        </g>
      );
    case "card": {
      if (spec.flat)
        return (
          <g>
            <path
              d="M-110 -54L88 -72L117 -2L-94 17Z"
              fill="#eee4ca"
              stroke="#9b8b70"
              strokeWidth="2"
            />
            {spec.boxes ? (
              Array.from({ length: spec.boxes }, (_, i) => {
                const drawn = Math.max(0, Math.min(1, (age - i * 12) / 8));
                return (
                  <path
                    key={i}
                    d={`M${-69 + i * 53} -31l31 -3l7 24l-31 3Z`}
                    fill="none"
                    stroke="#5a5147"
                    strokeWidth="3"
                    pathLength="1"
                    strokeDasharray="1"
                    strokeDashoffset={1 - drawn}
                  />
                );
              })
            ) : (
              <text
                x="0"
                y="-14"
                fontFamily={FONT}
                fontSize="24"
                fill="#655b4a"
                textAnchor="middle"
              >
                {text}
              </text>
            )}
          </g>
        );
      const w = Math.max(
        150,
        [...text].length * (hanzi(text) === HANZI_FONT ? 46 : 27) + 56,
      );
      return (
        <g transform="translate(0 -72)">
          <rect
            x={-w / 2 + 5}
            y="-41"
            width={w}
            height="98"
            rx="20"
            fill="#1d1020"
            opacity=".25"
          />
          <rect
            x={-w / 2}
            y="-50"
            width={w}
            height="98"
            rx="20"
            fill={paper}
            {...outline}
          />
          <rect
            x={-w / 2 + 9}
            y="-41"
            width="13"
            height="80"
            rx="6"
            fill={gold}
          />
          <text
            x="6"
            y="16"
            textAnchor="middle"
            fontSize="46"
            fontWeight="820"
            fontFamily={hanzi(text)}
            fill={ink}
          >
            {text}
          </text>
        </g>
      );
    }
    case "phone":
      if (spec.back)
        return (
          <g transform="translate(0 4) rotate(4)">
            <rect
              x="-66"
              y="-232"
              width="132"
              height="232"
              rx="25"
              fill="#334b54"
              stroke="#29323b"
              strokeWidth="5"
            />
            <rect
              x="-48"
              y="-214"
              width="48"
              height="67"
              rx="11"
              fill="#253640"
            />
            <circle
              cx="-25"
              cy="-195"
              r="10"
              fill="#111f27"
              stroke="#647878"
              strokeWidth="3"
            />
            <circle
              cx="-25"
              cy="-167"
              r="10"
              fill="#111f27"
              stroke="#647878"
              strokeWidth="3"
            />
            <path
              d="M-52 -124V-24M-23 -10H23"
              stroke="#6d8689"
              strokeWidth="3"
              opacity=".5"
            />
          </g>
        );
      if (spec.capture)
        return (
          <g>
            <rect
              x="-79"
              y="-322"
              width="158"
              height="322"
              rx="25"
              fill="#20263a"
              {...outline}
              strokeWidth={4}
            />
            <clipPath id="screen">
              <rect x="-70" y="-313" width="140" height="304" rx="17" />
            </clipPath>
            <image
              href={staticFile(spec.capture)}
              x="-70"
              y="-313"
              width="140"
              height="304"
              preserveAspectRatio="xMidYMin slice"
              clipPath="url(#screen)"
            />
          </g>
        );
      return (
        <g transform="translate(0 4) rotate(4)">
          <rect
            x="-66"
            y="-232"
            width="132"
            height="232"
            rx="25"
            fill="#22283b"
            {...outline}
          />
          <rect
            x="-54"
            y="-218"
            width="108"
            height="202"
            rx="14"
            fill={spec.off ? "#0d1019" : "#d9f1ef"}
          />
          {spec.off ? (
            <g
              transform="translate(0 -118)"
              opacity={0.6 + 0.4 * Math.sin(f * 0.4)}
            >
              <rect
                x="-31"
                y="-16"
                width="57"
                height="32"
                rx="7"
                fill="none"
                stroke="#ff6a55"
                strokeWidth="6"
              />
              <rect x="29" y="-7" width="7" height="14" rx="3" fill="#ff6a55" />
              <rect
                x="-24"
                y="-9"
                width="9"
                height="18"
                rx="2"
                fill="#ff6a55"
              />
            </g>
          ) : lines.length > 0 ? (
            <g>
              <rect x="-54" y="-218" width="108" height="202" rx="14" fill="#18222c" />
              <text
                y="-164"
                textAnchor="middle"
                fontSize="30"
                fontWeight="850"
                fontFamily={FONT}
                fill="#ffe6a8"
              >
                {text}
              </text>
              <rect x="-50" y="-140" width="100" height="92" rx="10" fill="#a83428" />
              {lines.slice(0, 3).map((row, idx) => (
                <text
                  key={idx}
                  y={-110 + idx * 24}
                  textAnchor="middle"
                  fontSize="12.5"
                  fontWeight="800"
                  fontFamily={FONT}
                  fill="#fff7ee"
                >
                  {row}
                </text>
              ))}
            </g>
          ) : (
            <text
              y="-102"
              textAnchor="middle"
              fontSize={text.length > 3 ? 29 : 50}
              fontWeight="850"
              fontFamily={hanzi(text)}
              fill={/%/.test(text) ? red : ink}
            >
              {text}
            </text>
          )}
        </g>
      );
    case "pass":
      if (text === "СКЛАД")
        return (
          <g transform="translate(0 -6) rotate(-5)">
            <rect
              x="-86"
              y="-120"
              width="172"
              height="120"
              rx="14"
              fill="#f4ebd6"
              {...outline}
              strokeWidth={5}
            />
            <path
              d="M-84 -86V-106Q-84 -118 -72 -118H72Q84 -118 84 -106V-86Z"
              fill="#354e5a"
            />
            <rect x="-24" y="-110" width="48" height="10" rx="5" fill="#1e2a30" />
            <rect x="-66" y="-72" width="46" height="54" rx="8" fill="#c7bba4" />
            <circle cx="-43" cy="-53" r="11" fill="#5e6568" />
            <path d="M-58 -24Q-43 -39 -28 -24Z" fill="#5e6568" />
            <text
              x="28"
              y="-48"
              textAnchor="middle"
              fontSize="20"
              fontWeight="850"
              fontFamily={FONT}
              fill="#2b2523"
            >
              ПРОПУСК
            </text>
            <text
              x="28"
              y="-24"
              textAnchor="middle"
              fontSize="18"
              fontWeight="800"
              fontFamily={FONT}
              fill="#8e3025"
            >
              СКЛАД №4
            </text>
          </g>
        );
      return (
        <g transform="translate(0 -6) rotate(-7)">
          <rect
            x="-128"
            y="-136"
            width="256"
            height="138"
            rx="17"
            fill={paper}
            {...outline}
          />
          <path
            d="M-125 -98V-119Q-125 -133 -111 -133H111Q125 -133 125 -119V-98Z"
            fill="#2c6f9e"
          />
          <path
            d="M58 -98V0"
            stroke="#b59d74"
            strokeWidth="5"
            strokeDasharray="9 8"
          />
          <path
            d="M-98 -44L-22 -66L-44 -91H-31L6 -73L33 -80Q47 -81 46 -71Q43 -64 32 -61L8 -54L-5 -22H-17L-19 -48L-88 -31Z"
            fill="#2c6f9e"
          />
          <text
            x="91"
            y="-36"
            textAnchor="middle"
            fontSize="33"
            fontWeight="850"
            fontFamily={FONT}
            fill={ink}
          >
            {text}
          </text>
        </g>
      );
    case "timer": {
      const turn = (age / 30) * 6;
      return (
        <g transform="translate(0 -112)">
          <path
            d="M-62 -88L-96 -118M62 -88L96 -118"
            stroke={ink}
            strokeWidth="25"
            strokeLinecap="round"
          />
          <circle r="108" fill={red} {...outline} strokeWidth={8} />
          <circle r="84" fill={paper} stroke={ink} strokeWidth="5" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${i * 30})`}
              d={`M0 -76V${i % 3 ? -68 : -60}`}
              stroke={ink}
              strokeWidth="6"
              strokeLinecap="round"
            />
          ))}
          <path d="M0 0V-84A84 84 0 0 1 42 -72.7Z" fill={gold} opacity=".9" />
          <text
            y="54"
            textAnchor="middle"
            fontSize="34"
            fontWeight="850"
            fontFamily={FONT}
            fill={ink}
          >
            {text}
          </text>
          <path
            d="M0 0V-58"
            transform={`rotate(${turn})`}
            stroke={ink}
            strokeWidth="9"
            strokeLinecap="round"
          />
          <circle r="9" fill={ink} />
        </g>
      );
    }
    case "pencil":
      return (
        <g transform="rotate(24)">
          <path
            d="M-14 -34V-168H14V-34L0 0Z"
            fill={gold}
            {...outline}
            strokeWidth={5}
          />
          <path d="M-13 -34H13L0 0Z" fill="#fbe0b6" />
          <path d="M-5 -13H5L0 0Z" fill={ink} />
          <rect
            x="-15"
            y="-190"
            width="30"
            height="24"
            rx="6"
            fill={red}
            {...outline}
            strokeWidth={5}
          />
        </g>
      );
    case "notebook": {
      if (spec.closed)
        return (
          <g>
            <ellipse
              cx="0"
              cy="8"
              rx="94"
              ry="13"
              fill="#252d33"
              opacity=".18"
            />
            <path
              d="M-88 -44L62 -59L92 -12L-60 4Z"
              fill="#eee4cb"
              stroke="#564738"
              strokeWidth="3"
            />
            <path
              d="M-88 -49L62 -64L92 -17L-60 -1Z"
              fill={spec.color ?? "#b9764e"}
              stroke="#564738"
              strokeWidth="3"
            />
            <path
              d="M-72 -48L-45 -4M-62 4L92 -12"
              fill="none"
              stroke="#e3cbb1"
              strokeWidth="3"
            />
            <path
              d="M-29 -36L39 -43L52 -24L-17 -17Z"
              fill="#eddfbe"
              opacity=".85"
            />
          </g>
        );
      const chars = [...(lines[0] ?? "")];
      // One character per cell in the recall exercise. Single-character
      // rehearsals retain the original open book and centre fold.
      if (chars.length > 1 && chars.every((c) => /^\p{Script=Han}$/u.test(c))) {
        const cell = Math.min(76, 360 / chars.length);
        const left = (-chars.length * cell) / 2;
        return (
          <g>
            <rect
              x="-200"
              y="-94"
              width="400"
              height="108"
              rx="12"
              fill={paper}
              {...outline}
            />
            {chars.map((char, i) => (
              <g key={i} transform={`translate(${left + i * cell} -40)`}>
                <rect
                  y={-cell / 2}
                  width={cell}
                  height={cell}
                  stroke="#78b2c4"
                  strokeWidth="3"
                  fill="none"
                />
                <text
                  x={cell / 2}
                  y={cell * 0.25}
                  textAnchor="middle"
                  fontSize={cell * 0.78}
                  fontFamily={HANZI_FONT}
                  fontWeight="700"
                  fill={ink}
                >
                  {char}
                </text>
              </g>
            ))}
          </g>
        );
      }
      return (
        <g>
          <path d="M-206 14L-168 -98H168L206 14Z" fill={paper} {...outline} />
          <path
            d="M-60 -98L-74 14M60 -98L74 14M-186 -44H186"
            stroke="#78b2c4"
            strokeWidth="4"
          />
          <path d="M0 -98V14" stroke="#d6c69d" strokeWidth="7" />
          {lines[0] && (
            <text
              x="0"
              y="-16"
              textAnchor="middle"
              fontSize="52"
              fontFamily={HANZI_FONT}
              fontWeight="700"
              fill={ink}
            >
              {lines[0]}
            </text>
          )}
        </g>
      );
    }
    case "tile": {
      const wide = Math.max(
        168,
        [...text].length * 82 + 56,
        [...(spec.sub ?? "")].length * 19 + 44,
      );
      return (
        <g transform="translate(0 -4)">
          <rect
            x={-wide / 2 + 5}
            y="-172"
            width={wide}
            height="176"
            rx="26"
            fill="#1d1020"
            opacity=".28"
          />
          <rect
            x={-wide / 2}
            y="-180"
            width={wide}
            height="176"
            rx="26"
            fill={paper}
            {...outline}
          />
          <text
            y={spec.sub ? -79 : -62}
            textAnchor="middle"
            fontSize="80"
            fontWeight="820"
            fontFamily={HANZI_FONT}
            fill={ink}
          >
            {text}
          </text>
          {spec.sub && (
            <text
              y="-29"
              textAnchor="middle"
              fontSize="33"
              fontWeight="780"
              fontFamily={FONT}
              fill={red}
            >
              {spec.sub}
            </text>
          )}
        </g>
      );
    }
    case "tone": {
      const line = {
        1: "M-62 -48H62",
        2: "M-62 -30L62 -66",
        3: "M-62 -52Q-14 -14 4 -18Q24 -22 62 -68",
        4: "M-62 -68L62 -28",
      }[spec.contour ?? 1];
      const drawn = Math.min(1, Math.max(0, (age - 6) / 22));
      return (
        <g transform="translate(0 -4)">
          <rect
            x="-95"
            y="-232"
            width="200"
            height="240"
            rx="28"
            fill="#1d1020"
            opacity=".28"
          />
          <rect
            x="-100"
            y="-240"
            width="200"
            height="240"
            rx="28"
            fill={paper}
            {...outline}
          />
          <text
            y="-132"
            textAnchor="middle"
            fontSize="92"
            fontWeight="820"
            fontFamily={HANZI_FONT}
            fill={ink}
          >
            {text}
          </text>
          {spec.sub && (
            <text
              y="-90"
              textAnchor="middle"
              fontSize="33"
              fontWeight="780"
              fontFamily={FONT}
              fill={red}
            >
              {spec.sub}
            </text>
          )}
          <path
            d={line}
            fill="none"
            stroke="#e8d9b4"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path
            d={line}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawn}
            fill="none"
            stroke={spec.contour === 1 ? teal : red}
            strokeWidth="13"
            strokeLinecap="round"
          />
        </g>
      );
    }
    case "laptop":
      return (
        <g>
          <ellipse cy="4" rx="150" ry="13" fill="#2a1420" opacity=".34" />
          <path
            d="M-116 -172Q-116 -186 -102 -186H102Q116 -186 116 -172V-26H-116Z"
            fill="#3b4560"
            {...outline}
          />
          <rect
            x="-101"
            y="-171"
            width="202"
            height="133"
            rx="7"
            fill="#d9f1ef"
          />
          <rect x="-101" y="-171" width="202" height="21" rx="7" fill={teal} />
          <path
            d="M-82 -128H-6M-82 -104H34M-82 -80H12"
            stroke="#7fb3b2"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <circle
            cx="62"
            cy="-100"
            r="24"
            fill={gold}
            opacity={0.75 + 0.25 * Math.sin(f * 0.14)}
          />
          <path
            d="M-142 -26H142L156 -4Q157 4 146 4H-146Q-157 4 -156 -4Z"
            fill="#6b7694"
            {...outline}
          />
        </g>
      );
    case "film": {
      const clap = -17 * Math.max(0, 1 - Math.min(1, age / 9));
      return (
        <g>
          <ellipse cy="2" rx="96" ry="11" fill="#2a1420" opacity=".34" />
          <rect
            x="-94"
            y="-118"
            width="188"
            height="118"
            rx="11"
            fill="#2b3146"
            {...outline}
          />
          <path
            d="M-66 -72H66M-66 -44H18"
            stroke="#aeb7d0"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <g transform={`rotate(${clap} -94 -122)`}>
            <rect
              x="-96"
              y="-158"
              width="192"
              height="37"
              rx="8"
              fill={paper}
              {...outline}
            />
            <path
              d="M-72 -155L-92 -125M-32 -155L-56 -124M8 -155L-16 -124M48 -155L24 -124M86 -153L64 -124"
              stroke={ink}
              strokeWidth="17"
            />
          </g>
          <path d="M34 -56L64 -39L34 -22Z" fill={gold} />
        </g>
      );
    }
    case "bolt":
      return (
        <g transform={`scale(${1 + 0.035 * Math.sin(f * 0.3)})`}>
          <path
            d="M22 -214L-74 -96H-14L-38 0L74 -132H8L52 -214Z"
            fill={gold}
            {...outline}
          />
          <path
            d="M14 -196L-40 -120"
            stroke="#fff3c6"
            strokeWidth="10"
            strokeLinecap="round"
          />
        </g>
      );
    case "brain":
      return (
        <g transform="translate(0 -6)">
          <path
            d="M-6 -176Q-44 -198 -72 -168Q-112 -164 -108 -122Q-132 -92 -104 -62Q-104 -24 -62 -20Q-34 4 -6 -18Z"
            fill="#f29aa6"
            {...outline}
          />
          <path
            d="M6 -176Q44 -198 72 -168Q112 -164 108 -122Q132 -92 104 -62Q104 -24 62 -20Q34 4 6 -18Z"
            fill="#f7b0b8"
            {...outline}
          />
          <path
            d="M-34 -150Q-62 -140 -52 -114M-88 -108Q-60 -104 -62 -78M-34 -52Q-58 -62 -78 -48M36 -150Q62 -138 50 -112M88 -106Q60 -102 64 -76M34 -52Q56 -64 78 -48"
            stroke="#b9576b"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      );
    case "horse": {
      const nod = 4 * Math.sin(f * 0.16),
        tail = 9 * Math.sin(f * 0.21);
      return (
        <g>
          <ellipse
            cx="14"
            cy="2"
            rx="128"
            ry="14"
            fill="#2a1420"
            opacity=".34"
          />
          <g transform={`rotate(${tail} 112 -148)`}>
            <path
              d="M108 -152Q158 -146 146 -62Q128 -84 118 -112Z"
              fill="#4b5373"
              {...outline}
            />
          </g>
          {[-52, -18, 58, 92].map((x, i) => (
            <path
              key={x}
              d={`M${x} -92V-10`}
              stroke={i % 2 ? "#efe6d8" : "#cfc3b2"}
              strokeWidth="25"
              strokeLinecap="round"
            />
          ))}
          {[-52, -18, 58, 92].map((x) => (
            <path
              key={x}
              d={`M${x - 13} -7H${x + 13}`}
              stroke={ink}
              strokeWidth="13"
              strokeLinecap="round"
            />
          ))}
          <path
            d="M-78 -132Q-70 -184 14 -178Q118 -186 120 -128Q118 -78 20 -78Q-70 -78 -78 -132Z"
            fill="#efe6d8"
            {...outline}
          />
          <g transform={`rotate(${nod} -48 -150)`}>
            <path
              d="M-30 -122Q-46 -170 -58 -196Q-66 -232 -100 -244L-104 -268L-84 -254Q-34 -256 -14 -190L18 -152Z"
              fill="#efe6d8"
              {...outline}
            />
            <path
              d="M-84 -256Q-18 -266 6 -190L22 -158L-6 -164Q-26 -224 -72 -236Z"
              fill="#4b5373"
              {...outline}
            />
            <path
              d="M-62 -236Q-108 -250 -142 -206Q-154 -182 -132 -172Q-104 -166 -88 -184Q-62 -190 -56 -204Z"
              fill="#dccdb9"
              {...outline}
            />
            <circle cx="-88" cy="-218" r="8" fill={ink} />
            <circle cx="-133" cy="-190" r="5" fill={ink} />
            <path
              d="M-128 -178Q-114 -172 -104 -180"
              stroke={ink}
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
            />
          </g>
        </g>
      );
    }
    case "bowl":
      return (
        <g>
          <path
            d="M-88 -76H88Q80 0 0 0Q-80 0 -88 -76Z"
            fill={red}
            {...outline}
          />
          <ellipse cy="-76" rx="88" ry="21" fill="#f2cd86" {...outline} />
          <path
            d="M-54 -78q14 -12 27 0t27 0t27 0t27 0"
            stroke="#c98a3c"
            strokeWidth="6"
            fill="none"
          />
        </g>
      );
    case "chair":
      return (
        <g stroke="#4d443c" strokeWidth="7" strokeLinejoin="round">
          <path
            d="M-63 0L-70 -184Q-70 -207 -50 -207H50Q70 -207 70 -184L63 0"
            fill="#52756d"
          />
          <path d="M-62 -107H62M-46 0L-57 136M46 0L57 136" fill="none" />
          <path d="M-82 -12L61 -28L91 10L-61 24Z" fill="#b38b61" />
        </g>
      );
    case "bag":
      if (spec.variant === "shopping")
        return (
          <g>
            <ellipse cy="5" rx="72" ry="14" fill="#283634" opacity=".2" />
            <path
              d="M-50 -130L61 -141L75 0L-56 9Z"
              fill="#bb9160"
              stroke="#725940"
              strokeWidth="4"
            />
            <path d="M61 -141L80 -111L75 0L58 -16Z" fill="#9d754f" />
            <path
              d="M-23 -128V-163Q-20 -184 10 -179Q39 -178 38 -153V-134"
              fill="none"
              stroke="#6b5742"
              strokeWidth="7"
            />
            <path
              d="M-45 -111L-42 -8M-42 -9L54 -18"
              fill="none"
              stroke="#dfb57e"
              strokeWidth="3"
            />
          </g>
        );
      return <Bag at={[0, -160]} />;
    case "ticket":
      return <Ticket at={[0, 0]} front no={text} angle={-8} />;
    case "crate": {
      if (spec.variant === "label") {
        // Flipped cardboard crate bottom revealing the forgotten factory shipping label
        return (
          <g>
            <ellipse cy="8" rx="116" ry="18" fill="#12181d" opacity=".32" />
            <rect
              x="-112"
              y="-146"
              width="224"
              height="150"
              rx="8"
              fill="#a88156"
              stroke="#3b2c1f"
              strokeWidth="6"
            />
            {/* Cardboard bottom flap seam */}
            <path d="M-112 -72H112" stroke="#5b4430" strokeWidth="5" />
            {/* Torn old white factory sticker */}
            <g transform="translate(0 -72) rotate(-3)">
              <path
                d="M-84 -48H72L86 -32V48H-84Z"
                fill="#f6efe0"
                stroke="#3b2c1f"
                strokeWidth="4"
              />
              <path d="M72 -48L72 -32H86" fill="#d9ccb2" stroke="#3b2c1f" strokeWidth="3" />
              <rect x="-74" y="-38" width="136" height="24" rx="3" fill="#b83b2c" />
              <text
                x="-6"
                y="-21"
                textAnchor="middle"
                fontFamily={FONT}
                fontSize="16"
                fontWeight="800"
                fill="#fff6e5"
              >
                {text || "ЗАВОД №4"}
              </text>
              <text
                x="-6"
                y="14"
                textAnchor="middle"
                fontFamily={FONT}
                fontSize="30"
                fontWeight="900"
                fill="#221c18"
              >
                {spec.sub || "¥14 000"}
              </text>
              {/* Crisp shipping barcode bars */}
              {[-64, -56, -46, -34, -26, -14, -4, 8, 18, 28, 40, 50].map((bx, idx) => (
                <rect
                  key={bx}
                  x={bx}
                  y="24"
                  width={idx % 3 === 0 ? 5 : 2.5}
                  height="16"
                  fill="#2b2523"
                />
              ))}
            </g>
          </g>
        );
      }
      // Open damp cardboard warehouse crate with ruined misprinted batch inside
      return (
        <g>
          <ellipse cy="8" rx="116" ry="18" fill="#12181d" opacity=".32" />
          {/* Open back & side flaps */}
          <path
            d="M-104 -128L-136 -166L-18 -156L0 -128Z"
            fill="#8b6844"
            stroke="#3b2c1f"
            strokeWidth="5"
          />
          <path
            d="M104 -128L136 -166L18 -156L0 -128Z"
            fill="#9b764e"
            stroke="#3b2c1f"
            strokeWidth="5"
          />
          {/* Inner ruined books peeking out */}
          <rect
            x="-76"
            y="-148"
            width="64"
            height="34"
            rx="3"
            transform="rotate(-8 -44 -130)"
            fill="#bd644a"
            stroke="#3b2c1f"
            strokeWidth="4"
          />
          <rect
            x="4"
            y="-152"
            width="68"
            height="36"
            rx="3"
            transform="rotate(6 38 -134)"
            fill="#5c7d7c"
            stroke="#3b2c1f"
            strokeWidth="4"
          />
          {/* Main front cardboard crate face */}
          <rect
            x="-106"
            y="-128"
            width="212"
            height="132"
            rx="6"
            fill="#b1885c"
            stroke="#3b2c1f"
            strokeWidth="6"
          />
          {/* Torn packing tape */}
          <path
            d="M-106 -110H106"
            stroke="#d8c399"
            strokeWidth="12"
            opacity=".6"
          />
          {/* Dark soggy water-damage stain on corner */}
          <path
            d="M-104 -46Q-48 -58 -24 4H-104Z"
            fill="#4e3a28"
            opacity=".52"
          />
          {/* Stamp marking */}
          <rect
            x="22"
            y="-88"
            width="66"
            height="42"
            rx="4"
            fill="none"
            stroke="#8e3025"
            strokeWidth="4"
            opacity=".85"
          />
          <text
            x="55"
            y="-61"
            textAnchor="middle"
            fontFamily={FONT}
            fontSize="19"
            fontWeight="850"
            fill="#8e3025"
          >
            {text || "БРАК"}
          </text>
        </g>
      );
    }
    case "contract": {
      if (spec.variant === "compare") {
        // High-contrast save-worthy visual comparison: 定金 (forfeit) vs 订金 (refundable)
        return (
          <g transform="translate(0 -14)">
            <rect
              x="-190"
              y="-182"
              width="380"
              height="194"
              rx="18"
              fill="#f8f1de"
              stroke="#2b2523"
              strokeWidth="6"
            />
            <text
              x="0"
              y="-144"
              textAnchor="middle"
              fontFamily={FONT}
              fontSize="24"
              fontWeight="850"
              fill="#5d5146"
            >
              dìngjīn · ДВА ИЕРОГЛИФА
            </text>
            {/* Left panel: 定金 (forfeit red) */}
            <rect
              x="-174"
              y="-128"
              width="164"
              height="124"
              rx="12"
              fill="#f6dcd6"
              stroke="#b83b2c"
              strokeWidth="4"
            />
            <text
              x="-92"
              y="-64"
              textAnchor="middle"
              fontFamily={HANZI_FONT}
              fontSize="56"
              fontWeight="850"
              fill="#a3291c"
            >
              定金
            </text>
            <text
              x="-92"
              y="-24"
              textAnchor="middle"
              fontFamily={FONT}
              fontSize="15.5"
              fontWeight="800"
              fill="#8a2419"
            >
              ✕ залог (сгорает)
            </text>
            {/* Right panel: 订金 (refundable teal) */}
            <rect
              x="10"
              y="-128"
              width="164"
              height="124"
              rx="12"
              fill="#d8ece7"
              stroke="#267365"
              strokeWidth="4"
            />
            <text
              x="92"
              y="-64"
              textAnchor="middle"
              fontFamily={HANZI_FONT}
              fontSize="56"
              fontWeight="850"
              fill="#1c5c50"
            >
              订金
            </text>
            <text
              x="92"
              y="-24"
              textAnchor="middle"
              fontFamily={FONT}
              fontSize="15.5"
              fontWeight="800"
              fill="#185247"
            >
              ✓ аванс (возврат)
            </text>
          </g>
        );
      }
      // Crumpled Chinese contract page with red seal & circled 定金 clause
      return (
        <g transform="translate(0 -10) rotate(-3)">
          <rect
            x="-106"
            y="-196"
            width="212"
            height="204"
            rx="8"
            fill="#f5ecd6"
            stroke="#2b2523"
            strokeWidth="6"
          />
          <text
            x="0"
            y="-158"
            textAnchor="middle"
            fontFamily={HANZI_FONT}
            fontSize="21.5"
            fontWeight="850"
            fill="#2b2523"
          >
            合同 · ДОГОВОР
          </text>
          <path
            d="M-82 -136H82M-82 -118H56M-82 -44H74M-82 -26H44"
            stroke="#8a7c66"
            strokeWidth="6"
            strokeLinecap="round"
          />
          {/* Highlighted 定金 trap box */}
          <rect
            x="-82"
            y="-104"
            width="164"
            height="50"
            rx="8"
            fill="#f5d5ce"
            stroke="#b83b2c"
            strokeWidth="4"
          />
          <text
            x="0"
            y="-67"
            textAnchor="middle"
            fontFamily={HANZI_FONT}
            fontSize="38"
            fontWeight="900"
            fill="#a3291c"
          >
            {text || "定金"}
          </text>
          {/* Red official Chinese round seal */}
          <circle
            cx="56"
            cy="-28"
            r="22"
            fill="none"
            stroke="#c0392b"
            strokeWidth="4"
            opacity=".8"
          />
          <circle
            cx="56"
            cy="-28"
            r="14"
            fill="none"
            stroke="#c0392b"
            strokeWidth="2"
            opacity=".65"
          />
        </g>
      );
    }
    case "product":
      return image ? (
        <foreignObject x="-215" y="-430" width="430" height="430">
          <Img
            src={staticFile(image)}
            style={{
              width: 430,
              height: 430,
              borderRadius: 30,
              border: "7px solid " + paper,
            }}
          />
        </foreignObject>
      ) : null;
    default:
      return null;
  }
}
