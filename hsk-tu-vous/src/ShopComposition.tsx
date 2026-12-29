import type { CSSProperties } from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  Sequence,
  Still,
  staticFile,
  useVideoConfig,
} from "remotion";
import type { CompiledLiveEvents } from "../scripts/live-event-plan.mjs";
import { LiveEventTrack } from "./live-event/LiveEventTrack";
import { LogoTile } from "./live-event/Objects";
import {
  ACCENT,
  FONT,
  HANZI_FONT,
  LIVE,
  W,
  H,
  FPS,
  moodOf,
} from "./live-event/theme";
import { svgUri } from "./IllustratedLessonScene";

export type ShopVideoProps = {
  liveEvents: CompiledLiveEvents;
  voiceAudioSrc?: string | null;
  bgmSrc?: string | null;
  bgmVolume?: number;
  envelope?: number[];
  durationInFrames?: number;
  brandLabel?: string;
};

export type ShopCoverProps = {
  hookLine: string;
  tagPill?: string;
  imageSrc?: string | null;
  castId?: string | null;
  castMood?: string;
  mood?: string;
  brandLabel?: string;
};

function resolveMedia(src: string | null | undefined): string | null {
  if (!src || !src.trim()) return null;
  if (/^(?:data:|https?:\/\/|file:\/\/)/i.test(src)) return src;
  return staticFile(src.replace(/^public\//, ""));
}

const ShopWatermarkOverride: React.FC<{ mood: string; label: string }> = ({
  mood,
  label,
}) => {
  const m = moodOf(mood);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: LIVE.layout.logoTopPx - 58,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          padding: "6px 20px",
          borderRadius: 999,
          background: `${ACCENT.gold}28`,
          border: `1.5px solid ${ACCENT.gold}88`,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 22,
          letterSpacing: "0.08em",
          color: m.ink,
        }}
      >
        {label}
      </div>
    </div>
  );
};

export const ShopVideoCanvas: React.FC<ShopVideoProps> = ({
  liveEvents,
  voiceAudioSrc = null,
  bgmSrc = null,
  bgmVolume = 0.08,
  envelope = [],
  brandLabel = "SHOP",
}) => {
  const { durationInFrames } = useVideoConfig();
  const voice = resolveMedia(voiceAudioSrc);
  const bgm = resolveMedia(bgmSrc);
  const firstMood = liveEvents?.scenes?.[0]?.events?.[0]?.mood ?? "dark";
  const events = liveEvents?.scenes?.flatMap((s) => s.events) ?? [];

  return (
    <AbsoluteFill style={{ backgroundColor: "#07090D" }}>
      <LiveEventTrack plan={liveEvents} envelope={envelope} />
      <ShopWatermarkOverride mood={firstMood} label={brandLabel} />
      {voice && <Audio src={voice} volume={1} />}
      {bgm && <Audio src={bgm} volume={bgmVolume} loop />}
      {events.map((ev, idx) => {
        if (idx === 0 || ev.from <= 0 || ev.from >= durationInFrames)
          return null;
        const sfxFile =
          ev.transition === "whip"
            ? "sfx/pro/whoosh-fast.wav"
            : "sfx/pro/pop-b.wav";
        return (
          <Sequence
            key={`${ev.id}-${idx}`}
            from={Math.max(0, ev.from - 2)}
            durationInFrames={16}
          >
            <Audio src={staticFile(sfxFile)} volume={0.14} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

const CJK = /[㐀-鿿]/u;

export const ShopCoverCanvas: React.FC<ShopCoverProps> = ({
  hookLine,
  tagPill = "",
  imageSrc = null,
  castId = "panda",
  castMood = "happy",
  mood = "night",
  brandLabel = "HSK AI SHOP",
}) => {
  const m = moodOf(mood);
  const img = resolveMedia(imageSrc);
  const chars = Array.from(hookLine).length;
  const fontSize = chars <= 18 ? 88 : chars <= 28 ? 72 : 58;
  const pillStyle: CSSProperties = {
    padding: "12px 30px",
    borderRadius: 999,
    background: `${ACCENT.gold}2A`,
    border: `2px solid ${ACCENT.gold}`,
    fontFamily: CJK.test(tagPill) ? HANZI_FONT : FONT,
    fontWeight: 800,
    fontSize: 34,
    color: "#FFFFFF",
  };

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(165deg, ${m.from} 0%, ${m.to} 115%)`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: -180,
          top: -220,
          width: 1440,
          height: 1100,
          borderRadius: "50%",
          background: `radial-gradient(closest-side, ${m.glow}55, transparent)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 250,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
        }}
      >
        <LogoTile size={48} style={{ borderRadius: 12, boxShadow: "none" }} />
        <span
          style={{
            fontFamily: FONT,
            fontWeight: 850,
            fontSize: 32,
            color: m.ink,
            letterSpacing: "0.03em",
          }}
        >
          {brandLabel}
        </span>
      </div>

      {/* Centered inside 1080x1080 profile grid safe crop (y: 420..1500) */}
      <div
        style={{
          position: "absolute",
          left: 84,
          right: 84,
          top: 430,
          bottom: 420,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            textAlign: "center",
            fontFamily: CJK.test(hookLine) ? HANZI_FONT : FONT,
            fontWeight: 900,
            fontSize,
            lineHeight: 1.06,
            color: "#FFFFFF",
            textShadow: "0 10px 30px rgba(0,0,0,0.45)",
          }}
        >
          {hookLine}
        </div>

        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 520,
              height: 520,
              borderRadius: 48,
              background: "#FFFFFF",
              display: "grid",
              placeItems: "center",
              boxShadow: `0 34px 90px rgba(0,0,0,0.48), 0 0 0 4px ${ACCENT.gold}88`,
              padding: 26,
            }}
          >
            {img && (
              <Img
                src={img}
                style={{ width: "92%", height: "92%", objectFit: "contain" }}
              />
            )}
          </div>
          {castId && (
            <div
              style={{
                position: "absolute",
                right: -105,
                bottom: -26,
                width: 220,
                height: 260,
              }}
            >
              <Img
                src={svgUri(castId, castMood)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  filter: "drop-shadow(0 16px 26px rgba(0,0,0,0.45))",
                }}
              />
            </div>
          )}
        </div>

        {tagPill ? (
          <div style={pillStyle}>{tagPill}</div>
        ) : (
          <div style={{ height: 20 }} />
        )}
      </div>
    </AbsoluteFill>
  );
};

