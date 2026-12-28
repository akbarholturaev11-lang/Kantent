import { FONT } from "../../live-event/theme";
export const palette = {
  pine: "#135363",
  cream: "#fff4cf",
  copper: "#d77a41",
  dark: "#172938",
  rim: "#4b3637",
};
const { cream, dark } = palette;
const grad: Record<string, string[]> = {
  sky: ["#345780", "#83b8cf", "#ffce92", "#ff906a"],
  deck: ["#9d5f4d", "#694241", "#342837", "#182133"],
  rail: ["#673c36", "#ce804a", "#844533", "#523131"],
  leather: ["#558989", "#267584", "#0c475c", "#113b4b"],
  red: ["#ff9654", "#d85a34", "#8d3030"],
  gold: ["#ffe08b", "#e9a849", "#bb6833"],
  wall: ["#8c5033", "#f2b967", "#ffe4a3", "#c28855"],
  ceiling: ["#13243b", "#284757", "#542e32"],
  coat: ["#12354d", "#176578", "#123e52"],
};
export function Paint() {
  return (
    <defs>
      {Object.entries(grad).map(([id, list]) => (
        <linearGradient
          key={id}
          id={id}
          x1="0"
          y1="0"
          x2={id === "leather" ? ".32" : ".02"}
          y2="1"
        >
          {list.map((color, i) => (
            <stop
              key={color}
              offset={i / (list.length - 1)}
              stopColor={color}
            />
          ))}
        </linearGradient>
      ))}
      <radialGradient id="sunlight">
        <stop stopColor="#fffad3" stopOpacity=".98" />
        <stop offset=".32" stopColor="#ffda80" stopOpacity=".6" />
        <stop offset="1" stopColor="#ffa551" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="shade" r=".74">
        <stop offset=".52" stopColor="#120b26" stopOpacity="0" />
        <stop offset="1" stopColor="#0f0c29" stopOpacity=".5" />
      </radialGradient>
      <pattern width="62" height="50" patternUnits="userSpaceOnUse" id="weave">
        <path
          d="M0 10Q30 51 62 10M-31 35Q0 76 31 35T93 35"
          stroke="#b3eed9"
          fill="none"
          strokeWidth="2"
          opacity=".105"
        />
      </pattern>
      <pattern
        width="125"
        height="90"
        patternUnits="userSpaceOnUse"
        id="woodgrain"
      >
        <path
          d="M0 20Q71 13 125 20M0 47C83 44 65 59 125 47 M0 70Q71 75 125 70"
          fill="none"
          stroke="#331124"
          strokeWidth="3"
          opacity=".16"
        />
      </pattern>
      <clipPath id="lightwell">
        <rect x="-18" y="332" width="1116" height="647" rx="106" />
      </clipPath>
      <linearGradient id="scrim" x2="0" y2="1">
        <stop stopColor="#101226" stopOpacity=".35" />
        <stop offset=".35" stopColor="#101226" stopOpacity="0" />
        <stop offset=".65" stopColor="#101226" stopOpacity="0" />
        <stop offset=".73" stopColor="#0a1629" stopOpacity=".72" />
        <stop offset=".79" stopColor="#0a1629" stopOpacity=".62" />
        <stop offset=".87" stopColor="#0a1025" stopOpacity=".2" />
        <stop offset="1" stopColor="#0a1025" stopOpacity=".3" />
      </linearGradient>
    </defs>
  );
}

