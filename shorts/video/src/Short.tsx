import React from "react";
import {
  AbsoluteFill,
  Audio,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export type Word = { text: string; start: number; end: number; line: number };
export type Line = { text: string; start: number; end: number; kind: "hook" | "step" | "loop" };
export type ShortProps = {
  audio: string;
  duration: number;
  onScreenText: string;
  tipNumber?: number;
  lines: Line[];
  words: Word[];
};

const C = {
  bg1: "#0b1020",
  bg2: "#1a1240",
  accent: "#7cf3c5",
  accent2: "#9b8cff",
  text: "#ffffff",
  dim: "rgba(255,255,255,0.55)",
};
const FONT = "'Inter', 'Helvetica Neue', Arial, sans-serif";
const WORDS_PER_CHUNK = 3;

const Background: React.FC = () => {
  const frame = useCurrentFrame();
  const shift = (frame * 0.6) % 120;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% ${30 + Math.sin(frame / 60) * 8}%, ${C.bg2}, ${C.bg1} 70%)`,
      }}
    >
      <AbsoluteFill
        style={{
          opacity: 0.12,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
          backgroundSize: "120px 120px",
          backgroundPosition: `0 ${shift}px`,
        }}
      />
    </AbsoluteFill>
  );
};

const ProgressBar: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = Math.min(1, frame / fps / duration);
  return (
    <div style={{ position: "absolute", top: 0, left: 0, height: 12, width: `${p * 100}%`,
      background: `linear-gradient(90deg, ${C.accent}, ${C.accent2})` }} />
  );
};

// Big headline card during the hook; small "step N" badge during steps.
const Header: React.FC<{ lines: Line[]; onScreenText: string }> = ({ lines, onScreenText }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const idx = lines.findIndex((l) => t >= l.start && t < l.end + 0.15);
  const line = lines[Math.max(0, idx)];
  const local = Math.max(0, frame - line.start * fps);
  const pop = spring({ frame: local, fps, config: { damping: 12, stiffness: 160 } });

  if (line.kind === "hook") {
    return (
      <div style={{ position: "absolute", top: 330, width: "100%", textAlign: "center", padding: "0 70px",
        transform: `scale(${0.8 + pop * 0.2})`, opacity: pop }}>
        <div style={{ display: "inline-block", background: C.accent, color: C.bg1, fontFamily: FONT,
          fontWeight: 900, fontSize: 92, lineHeight: 1.1, padding: "28px 44px", borderRadius: 28,
          boxShadow: "0 20px 60px rgba(124,243,197,.35)", textTransform: "uppercase" }}>
          {onScreenText}
        </div>
      </div>
    );
  }
  const stepNo = lines.slice(0, idx + 1).filter((l) => l.kind === "step").length;
  const total = lines.filter((l) => l.kind === "step").length;
  return (
    <div style={{ position: "absolute", top: 300, width: "100%", textAlign: "center", opacity: pop }}>
      <div style={{ display: "inline-block", fontFamily: FONT, fontWeight: 800, fontSize: 48,
        color: C.accent, border: `4px solid ${C.accent}`, borderRadius: 999, padding: "14px 40px" }}>
        {line.kind === "loop" ? "↻" : `STEP ${stepNo}/${total}`}
      </div>
    </div>
  );
};

// Word-by-word captions, shown in chunks of a few words, current word highlighted.
const Captions: React.FC<{ words: Word[] }> = ({ words }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  // Chunk words within each line so chunks never span two lines.
  const chunks: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    if (cur.length && (cur.length >= WORDS_PER_CHUNK || cur[0].line !== w.line)) { chunks.push(cur); cur = []; }
    cur.push(w);
    if (i === words.length - 1) chunks.push(cur);
  });
  const chunk = chunks.find((c) => t >= c[0].start && t < c[c.length - 1].end + 0.1);
  if (!chunk) return null;
  const local = frame - chunk[0].start * fps;
  const enter = spring({ frame: local, fps, config: { damping: 14, stiffness: 200 } });
  // Shrink so the longest word (e.g. a URL) always fits within ~960px.
  const longest = Math.max(...chunk.map((w) => w.text.length));
  const size = Math.min(112, Math.floor(960 / (longest * 0.62)));

  return (
    <div style={{ position: "absolute", top: 820, width: "100%", padding: "0 60px", textAlign: "center",
      transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)`, opacity: enter }}>
      {chunk.map((w, i) => {
        const active = t >= w.start && t < w.end + 0.05;
        return (
          <span key={i} style={{ fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1.15,
            color: active ? C.accent : C.text, margin: "0 14px", display: "inline-block",
            transform: `scale(${active ? 1.08 : 1})`, textShadow: "0 8px 30px rgba(0,0,0,.6)",
            WebkitTextStroke: "3px rgba(0,0,0,.35)" }}>
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

// Series branding, visible the whole video so viewers recognise the format.
const SeriesBadge: React.FC<{ n?: number }> = ({ n }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 10, stiffness: 180 } });
  return (
    <div style={{ position: "absolute", top: 120, width: "100%", textAlign: "center",
      transform: `translateY(${interpolate(s, [0, 1], [-60, 0])}px)`, opacity: s }}>
      <span style={{ fontFamily: FONT, fontWeight: 900, fontSize: 56, letterSpacing: 4, color: C.bg1,
        background: `linear-gradient(90deg, ${C.accent}, ${C.accent2})`, padding: "12px 34px", borderRadius: 16 }}>
        AI TIP{n ? ` #${n}` : ""}
      </span>
    </div>
  );
};

export const Short: React.FC<ShortProps> = (p) => (
  <AbsoluteFill>
    <Background />
    <ProgressBar duration={p.duration} />
    <SeriesBadge n={p.tipNumber} />
    <Header lines={p.lines} onScreenText={p.onScreenText} />
    <Captions words={p.words} />
    {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
  </AbsoluteFill>
);
