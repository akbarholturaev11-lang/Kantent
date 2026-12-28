import { easeOut } from "../live-event/theme";
import type { Shot } from "./Stage";

// Logical origin is the top-left of the action area. Only scenery bleeds
// into the app-overlay strips. Frame-relative movement also survives seeking.
export const frameBox = "-84 -558 1080 1920";
const Lamps = ({ f }: { f: number }) => (
  <>
    {[-24, 919].map((x, i) => (
      <g
        key={i}
        transform={`translate(${x} -558) rotate(${(i ? -1 : 1) * (2 + Math.sin(f / 31 + i) * 1.4)})`}
      >
        <path d="M0 0V584" stroke="#40243a" strokeWidth="8" />
        <g transform={`translate(0 ${i ? 562 : 640}) scale(${i ? 0.85 : 1})`}>
          <circle r="247" fill="url(#halo)" />
          <rect
            x="-42"
            y="-121"
            rx="10"
            width="84"
            height="235"
            fill="#a84936"
            stroke="#59202e"
            strokeWidth="6"
          />
          <path
            d="M-16 116v94M-6 118v105M5 118v101M15 116v93"
            stroke="#fbb14a"
            strokeWidth="8"
          />
          <ellipse
            rx="81"
            ry="103"
            fill="url(#lantern)"
            stroke="#9c4334"
            strokeWidth="6"
          />
          {[-75, -42, 0, 42, 75].map((x1) => (
            <path
              key={x1}
              d={`M${x1 * 0.34} -96 Q${x1 * 1.6} 0 ${x1 * 0.34} 96`}
              stroke="#e68b46"
              strokeWidth="3"
              fill="none"
            />
          ))}
          <path d="M-41 -99H41M-40 99H40" stroke="#ffd67c" strokeWidth="9" />
        </g>
      </g>
    ))}
  </>
);