const SAMPLE_SHOP_PLAN = {
  version: 1,
  fps: FPS,
  episodeId: "shop-sample",
  language: "ru",
  lessonTextHash: "0".repeat(64),
  voiceTextHash: "0".repeat(64),
  audioSha256: "0".repeat(64),
  scenes: [
    {
      id: "hook",
      events: [
        {
          id: "ev-1",
          sceneId: "hook",
          from: 0,
          to: 150,
          mood: "night",
          // eslint-disable-next-line @remotion/non-pure-animation
          ["transition"]: "first",
          highlightTone: "gold",
          highlightStyle: "pill",
          headline: [
            { text: "HSK AI SHOP", icon: null, frame: 0, highlight: true },
          ],
          caption: [],
          stage: {
            type: "shop-hero",
            title: "HSK AI SHOP",
            pill: "10 шт. · А5 · Крупная клетка",
          },
          steps: [],
          cast: null,
        },
      ],
    },
  ],
} as unknown as CompiledLiveEvents;

export const ShopCompositions: React.FC = () => (
  <>
    <Composition
      id="HSKAI-ShopVideo"
      component={ShopVideoCanvas}
      durationInFrames={360}
      fps={FPS}
      width={W}
      height={H}
      defaultProps={{
        liveEvents: SAMPLE_SHOP_PLAN,
        voiceAudioSrc: null,
        bgmSrc: null,
        envelope: [],
      }}
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(
          90,
          Math.round(props.durationInFrames ?? 360),
        ),
        fps: FPS,
        width: W,
        height: H,
      })}
    />
    <Still
      id="HSKAI-ShopCover"
      component={ShopCoverCanvas}
      width={W}
      height={H}
      defaultProps={{
        hookLine: "Крупная клетка для 汉字",
        tagPill: "10 тетрадей · А5",
        imageSrc: null,
        castId: "panda",
        castMood: "happy",
        mood: "night",
      }}
    />
  </>
);
