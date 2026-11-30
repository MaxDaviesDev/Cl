import React from "react";
import { Composition, Still } from "remotion";
import { Avatar } from "./Avatar";
import { Banner } from "./Banner";
import { Short, ShortProps } from "./Short";

const FPS = 30;

// Placeholder props so Remotion Studio opens; real props come from --props=<file>.
const demo: ShortProps = {
  audio: "",
  duration: 4,
  onScreenText: "Your hook here",
  lines: [{ text: "Your hook here", start: 0, end: 4, kind: "hook" }],
  words: [
    { text: "Your", start: 0, end: 1, line: 0 },
    { text: "hook", start: 1, end: 2, line: 0 },
    { text: "here", start: 2, end: 4, line: 0 },
  ],
};

export const Root: React.FC = () => (
  <>
  <Still id="Avatar" component={Avatar} width={800} height={800} />
  <Still id="Banner" component={Banner} width={2560} height={1440} />
  <Composition
    id="Short"
    component={Short}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={demo.duration * FPS}
    defaultProps={demo}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.ceil((props.duration + 0.4) * FPS),
    })}
  />
  </>
);
