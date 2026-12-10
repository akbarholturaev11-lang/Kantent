import {BRAND_LOGO} from "../shared-video-assets";
import {Img, staticFile} from "remotion";
import {ACCENT, FONT, HANZI_FONT, clamp01, easeInOut, easeOut, spring, lerp} from "./theme";

/**
 * Original live illustrations (flat vector, no third-party art): the objects a
 * narration names are drawn large and act on their cue. Each drawing is a
 * pure function of `age` (frames since it appeared) and its state ages.
 */

const dash = (progress: number) => ({pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - clamp01(progress)});

export const Bow: React.FC<{x: number; y: number; s?: number; ghost?: boolean; age?: number}> = ({x, y, s = 1, ghost = false, age = 99}) => {
  const fill = ghost ? "none" : "#E5283A", stroke = ghost ? ACCENT.bad : "#9E1020";
  const common = {fill, stroke, strokeWidth: ghost ? 5 : 3.5, strokeLinejoin: "round" as const, strokeDasharray: ghost ? "12 10" : undefined};
  const grow = ghost ? 1 : easeOut(age / 10);
  return <g transform={`translate(${x} ${y}) scale(${s * grow})`} opacity={ghost ? .55 + .45 * Math.sin(age / 4) ** 2 : 1}>
    <path d="M0 0 C-30 -38 -78 -30 -70 -2 C-64 22 -26 14 0 0 Z" {...common}/>
    <path d="M0 0 C30 -38 78 -30 70 -2 C64 22 26 14 0 0 Z" {...common}/>
    <path d="M-6 4 L-30 58 L-16 52 L-10 66 L2 8 Z" {...common}/>
    <path d="M6 4 L30 58 L16 52 L10 66 L-2 8 Z" {...common}/>
    <circle r={13} {...common}/>
  </g>;
};

/** Teal duffel bag. ribbon: present | missing | none. tag: hanging luggage tag text. */
export const Bag: React.FC<{age: number; ribbon?: string; ribbonAge?: number; tag?: string; tagAge?: number; tint?: string; size?: number}> =
  ({ribbon = "none", ribbonAge = 0, tag, tagAge = 0, tint = "#17A08E", size = 560}) => {
  const swing = tag ? Math.sin(tagAge / 5) * 14 * Math.exp(-tagAge / 30) : 0;
  return <svg width={size} height={size * .82} viewBox="0 0 400 328" style={{overflow: "visible"}}>
    <defs>
      <linearGradient id={"bagBody" + tint} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={tint}/><stop offset="1" stopColor="#0B5E55"/>
      </linearGradient>
    </defs>
    <ellipse cx="200" cy="300" rx="170" ry="18" fill="rgba(0,0,0,.28)"/>
    <path d="M150 128 C150 40 250 40 250 128" fill="none" stroke="#0A4A44" strokeWidth="18" strokeLinecap="round"/>
    <path d="M150 128 C150 40 250 40 250 128" fill="none" stroke="#1BB5A0" strokeWidth="8" strokeLinecap="round" opacity=".5"/>
    <rect x="36" y="112" width="328" height="176" rx="70" fill={`url(#bagBody${tint})`}/>
    <ellipse cx="62" cy="200" rx="26" ry="80" fill="#0B5E55" opacity=".7"/>
    <ellipse cx="338" cy="200" rx="26" ry="80" fill="#0B5E55" opacity=".7"/>
    <path d="M82 134 L318 134" stroke="#0A4A44" strokeWidth="6" strokeLinecap="round"/>
    <path d="M82 134 L318 134" stroke="#B8F2E8" strokeWidth="2" strokeDasharray="4 6" opacity=".7"/>
    <rect x="292" y="126" width="16" height="30" rx="5" fill="#F2C14E"/>
    <rect x="128" y="182" width="144" height="80" rx="26" fill="#25C2AC" opacity=".55"/>
    <path d="M128 200 L272 200" stroke="#0A4A44" strokeWidth="4" opacity=".6"/>
    <path d="M60 150 C120 128 280 128 340 150" stroke="rgba(255,255,255,.35)" strokeWidth="6" fill="none" strokeLinecap="round"/>
    {ribbon === "present" && <Bow x={200} y={64} s={.8} age={ribbonAge}/>}
    {ribbon === "missing" && <Bow x={200} y={64} s={.8} ghost age={ribbonAge}/>}
    {tag && <g transform={`rotate(${swing} 150 100)`} opacity={easeOut(tagAge / 6)}>
      <path d="M150 100 L118 168" stroke="#F4E3C3" strokeWidth="4"/>
      <g transform="translate(70 166) rotate(-8)">
        <rect width="128" height="80" rx="14" fill="#FFF7E6" stroke="#C9A66B" strokeWidth="4"/>
        <circle cx="20" cy="40" r="8" fill="none" stroke="#C9A66B" strokeWidth="4"/>
        <text x="74" y="54" textAnchor="middle" fontSize="40" fontWeight="800" fill="#1C1C1C" fontFamily={HANZI_FONT}>{tag}</text>
      </g>
    </g>}
  </svg>;
};

