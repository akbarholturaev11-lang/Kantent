import type { CSSProperties, ReactNode } from "react";
import { Img, staticFile } from "remotion";
import { svgUri } from "../IllustratedLessonScene";
import {
  ACCENT,
  Badge,
  Cursor,
  FONT,
  Glass,
  HANZI_FONT,
  clamp01,
  cursorAt,
  easeInOut,
  easeOut,
  isLight,
  lerp,
  moodOf,
  pop,
  reveal,
  spring,
} from "../live-event/theme";
import type { StageInput } from "../live-event/Stages";

/* eslint-disable @typescript-eslint/no-explicit-any */

const CJK = /[㐀-鿿]/u;
const Center: React.FC<{ children: ReactNode; style?: CSSProperties }> = ({
  children,
  style,
}) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      ...style,
    }}
  >
    {children}
  </div>
);

function resolveImageSrc(src: unknown): string | null {
  if (typeof src !== "string" || !src.trim()) return null;
  if (/^(?:data:|https?:\/\/|file:\/\/)/i.test(src)) return src;
  return staticFile(src.replace(/^public\//, ""));
}

/** 1. Studio Product Hero: verified product photo on floating glass pedestal + verified spec pill (zero price). */
export const ShopProductHeroStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const imgSrc = resolveImageSrc(props.image);
  const cardSize = Math.min(540, s.w * 0.84, s.h * 0.64);
  const floatY = Math.sin(f / 18) * 9;
  const tilt = Math.sin(f / 26) * 1.4;
  const sweep = easeOut((age - 4) / 22);
  const badgeGlyph = props.badge as "✓" | "✕" | "?" | "!" | undefined;

  return (
    <Center>
      <div
        style={{
          position: "relative",
          width: cardSize,
          height: cardSize,
          ...pop(age, 0.82, 2.5, 0.72),
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "10%",
            right: "10%",
            bottom: -26,
            height: 46,
            borderRadius: "50%",
            background: `radial-gradient(closest-side, ${ACCENT.gold}66, transparent)`,
            filter: "blur(8px)",
          }}
        />
        <Glass
          mood={mood}
          radius={44}
          style={{
            width: cardSize,
            height: cardSize,
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
            background: isLight(mood) ? "#FFFFFF" : "rgba(255,255,255,0.96)",
            translate: `0 ${floatY}px`,
            rotate: `${tilt}deg`,
          }}
        >
          {imgSrc ? (
            <Img
              src={imgSrc}
              style={{
                width: "90%",
                height: "90%",
                objectFit: "contain",
                filter: "drop-shadow(0 18px 34px rgba(15,23,42,0.22))",
              }}
            />
          ) : (
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: 38,
                color: "#334155",
              }}
            >
              {String(props.title ?? "HSK AI SHOP")}
            </div>
          )}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background: `linear-gradient(115deg, transparent ${sweep * 140 - 45}%, rgba(255,255,255,0.45) ${sweep * 140 - 20}%, transparent ${sweep * 140 + 5}%)`,
            }}
          />
        </Glass>
        {badgeGlyph && (
          <Badge
            glyph={badgeGlyph}
            age={age - 8}
            size={104}
            style={{ right: -24, top: -24 }}
          />
        )}
      </div>
      {props.pill && (
        <div
          style={{
            ...reveal(age - 6),
            marginTop: 34,
            padding: "16px 34px",
            borderRadius: 999,
            background: props.tone
              ? (ACCENT[props.tone] ?? ACCENT.brand)
              : m.surface,
            border: props.tone ? "none" : `2px solid ${m.line}`,
            color: props.tone ? "#FFFFFF" : m.ink,
            fontFamily: CJK.test(String(props.pill)) ? HANZI_FONT : FONT,
            fontWeight: 800,
            fontSize: 38,
            whiteSpace: "nowrap",
          }}
        >
          {String(props.pill)}
        </div>
      )}
    </Center>
  );
};

