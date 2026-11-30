import React from "react";
import { AbsoluteFill } from "remotion";
import { Character } from "./Character";

// Channel profile picture: Sam's head & shoulders on the brand gradient. Platforms crop to a circle,
// so everything important sits inside the central ~80%.
export const Avatar: React.FC = () => (
  <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 40%, #2a1f66, #0b1020 75%)" }}>
    <div style={{ position: "absolute", left: 100, top: 100, width: 600, height: 600, borderRadius: "50%",
      background: "linear-gradient(135deg, #7cf3c5, #9b8cff)" }} />
    <svg width={800} height={800} style={{ position: "absolute", inset: 0 }}>
      {/* sparkles */}
      {[[600, 210, 1], [190, 250, 0.7], [640, 520, 0.6]].map(([x, y, s], i) => (
        <path key={i} transform={`translate(${x} ${y}) scale(${s})`}
          d="M 0 -40 C 6 -10 10 -6 40 0 C 10 6 6 10 0 40 C -6 10 -10 6 -40 0 C -10 -6 -6 -10 0 -40 Z" fill="#ffffff" />
      ))}
      <Character pose="pointing" prevPose="pointing" since={999} amp={0} x={400} y={1290} scale={1.75} />
    </svg>
  </AbsoluteFill>
);