export function Location({
  f,
  shot,
  desk = false,
}: {
  f: number;
  shot: Shot;
  desk?: boolean;
}) {
  const pan =
    (shot.angle === "speaker" ? 32 : shot.angle === "reverse" ? -47 : 0) *
    easeOut((f - shot.at) / 14);
  const train = (f * 3.3) % 1890;
  return (
    <>
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#101329" />
          <stop offset=".43" stopColor={desk ? "#12505a" : "#383258"} />
          <stop offset=".72" stopColor={desk ? "#64c1c3" : "#bc6d78"} />
          <stop offset="1" stopColor="#ffcf82" />
        </linearGradient>
        <linearGradient id="booth" x2="0" y2="1">
          <stop stopColor="#448987" />
          <stop offset=".22" stopColor="#176465" />
          <stop offset="1" stopColor="#12313d" />
        </linearGradient>
        <linearGradient id="wood" x2=".07" y2="1">
          <stop stopColor="#d78650" />
          <stop offset=".16" stopColor="#ad5131" />
          <stop offset=".48" stopColor="#5c2b33" />
          <stop offset="1" stopColor="#241727" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#ffd880" stopOpacity=".74" />
          <stop offset="1" stopColor="#ff793c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lantern">
          <stop stopColor="#fffada" />
          <stop offset=".6" stopColor="#ffbd58" />
          <stop offset="1" stopColor="#d84b30" />
        </radialGradient>
        <pattern id="lit" width="35" height="37" patternUnits="userSpaceOnUse">
          <rect
            x="7"
            y="6"
            width="11"
            height="17"
            fill="#ffd494"
            opacity=".84"
            rx="2"
          />
          <rect
            x="24"
            y="6"
            width="6"
            height="17"
            fill="#98b3d9"
            opacity=".36"
            rx="1"
          />
        </pattern>
        <pattern
          id="grain"
          width="113"
          height="82"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 4Q56 10 113 4M0 31Q76 25 113 31M0 57Q28 67 113 57"
            stroke="#ffbd85"
            opacity=".15"
            strokeWidth="2"
            fill="none"
          />
        </pattern>
      </defs>
      <rect x="-180" y="-570" width="1296" height="1022" fill="url(#sky)" />
      <g transform={`translate(${pan * 0.36} 0)`}>
        <circle cx="741" cy="59" r="130" fill="url(#halo)" opacity=".7" />
        <circle cx="741" cy="59" r="53" fill="#fff3c4" />
        {Array.from({ length: 26 }, (_, i) => (
          <circle
            key={i}
            cx={-44 + ((i * 137) % 1020)}
            cy={-337 + ((i * 73) % 481)}
            r={1 + (i % 3)}
            fill="#fff1c0"
            opacity={0.42 + 0.21 * Math.sin(i * 4 + f / 19)}
          />
        ))}
        {Array.from({ length: 14 }, (_, i) => {
          const x = i * 99 - 190,
            y = 90 + ((i * 71) % 146);
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <path
                d="M0 406V0H18V-19H61V0H111V406Z"
                fill={i % 3 === 1 ? "#54425f" : "#655575"}
              />
              <rect
                x="5"
                y="9"
                width="93"
                height="300"
                fill="url(#lit)"
                opacity=".5"
              />
            </g>
          );
        })}
        <path
          d="M-200 395Q40 330 322 371L755 310L1150 353V436H-200Z"
          fill="#24364a"
        />
        <g transform={`translate(${train - 610} 320)`}>
          <path d="M0 51V0H411Q469 3 500 51Z" fill="#eee0d7" />
          <path d="M0 40H481" stroke="#d35e43" strokeWidth="7" />
          {Array.from({ length: 10 }, (_, i) => (
            <rect
              key={i}
              x={8 + 43 * i}
              y="6"
              width="36"
              height="22"
              rx="5"
              fill={i % 3 ? "#5b587b" : "#ffdb9a"}
            />
          ))}
        </g>
        <path d="M-190 378H1114" stroke="#30273e" strokeWidth="25" />
      </g>
      <g transform={`translate(${pan} 0)`}>
        {[-75, 191, 471, 751, 1031].map((x) => (
          <g key={x}>
            <path d={`M${x} -403V444`} stroke="#271e32" strokeWidth="31" />
            <path d={`M${x + 11} -393V422`} stroke="#a16a4b" strokeWidth="4" />
            <path
              d={`M${x + 15} 137l96 -200h34L${x + 15} 212Z`}
              fill="#ffffff"
              opacity=".065"
            />
          </g>
        ))}
      </g>
      <path d="M-110 -558H1030V-390H-110Z" fill="#23182c" />
      {[-526, -477, -428, -388, 422].map((y) => (
        <path
          key={y}
          d={`M-110 ${y}H1030`}
          stroke={y === 422 ? "#4e2e35" : "#553037"}
          strokeWidth="24"
        />
      ))}
      <path
        d="M-110 -373H1030M-110 411H1030"
        stroke="#eda660"
        strokeWidth="6"
      />
      <rect x="-100" y="435" width="1120" height="236" fill="url(#booth)" />
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 90 - 82} 448V620`}
          stroke="#0c4950"
          strokeWidth="5"
          opacity=".55"
        />
      ))}
      <Lamps f={f} />
    </>
  );
}

export function Table({ y }: { y: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x="-93" width="1120" height="945" fill="url(#wood)" />
      <rect x="-93" width="1120" height="945" fill="url(#grain)" />
      <path
        d="M-93 0H1030M-93 153H1030M-93 395H1030M-93 693H1030"
        stroke="#49252c"
        strokeWidth="6"
        opacity=".46"
      />
      <path
        d="M-95 6H1020M-95 159H1020"
        stroke="#ffdb89"
        strokeWidth="4"
        opacity=".62"
      />
      {[-80, 1020].map((x, i) => (
        <g
          key={i}
          transform={`translate(${x} 654) scale(${i ? -1 : 1} 1)`}
          opacity=".83"
        >
          {[-7, 17, 38, 60, 85].map((a, n) => (
            <path
              key={a}
              transform={`rotate(${a}) scale(${1 - 0.09 * n})`}
              d="M0 0Q-94 -278 30 -382Q121 -204 0 0"
              fill={n % 2 ? "#0e3741" : "#215257"}
            />
          ))}
        </g>
      ))}
    </g>
  );
}
