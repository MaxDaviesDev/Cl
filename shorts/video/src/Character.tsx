import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";

// Fixed vocabulary Claude picks from (keeps per-video tokens tiny).
export type Pose = "idle" | "stressed" | "thinking" | "typing" | "pointing" | "celebrate" | "shrug" | "tired";

type Mouth = "smile" | "grin" | "flat" | "frown" | "o";
type P = {
  lU: number; lF: number; rU: number; rF: number; // arm angles (deg), positive = outward/up
  head: number; lean: number; brow: number; // head tilt, body lean, brow angle (+ = worried)
  mouth: Mouth; lookY: number; lids: number; // eye look offset, eyelid closure 0..1
};

const POSES: Record<Pose, P> = {
  idle:      { lU: 10,  lF: 8,   rU: 10,  rF: 8,   head: 0,  lean: 0,  brow: 0,   mouth: "smile", lookY: 0,  lids: 0 },
  stressed:  { lU: 150, lF: 75,  rU: 150, rF: 75,  head: 0,  lean: 0,  brow: 18,  mouth: "o",     lookY: 0,  lids: 0 },
  thinking:  { lU: 12,  lF: 10,  rU: 18,  rF: -150, head: -7, lean: 0,  brow: -8,  mouth: "flat",  lookY: -6, lids: 0 },
  typing:    { lU: 22,  lF: -78, rU: 22,  rF: -78, head: 4,  lean: 0,  brow: 0,   mouth: "flat",  lookY: 6,  lids: 0.2 },
  pointing:  { lU: 12,  lF: 8,   rU: 145, rF: 8,   head: -5, lean: -2, brow: 0,   mouth: "grin",  lookY: -5, lids: 0 },
  celebrate: { lU: 160, lF: 12,  rU: 160, rF: 12,  head: 0,  lean: 0,  brow: -2,  mouth: "grin",  lookY: -2, lids: 0 },
  shrug:     { lU: 45,  lF: 65,  rU: 45,  rF: 65,  head: 6,  lean: 0,  brow: 14,  mouth: "flat",  lookY: 0,  lids: 0 },
  tired:     { lU: 3,   lF: 2,   rU: 3,   rF: 2,   head: 8,  lean: 3,  brow: 12,  mouth: "frown", lookY: 6,  lids: 0.55 },
};