/** Paper coffee cup with lid, kraft sleeve and rising steam; `spillAge` ≥ 0 tips it over and a puddle spreads. */
export const Cup: React.FC<{age: number; size?: number; spillAge?: number}> = ({age, size = 420, spillAge = -1}) => {
  if (spillAge >= 0) {
    const tip = Math.min(1, 1 - (1 - Math.min(1, spillAge / 9)) ** 3);
    const pour = Math.min(1, Math.max(0, (spillAge - 6) / 16));
    const settle = spillAge > 9 && spillAge < 16 ? Math.sin((spillAge - 9) * 1.3) * 4 * (1 - (spillAge - 9) / 7) : 0;
    return <svg width={size * .75} height={size} viewBox="0 -60 240 380" style={{overflow: "visible"}}>
      <ellipse cx={150 + 70 * pour} cy="306" rx={30 + 150 * pour} ry={8 + 22 * pour} fill="#B77B45" opacity=".92"/>
      <ellipse cx={150 + 70 * pour} cy="302" rx={18 + 110 * pour} ry={4 + 12 * pour} fill="#D29A62" opacity=".7"/>
      <g transform={`rotate(${84 * tip + settle} 176 300)`}>
        <path d="M44 66 L196 66 L176 300 L64 300 Z" fill="#FBF6EE"/>
        <path d="M44 66 L196 66 L193 96 L47 96 Z" fill="#EDE3D3"/>
        <path d="M52 150 L188 150 L181 232 L59 232 Z" fill="#B77B45"/>
        <rect x="30" y="40" width="180" height="30" rx="12" fill="#3B2B22" opacity={1 - tip}/>
        <path d="M62 80 L72 290" stroke="rgba(255,255,255,.7)" strokeWidth="8" strokeLinecap="round"/>
      </g>
      {tip > .4 && <rect x={190} y={-20} width="44" height="22" rx="9" fill="#3B2B22" transform={`rotate(${-30 + 60 * pour} 212 -9) translate(${60 * pour} ${280 * pour})`}/>}
    </svg>;
  }
  const steam = [0, 1, 2].map((k) => {
    const t = ((age + k * 11) % 33) / 33;
    return <path key={k} d={`M${92 + k * 28} 34 q-12 -16 0 -32 q12 -16 0 -32`} fill="none" stroke="rgba(255,255,255,.85)" strokeWidth="7"
      strokeLinecap="round" opacity={Math.sin(Math.PI * t) * .85} transform={`translate(0 ${-t * 26})`}/>;
  });
  return <svg width={size * .75} height={size} viewBox="0 -60 240 380" style={{overflow: "visible"}}>
    {steam}
    <ellipse cx="120" cy="306" rx="86" ry="12" fill="rgba(0,0,0,.25)"/>
    <path d="M44 66 L196 66 L176 300 L64 300 Z" fill="#FBF6EE"/>
    <path d="M44 66 L196 66 L193 96 L47 96 Z" fill="#EDE3D3"/>
    <path d="M52 150 L188 150 L181 232 L59 232 Z" fill="#B77B45"/>
    <path d="M52 150 L188 150 L187 160 L53 160 Z" fill="#9A6234"/>
    <circle cx="120" cy="191" r="22" fill="#FBF6EE" opacity=".9"/>
    <path d="M110 191 q10 -14 20 0 q-10 14 -20 0" fill="#B77B45"/>
    <rect x="30" y="40" width="180" height="30" rx="12" fill="#3B2B22"/>
    <path d="M56 40 Q120 4 184 40 Z" fill="#4A372C"/>
    <rect x="104" y="18" width="32" height="12" rx="5" fill="#2A1E17"/>
    <path d="M62 80 L72 290" stroke="rgba(255,255,255,.7)" strokeWidth="8" strokeLinecap="round"/>
  </svg>;
};