/** 2. Macro Spec Zoom: animated focus-loupe zooming onto verified detail coordinates of real product photo. */
export const ShopMacroZoomStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const imgSrc = resolveImageSrc(props.image);
  const box = Math.min(540, s.w * 0.84, s.h * 0.64);
  const focusX = Number.isFinite(props.focusX) ? Number(props.focusX) : 52;
  const focusY = Number.isFinite(props.focusY) ? Number(props.focusY) : 50;
  const zoomTo = Number.isFinite(props.zoom) ? Number(props.zoom) : 1.7;
  const t = easeInOut(age / 24);
  const scale = lerp(1.02, zoomTo, t);
  const callout = String(props.callout ?? "");
  const sub = String(props.sub ?? "");

  return (
    <Center>
      <div
        style={{
          position: "relative",
          width: box,
          height: box,
          ...reveal(age),
        }}
      >
        <Glass
          mood={mood}
          radius={44}
          style={{
            width: box,
            height: box,
            overflow: "hidden",
            background: "#FFFFFF",
          }}
        >
          {imgSrc && (
            <Img
              src={imgSrc}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transformOrigin: `${focusX}% ${focusY}%`,
                scale: String(scale),
              }}
            />
          )}
          <div
            style={{
              position: "absolute",
              left: `${focusX}%`,
              top: `${focusY}%`,
              width: 170,
              height: 170,
              marginLeft: -85,
              marginTop: -85,
              borderRadius: "50%",
              border: `6px solid ${ACCENT.gold}`,
              boxShadow: `0 0 0 8px rgba(233,169,22,0.22), 0 14px 36px rgba(0,0,0,0.35)`,
              ...pop(age - 8, 1.4, 2.8, 0.7),
            }}
          />
        </Glass>
      </div>
      {(callout || sub) && (
        <div
          style={{
            ...reveal(age - 10),
            marginTop: 28,
            padding: "18px 34px",
            borderRadius: 28,
            background: m.surface,
            border: `2px solid ${m.line}`,
            textAlign: "center",
            maxWidth: s.w * 0.94,
          }}
        >
          {callout && (
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: 40,
                color: m.ink,
                lineHeight: 1.15,
              }}
            >
              {callout}
            </div>
          )}
          {sub && (
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 600,
                fontSize: 30,
                color: m.muted,
                marginTop: 8,
              }}
            >
              {sub}
            </div>
          )}
        </div>
      )}
    </Center>
  );
};

/** 3. Spec Compare: side-by-side / stacked Wrong vs Right or Before vs After cards. */
export const ShopSpecCompareStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const badTitle = String(props.badTitle ?? "");
  const badSub = String(props.badSub ?? "");
  const goodTitle = String(props.goodTitle ?? "");
  const goodSub = String(props.goodSub ?? "");
  const imgSrc = resolveImageSrc(props.image);
  const flipAt = s.when((p) => p.revealed === true || p.focus === 1);
  const goodAge = Number.isFinite(flipAt) ? f - flipAt : age - 14;
  const goodVisible = goodAge >= -2;
  const cardW = Math.min(760, s.w * 0.96);

  return (
    <Center style={{ gap: 28 }}>
      <Glass
        mood={mood}
        radius={34}
        style={{
          width: cardW,
          padding: "28px 32px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: goodVisible ? 0.62 : 1,
          borderColor: `${ACCENT.bad}88`,
          ...reveal(age),
        }}
      >
        <div style={{ flex: 1, paddingRight: 20 }}>
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 38,
              color: m.ink,
              lineHeight: 1.15,
            }}
          >
            {badTitle}
          </div>
          {badSub && (
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 600,
                fontSize: 28,
                color: m.muted,
                marginTop: 8,
              }}
            >
              {badSub}
            </div>
          )}
        </div>
        <div
          style={{ position: "relative", width: 88, height: 88, flex: "none" }}
        >
          <Badge
            glyph="✕"
            age={age - 5}
            size={86}
            style={{ left: 0, top: 0 }}
          />
        </div>
      </Glass>

      <Glass
        mood={mood}
        radius={36}
        style={{
          width: cardW,
          padding: "28px 32px",
          display: "flex",
          alignItems: "center",
          gap: 24,
          borderColor: `${ACCENT.good}CC`,
          boxShadow: `0 24px 60px ${ACCENT.good}28`,
          ...pop(goodAge, 0.88, 2.6, 0.72),
        }}
      >
        {imgSrc && (
          <div
            style={{
              width: 136,
              height: 136,
              borderRadius: 24,
              background: "#FFFFFF",
              overflow: "hidden",
              display: "grid",
              placeItems: "center",
              flex: "none",
            }}
          >
            <Img
              src={imgSrc}
              style={{ width: "90%", height: "90%", objectFit: "contain" }}
            />
          </div>
        )}
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 850,
              fontSize: 40,
              color: m.ink,
              lineHeight: 1.15,
            }}
          >
            {goodTitle}
          </div>
          {goodSub && (
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 650,
                fontSize: 28,
                color: ACCENT.good,
                marginTop: 8,
              }}
            >
              {goodSub}
            </div>
          )}
        </div>
        <div
          style={{ position: "relative", width: 88, height: 88, flex: "none" }}
        >
          <Badge
            glyph="✓"
            age={goodAge - 4}
            size={86}
            style={{ left: 0, top: 0 }}
          />
        </div>
      </Glass>
    </Center>
  );
};