function Tower({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-5 -282L0 -352L5 -282Z" fill="#5d4448" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g
          key={i}
          transform={`translate(0 ${-237 + 49 * i}) scale(${0.65 + 0.09 * i} 1)`}
        >
          <rect x="-52" width="104" height="59" fill="#944741" />
          <path
            d="M-40 45V7M-23 45V7M-6 45V7M11 45V7M28 45V7"
            strokeWidth="8"
            stroke="#ffbf75"
          />
          <path
            d="M-98 -12Q-55 9 0 -52Q61 10 98 -12L59 6H-58Z"
            fill="#323a50"
          />
          <path
            d="M-82 -6L-60 2H60L82 -6"
            stroke="#e68549"
            strokeWidth="5"
            fill="none"
          />
        </g>
      ))}
    </g>
  );
}
export function Hills({ travel, f }: { travel: number; f: number }) {
  return (
    <>
      <rect x="-600" y="-620" width="2400" height="1900" fill="url(#sky)" />
      <circle cx="717" cy="557" r="330" fill="url(#sunlight)" />
      <circle cx="717" cy="557" r="86" fill="#fff6cb" />
      {[0, 1, 2, 3].map((n) => (
        <g
          key={n}
          transform={`translate(${(n % 2 ? 820 : 137) - travel * 0.01 + 35 * Math.sin(f / 150 + n)} ${395 + 67 * n}) scale(${n % 2 ? 0.8 : 1.2})`}
        >
          <path
            d="M-175 24Q-182 8 -107 8 Q-88 -28 -43 -12Q-20 -80 48 -46Q75 -26 75 -12Q108 -28 125 9Q190 4 218 24Z"
            fill={cream}
            opacity=".79"
          />
          <path
            d="M-206 35H153 M-74 47H45"
            stroke={cream}
            strokeWidth="5"
            strokeLinecap="round"
            opacity=".68"
          />
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={`translate(${-(travel * [0.035, 0.083, 0.14][i]) % 1350} ${i * 78})`}
        >
          {[-1, 0, 1].map((n) => (
            <g key={n} transform={`translate(${n * 1350 + 160 * i} 0)`}>
              <path
                d="M0 628L172 476L353 595L467 523L575 603L720 563L954 648L1144 487L1351 628V1060H0Z"
                fill={["#ad8589", "#72768b", "#3e6574"][i]}
              />
              <path
                d="M0 628L172 476 L131 561L178 545L125 604L306 724L0 700Z M353 595L467 523L462 575L538 650Z M954 648L1144 487L1092 604L1135 582L1081 643L1202 760Z"
                fill={i === 0 ? "#fbc593" : "#e7c095"}
                opacity={i === 0 ? 0.79 : 0.31}
              />
            </g>
          ))}
        </g>
      ))}
      <path d="M-300 806H1500V1060H-300Z" fill="#80a9ac" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d={`M${620 + ((i * 57) % 120) + Math.sin(f / 15 + i) * 15} ${814 + i * 10}h${((i * 79) % 151) + 60}`}
          stroke={cream}
          opacity=".62"
          strokeWidth="5"
          strokeLinecap="round"
        />
      ))}
      {[0, 1].map((j) => (
        <g
          key={j}
          transform={`translate(${j * 1810 - ((travel * 0.24) % 1810)} 0)`}
        >
          <path
            d="M-60 865L230 777L415 840L559 869L965 871L1450 815L1820 851V963H-60Z"
            fill="#3a5660"
          />
          <Tower x={229} y={794} s={0.58} />
          {[0, 1, 2, 3, 4].map((n) => (
            <g
              key={n}
              transform={`translate(${308 + n * 108} ${811 + 21 * Math.sin(5 * n)})`}
            >
              <rect width="85" height="64" fill="#f8cf9a" />
              <path d="M-20 0L0 -30H85L110 0Z" fill="#3a3847" />
              <rect x="12" y="8" width="18" height="22" fill="#884f42" />
            </g>
          ))}
        </g>
      ))}
      {[-1, 0, 1].map((k) => (
        <g key={k} transform={`translate(${k * 1400 - (travel % 1400)} 0)`}>
          <path d="M70 230V1024M63 384H172" stroke="#223445" strokeWidth="24" />
          <path
            d="M70 361Q770 470 1470 361"
            stroke="#313847"
            strokeWidth="5"
            fill="none"
          />
          <path d="M0 921H1404" stroke="#213e48" strokeWidth="26" />
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <path
              key={n}
              transform={`translate(${980 + n * 68} 0)`}
              d={`M-82 968L-36 902H-65L-20 851H-44L0 ${690 + ((89 * n) % 115)}L44 851H20L65 902H40L84 968Z`}
              fill={n % 2 ? "#1c5356" : "#24445a"}
            />
          ))}
        </g>
      ))}
    </>
  );
}

