import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Character, Pose } from "./Character";
import { Panel, UI } from "./Panel";
import { PropLayer, PropName } from "./Props";

export type Word = { text: string; start: number; end: number; line: number };
export type Line = {
  text: string; start: number; end: number; kind: "hook" | "step" | "loop";
  pose?: Pose; prop?: PropName; ui?: UI | null;
};
export type ShortProps = {
  audio: string;
  duration: number;
  onScreenText: string;
  tipNumber?: number;
  lines: Line[];
  words: Word[];
  amp?: number[]; // voice loudness per frame (30fps), drives the mouth
};

const C = { bg1: "#0b1020", bg2: "#1a1240", accent: "#7cf3c5", accent2: "#9b8cff", text: "#ffffff" };
const FONT = "'Inter', 'Helvetica Neue', Arial, sans-serif";
const WORDS_PER_CHUNK = 3;

const Background: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% ${35 + Math.sin(frame / 60) * 6}%, ${C.bg2}, ${C.bg1} 70%)` }}>
      <AbsoluteFill style={{ opacity: 0.1, backgroundImage:
        "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
        backgroundSize: "120px 120px", backgroundPosition: `0 ${(frame * 0.6) % 120}px` }} />
      {/* soft floor glow under the character */}
      <div style={{ position: "absolute", left: 140, right: 140, top: 1700, height: 140, borderRadius: "50%",
        background: "radial-gradient(ellipse, rgba(155,140,255,.35), transparent 70%)" }} />
    </AbsoluteFill>
  );
};

const ProgressBar: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <div style={{ position: "absolute", top: 0, left: 0, height: 12, width: `${Math.min(1, frame / fps / duration) * 100}%`,
    background: `linear-gradient(90deg, ${C.accent}, ${C.accent2})` }} />;
};

const SeriesBadge: React.FC<{ n?: number }> = ({ n }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 10, stiffness: 180 } });
  return (
    <div style={{ position: "absolute", top: 140, width: "100%", textAlign: "center",
      transform: `scale(${0.9 + 0.1 * s})` }}>
      <span style={{ fontFamily: FONT, fontWeight: 900, fontSize: 56, letterSpacing: 4, color: C.bg1,
        background: `linear-gradient(90deg, ${C.accent}, ${C.accent2})`, padding: "12px 34px", borderRadius: 16 }}>
        AI TIP{n ? ` #${n}` : ""}
      </span>
    </div>
  );
};

const HookCard: React.FC<{ text: string; since: number }> = ({ text, since }) => {
  const { fps } = useVideoConfig();
  const pop = spring({ frame: since, fps, config: { damping: 8, stiffness: 220 } });
  const shake = since < 14 ? Math.sin(since * 2.2) * (14 - since) * 0.6 : 0;
  return (
    <div style={{ position: "absolute", top: 320, width: "100%", textAlign: "center", padding: "0 60px",
      transform: `scale(${1.12 - pop * 0.12}) rotate(${shake * 0.15 - 1.5}deg) translateX(${shake}px)` }}>
      <div style={{ display: "inline-block", background: "#ffe066", color: C.bg1, fontFamily: FONT, fontWeight: 900, fontSize: 104,
        lineHeight: 1.1, padding: "28px 44px", borderRadius: 28, boxShadow: "0 20px 60px rgba(255,224,102,.35)", border: "6px solid #1b1530",
        textTransform: "uppercase" }}>{text}</div>
    </div>
  );
};

const Captions: React.FC<{ words: Word[] }> = ({ words }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const chunks: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    if (cur.length && (cur.length >= WORDS_PER_CHUNK || cur[0].line !== w.line)) { chunks.push(cur); cur = []; }
    cur.push(w);
    if (i === words.length - 1) chunks.push(cur);
  });
  const chunk = chunks.find((c) => t >= c[0].start && t < c[c.length - 1].end + 0.1);
  if (!chunk) return null;
  const enter = spring({ frame: frame - chunk[0].start * fps, fps, config: { damping: 14, stiffness: 200 } });
  const longest = Math.max(...chunk.map((w) => w.text.length));
  const size = Math.min(88, Math.floor(960 / (longest * 0.62)));
  return (
    <div style={{ position: "absolute", top: 790, width: "100%", padding: "0 60px", textAlign: "center",
      transform: `translateY(${interpolate(enter, [0, 1], [24, 0])}px)` }}>
      {chunk.map((w, i) => {
        const active = t >= w.start && t < w.end + 0.05;
        return (
          <span key={i} style={{ fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1.15, margin: "0 12px",
            color: active ? C.accent : C.text, display: "inline-block", transform: `scale(${active ? 1.08 : 1})`,
            textShadow: "0 8px 30px rgba(0,0,0,.7)", WebkitTextStroke: "3px rgba(0,0,0,.35)" }}>{w.text}</span>
        );
      })}
    </div>
  );
};

export const Short: React.FC<ShortProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const idx = Math.max(0, p.lines.findIndex((l, i) => t < (p.lines[i + 1]?.start ?? Infinity)));
  const line = p.lines[idx];
  const since = Math.max(0, frame - Math.round(line.start * fps));

  // Pose persists from the previous line when a line doesn't set one.
  const poseAt = (i: number): Pose => { for (let j = i; j >= 0; j--) if (p.lines[j].pose) return p.lines[j].pose!; return "idle"; };
  const pose = poseAt(idx), prevPose = idx > 0 ? poseAt(idx - 1) : pose;
  const poseSince = pose === prevPose ? 999 : since;
  const prop = (line.prop ?? "none") as PropName;
  const amp = p.amp?.[frame] ?? 0;

  // Pattern interrupt: quick punch-in zoom whenever the line changes (not on frame 0).
  const punch = idx === 0 ? 0 : 1 - spring({ frame: since, fps, config: { damping: 20, stiffness: 200 } });
  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ transform: `scale(${1 + 0.05 * punch})` }}>
      <SeriesBadge n={p.tipNumber} />
      {line.kind === "hook" ? <HookCard text={p.onScreenText} since={since} /> : line.ui ? <Panel key={idx} ui={line.ui} since={since} /> : null}
      <Captions words={p.words} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <Character pose={pose} prevPose={prevPose} since={poseSince} amp={amp} y={1770} scale={1.12} />
        <PropLayer key={idx} prop={prop} since={since} />
      </svg>
      </AbsoluteFill>
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      {/* subtle whoosh on each new line, pop when an app panel appears */}
      {p.lines.slice(1).map((l, i) => (
        <Sequence key={i} from={Math.max(0, Math.round(l.start * fps) - 3)} durationInFrames={20}>
          <Audio src={staticFile(l.ui ? "sfx/pop.wav" : "sfx/whoosh.wav")} volume={l.ui ? 0.35 : 0.22} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