/** 4. Pack Resource Math: price-free count-up (e.g. 10 × 12 = 120 sheets / 100+ days). */
export const ShopPackMathStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const left = Number(props.left ?? 10);
  const right = Number(props.right ?? 12);
  const total = Number(props.total ?? left * right);
  const unitLabel = String(props.unitLabel ?? "");
  const formulaLabel = String(props.formulaLabel ?? `${left} × ${right}`);
  const footnote = String(props.footnote ?? "");
  const progress = easeOut((age - 4) / 24);
  const currentTotal = Math.round(total * progress);

  return (
    <Center style={{ gap: 24 }}>
      <div
        style={{
          ...reveal(age),
          padding: "14px 34px",
          borderRadius: 999,
          background: m.surface,
          border: `2px solid ${m.line}`,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 42,
          color: ACCENT.gold,
        }}
      >
        {formulaLabel}
      </div>
      <Glass
        mood={mood}
        radius={46}
        style={{
          width: Math.min(700, s.w * 0.92),
          padding: "46px 36px",
          textAlign: "center",
          ...pop(age - 3, 0.88, 2.5, 0.72),
        }}
      >
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 168,
            lineHeight: 0.95,
            color: m.ink,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {currentTotal}
        </div>
        {unitLabel && (
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 44,
              color: ACCENT.good,
              marginTop: 14,
            }}
          >
            {unitLabel}
          </div>
        )}
        <div
          style={{
            marginTop: 28,
            height: 16,
            borderRadius: 999,
            background: m.line,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: "100%",
              borderRadius: 999,
              background: `linear-gradient(90deg, ${ACCENT.gold}, ${ACCENT.good})`,
            }}
          />
        </div>
      </Glass>
      {footnote && (
        <div
          style={{
            ...reveal(age - 12),
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: 34,
            color: m.muted,
          }}
        >
          {footnote}
        </div>
      )}
    </Center>
  );
};