function Seat({ x, sink }: { x: number; sink: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="-222" y="789" width="444" height="400" rx="76" fill="#332f37" />
      <rect
        x="-211"
        y="798"
        width="422"
        height="339"
        rx="69"
        fill="url(#leather)"
        stroke="#123641"
        strokeWidth="9"
      />
      <rect
        x="-205"
        y="803"
        width="410"
        height="323"
        rx="65"
        fill="url(#weave)"
      />
      <path
        d="M-198 845Q-180 809 -140 809H146Q184 809 201 850"
        fill="none"
        stroke="#91bfac"
        strokeWidth="7"
      />
      <path d="M-97 799H97L110 905H-110Z" fill="#ecdec3" />
      <path d="M-102 889H104" stroke="#c7965b" strokeWidth="6" />
      <rect x="-190" y="1138" width="380" height="181" rx="31" fill="#263945" />
      <path d="M-148 1193H148V1280H-148Z" fill="#162e3b" />
      <g transform={`translate(0 ${sink})`}>
        <rect
          x="-217"
          y="1093"
          width="434"
          height="104"
          rx="46"
          fill="url(#leather)"
          stroke="#10313f"
          strokeWidth="9"
        />
        <path
          d="M-198 1127Q-175 1103 -147 1104H151Q180 1103 197 1127"
          fill="none"
          stroke="#8ac5aa"
          strokeWidth="6"
        />
        <path d="M-175 1166H175" stroke="#478b8b" strokeWidth="4" />
      </g>
    </g>
  );
}

