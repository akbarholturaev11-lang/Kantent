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
const pillRim = ["rgba(167,243,208,0.28)", "rgba(253,224,172,0.28)"];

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
  const titleSize = charLen <= 14 ? 112 : charLen <= 22 ? 100 : charLen <= 30 ? 84 : 70;
  const split = images.length === 2;
  const glow = coverVisual?.spotlight ?? spotlight ?? "#2F6BFF";
  const hasTerms = terms.length > 0;

  return <AbsoluteFill style={{
    background: "linear-gradient(170deg, #07090D 0%, #0D1118 52%, #111622 100%)",
    color: "#FFFFFF",
    fontFamily: DISPLAY_FONT,
    overflow: "hidden",
  }}>
    {/* Ambient studio spotlight keeps focus clean at full 9:16 and 3:4 / 1:1 grid sizes */}
    <div style={{
      position: "absolute", left: 110, top: 680, width: 860, height: 860, borderRadius: "50%",
      background: `radial-gradient(closest-side, ${glow}30, transparent 74%)`,
    }} />
    {background && <Img src={staticFile(background)} style={{
      position: "absolute", inset: -24, width: 1128, height: 1968, objectFit: "cover",
      filter: `blur(${split ? 14 : 6}px) brightness(0.42)`,
    }} />}
    {background && <AbsoluteFill style={{
      background: "linear-gradient(180deg, rgba(7,9,13,0.92) 10%, rgba(7,9,13,0.58) 50%, rgba(7,9,13,0.95) 90%)",
    }} />}

    {/* Centered 1:1 / 3:4 Reels-grid safe header (y >= 440) */}
    <div style={{
      position: "absolute", top: 444, left: 0, right: 0, textAlign: "center",
      fontSize: 26, fontWeight: 700, letterSpacing: "0.24em", color: "rgba(255,255,255,0.56)",
    }}>HSK AI</div>

    <div style={{
      position: "absolute", top: 492, left: 96, right: 96, height: 230,
      display: "grid", placeItems: "center", textAlign: "center",
      fontSize: titleSize, fontWeight: 900, lineHeight: 0.98, letterSpacing: "-0.03em",
      textTransform: "uppercase", textWrap: "balance", overflowWrap: "anywhere",
      textShadow: "0 12px 34px rgba(0,0,0,0.72)",
    }}>{title}</div>

    {/* Optional clean Hanzi comparison / focus capsules */}
    {hasTerms && <div style={{
      position: "absolute", top: 752, left: 80, right: 80,
      display: "flex", justifyContent: "center", alignItems: "center", gap: 36,
    }}>
      {terms.map((term, index) => <div key={term} style={{
        padding: "14px 36px 18px", borderRadius: 34,
        background: "rgba(255,255,255,0.08)",
        border: `1.5px solid ${pillRim[index % pillRim.length]}`,
        boxShadow: "0 20px 50px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.16)",
        fontFamily: HANZI_FONT, fontWeight: 700, whiteSpace: "nowrap",
        fontSize: term.length > 4 ? 60 : term.length > 2 ? 72 : 90, lineHeight: 1.05,
        color: "#FFFFFF",
      }}>{term}</div>)}
    </div>}

    {/* Legacy illustrated paired photo cards (kept minimal and untangled) */}
    {split && images.map((src, index) => <Img key={src} src={staticFile(src)} style={{
      position: "absolute", left: index ? 580 : 120, top: 940, width: 380, height: 440,
      objectFit: "cover", objectPosition: "50% 62%", borderRadius: 34,
      border: `2px solid ${pillRim[index % pillRim.length]}`,
      transform: `rotate(${index ? 3.5 : -3.5}deg)`, boxShadow: "0 28px 64px rgba(0,0,0,0.58)",
    }} />)}

    {/* Sharp stage-only video crop fallback when no vector/screen/static art exists */}
    {frameData && !background && !coverVisual && !screenCard && <Img src={frameData} style={{
      position: "absolute", left: 170, top: hasTerms ? 930 : 785, width: 740, height: hasTerms ? 500 : 590,
      borderRadius: 38, objectFit: "cover", objectPosition: "center 50%",
      border: "1.5px solid rgba(255,255,255,0.16)", boxShadow: "0 32px 84px rgba(0,0,0,0.68)",
    }} />}

    {/* Genuine app screen showcase for minimalist ad covers */}
    {screenCard && <div style={{
      position: "absolute", left: 0, right: 0, top: 775, display: "flex", justifyContent: "center",
    }}>
      <PhoneFrame screen={screenCard.image} crop={screenCard.crop ?? undefined} width={330} />
    </div>}

    {/* Minimalist native studio composition: crisp HSK AI panda + single focal vector or bubble */}
    {!split && !screenCard && (coverVisual || svg) && <div style={{
      position: "absolute", left: 80, right: 80, top: hasTerms ? 935 : 790, height: hasTerms ? 500 : 620,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 42,
    }}>
      {svg && <Img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)} style={{
        width: hasTerms ? 310 : coverVisual ? 360 : 410, height: "auto",
        filter: "drop-shadow(0 28px 42px rgba(0,0,0,0.65))",
      }} />}
      {coverVisual?.hanziBubble && <div style={{
        position: "relative", padding: "30px 48px", borderRadius: "44px 44px 44px 12px",
        background: "rgba(255,255,255,0.09)", border: "2px solid rgba(255,255,255,0.22)",
        boxShadow: "0 30px 70px rgba(0,0,0,0.52), inset 0 1.5px 0 rgba(255,255,255,0.2)",
        fontFamily: HANZI_FONT, fontSize: 92, fontWeight: 700, lineHeight: 1.05, color: "#FFFFFF",
        whiteSpace: "nowrap",
      }}>{coverVisual.hanziBubble}</div>}
      {!coverVisual?.hanziBubble && coverVisual?.objectKind && <div style={{
        display: "grid", placeItems: "center",
        filter: "drop-shadow(0 28px 48px rgba(0,0,0,0.58))",
      }}><CoverObject kind={coverVisual.objectKind} size={hasTerms ? 330 : 380} /></div>}
    </div>}

    {/* Legacy paired panda sits foreground without blocking Hanzi chips */}
    {split && svg && <Img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)} style={{
      position: "absolute", left: 370, top: 1005, width: 340, height: "auto",
      filter: "drop-shadow(0 26px 34px rgba(0,0,0,0.72))",
    }} />}
  </AbsoluteFill>;
};

registerRoot(() => <Composition id="HSKAI-Cover" component={Cover} width={1080} height={1920} fps={30}
  durationInFrames={1} defaultProps={{ title: "", terms: [], images: [], background: null, pandaMood: null } as CoverProps} />);