/** Gift box with ribbon; ghost = dashed outline of a missing gift. */
export const Gift: React.FC<{age: number; ghost?: boolean; size?: number}> = ({age, ghost = false, size = 440}) => {
  const fill = (c: string) => ghost ? "none" : c;
  const stroke = ghost ? "rgba(255,255,255,.75)" : "none";
  const g = {stroke, strokeWidth: ghost ? 6 : 0, strokeDasharray: ghost ? "16 12" : undefined, strokeLinejoin: "round" as const};
  const lid = ghost ? 0 : Math.sin(age / 6) * 2;
  return <svg width={size} height={size * .95} viewBox="0 0 320 304" style={{overflow: "visible"}}>
    <ellipse cx="160" cy="290" rx="130" ry="13" fill="rgba(0,0,0,.25)" opacity={ghost ? .4 : 1}/>
    <rect x="44" y="128" width="232" height="156" rx="14" fill={fill("#E23A4B")} {...g}/>
    <rect x="44" y="128" width="232" height="34" fill={fill("#C42136")} opacity=".8"/>
    <g transform={`translate(0 ${lid})`}>
      <rect x="30" y="92" width="260" height="46" rx="12" fill={fill("#F04A5B")} {...g}/>
      <rect x="142" y="92" width="36" height="46" fill={fill("#FFD25C")} {...g}/>
      {!ghost && <Bow x={160} y={86} s={.85}/>}
      {ghost && <Bow x={160} y={86} s={.85} ghost age={age}/>}
    </g>
    <rect x="142" y="138" width="36" height="146" fill={fill("#FFD25C")} {...g}/>
  </svg>;
};

/** Metro car arriving from the right with motion blur. */
export const Train: React.FC<{age: number; size?: number}> = ({age, size = 900}) => {
  const t = spring(age, 1.7, .9);
  const x = (1 - t) * 900;
  const blur = Math.min(20, Math.abs(x) * .05);
  return <svg width={size} height={size * .5} viewBox="0 0 640 320" style={{overflow: "visible", translate: `${x}px 0`, filter: blur > .5 ? `blur(${blur}px)` : undefined}}>
    <rect x="-40" y="292" width="720" height="10" rx="5" fill="rgba(255,255,255,.25)"/>
    <rect x="0" y="40" width="640" height="240" rx="46" fill="#EEF2F7"/>
    <rect x="0" y="196" width="640" height="22" fill="#2F6BFF"/>
    <rect x="0" y="222" width="640" height="8" fill="#E04A40"/>
    {[0, 1, 2, 3].map((i) => <rect key={i} x={36 + i * 150} y="76" width="104" height="92" rx="18" fill="#1D2635"/>)}
    {[0, 1, 2, 3].map((i) => <path key={"r" + i} d={`M${48 + i * 150} 150 L${92 + i * 150} 86`} stroke="rgba(255,255,255,.28)" strokeWidth="10" strokeLinecap="round"/>)}
    {[0, 1].map((i) => <g key={"d" + i}><rect x={150 + i * 300 - 6} y="66" width="12" height="208" fill="#C9D3E0"/></g>)}
    <circle cx="120" cy="290" r="20" fill="#2A2F3A"/><circle cx="520" cy="290" r="20" fill="#2A2F3A"/>
    <rect x="270" y="48" width="100" height="18" rx="9" fill="#1D2635"/>
    <text x="320" y="62" textAnchor="middle" fontSize="14" fontWeight="800" fill="#7FB0FF" fontFamily={FONT}>M</text>
  </svg>;
};

/** Book shop front: awning, 书店 sign and shelves whose spines pop in. */
export const Shop: React.FC<{age: number; size?: number}> = ({age, size = 620}) => {
  const colors = ["#E04A40", "#2F6BFF", "#E9A916", "#22C55E", "#8B5CF6", "#F97316", "#0EA5E9", "#EC4899"];
  return <svg width={size} height={size * .9} viewBox="0 0 520 470" style={{overflow: "visible"}}>
    <ellipse cx="260" cy="456" rx="230" ry="14" fill="rgba(0,0,0,.25)"/>
    <rect x="40" y="110" width="440" height="340" rx="16" fill="#FFF4E2"/>
    <rect x="70" y="40" width="380" height="64" rx="14" fill="#3A2416"/>
    <text x="260" y="88" textAnchor="middle" fontSize="44" fontWeight="800" fill="#FFD25C" fontFamily={HANZI_FONT} opacity={easeOut((age - 6) / 8)}>书店</text>
    {Array.from({length: 8}, (_, i) => <path key={i} d={`M${24 + i * 59} 108 h59 v34 a29.5 22 0 0 1 -59 0 z`} fill={i % 2 ? "#FFFFFF" : "#E04A40"}/>)}
    <rect x="80" y="190" width="360" height="236" rx="12" fill="#5A3A24"/>
    {[0, 1, 2].map((row) => <g key={row}>
      <rect x="92" y={262 + row * 78} width="336" height="10" fill="#3A2416"/>
      {Array.from({length: 9}, (_, i) => {
        const k = row * 9 + i, a = easeOut((age - 4 - k * .9) / 6);
        const h = 48 + ((k * 37) % 18);
        return <rect key={i} x={100 + i * 36} y={262 + row * 78 - h * a} width="28" height={h * a} rx="4" fill={colors[k % colors.length]}/>;
      })}
    </g>)}
  </svg>;
};

