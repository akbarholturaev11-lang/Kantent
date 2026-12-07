import { AbsoluteFill, Composition, Img, registerRoot, staticFile } from "remotion";
import characters from "../content/characters/hsk-ai-characters.json";
import { MeaningIcon } from "./pro-motion/MeaningIcons";
import { Bag, Cup, Gift, PhoneFrame, Shop, Train } from "./live-event/Objects";

type CoverVisual = {
  objectKind?: string;
  hanziBubble?: string;
  spotlight?: string;
};

type CoverProps = {
  title: string;
  terms: string[];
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

const CoverObject: React.FC<{ kind: string; size: number }> = ({ kind, size }) => {
  if (kind === "bag") return <Bag age={20} size={size} />;
  if (kind === "cup") return <Cup age={20} size={size} />;
  if (kind === "gift") return <Gift age={20} size={size * 0.9} />;
  if (kind === "train") return <Train age={20} size={size * 1.15} />;
  if (kind === "shop") return <Shop age={20} size={size} />;
  return <MeaningIcon kind={kind} age={20} size={size * 0.72} tint="#F8FAFC" />;
};

const Cover = ({ title, terms, images, background, frameData, pandaMood, coverVisual, screenCard, spotlight }: CoverProps) => {
  const panda = characters.characters.find((item) => item.id === "panda");
  const svg = pandaMood && (panda?.svg as Record<string, string> | undefined)?.[pandaMood];
  const charLen = Array.from(title).length;
  // Slightly constrained width forces natural 2-line punchy condensed lockup like top Reels grids.
  const titleSize = charLen <= 12 ? 118 : charLen <= 20 ? 106 : charLen <= 28 ? 88 : 72;
  const split = images.length === 2;
  const glow = coverVisual?.spotlight ?? spotlight ?? "#2F6BFF";
  const chinesePills = terms.length > 0 ? terms : coverVisual?.hanziBubble ? [coverVisual.hanziBubble] : [];
  const hasObjectProp = !split && !screenCard && Boolean(coverVisual?.objectKind);

  return <AbsoluteFill style={{
    background: "linear-gradient(175deg, #07090D 0%, #0D1119 52%, #0A0D13 100%)",
    color: "#FFFFFF",
    fontFamily: DISPLAY_FONT,
    overflow: "hidden",
  }}>
    {/* Focused backlight behind large lower hero character */}
    <div style={{
      position: "absolute", left: 60, top: 760, width: 960, height: 960, borderRadius: "50%",
      background: `radial-gradient(closest-side, ${glow}34, transparent 72%)`,
    }} />
    {background && <Img src={staticFile(background)} style={{
      position: "absolute", inset: -24, width: 1128, height: 1968, objectFit: "cover",
      filter: `blur(${split ? 14 : 6}px) brightness(0.36)`,
    }} />}
    {background && <AbsoluteFill style={{
      background: "linear-gradient(180deg, rgba(7,9,13,0.92) 10%, rgba(7,9,13,0.58) 50%, rgba(7,9,13,0.96) 92%)",
    }} />}

    {/* Minimal top header + bold headline + Chinese focus grouped cleanly near top of 3:4 grid */}
    <div style={{
      position: "absolute", top: 342, left: 0, right: 0, textAlign: "center",
      fontSize: 24, fontWeight: 700, letterSpacing: "0.26em", color: "rgba(255,255,255,0.48)",
    }}>HSK AI</div>

    <div style={{
      position: "absolute", top: 382, left: 96, right: 96,
      display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 22,
    }}>
      <div style={{
        maxWidth: 800,
        fontSize: titleSize, fontWeight: 900, lineHeight: 0.94, letterSpacing: "-0.03em",
        textTransform: "uppercase", textWrap: "balance", overflowWrap: "anywhere",
        textShadow: "0 12px 34px rgba(0,0,0,0.76)",
      }}>{title}</div>

      {chinesePills.length > 0 && <div style={{
        display: "flex", justifyContent: "center", alignItems: "center", gap: 24, flexWrap: "wrap",
      }}>
        {chinesePills.map((term, index) => <div key={term} style={{
          padding: chinesePills.length === 1 ? "10px 34px 14px" : "10px 28px 13px",
          borderRadius: 999,
          background: chinesePills.length === 1 ? `${glow}24` : "rgba(255,255,255,0.09)",
          border: `1.5px solid ${chinesePills.length === 1 ? `${glow}66` : pillRim[index % pillRim.length]}`,
          boxShadow: "0 16px 40px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.18)",
          fontFamily: HANZI_FONT, fontWeight: 700, whiteSpace: "nowrap",
          fontSize: term.length > 4 ? 50 : term.length > 2 ? 60 : 68, lineHeight: 1.05,
          color: "#FFFFFF",
        }}>{term}</div>)}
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

    {/* Genuine app capture for ads */}
    {screenCard && <div style={{
      position: "absolute", left: 0, right: 0, top: 750, display: "flex", justifyContent: "center",
    }}>
      <PhoneFrame screen={screenCard.image} crop={screenCard.crop ?? undefined} width={375} />
    </div>}

    {/* Sharp stage-only video crop fallback */}
    {frameData && !background && !coverVisual && !screenCard && <Img src={frameData} style={{
      position: "absolute", left: 160, top: 790, width: 760, height: 610,
      borderRadius: 38, objectFit: "cover", objectPosition: "center 50%",
      border: "1.5px solid rgba(255,255,255,0.16)", boxShadow: "0 32px 84px rgba(0,0,0,0.68)",
    }} />}

    {/* Optional stage object accent docked prominently beside large hero character */}
    {hasObjectProp && coverVisual?.objectKind && <div style={{
      position: "absolute",
      right: svg ? 82 : 0, left: svg ? undefined : 0,
      top: svg ? 1055 : 880,
      display: "flex", justifyContent: "center",
      filter: "drop-shadow(0 28px 44px rgba(0,0,0,0.65))",
    }}>
      <CoverObject kind={coverVisual.objectKind} size={svg ? 335 : 460} />
    </div>}

    {/* Large hero character rising cleanly out of the bottom edge of 3:4 & 9:16 */}
    {!screenCard && svg && <Img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)} style={{
      position: "absolute",
      left: hasObjectProp ? 55 : split ? 180 : 120,
      top: split ? 895 : hasObjectProp ? 865 : 840,
      width: split ? 720 : hasObjectProp ? 760 : 840,
      height: "auto",
      filter: "drop-shadow(0 32px 48px rgba(0,0,0,0.75))",
    }} />}

    {/* Bottom dark fade seamlessly grounds the rising portrait into full 9:16 below the 3:4 crop */}
    <div style={{
      position: "absolute", left: 0, right: 0, bottom: 0, height: 300,
      background: "linear-gradient(180deg, transparent 0%, rgba(7,9,13,0.55) 45%, #07090D 78%)",
      pointerEvents: "none",
    }} />
  </AbsoluteFill>;
};

registerRoot(() => <Composition id="HSKAI-Cover" component={Cover} width={1080} height={1920} fps={30}
  durationInFrames={1} defaultProps={{ title: "", terms: [], images: [], background: null, pandaMood: null } as CoverProps} />);
