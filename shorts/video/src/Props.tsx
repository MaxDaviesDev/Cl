import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";

export type PropName =
  | "none" | "laptop" | "email-pile" | "clock" | "papers" | "lightbulb" | "checklist" | "chart" | "coffee" | "phone";

const INK = "#1b1530";
const MINT = "#7cf3c5";
const WHITE = "#f7f6ff";
const RED = "#ff6b7a";
const YELLOW = "#ffd166";

const Envelope: React.FC<{ x: number; y: number; r: number }> = ({ x, y, r }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}>
    <rect x={-55} y={-36} width={110} height={72} rx={10} fill={WHITE} stroke={INK} strokeWidth={5} />
    <path d="M -52 -32 L 0 8 L 52 -32" fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
  </g>
);

// Props render around the character (character origin is its feet at x=540,y=1700).
export const PropLayer: React.FC<{ prop: PropName; since: number }> = ({ prop, since }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: since, fps, config: { damping: 11, stiffness: 140 } });
  const bob = Math.sin(frame / 12) * 6;
  const g = (children: React.ReactNode, ox = 0, oy = 0) => (
    <g transform={`translate(${ox} ${oy + (1 - s) * 80}) scale(${0.6 + 0.4 * s})`} opacity={s}>{children}</g>
  );

  switch (prop) {
    case "laptop":
      return g(
        <g transform="translate(540 1570) scale(1.1)">
          <path d="M -150 -10 L 150 -10 L 175 25 L -175 25 Z" fill="#c9c6dc" stroke={INK} strokeWidth={5} />
          <rect x={-130} y={-190} width={260} height={180} rx={14} fill="#3b3366" stroke={INK} strokeWidth={5} />
          <circle cx={0} cy={-100} r={22} fill={MINT} opacity={0.5 + 0.5 * Math.abs(Math.sin(frame / 10))} />
        </g>
      );
    case "email-pile": {
      const count = Math.min(7, Math.floor(since / 4) + 1);
      return g(
        <g transform="translate(860 1650)">
          {Array.from({ length: count }).map((_, i) => (
            <Envelope key={i} x={(i % 2 ? 12 : -12)} y={-i * 52} r={(i % 3 - 1) * 7} />
          ))}
          <g transform={`translate(70 ${-count * 52 - 20})`}>
            <circle r={42} fill={RED} />
            <text textAnchor="middle" y={13} fontSize={36} fontWeight={900} fill="#fff" fontFamily="Inter, Arial">99+</text>
          </g>
        </g>
      );
    }
    case "clock": {
      const a = (frame * 12) % 360;
      return g(
        <g transform={`translate(200 ${1180 + bob})`}>
          <circle r={95} fill={WHITE} stroke={INK} strokeWidth={8} />
          <line x1={0} y1={0} x2={0} y2={-55} stroke={INK} strokeWidth={9} strokeLinecap="round" transform={`rotate(${a})`} />
          <line x1={0} y1={0} x2={38} y2={0} stroke={RED} strokeWidth={9} strokeLinecap="round" transform={`rotate(${a / 12})`} />
          <circle r={9} fill={INK} />
        </g>
      );
    }
    case "papers":
      return g(
        <g>
          {[[170, 1250, -18], [900, 1210, 14], [230, 1480, 10], [880, 1460, -9]].map(([x, y, r], i) => (
            <g key={i} transform={`translate(${x} ${y + Math.sin((frame + i * 20) / 10) * 14}) rotate(${r + Math.sin((frame + i * 9) / 15) * 8})`}>
              <rect x={-60} y={-78} width={120} height={156} rx={8} fill={WHITE} stroke={INK} strokeWidth={5} />
              {[0, 1, 2, 3].map((l) => <rect key={l} x={-40} y={-50 + l * 28} width={l === 3 ? 50 : 80} height={9} rx={4} fill="#b9b4d6" />)}
            </g>
          ))}
        </g>
      );
    case "lightbulb": {
      const glow = 0.6 + 0.4 * Math.abs(Math.sin(frame / 8));
      return g(
        <g transform={`translate(845 ${1170 + bob})`}>
          <circle r={110} fill={YELLOW} opacity={0.18 * glow} />
          <circle r={62} fill={YELLOW} stroke={INK} strokeWidth={6} />
          <rect x={-26} y={52} width={52} height={36} rx={8} fill="#b9b4d6" stroke={INK} strokeWidth={6} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
            <line key={d} x1={0} y1={-88} x2={0} y2={-112} stroke={YELLOW} strokeWidth={8} strokeLinecap="round"
              transform={`rotate(${d})`} opacity={glow} />
          ))}
        </g>
      );
    }
    case "checklist":
      return g(
        <g transform={`translate(870 ${1330 + bob})`}>
          <rect x={-115} y={-170} width={230} height={330} rx={20} fill={WHITE} stroke={INK} strokeWidth={6} />
          {[0, 1, 2, 3].map((i) => {
            const on = since > 8 + i * 9;
            return (
              <g key={i} transform={`translate(-80 ${-115 + i * 75})`}>
                <rect x={-18} y={-18} width={36} height={36} rx={8} fill={on ? MINT : "#fff"} stroke={INK} strokeWidth={5} />
                {on && <path d="M -9 0 L -2 8 L 11 -9" stroke={INK} strokeWidth={6} fill="none" strokeLinecap="round" />}
                <rect x={32} y={-7} width={110} height={14} rx={7} fill="#b9b4d6" />
              </g>
            );
          })}
        </g>
      );
    case "chart":
      return g(
        <g transform={`translate(860 ${1560})`}>
          {[0, 1, 2, 3].map((i) => {
            const h = Math.min(1, Math.max(0, (since - i * 5) / 15)) * (60 + i * 70);
            return <rect key={i} x={-130 + i * 68} y={-h} width={52} height={h} rx={10} fill={i === 3 ? MINT : "#9b8cff"} stroke={INK} strokeWidth={5} />;
          })}
          <line x1={-150} y1={0} x2={150} y2={0} stroke={INK} strokeWidth={7} strokeLinecap="round" />
        </g>
      );
    case "coffee":
      return g(
        <g transform="translate(870 1600)">
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M ${-22 + i * 22} -110 q 12 -20 0 -40 q -12 -20 0 -40`} stroke="#d8d4ee" strokeWidth={6} fill="none"
              strokeLinecap="round" opacity={0.4 + 0.4 * Math.sin((frame + i * 10) / 8)} />
          ))}
          <path d="M -60 -100 L 60 -100 L 50 0 L -50 0 Z" fill={WHITE} stroke={INK} strokeWidth={6} />
          <path d="M 58 -75 q 45 5 35 40 q -8 22 -40 22" stroke={INK} strokeWidth={6} fill="none" />
        </g>
      );
    case "phone":
      return g(
        <g transform={`translate(870 ${1330 + bob}) rotate(${Math.sin(frame / 3) * (since < 30 ? 6 : 0)})`}>
          <rect x={-75} y={-140} width={150} height={280} rx={26} fill="#3b3366" stroke={INK} strokeWidth={6} />
          <rect x={-58} y={-112} width={116} height={210} rx={10} fill={MINT} opacity={0.85} />
          <circle cy={118} r={9} fill="#b9b4d6" />
        </g>
      );
    default:
      return null;
  }
};