/** Open book; chars are written on its pages. confusedAge ≥ 0 scrambles and blurs them. */
export const OpenBook: React.FC<{age: number; chars: string[]; confusedAge?: number; size?: number}> = ({age, chars, confusedAge = -1, size = 860}) => {
  const open = easeInOut(age / 12);
  const confused = confusedAge >= 0;
  return <svg width={size} height={size * .62} viewBox="0 0 800 500" style={{overflow: "visible"}}>
    <ellipse cx="400" cy="470" rx="340" ry="20" fill="rgba(0,0,0,.3)"/>
    <path d="M60 80 Q230 40 400 92 L400 452 Q230 400 60 440 Z" fill="#FFFBF2" transform={`translate(${(1 - open) * 340} 0) scale(${lerp(.02, 1, open)} 1)`} style={{transformOrigin: "400px 0"}}/>
    <path d="M740 80 Q570 40 400 92 L400 452 Q570 400 740 440 Z" fill="#FFF6E6"/>
    <path d="M400 92 L400 452" stroke="#D8C7A6" strokeWidth="6"/>
    <path d="M70 446 Q230 408 400 458 Q570 408 730 446" stroke="#C7B08A" strokeWidth="8" fill="none"/>
    {chars.slice(0, 4).map((ch, i) => {
      const left = i < 2, col = i % 2;
      const x = left ? 150 + col * 140 : 510 + col * 140, y = 290;
      const jitterX = confused ? Math.sin((confusedAge + i * 7) / 2.2) * 10 : 0;
      const jitterR = confused ? Math.sin((confusedAge + i * 5) / 3) * 9 : 0;
      const blur = confused ? 3 + 3 * Math.sin((confusedAge + i * 9) / 3) ** 2 : 0;
      return <text key={i} x={x + jitterX} y={y} textAnchor="middle" fontSize="128" fontWeight="700" fill="#1E1A14"
        fontFamily={HANZI_FONT} opacity={left ? open * easeOut((age - 8 - i * 2) / 6) : easeOut((age - 8 - i * 2) / 6)}
        transform={`rotate(${jitterR} ${x} ${y - 40})`} style={{filter: blur ? `blur(${blur}px)` : undefined}}>{ch}</text>;
    })}
    {confused && [[120, 120], [690, 110], [380, 40], [720, 380], [70, 360]].map(([x, y], i) => {
      const a = confusedAge - i * 3;
      const s = a < 0 ? 0 : lerp(.2, 1, spring(a, 3, .5));
      return <text key={"q" + i} x={x} y={y + Math.sin((confusedAge + i * 6) / 5) * 8} textAnchor="middle" fontSize="96" fontWeight="900"
        fill={ACCENT.bad} fontFamily={FONT} transform={`scale(${s})`} style={{transformOrigin: `${x}px ${y}px`}} opacity={a < 0 ? 0 : 1}>?</text>;
    })}
  </svg>;
};

/** Phone frame with a genuine capture or a generic incoming-call screen. */
export const PhoneFrame: React.FC<{screen?: string; crop?: {y: number}; width?: number; children?: React.ReactNode}> = ({screen, crop, width = 430, children}) => {
  const height = width * 2.08;
  return <div style={{position: "relative", width, height, borderRadius: width * .16, background: "#0B0C10", padding: width * .035,
    boxShadow: "0 50px 110px rgba(0,0,0,.5), inset 0 0 0 3px #2A2D36, 0 0 0 2px rgba(255,255,255,.12)"}}>
    <div style={{position: "relative", width: "100%", height: "100%", borderRadius: width * .13, overflow: "hidden", background: "#000"}}>
      {screen && <Img src={staticFile(screen)} style={{position: "absolute", left: 0, top: crop ? -crop.y * (width * .93) / 1179 : 0, width: "100%"}}/>}
      {children}
      <div style={{position: "absolute", left: "50%", top: width * .03, width: width * .3, height: width * .075, marginLeft: -width * .15,
        borderRadius: 999, background: "#000"}}/>
    </div>
  </div>;
};

export const LogoTile: React.FC<{size: number; style?: React.CSSProperties}> = ({size, style}) =>
  <div style={{width: size, height: size, borderRadius: size * .26, overflow: "hidden", boxShadow: `0 ${size * .12}px ${size * .3}px rgba(224,74,64,.45)`, ...style}}>
    <Img src={staticFile(BRAND_LOGO)} style={{width: "100%", height: "100%"}}/>
  </div>;

export const drawProgress = dash;