export function Cabin({
  travel,
  f,
  sink,
}: {
  travel: number;
  f: number;
  sink: number;
}) {
  return (
    <>
      <rect x="-900" y="-900" width="3000" height="3500" fill="url(#wall)" />
      <rect x="-650" y="-500" width="2410" height="810" fill="url(#ceiling)" />
      <rect x="-580" y="290" width="2210" height="970" fill="url(#rail)" />
      <rect x="-580" y="290" width="2210" height="970" fill="url(#woodgrain)" />
      <rect
        x="-45"
        y="312"
        width="1170"
        height="643"
        rx="119"
        fill="url(#gold)"
        stroke="#432f34"
        strokeWidth="15"
      />
      <g clipPath="url(#lightwell)">
        <Hills travel={travel} f={f} />
        <path
          d="M-178 914L164 255H240L-118 935ZM19 889L321 271H348L57 889ZM710 862L972 276H1076L794 864Z"
          fill="#fff"
          opacity=".105"
        />
        <path d="M-50 462H1130" stroke="#4b3b39" strokeWidth="14" />
        <path d="M-50 470H1130" stroke="#ffc387" strokeWidth="5" />
      </g>
      <rect
        x="-5"
        y="336"
        width="1090"
        height="650"
        rx="98"
        stroke="#162e3c"
        strokeWidth="13"
        fill="none"
      />
      {[-1, 1].map((i) => (
        <g
          key={i}
          transform={`translate(${i === 1 ? 0 : 1080} 0) scale(${i} 1)`}
        >
          <path
            d="M-10 312H192Q162 473 78 702L147 1020H-27Z"
            fill="url(#red)"
            stroke="#833934"
            strokeWidth="7"
          />
          {[0, 1, 2, 3].map((k) => (
            <path
              key={k}
              d={`M${33 + k * 39} 319Q${40 + k * 29} 446 ${15 + 18 * k} 693L${34 + k * 28} 990`}
              fill="none"
              stroke="#803439"
              strokeWidth="12"
              opacity=".47"
            />
          ))}
          <path d="M-8 692L100 667L103 707L-2 726Z" fill="url(#gold)" />
        </g>
      ))}
      <rect x="-800" width="2600" y="1254" height="1320" fill="url(#deck)" />
      <path d="M-500 1260H1640" stroke="#2c2c39" strokeWidth="24" />
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 150 - 360} 1260l${(i - 6) * 157} 1000`}
          stroke="#371e2f"
          strokeWidth="6"
          opacity=".39"
        />
      ))}
      <path
        d="M-600 1348L1188 1304L1675 1690L-312 1589Z"
        fill="#ffb763"
        opacity=".23"
      />
      <path d="M-700 1420H1900L2300 2300H-1200Z" fill="#7c3b3d" opacity=".78" />
      <path
        d="M-700 1441H1900M-820 1530H2020"
        stroke="#e3a75c"
        strokeWidth="9"
        opacity=".62"
      />
      {Array.from({ length: 15 }, (_, i) => (
        <path
          key={i}
          transform={`translate(${i * 150 - 540} 1486)`}
          d="M0 -23L29 0L0 23L-29 0Z"
          fill="#e3a75c"
          opacity=".5"
        />
      ))}
      <Seat x={293} sink={sink} />
      <Seat x={750} sink={0} />
      <path d="M-400 82H1430M-400 208H1430" stroke="#b18654" strokeWidth="18" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`translate(${i * 272 - 68} 0)`}>
          <rect
            x="0"
            y="51"
            width="246"
            height="151"
            rx="29"
            fill={["#5f4843", "#23726b", "#b2553b", "#77594d", "#1b5966"][i]}
            stroke="#232d39"
            strokeWidth="9"
          />
          <path
            d="M45 53V199 M202 53V199M86 43V18H165V43"
            stroke="#402932"
            strokeWidth="16"
            strokeLinejoin="round"
            fill="none"
          />
        </g>
      ))}
      <path d="M-350 162H1450" stroke="#e5ae68" strokeWidth="16" />
      <rect x="-310" y="199" width="1780" height="110" fill="url(#ceiling)" />
      <path d="M-350 310H1450" stroke="#f6b962" strokeWidth="15" />
      <g transform="translate(505 398)">
        <rect
          x="-118"
          y="-46"
          width="236"
          height="92"
          rx="18"
          fill={dark}
          stroke="#f6c86b"
          strokeWidth="8"
        />
        <text
          y="20"
          textAnchor="middle"
          fontSize="53"
          fontWeight="800"
          fontFamily={FONT}
          fill={cream}
        >
          03
        </text>
        <path d="M-91 0h29M61 0h29" stroke="#eb995b" strokeWidth="6" />
      </g>
    </>
  );
}

// Seat backs of the next row, close to the lens. They fill the part of a tall
// frame that the platform interface covers and never reach the caption.
export function Foreground({ shift, f }: { shift: number; f: number }) {
  const sway = Math.sin(f * 0.17) * 2.4;
  return (
    <g transform={`translate(0 ${Math.min(260, shift) + sway})`}>
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${540 + side * 330} 1640)`}>
          <rect
            x="-292"
            y="0"
            width="584"
            height="520"
            rx="104"
            fill="#0d3140"
            stroke="#0a2230"
            strokeWidth="12"
          />
          <rect
            x="-262"
            y="26"
            width="524"
            height="470"
            rx="84"
            fill="url(#leather)"
            opacity=".5"
          />
          <path
            d="M-236 74Q-214 40 -158 40H158Q214 40 236 74"
            fill="none"
            stroke="#a4cbb2"
            strokeWidth="8"
            strokeLinecap="round"
            opacity=".55"
          />
        </g>
      ))}
    </g>
  );
}
