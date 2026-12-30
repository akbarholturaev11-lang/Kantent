import { AbsoluteFill } from "remotion";
import { ExpertScene, type TimedExpertShot } from "../ExpertScene";
import { FONT } from "../live-event/theme";
import visual from "../../content/visual-system.json";

export type SerialEdit = {
  shots: TimedExpertShot[];
  captions: { from: number; to: number; text: string; quote?: boolean }[];
  title: string;
  episode: string;
  genre: string;
  note?: { top: string; bottom: string };
};
const safe = visual.expertPresentation;
export const ProfessionalSerial: React.FC<{
  edit: SerialEdit;
  frame: number;
  frames: number;
}> = ({ edit, frame, frames }) => {
  const caption = edit.captions.find((c) => c.from <= frame && frame < c.to);
  const active = edit.shots.filter((s) => s.startFrame <= frame).slice(-1)[0];
  if (!active || !/^protected\/[0-9a-f]{64}\.png$/.test(active.assetPath))
    throw Error("Missing protected still");
  const age = frame - active.startFrame;
  const color = "#ffda91";
  return (
    <AbsoluteFill
      style={{ fontFamily: FONT, background: "#102829", color: "#fff7e5" }}
    >
      <ExpertScene
        shots={edit.shots}
        frame={frame}
        durationFrames={frames}
        motionVersion={2}
        sharedMark
      />
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(transparent 53%,rgba(8,24,24,.85) 79%,#0b2121 98%)",
        }}
      />
      {active.id === "promise" && edit.note && (
        <div
          style={{
            position: "absolute",
            left: 176,
            right: 192,
            top: 676,
            padding: "56px 20px",
            textAlign: "center",
            fontWeight: 800,
            fontSize: 85,
            transform: "rotate(-2deg)",
            background: "#f7e6bd",
            color: "#183d3e",
            boxShadow: "0 12px 42px #1c17186e",
          }}
        >
          {edit.note.top}
          <div
            style={{
              borderTop: "3px solid #927845",
              marginTop: 22,
              paddingTop: 28,
              fontSize: 57,
              letterSpacing: 4,
              opacity: Math.min(1, Math.max(0, (age - 29) / 7)),
            }}
          >
            {edit.note.bottom}
          </div>
        </div>
      )}
      {active.id === "squares" && (
        <svg viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M${251 + i * 213} 1060 l145 2 -3 146 -145 -2 Z`}
              fill="none"
              stroke="#10489d"
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={620}
              strokeDashoffset={
                620 * (1 - Math.max(0, Math.min(1, (age - 9 - i * 14) / 12)))
              }
            />
          ))}
        </svg>
      )}
      {caption && (
        <div
          style={{
            position: "absolute",
            left: safe.safeLeftPx,
            right: safe.safeRightPx,
            bottom: 424,
            textAlign: "center",
            fontSize: 54,
            lineHeight: 1.15,
            fontWeight: 800,
            textShadow: "0 3px 14px #021616",
            color: caption.quote ? color : "#fff9ed",
            textWrap: "balance",
          }}
        >
          {caption.text}
        </div>
      )}
      {active.id === "end" && (
        <AbsoluteFill
          style={{
            opacity: Math.min(1, age / 6),
            justifyContent: "center",
            alignItems: "center",
            background: "#0d2627",
          }}
        >
          <div
            style={{
              fontFamily: "Georgia,serif",
              fontSize: 84,
              fontWeight: 700,
            }}
          >
            {edit.title}
          </div>
          <div
            style={{ marginTop: 62, width: 185, height: 5, background: color }}
          />
          <div
            style={{
              marginTop: 59,
              color,
              fontSize: 36,
              fontWeight: 800,
              letterSpacing: 3,
            }}
          >
            {edit.episode}
          </div>
          <div style={{ marginTop: 106, fontSize: 38 }}>{edit.genre}</div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