export const COL = {
  skin: "#f4c7a1", skinShade: "#e3a982", hair: "#2a2140", hoodie: "#8b7bff", hoodieShade: "#6f5fe6",
  pants: "#26314f", shoe: "#f5f5fa", outline: "#1b1530",
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const Arm: React.FC<{ x: number; y: number; side: 1 | -1; u: number; f: number }> = ({ x, y, side, u, f }) => (
  // side 1 = viewer-left arm, -1 = viewer-right (mirrored angles)
  <g transform={`translate(${x} ${y}) rotate(${u * side})`}>
    <line x1={0} y1={0} x2={0} y2={78} stroke={COL.hoodie} strokeWidth={36} strokeLinecap="round" />
    <g transform={`translate(0 78) rotate(${f * side})`}>
      <line x1={0} y1={0} x2={0} y2={70} stroke={COL.hoodieShade} strokeWidth={32} strokeLinecap="round" />
      <circle cx={0} cy={84} r={20} fill={COL.skin} />
    </g>
  </g>
);

const MouthShape: React.FC<{ kind: Mouth; open: number }> = ({ kind, open }) => {
  const o = Math.min(1, open);
  if ((kind === "smile" || kind === "grin") && o > 0.25) {
    // happy talking mouth: open D-shape that keeps the smile
    const h = 8 + o * 20;
    return <path d={`M -22 38 Q 0 ${38 + h * 1.6} 22 38 Q 0 ${44} -22 38 Z`} fill={COL.outline} />;
  }
  if (kind === "o" || o > 0.25) {
    const h = kind === "o" ? 14 + o * 8 : 4 + o * 18;
    return <ellipse cx={0} cy={44} rx={kind === "o" ? 11 : 16} ry={h / 2} fill={COL.outline} />;
  }
  const curve = { smile: 10, grin: 16, flat: 0, frown: -9, o: 0 }[kind];
  if (kind === "grin")
    return <path d={`M -20 38 Q 0 ${38 + curve * 2} 20 38 Z`} fill={COL.outline} />;
  return <path d={`M -16 42 Q 0 ${42 + curve} 16 42`} stroke={COL.outline} strokeWidth={5} fill="none" strokeLinecap="round" />;
};

export const Character: React.FC<{
  pose: Pose; prevPose: Pose; since: number; // frames since pose change
  amp: number; // 0..1 voice loudness this frame (mouth)
  x?: number; y?: number; scale?: number;
}> = ({ pose, prevPose, since, amp, x = 540, y = 1700, scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = spring({ frame: since, fps, config: { damping: 15, stiffness: 120 } });
  const A = POSES[prevPose] ?? POSES.idle, B = POSES[pose] ?? POSES.idle;
  const n = (k: keyof P) => mix(A[k] as number, B[k] as number, t);

  // Secondary motion so the character never freezes.
  const breathe = Math.sin(frame / 18) * 2.5;
  const sway = Math.sin(frame / 40) * 1.5;
  const typeJitter = pose === "typing" ? Math.sin(frame * 1.3) * 6 : 0;
  const hop = pose === "celebrate" ? -Math.abs(Math.sin(frame / 6)) * 28 * t : 0;
  const shake = pose === "stressed" ? Math.sin(frame * 0.9) * 2 * t : 0;
  const blink = (frame + 60) % 105 < 4 ? 1 : 0;
  const lids = Math.max(n("lids"), blink);
  const mouthKind = t > 0.5 ? B.mouth : A.mouth;

  return (
    <g transform={`translate(${x + shake} ${y + hop}) scale(${scale})`}>
      <ellipse cx={0} cy={6} rx={130} ry={18} fill="rgba(0,0,0,.35)" />
      <g transform={`rotate(${n("lean") + sway * 0.3})`}>
        {/* legs */}
        <rect x={-58} y={-170} width={48} height={165} rx={22} fill={COL.pants} />
        <rect x={10} y={-170} width={48} height={165} rx={22} fill={COL.pants} />
        <ellipse cx={-38} cy={-8} rx={40} ry={18} fill={COL.shoe} />
        <ellipse cx={38} cy={-8} rx={40} ry={18} fill={COL.shoe} />
        {/* torso */}
        <g transform={`translate(0 ${breathe})`}>
          <path d="M -95 -160 Q -105 -330 -60 -380 L 60 -380 Q 105 -330 95 -160 Z" fill={COL.hoodie} />
          <path d="M -40 -250 L 40 -250 L 50 -185 L -50 -185 Z" fill={COL.hoodieShade} opacity={0.6} />
          <path d="M -38 -380 Q 0 -340 38 -380" stroke={COL.hoodieShade} strokeWidth={10} fill="none" />
          <Arm x={-78} y={-360} side={1} u={n("lU")} f={n("lF") + typeJitter} />
          <Arm x={78} y={-360} side={-1} u={n("rU")} f={n("rF") - typeJitter} />
          {/* head */}
          <g transform={`translate(0 -395) rotate(${n("head") + sway})`}>
            <rect x={-20} y={-20} width={40} height={30} fill={COL.skinShade} />
            <g transform="translate(0 -95)">
              <circle cx={-82} cy={10} r={18} fill={COL.skinShade} />
              <circle cx={82} cy={10} r={18} fill={COL.skinShade} />
              <circle cx={0} cy={0} r={88} fill={COL.skin} />
              <path d="M -92 -5 Q -100 -95 -10 -98 Q 80 -105 94 -10 Q 70 -60 20 -55 Q -40 -75 -92 -5 Z" fill={COL.hair} />
              {/* eyes */}
              {[-32, 32].map((ex) => (
                <g key={ex} transform={`translate(${ex} ${8 + n("lookY") * 0.6})`}>
                  <ellipse cx={0} cy={0} rx={11} ry={14 * (1 - lids * 0.9)} fill={COL.outline} />
                  <circle cx={4} cy={-5} r={3.5} fill="#fff" opacity={1 - lids} />
                </g>
              ))}
              {/* brows: + angle tilts inner ends up (worried) */}
              <line x1={-48} y1={-22} x2={-18} y2={-22} stroke={COL.hair} strokeWidth={7} strokeLinecap="round"
                transform={`rotate(${-n("brow")} -33 -22)`} />
              <line x1={18} y1={-22} x2={48} y2={-22} stroke={COL.hair} strokeWidth={7} strokeLinecap="round"
                transform={`rotate(${n("brow")} 33 -22)`} />
              <circle cx={-52} cy={30} r={12} fill="#ff8f8f" opacity={0.35} />
              <circle cx={52} cy={30} r={12} fill="#ff8f8f" opacity={0.35} />
              <MouthShape kind={mouthKind} open={amp} />
            </g>
          </g>
        </g>
      </g>
    </g>
  );
};
