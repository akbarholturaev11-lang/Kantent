import { AbsoluteFill, Composition, Img, registerRoot, staticFile } from "remotion";
import characters from "../content/characters/hsk-ai-characters.json";
import { MeaningIcon } from "./pro-motion/MeaningIcons";
import { Bag, Cup, Gift, OpenBook, PhoneFrame, Shop, Train } from "./live-event/Objects";
import { Badge } from "./live-event/theme";

type CoverVisual = {
  objectKind?: string;
  stageState?: string;
  chars?: string[];
  hanziBubble?: string;
  spotlight?: string;
};

type CoverProps = {
  kicker?: string;
  title: string;
  terms: string[];
  badTermIndex?: number;
  images: string[];
  background: string | null;
  frameData?: string;
  pandaMood: string | null;
  coverVisual?: CoverVisual;
  screenCard?: { image: string; crop?: { y: number } | null };
  spotlight?: string;
};

const DISPLAY_FONT = "'SF Pro Display', 'Arial Narrow', system-ui, -apple-system, 'Segoe UI', Inter, 'Noto Sans', Arial, sans-serif";
const HANZI_FONT = "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Noto Sans SC', sans-serif";
const pillRim = ["rgba(167,243,208,0.34)", "rgba(253,224,172,0.34)"];

const CoverObject: React.FC<{ kind: string; state?: string; chars?: string[]; size: number }> = ({ kind, state, chars, size }) => {
  const confused = state === "confused" ? 18 : -1;
  const spilled = state === "spilled" ? 16 : -1;
  if (kind === "open-book") return <OpenBook age={20} chars={chars?.length ? chars : ["词", "说", "记", "好"]} confusedAge={confused} size={size} />;
  if (kind === "bag") return <Bag age={20} ribbon={state === "missing" || state === "missing-x" ? "missing" : "none"} size={size} />;
  if (kind === "cup") return <Cup age={20} spillAge={spilled} size={size} />;
  if (kind === "gift") return <Gift age={20} ghost={state === "missing" || state === "missing-x"} size={size * 0.9} />;
  if (kind === "train") return <Train age={20} size={size * 1.15} />;
  if (kind === "shop") return <Shop age={20} size={size} />;
  const badgeGlyph = state === "missing-x" || state === "crossed" || state === "wrong" ? "✕" : state === "missing" ? "?" : null;
  return <div style={{ position: "relative", display: "grid", placeItems: "center" }}>
    <MeaningIcon kind={kind} age={20} size={size * 0.72} tint="#F8FAFC" />
    {badgeGlyph && <Badge glyph={badgeGlyph} age={20} size={Math.round(size * 0.34)} style={{ right: -20, top: -20 }} />}
  </div>;
};

