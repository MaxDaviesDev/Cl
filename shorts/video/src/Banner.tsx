import React from "react";
import { AbsoluteFill } from "remotion";
import { Character } from "./Character";

// YouTube banner 2560x1440. Everything essential sits in the mobile-safe strip
// (1546x423 centred: x 507-2053, y 508-931). Decorations fill the desktop-visible width.
const FONT = "'Inter', 'Helvetica Neue', Arial, sans-serif";
const INK = "#1b1530";

const Sparkle: React.FC<{ x: number; y: number; s: number; o?: number }> = ({ x, y, s, o = 1 }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} opacity={o} fill="#fff"
    d="M 0 -40 C 6 -10 10 -6 40 0 C 10 6 6 10 0 40 C -6 10 -10 6 -40 0 C -10 -6 -6 -10 0 -40 Z" />
);

const Deco: React.FC = () => (
  <g>
    {/* left side: chat bubble + clock */}
    <g transform="translate(250 640) rotate(-8)">
      <rect x={-130} y={-70} width={260} height={140} rx={36} fill="#fbfbff" />
      <path d="M -60 66 L -90 110 L -20 66 Z" fill="#fbfbff" />
      {[0, 1, 2].map((i) => <circle key={i} cx={-50 + i * 50} cy={0} r={16} fill="#9b8cff" />)}
    </g>
    <g transform="translate(330 860)">
      <circle r={62} fill="#fbfbff" stroke={INK} strokeWidth={6} />
      <line x1={0} y1={0} x2={0} y2={-36} stroke={INK} strokeWidth={7} strokeLinecap="round" />
      <line x1={0} y1={0} x2={26} y2={10} stroke="#ff6b7a" strokeWidth={7} strokeLinecap="round" />
    </g>
    {/* right side: lightbulb + checklist */}
    <g transform="translate(2300 620)">
      <circle r={95} fill="#ffd166" opacity={0.18} />
      <circle r={54} fill="#ffd166" stroke={INK} strokeWidth={6} />
      <rect x={-22} y={46} width={44} height={30} rx={7} fill="#b9b4d6" stroke={INK} strokeWidth={6} />
    </g>
    <g transform="translate(2250 850) rotate(6)">
      <rect x={-95} y={-75} width={190} height={150} rx={18} fill="#fbfbff" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(-60 ${-40 + i * 40})`}>
          <rect x={-13} y={-13} width={26} height={26} rx={6} fill="#7cf3c5" stroke={INK} strokeWidth={4} />
          <path d="M -6 0 L -1 6 L 8 -6" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
          <rect x={26} y={-6} width={100} height={12} rx={6} fill="#b9b4d6" />
        </g>
      ))}
    </g>
    <Sparkle x={160} y={500} s={0.6} o={0.7} />
    <Sparkle x={2420} y={460} s={0.8} />
    <Sparkle x={2440} y={960} s={0.5} o={0.7} />
    <Sparkle x={130} y={950} s={0.45} o={0.6} />
  </g>
);

export const Banner: React.FC = () => (
  <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, #2a1f66, #0b1020 70%)" }}>
    <AbsoluteFill style={{ opacity: 0.08, backgroundImage:
      "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)",
      backgroundSize: "80px 80px" }} />
    <svg width={2560} height={1440} style={{ position: "absolute", inset: 0 }}>
      <Deco />
      {/* Sam inside the safe strip, cropped at the waist by the strip edge on mobile */}
      <circle cx={740} cy={720} r={190} fill="url(#g)" />
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7cf3c5" /><stop offset="1" stopColor="#9b8cff" />
        </linearGradient>
      </defs>
      <Character pose="pointing" prevPose="pointing" since={999} amp={0} x={740} y={975} scale={0.74} />
      <Sparkle x={905} y={575} s={0.45} />
    </svg>
    <div style={{ position: "absolute", left: 990, top: 585, width: 1060, fontFamily: FONT, color: "#fff" }}>
      <div style={{ fontSize: 124, fontWeight: 900, lineHeight: 1, letterSpacing: -2, whiteSpace: "nowrap" }}>
        Shortcut <span style={{ color: "#7cf3c5" }}>Sam</span>
      </div>
      <div style={{ fontSize: 46, fontWeight: 700, marginTop: 18, whiteSpace: "nowrap", color: "rgba(255,255,255,.85)" }}>
        One AI shortcut a day that saves you hours
      </div>
      <div style={{ display: "inline-block", marginTop: 24, fontSize: 32, fontWeight: 900, letterSpacing: 3, color: "#0b1020",
        background: "linear-gradient(90deg, #7cf3c5, #9b8cff)", padding: "12px 30px", borderRadius: 14 }}>
        NEW AI TIP EVERY DAY
      </div>
    </div>
  </AbsoluteFill>
);
