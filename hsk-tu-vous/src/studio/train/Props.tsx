import { FONT } from "../../live-event/theme";
import { type XY } from "./Cast";

export function Ticket({
  at,
  front = false,
  no,
  angle = 0,
  scale = 1,
  grip = 1,
}: {
  at: XY;
  /** 1 holds the lower right corner, -1 the lower left one. */
  grip?: number;
  front?: boolean;
  no?: string;
  angle?: number;
  scale?: number;
}) {
  return (
    <g
      transform={`translate(${at[0]} ${at[1]}) rotate(${angle}) scale(${scale}) translate(${-47 * grip} -28)`}
    >
      <rect
        x="-102"
        y="-121"
        width="204"
        height="149"
        rx="14"
        fill="#271d32"
        opacity=".25"
      />
      <rect
        x="-104"
        y="-128"
        width="204"
        height="149"
        rx="14"
        fill="#fff4cf"
        stroke="#55323a"
        strokeWidth="5"
      />
      <path
        d="M-100 -93H98V-115Q98 -125 85 -125H-89Q-100 -125 -100 -115Z"
        fill={front ? "#cf4632" : "#22757e"}
      />
      <path
        d="M62 -122V14"
        stroke="#bb9e76"
        strokeWidth="3"
        strokeDasharray="6 5"
      />
      {[-77, -68, -62, -51, -38, -29, -16, -8, 4, 18, 28, 36, 46].map(
        (y, i) => (
          <rect
            key={i}
            x={71}
            y={y - 30}
            width="17"
            height={i % 3 === 1 ? 2 : 4}
            fill="#4c3939"
          />
        ),
      )}
      {front ? (
        <g fontFamily={FONT} textAnchor="middle" fill="#19354a">
          <text
            x="-20"
            y="-67"
            fontWeight="840"
            fontSize="17"
            letterSpacing="3"
          >
            VAGON
          </text>
          <text x="-20" y="-7" fontSize="66" fontWeight="920">
            {no}
          </text>
        </g>
      ) : (
        <g fill="#22757e">
          <path d="M-76 -5H42M-74 4H42" stroke="#8f6e50" strokeWidth="4" />
          <rect x="-56" y="-78" width="74" height="62" rx="16" />
          <rect x="-46" y="-69" width="54" height="25" rx="7" fill="#fff4cf" />
          <circle cx="-39" cy="-30" r="6" fill="#fff4cf" />
          <circle cx="0" cy="-30" r="6" fill="#fff4cf" />
          <path d="M-41 -20L-50 -2H-39L-30 -20M-5 -20L4 -2H15L5 -20" />
        </g>
      )}
    </g>
  );
}
export function Bag({
  at,
  spin = 0,
  open = 0,
}: {
  at: XY;
  spin?: number;
  open?: number;
}) {
  return (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${spin})`}>
      <path
        d="M-52 46V18Q-52 0 -32 0H32Q52 0 52 18V46"
        fill="none"
        stroke="#4c2c2c"
        strokeWidth="19"
        strokeLinejoin="round"
      />
      <rect
        x="-123"
        y="36"
        width="246"
        height="151"
        rx="34"
        fill="#92352a"
        stroke="#482835"
        strokeWidth="9"
      />
      <rect x="-102" y="42" width="222" height="136" rx="24" fill="url(#red)" />
      <path d="M-101 103H117V80Q94 117 7 125Q-59 128 -100 106" fill="#ad3c30" />
      <path
        d="M-97 45V166M102 49V168"
        stroke="#edac54"
        strokeWidth="6"
        strokeDasharray="8 6"
      />
      <rect
        x="-68"
        y="92"
        width="155"
        height="73"
        rx="16"
        fill="#a9432f"
        stroke="#612832"
        strokeWidth="5"
      />
      <path
        d="M-64 101H83"
        stroke="#3d2932"
        strokeWidth={6 + open * 13}
        strokeLinecap="round"
      />
      <g transform={`translate(${10 - 70 * open} 98)`}>
        <rect width="29" height="34" rx="7" fill="url(#gold)" />
        <rect x="7" y="7" width="15" height="9" rx="2" fill="#4f2f35" />
      </g>
      <path
        d="M-30 37H31"
        stroke="#ffd28b"
        strokeLinecap="round"
        strokeWidth="8"
      />
    </g>
  );
}

export function Platform({ open }: { open: number }) {
  return (
    <>
      <rect x="-500" y="-600" width="2420" height="2400" fill="url(#sky)" />
      <path d="M-300 380L1240 210V1284H-300Z" fill="#1b5460" />
      <path d="M-300 419L1240 249V970H-300Z" fill="#f0d5ae" />
      <path d="M-300 955H1300V1000H-300Z" fill="url(#red)" />
      <rect
        x="-225"
        y="511"
        width="576"
        height="339"
        rx="99"
        fill="#246373"
        stroke="#3b363b"
        strokeWidth="23"
      />
      <path d="M-156 846L98 534H276L38 847Z" fill="#96ccc6" opacity=".48" />
      <rect
        x="393"
        y="391"
        width="532"
        height="841"
        rx="88"
        fill="#48333a"
        stroke="#b3784a"
        strokeWidth="18"
      />
      <rect
        x="421"
        y="426"
        width="473"
        height="742"
        rx="68"
        fill="url(#wall)"
      />
      <clipPath id="doorway">
        <rect x="474" y="530" width="393" height="590" rx="56" />
      </clipPath>
      <g clipPath="url(#doorway)">
        <rect x="474" y="530" width="393" height="590" fill="url(#wall)" />
        <circle cx="668" cy="690" r="260" fill="url(#sunlight)" />
        <path d="M474 1010H867V1120H474Z" fill="url(#deck)" />
        <path
          d="M560 1010V800Q560 748 612 748H734Q786 748 786 800V1010Z"
          fill="url(#leather)"
          stroke="#123641"
          strokeWidth="9"
        />
        <path d="M622 748H724L732 806H614Z" fill="#ecdec3" />
        <g transform={`translate(${open * 372} 0)`}>
          <rect
            x="474"
            y="530"
            width="393"
            height="590"
            fill="url(#coat)"
            stroke="#ad673d"
            strokeWidth="19"
          />
          <rect
            x="543"
            y="605"
            width="257"
            height="275"
            rx="44"
            fill="url(#sky)"
            stroke="#173c4e"
            strokeWidth="12"
          />
          <path
            d="M506 900V1030"
            stroke="url(#gold)"
            strokeWidth="17"
            strokeLinecap="round"
          />
        </g>
      </g>
      <rect
        x="474"
        y="530"
        width="393"
        height="590"
        rx="56"
        fill="none"
        stroke="#7d4a35"
        strokeWidth="13"
      />
      <path d="M427 1111H898V1270H427Z" fill="#483d3b" />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${416 - i * 37} ${1136 + i * 63}H915`}
          stroke="#edb360"
          strokeWidth="20"
        />
      ))}
      <path
        d="M457 1038V624 M870 1038V624"
        fill="none"
        stroke="url(#gold)"
        strokeWidth="21"
        strokeLinecap="round"
      />
      <rect y="1276" x="-450" width="2200" height="1000" fill="url(#deck)" />
      <path
        d="M-500 1330H1270M-500 1450H1270"
        stroke="#f1b358"
        strokeWidth="14"
      />
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 101 - 95} 1390h65`}
          stroke="#eca24c"
          strokeWidth="56"
        />
      ))}
      <path d="M-250 375L1210 166V-420H-250Z" fill="#263f4c" />
      <path
        d="M-190 330L1270 129M-190 230L1270 29"
        stroke="#895848"
        strokeWidth="23"
      />
      <circle cx="152" cy="500" r="330" fill="url(#sunlight)" />
    </>
  );
}