const Cover = ({ kicker, title, terms, badTermIndex, images, background, frameData, pandaMood, coverVisual, screenCard, spotlight }: CoverProps) => {
  const panda = characters.characters.find((item) => item.id === "panda");
  const svg = pandaMood && (panda?.svg as Record<string, string> | undefined)?.[pandaMood];
  const charLen = Array.from(title).length;
  // Single-line bold punch when compact (<= 22 chars); gracefully scales to fit 900px width.
  const singleLine = charLen <= 22;
  const titleSize = singleLine
    ? Math.min(116, Math.max(58, Math.floor(880 / (Math.max(charLen, 1) * 0.6))))
    : 68;
  const split = images.length === 2;
  const glow = coverVisual?.spotlight ?? spotlight ?? "#2F6BFF";
  const chinesePills = terms.length > 0 ? terms : coverVisual?.hanziBubble ? [coverVisual.hanziBubble] : [];
  const objKind = coverVisual?.objectKind;
  const isBackdropStage = !split && !screenCard && objKind === "open-book";
  const isSideProp = !split && !screenCard && Boolean(objKind) && !isBackdropStage;
  const hasStageFrame = Boolean(frameData && !background && !coverVisual && !screenCard);

  return <AbsoluteFill style={{
    background: "linear-gradient(175deg, #07090D 0%, #0D1119 52%, #0A0D13 100%)",
    color: "#FFFFFF",
    fontFamily: DISPLAY_FONT,
    overflow: "hidden",
  }}>
    {/* Focused backlight behind large lower hero character */}
    <div style={{
      position: "absolute", left: 60, top: 730, width: 960, height: 960, borderRadius: "50%",
      background: `radial-gradient(closest-side, ${glow}38, transparent 72%)`,
    }} />
    {background && <Img src={staticFile(background)} style={{
      position: "absolute", inset: -24, width: 1128, height: 1968, objectFit: "cover",
      filter: `blur(${split ? 14 : 6}px) brightness(0.34)`,
    }} />}
    {background && <AbsoluteFill style={{
      background: "linear-gradient(180deg, rgba(7,9,13,0.94) 10%, rgba(7,9,13,0.58) 50%, rgba(7,9,13,0.96) 92%)",
    }} />}

    {/* Ultra-clean top wordmark + intrigue kicker + 1-line punchy headline + Chinese text */}
    <div style={{
      position: "absolute", top: 304, left: 0, right: 0, textAlign: "center",
      fontSize: 22, fontWeight: 700, letterSpacing: "0.26em", color: "rgba(255,255,255,0.44)",
    }}>HSK AI</div>

    <div style={{
      position: "absolute", top: 344, left: 72, right: 72,
      display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 14,
    }}>
      {kicker && <div style={{
        fontSize: 38, fontWeight: 600, lineHeight: 1.15, letterSpacing: "-0.01em",
        color: "rgba(255,255,255,0.8)", maxWidth: 880,
      }}>{kicker}</div>}

      <div style={{
        fontSize: titleSize, fontWeight: 900, lineHeight: 0.96, letterSpacing: "-0.03em",
        textTransform: "uppercase", whiteSpace: singleLine ? "nowrap" : "normal",
        textWrap: singleLine ? undefined : "balance",
        textShadow: "0 12px 34px rgba(0,0,0,0.78)",
      }}>{title}</div>

      {chinesePills.length > 0 && <div style={{
        marginTop: 4, display: "flex", justifyContent: "center", alignItems: "center", gap: 20, flexWrap: "wrap",
      }}>
        {chinesePills.map((term, index) => {
          const isBad = badTermIndex === index || term.startsWith("✕");
          return <div key={term} style={{
            padding: chinesePills.length === 1 ? "9px 32px 12px" : "9px 26px 12px",
            borderRadius: 999,
            background: isBad ? "rgba(239,68,68,0.18)" : chinesePills.length === 1 ? `${glow}24` : "rgba(255,255,255,0.09)",
            border: `1.5px solid ${isBad ? "rgba(255,90,90,0.65)" : chinesePills.length === 1 ? `${glow}66` : pillRim[index % pillRim.length]}`,
            boxShadow: "0 16px 40px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.18)",
            fontFamily: HANZI_FONT, fontWeight: 700, whiteSpace: "nowrap",
            fontSize: term.length > 5 ? 46 : term.length > 3 ? 54 : 60, lineHeight: 1.05,
            color: isBad ? "#FFB4B4" : "#FFFFFF",
          }}>{term}</div>;
        })}
      </div>}
    </div>

    {/* Legacy paired cards tucked behind lower-foreground Panda shoulders */}
    {split && images.map((src, index) => <Img key={src} src={staticFile(src)} style={{
      position: "absolute", left: index ? 585 : 95, top: 825, width: 400, height: 470,
      objectFit: "cover", objectPosition: "50% 62%", borderRadius: 34,
      border: `1.5px solid ${pillRim[index % pillRim.length]}`,
      transform: `rotate(${index ? 4 : -4}deg)`, boxShadow: "0 28px 64px rgba(0,0,0,0.6)",
      opacity: 0.92,
    }} />)}

    {/* Genuine app capture for ads (centered cleanly alone, or paired right when ad story includes a character) */}
    {screenCard && <div style={{
      position: "absolute", left: svg ? undefined : 0, right: svg ? 88 : 0, top: svg ? 745 : 720,
      display: "flex", justifyContent: "center",
    }}>
      <PhoneFrame screen={screenCard.image} crop={screenCard.crop ?? undefined} width={svg ? 345 : 385} />
    </div>}

    {/* Sharp stage-only video crop fallback */}
    {hasStageFrame && frameData && <Img src={frameData} style={{
      position: "absolute",
      left: svg ? 140 : 160,
      top: svg ? 675 : 760,
      width: svg ? 800 : 760,
      height: svg ? 455 : 610,
      borderRadius: 38, objectFit: "cover", objectPosition: "center 50%",
      border: "1.5px solid rgba(255,255,255,0.16)", boxShadow: "0 32px 84px rgba(0,0,0,0.68)",
    }} />}

    {/* Full-width backdrop stage prop behind hero Panda shoulders (e.g., confused textbook with red ?) */}
    {isBackdropStage && objKind && <div style={{
      position: "absolute", left: 0, right: 0, top: 658,
      display: "flex", justifyContent: "center",
      filter: "drop-shadow(0 28px 44px rgba(0,0,0,0.68))",
    }}>
      <CoverObject kind={objKind} state={coverVisual?.stageState} chars={coverVisual?.chars} size={740} />
    </div>}

    {/* Dramatic side prop beside reaction hero Panda (grounded at chest height with right margin) */}
    {isSideProp && objKind && <div style={{
      position: "absolute",
      right: svg ? 245 : 0, left: svg ? undefined : 0,
      top: svg ? 1020 : 840,
      display: "flex", justifyContent: "center",
      filter: "drop-shadow(0 28px 44px rgba(0,0,0,0.68))",
    }}>
      <CoverObject kind={objKind} state={coverVisual?.stageState} chars={coverVisual?.chars} size={svg ? 320 : 460} />
    </div>}

    {/* Large reaction character rising cleanly from bottom edge */}
    {svg && <Img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)} style={{
      position: "absolute",
      left: screenCard ? 45 : isSideProp ? 45 : hasStageFrame ? 270 : split ? 180 : 150,
      top: screenCard ? 885 : isBackdropStage ? 925 : hasStageFrame ? 1150 : split ? 895 : isSideProp ? 890 : 840,
      width: screenCard ? 610 : isSideProp ? 720 : hasStageFrame ? 540 : split ? 720 : 780,
      height: "auto",
      filter: "drop-shadow(0 32px 48px rgba(0,0,0,0.78))",
    }} />}

    {/* Bottom dark fade grounds the rising portrait below the 3:4 crop */}
    <div style={{
      position: "absolute", left: 0, right: 0, bottom: 0, height: 290,
      background: "linear-gradient(180deg, transparent 0%, rgba(7,9,13,0.58) 45%, #07090D 78%)",
      pointerEvents: "none",
    }} />
  </AbsoluteFill>;
};

registerRoot(() => <Composition id="HSKAI-Cover" component={Cover} width={1080} height={1920} fps={30}
  durationInFrames={1} defaultProps={{ title: "", terms: [], images: [], background: null, pandaMood: null } as CoverProps} />);
