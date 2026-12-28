import type {CSSProperties, ReactNode} from "react";
import visual from "../../content/visual-system.json";
import {springProgress} from "../../scripts/pro-motion-plan.mjs";

/** Live-event motion tokens: every number lives in visual-system.json#liveEventMotion. */
export type MoodTokens = {from:string;to:string;glow:string;ink:string;muted:string;surface:string;line:string};
export const LIVE = visual.liveEventMotion;
export const W = 1080, H = 1920, FPS = 30;
export const ACCENT = LIVE.accents as Record<string, string>;
export const FONT = `var(--kantent-live-font, ${LIVE.fontFamily})`, HANZI_FONT = `var(--kantent-live-hanzi, ${LIVE.hanziFontFamily})`;
export const moodOf = (id: string): MoodTokens => (LIVE.moods as Record<string, MoodTokens>)[id] ?? LIVE.moods.dark;
export const isLight = (id: string) => id === "light" || id === "brand";

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
export const easeIn = (t: number) => clamp01(t) ** 3;
export const easeInOut = (t: number) => {const x = clamp01(t); return x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Damped spring 0→1 (overshoots slightly); 0 before `frames` reaches 0. */
export const spring = (frames: number, hz = LIVE.entry.naturalHz, damping = LIVE.entry.dampingRatio) =>
  frames <= 0 ? 0 : springProgress(frames, FPS, {naturalHz: hz, dampingRatio: damping});
/** Blur-in reveal used by every element: opacity, blur and rise from one progress. */
export const reveal = (age: number, frames = LIVE.word.frames, blur = LIVE.word.blurPx, rise = LIVE.word.risePx): CSSProperties => {
  const t = easeOut(age / frames);
  return {opacity: age < 0 ? 0 : t, filter: t < 1 ? `blur(${(1 - t) * blur}px)` : undefined, translate: `0 ${(1 - t) * rise}px`};
};
/** Pop-in with spring scale, for badges, tiles and stamps. */
export const pop = (age: number, from = .4, hz = 3, damping = .55): CSSProperties => {
  if (age < 0) return {opacity: 0, scale: String(from)};
  const s = spring(age, hz, damping);
  return {opacity: clamp01(age / 4), scale: String(lerp(from, 1, s))};
};

export const Glass: React.FC<{children?: ReactNode; style?: CSSProperties; mood: string; radius?: number}> = ({children, style, mood, radius = 44}) => {
  const m = moodOf(mood), light = isLight(mood);
  return <div style={{position: "relative", borderRadius: radius, background: light ? "#FFFFFF" : m.surface,
    border: `2px solid ${m.line}`, boxShadow: light ? "0 30px 70px rgba(20,24,40,.14), 0 4px 14px rgba(20,24,40,.06)" :
      "0 30px 80px rgba(0,0,0,.38), inset 0 1.5px 0 rgba(255,255,255,.14)",
    backdropFilter: light ? undefined : "blur(18px)", ...style}}>{children}</div>;
};

/** Round stamp with ✓, ✕, ? or ! that lands with an impact. */
export const Badge: React.FC<{glyph: "✓" | "✕" | "?" | "!"; age: number; size?: number; style?: CSSProperties}> = ({glyph, age, size = 120, style}) => {
  const color = glyph === "✓" ? ACCENT.good : glyph === "✕" ? ACCENT.bad : glyph === "?" ? ACCENT.gold : ACCENT.info;
  const p = pop(age, 1.8, 3.4, .5);
  return <div style={{position: "absolute", width: size, height: size, borderRadius: "50%", background: color,
    display: "grid", placeItems: "center", boxShadow: `0 14px 40px ${color}88, inset 0 2px 0 rgba(255,255,255,.35)`,
    border: "5px solid #FFFFFF", ...p, ...style}}>
    <svg width={size * .52} height={size * .52} viewBox="0 0 40 40" fill="none">
      {glyph === "✓" && <path d="M8 21 L17 30 L33 11" stroke="#FFF" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round"
        pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut((age - 3) / 8)}/>}
      {glyph === "✕" && <g stroke="#FFF" strokeWidth="6.5" strokeLinecap="round">
        <path d="M10 10 L30 30" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut((age - 2) / 6)}/>
        <path d="M30 10 L10 30" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut((age - 5) / 6)}/></g>}
      {(glyph === "?" || glyph === "!") && <text x="20" y="31" textAnchor="middle" fontSize="34" fontWeight="900" fill="#FFF" fontFamily={FONT}>{glyph}</text>}
    </svg>
  </div>;
};

/** Mouse pointer that glides between targets and presses on `pressAge`. */
export const Cursor: React.FC<{x: number; y: number; pressAge?: number; opacity?: number}> = ({x, y, pressAge = -99, opacity = 1}) => {
  const press = pressAge >= 0 && pressAge < 9 ? Math.sin(Math.PI * pressAge / 9) : 0;
  const ripple = pressAge >= 0 && pressAge < 18 ? pressAge / 18 : -1;
  return <div style={{position: "absolute", left: x, top: y, width: 0, height: 0, opacity, pointerEvents: "none", zIndex: 20}}>
    {ripple >= 0 && <div style={{position: "absolute", left: -60 * ripple - 10, top: -60 * ripple - 10, width: 120 * ripple + 20, height: 120 * ripple + 20,
      borderRadius: "50%", border: `5px solid rgba(255,255,255,${.85 * (1 - ripple)})`, boxShadow: `0 0 24px rgba(255,255,255,${.4 * (1 - ripple)})`}}/>}
    <svg width="78" height="92" viewBox="0 0 26 31" style={{position: "absolute", left: -6, top: -4, scale: String(1 - press * .18), transformOrigin: "6px 4px",
      filter: "drop-shadow(0 8px 14px rgba(0,0,0,.45))"}}>
      <path d="M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26.2 L12.2 16.8 L20.5 16.8 Z" fill="#FFFFFF" stroke="#111" strokeWidth="1.8" strokeLinejoin="round"/>
    </svg>
  </div>;
};

/** Cursor path: spring between successive targets [{frame,x,y}], press at each with press:true. */
export function cursorAt(points: {frame: number; x: number; y: number; press?: boolean}[], frame: number) {
  let x = points[0].x, y = points[0].y, pressAge = -99;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (frame < p.frame) break;
    const prev = i > 0 ? points[i - 1] : {x: p.x + 260, y: p.y + 320};
    const t = spring(frame - p.frame, 2.6, .86);
    x = lerp(prev.x, p.x, t); y = lerp(prev.y, p.y, t);
    if (p.press) pressAge = frame - p.frame - 7;
  }
  return {x, y, pressAge};
}

export const hanziStyle = (size: number, color: string): CSSProperties =>
  ({fontFamily: HANZI_FONT, fontWeight: 700, fontSize: size, lineHeight: 1, color, whiteSpace: "nowrap"});
