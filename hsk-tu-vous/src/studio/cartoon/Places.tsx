import { Location, Table } from "../Location";
import { Cabin, Foreground, Paint } from "../train/World";
import { FONT, HANZI_FONT } from "../../live-event/theme";
import type { Shot } from "../Stage";
import { BookRoom, BookTable } from "./BookRoom";

type View = { f: number; shot: Shot };
const calm = (shot: Shot) => ({ ...shot, angle: "wide", at: 0 });

/** A morning street in a Chinese town: shops, a crossing and slow traffic. */
function Street({ f, drive = false }: { f: number; drive?: boolean }) {
  const signs = [
    ["面馆", "#c9472f", "#ffe7b0"],
    ["药店", "#2f7f63", "#f4fff4"],
    ["书店", "#285c86", "#f7efd8"],
    ["茶馆", "#9a5a2d", "#ffe9be"],
  ];
  const car = ((f * 7) % 2300) - 500;
  return (
    <>
      <defs>
        <linearGradient id="dawn" x2="0" y2="1">
          <stop stopColor="#4f93b8" />
          <stop offset=".55" stopColor="#a9d6d8" />
          <stop offset="1" stopColor="#ffe1ac" />
        </linearGradient>
        <linearGradient id="road" x2="0" y2="1">
          <stop stopColor="#6a6472" />
          <stop offset="1" stopColor="#38324a" />
        </linearGradient>
      </defs>
      <rect x="-400" y="-500" width="1900" height="1700" fill="url(#dawn)" />
      <circle cx="812" cy="360" r="78" fill="#fff4cd" />
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={`translate(${((i * 520 + f * (0.25 + i * 0.08)) % 1700) - 300} ${210 + i * 95})`}
          fill="#fffaf0"
          opacity=".84"
        >
          <ellipse rx="124" ry="31" />
          <ellipse cx="-34" cy="-25" rx="58" ry="37" />
          <ellipse cx="40" cy="-20" rx="47" ry="30" />
        </g>
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <g
          key={i}
          transform={`translate(${i * 152 - 260} ${430 + ((i * 97) % 150)})`}
        >
          <rect width="138" height="620" fill={i % 2 ? "#7fa9b5" : "#94b6bc"} />
          {Array.from({ length: 12 }, (_, k) => (
            <rect
              key={k}
              x={20 + (k % 3) * 37}
              y={28 + Math.floor(k / 3) * 58}
              width="22"
              height="33"
              rx="3"
              fill="#dff0ea"
              opacity=".62"
            />
          ))}
        </g>
      ))}
      {signs.map(([name, colour, light], i) => (
        <g key={name} transform={`translate(${i * 330 - 130} 660)`}>
          <rect
            width="322"
            height="520"
            fill={i % 2 ? "#e8c99a" : "#dcb98d"}
            stroke="#4b2f38"
            strokeWidth="7"
          />
          <path
            d="M-14 6L22 -54H300L336 6Z"
            fill="#6d3b39"
            stroke="#4b2f38"
            strokeWidth="7"
          />
          <rect
            x="24"
            y="26"
            width="274"
            height="92"
            rx="12"
            fill={colour}
            stroke="#4b2f38"
            strokeWidth="6"
          />
          <text
            x="161"
            y="93"
            textAnchor="middle"
            fontFamily={HANZI_FONT}
            fontSize="63"
            fontWeight="800"
            fill={light}
          >
            {name}
          </text>
          <path
            d={`M18 158H304L322 214H0Z`}
            fill={colour}
            opacity=".88"
            stroke="#4b2f38"
            strokeWidth="5"
          />
          <rect
            x="30"
            y="232"
            width="150"
            height="190"
            rx="10"
            fill="#bfe6e6"
            stroke="#4b2f38"
            strokeWidth="7"
          />
          <path d="M44 410L120 244H152L66 418Z" fill="#fff" opacity=".4" />
          <rect
            x="204"
            y="232"
            width="90"
            height="288"
            rx="8"
            fill="#73443a"
            stroke="#4b2f38"
            strokeWidth="7"
          />
          <circle cx="222" cy="380" r="8" fill="#ffd27a" />
        </g>
      ))}
      <rect x="-400" y="1168" width="1900" height="90" fill="#d9cdbd" />
      <path d="M-400 1258H1500" stroke="#8b7f7d" strokeWidth="14" />
      <rect x="-400" y="1264" width="1900" height="1100" fill="url(#road)" />
      <g transform={`translate(${car} 1180)`} opacity={drive ? 0 : 1}>
        <path
          d="M8 60V12Q12 -4 32 -6L78 -50Q86 -58 104 -58H206Q222 -58 232 -46L268 -6Q306 -2 308 22V60Z"
          fill="#f0b335"
          stroke="#4b2f38"
          strokeWidth="7"
        />
        <path
          d="M92 -8L116 -38H156V-8ZM170 -8V-38H206L234 -8Z"
          fill="#cdeef0"
          stroke="#4b2f38"
          strokeWidth="5"
        />
        <rect
          x="140"
          y="-80"
          width="58"
          height="23"
          rx="6"
          fill="#fff7d8"
          stroke="#4b2f38"
          strokeWidth="5"
        />
        <text
          x="169"
          y="-62"
          textAnchor="middle"
          fontFamily={FONT}
          fontSize="17"
          fontWeight="850"
          fill="#4b2f38"
        >
          TAXI
        </text>
        {[74, 240].map((x) => (
          <g key={x} transform={`translate(${x} 60) rotate(${f * 17})`}>
            <circle r="29" fill="#2a2536" />
            <circle r="13" fill="#d9d3cb" />
            <path d="M-13 0H13M0 -13V13" stroke="#2a2536" strokeWidth="4" />
          </g>
        ))}
      </g>
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 190 - 330} 1430h112l-34 190h-128Z`}
          fill="#f5eee2"
          opacity=".8"
        />
      ))}
      <path
        d="M-400 1770H1500"
        stroke="#f6c863"
        strokeWidth="16"
        strokeDasharray="120 70"
      />
    </>
  );
}
/** Seen through the windscreen: seats, moving town, then the dashboard. */
function Cab({ f }: { f: number }) {
  const roll = (f * 15) % 1320;
  const bump = Math.sin(f * 0.62) * 1.6 + Math.sin(f * 0.23) * 1.3;
  return (
    <>
      {[0, 1].map((n) => (
        <g
          key={n}
          transform={`translate(${roll - n * 1320 + 60} ${-330 + bump}) scale(1)`}
        >
          <Street f={0} drive />
        </g>
      ))}
      <path
        d="M-60 -40H1160V1240H-60ZM70 420Q82 330 176 322H904Q998 330 1010 420L1040 820Q1040 880 976 884H104Q40 880 40 820Z"
        fillRule="evenodd"
        fill="#e9b13c"
      />
      <path
        d="M70 420Q82 330 176 322H904Q998 330 1010 420L1040 820Q1040 880 976 884H104Q40 880 40 820Z"
        fill="none"
        stroke="#3a2230"
        strokeWidth="17"
      />
      <path d="M-60 -40H1160V236H-60Z" fill="#b87b26" />
      <path d="M-60 236H1160" stroke="#3a2230" strokeWidth="10" />
      <path
        d="M366 322H400V884H366ZM680 322H714V884H680Z"
        fill="#c98f2c"
        stroke="#3a2230"
        strokeWidth="8"
      />
      <path
        d="M96 840L262 344H352L196 840ZM744 840L872 344H908L800 840Z"
        fill="#fff"
        opacity=".13"
      />
      {[292, 762].map((x) => (
        <g key={x} transform={`translate(${x} ${bump})`}>
          <rect
            x="-106"
            y="640"
            width="212"
            height="150"
            rx="52"
            fill="#7d3c3a"
            stroke="#3a2230"
            strokeWidth="9"
          />
          <path d="M-48 784V846M48 784V846" stroke="#d9d2c6" strokeWidth="15" />
          <rect
            x="-206"
            y="836"
            width="412"
            height="470"
            rx="86"
            fill="#94473f"
            stroke="#3a2230"
            strokeWidth="10"
          />
          <path
            d="M-170 912Q0 866 170 912M-84 890V1200M84 890V1200"
            stroke="#6f302f"
            strokeWidth="9"
            fill="none"
          />
        </g>
      ))}
      <g transform={`translate(236 236) rotate(${7 * Math.sin(f * 0.13)})`}>
        <path d="M0 0V70" stroke="#c23b30" strokeWidth="7" />
        <rect
          x="-31"
          y="66"
          width="62"
          height="62"
          rx="12"
          transform="rotate(45 0 97)"
          fill="#d8402f"
          stroke="#3a2230"
          strokeWidth="6"
        />
        <text
          y="112"
          textAnchor="middle"
          fontFamily={HANZI_FONT}
          fontWeight="800"
          fontSize="41"
          fill="#ffd97c"
        >
          福
        </text>
        <path
          d="M-9 142V218M0 142V230M9 142V216"
          stroke="#d8402f"
          strokeWidth="6"
        />
      </g>
    </>
  );
}
function Dashboard({ f }: { f: number }) {
  const turn = 9 * Math.sin(f * 0.07) + 3 * Math.sin(f * 0.19);
  return (
    <>
      <path
        d="M-60 1190Q540 1128 1160 1190V2160H-60Z"
        fill="#3d3346"
        stroke="#241a2a"
        strokeWidth="11"
      />
      <path
        d="M-60 1212Q540 1150 1160 1212"
        stroke="#7f7189"
        strokeWidth="8"
        fill="none"
      />
      <g transform="translate(536 1184)">
        <rect
          x="-78"
          y="-26"
          width="156"
          height="70"
          rx="18"
          fill="#1b1622"
          stroke="#6e6078"
          strokeWidth="7"
        />
        <text
          y="39"
          textAnchor="middle"
          fontFamily={FONT}
          fontWeight="850"
          fontSize="52"
          fill="#ff7b56"
        >
          {(12 + f * 0.013).toFixed(1)}
        </text>
      </g>
      <g transform={`translate(762 1262) rotate(${turn})`}>
        <circle r="140" fill="none" stroke="#1f1826" strokeWidth="40" />
        <circle r="140" fill="none" stroke="#5c4f66" strokeWidth="11" />
        <path d="M-128 8H128M0 8V130" stroke="#1f1826" strokeWidth="35" />
        <circle r="47" fill="#4d4157" stroke="#1f1826" strokeWidth="10" />
      </g>
      <path d="M-60 1560H1160" stroke="#241a2a" strokeWidth="9" />
      {[120, 960].map((x) => (
        <g key={x} transform={`translate(${x} 1660)`}>
          <circle r="66" fill="#2a2231" stroke="#5c4f66" strokeWidth="9" />
          <path
            d="M-46 -18H46M-52 4H52M-46 26H46"
            stroke="#5c4f66"
            strokeWidth="8"
          />
        </g>
      ))}
    </>
  );
}
export function Backdrop({ place, f, shot }: View & { place: string }) {
  if (
    ["exhibition", "library", "bookshop", "practice", "warehouse"].includes(
      place,
    )
  )
    return <BookRoom place={place} f={f} />;
  if (place === "carriage")
    return (
      <>
        <Paint />
        <Cabin f={f} travel={f * 8.7} sink={0} />
      </>
    );
  if (place === "street") return <Street f={f} />;
  if (place === "taxi") return <Cab f={f} />;
  return (
    <g transform="translate(84 558)">
      <Location f={f} shot={calm(shot)} desk={place === "desk"} />
    </g>
  );
}
export function Front({
  place,
  f,
  tableY,
}: {
  place: string;
  f: number;
  tableY?: number;
}) {
  if (
    ["exhibition", "library", "bookshop", "practice", "warehouse"].includes(
      place,
    )
  )
    return <BookTable top={tableY} warehouse={place === "warehouse"} />;
  if (place === "cafe" || place === "desk")
    return (
      <g transform="translate(84 558)">
        <Table y={612} />
      </g>
    );
  if (place === "carriage") return <Foreground shift={0} f={f} />;
  if (place === "taxi") return <Dashboard f={f} />;
  return null;
}