/** 5. Verified Spec / Honest-Fit Checklist Card (supports ✓ and ✕ items cleanly). */
export const ShopSpecCardStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const items: Array<{ text: string; ok?: boolean }> = Array.isArray(
    props.items,
  )
    ? props.items
    : [];
  const visibleCount = Number.isFinite(props.count)
    ? Number(props.count)
    : items.length;
  const cardW = Math.min(760, s.w * 0.96);

  return (
    <Center style={{ gap: 20 }}>
      {items.map((item, idx) => {
        if (idx >= visibleCount) return null;
        const at = s.when((p) => (p.count ?? items.length) > idx);
        const age =
          f - (Number.isFinite(at) ? at : from) - (at === from ? idx * 6 : 0);
        const isOk = item.ok !== false;
        const color = isOk ? ACCENT.good : ACCENT.bad;
        return (
          <Glass
            key={idx}
            mood={mood}
            radius={28}
            style={{
              width: cardW,
              padding: "24px 30px",
              display: "flex",
              alignItems: "center",
              gap: 22,
              borderColor: `${color}77`,
              ...reveal(age),
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background: color,
                color: "#FFFFFF",
                display: "grid",
                placeItems: "center",
                fontFamily: FONT,
                fontWeight: 900,
                fontSize: 34,
                flex: "none",
                ...pop(age - 2, 0.5, 3, 0.6),
              }}
            >
              {isOk ? "✓" : "✕"}
            </div>
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 750,
                fontSize: 36,
                color: m.ink,
                lineHeight: 1.2,
              }}
            >
              {item.text}
            </div>
          </Glass>
        );
      })}
    </Center>
  );
};

/** 6. Story + Product Focus: HSK AI cast acts out the moment while real product sits cleanly in focus. */
export const ShopStoryProductStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const castId = String(props.castId ?? "panda");
  const castMood = String(props.castMood ?? "think");
  const bubble = String(props.bubble ?? "");
  const imgSrc = resolveImageSrc(props.image);
  const showProduct = props.showProduct !== false;
  const productAt = s.when((p) => p.showProduct === true);
  const productAge = Number.isFinite(productAt) ? f - productAt : age - 8;
  const breathe = Math.sin(f / 14) * 0.015;

  return (
    <Center style={{ gap: 22 }}>
      {bubble && (
        <Glass
          mood={mood}
          radius={30}
          style={{
            maxWidth: s.w * 0.92,
            padding: "20px 30px",
            textAlign: "center",
            ...reveal(age),
          }}
        >
          <div
            style={{
              fontFamily: CJK.test(bubble) ? HANZI_FONT : FONT,
              fontWeight: 800,
              fontSize: 38,
              color: m.ink,
              lineHeight: 1.2,
            }}
          >
            {bubble}
          </div>
        </Glass>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 32,
          width: "100%",
        }}
      >
        <div
          style={{
            width: 300,
            height: 360,
            display: "grid",
            placeItems: "center",
            scale: `${1 + breathe} ${1 - breathe}`,
            ...pop(age, 0.78, 2.3, 0.68),
          }}
        >
          <Img
            src={svgUri(castId, castMood)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 20px 36px rgba(0,0,0,0.4))",
            }}
          />
        </div>

        {showProduct && imgSrc && (
          <Glass
            mood={mood}
            radius={38}
            style={{
              width: 340,
              height: 340,
              background: "#FFFFFF",
              display: "grid",
              placeItems: "center",
              padding: 18,
              borderColor: `${ACCENT.gold}AA`,
              boxShadow: `0 24px 56px ${ACCENT.gold}33`,
              ...pop(productAge, 0.65, 2.6, 0.66),
            }}
          >
            <Img
              src={imgSrc}
              style={{ width: "92%", height: "92%", objectFit: "contain" }}
            />
          </Glass>
        )}
      </div>
    </Center>
  );
};

/** 7. Comment-Keyword CTA Stage: types exact keyword (no price in video!) -> live price & link in reply/caption. */
export const ShopKeywordCtaStage: React.FC<{ s: StageInput }> = ({ s }) => {
  const { props, f, from, mood } = s;
  const m = moodOf(mood);
  const age = f - from;
  const keyword = String(props.keyword ?? "ДАФТАР");
  const prompt = String(props.prompt ?? "Напиши в комментариях:");
  const sub = String(props.sub ?? "Цена и ссылка — сразу в ответе");
  const imgSrc = resolveImageSrc(props.image);
  const chars = Array.from(keyword);
  const typedCount = Math.min(
    chars.length,
    Math.max(0, Math.floor((age - 6) / 2.2)),
  );
  const typed = chars.slice(0, typedCount).join("");
  const sendFrame = from + 8 + Math.ceil(chars.length * 2.2) + 6;
  const sent = f >= sendFrame + 6;
  const boxW = Math.min(760, s.w * 0.94);
  const cursor = cursorAt(
    [
      { frame: from + 4, x: boxW * 0.35, y: 210 },
      { frame: sendFrame - 6, x: boxW - 86, y: 120, press: true },
    ],
    f,
  );

  return (
    <Center style={{ gap: 24 }}>
      {imgSrc && (
        <Glass
          mood={mood}
          radius={30}
          style={{
            width: 190,
            height: 190,
            background: "#FFFFFF",
            display: "grid",
            placeItems: "center",
            padding: 12,
            ...pop(age, 0.75, 2.6, 0.7),
          }}
        >
          <Img
            src={imgSrc}
            style={{ width: "92%", height: "92%", objectFit: "contain" }}
          />
        </Glass>
      )}
      <div
        style={{
          ...reveal(age - 2),
          fontFamily: FONT,
          fontWeight: 750,
          fontSize: 36,
          color: m.muted,
        }}
      >
        {prompt}
      </div>
      <div style={{ position: "relative", width: boxW, height: 170 }}>
        <Glass
          mood={mood}
          radius={34}
          style={{
            width: boxW,
            height: 126,
            padding: "0 24px 0 36px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderColor: sent ? ACCENT.good : `${ACCENT.gold}AA`,
            ...pop(age - 3, 0.9, 2.5, 0.72),
          }}
        >
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 54,
              color: m.ink,
              letterSpacing: "0.03em",
            }}
          >
            {typed}
            {!sent && Math.floor(f / 7) % 2 === 0 && (
              <span style={{ color: ACCENT.gold, marginLeft: 4 }}>|</span>
            )}
          </div>
          <div
            style={{
              width: 82,
              height: 82,
              borderRadius: "50%",
              background: sent ? ACCENT.good : ACCENT.brand,
              display: "grid",
              placeItems: "center",
              color: "#FFFFFF",
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 38,
              scale: String(
                1 + (sent ? spring(f - sendFrame - 6, 3.2, 0.5) * 0.08 : 0),
              ),
            }}
          >
            {sent ? "✓" : "↑"}
          </div>
        </Glass>
        <Cursor {...cursor} opacity={clamp01((age - 4) / 6)} />
      </div>
      <div
        style={{
          ...reveal(sent ? f - sendFrame - 4 : -99),
          padding: "16px 34px",
          borderRadius: 999,
          background: `${ACCENT.good}28`,
          border: `2px solid ${ACCENT.good}`,
          color: m.ink,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 34,
          textAlign: "center",
        }}
      >
        {sub}
      </div>
    </Center>
  );
};

export const SHOP_STAGES: Record<string, React.FC<{ s: StageInput }>> = {
  "shop-hero": ShopProductHeroStage,
  "shop-macro": ShopMacroZoomStage,
  "shop-compare": ShopSpecCompareStage,
  "shop-pack-math": ShopPackMathStage,
  "shop-spec-card": ShopSpecCardStage,
  "shop-story": ShopStoryProductStage,
  "shop-keyword-cta": ShopKeywordCtaStage,
};

export function shopStageNaturalHeight(p: Record<string, any>): number {
  switch (p.type) {
    case "shop-hero":
      return 680;
    case "shop-macro":
      return 700;
    case "shop-compare":
      return 520;
    case "shop-pack-math":
      return 540;
    case "shop-spec-card":
      return Math.max(360, (Array.isArray(p.items) ? p.items.length : 3) * 145);
    case "shop-story":
      return 580;
    case "shop-keyword-cta":
      return 620;
    default:
      return 0;
  }
}
