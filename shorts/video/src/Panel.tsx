import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export type UI = { app: "chat" | "doc" | "sheet" | "email" | "browser"; text: string };

const FONT = "'Inter', 'Helvetica Neue', Arial, sans-serif";
const INK = "#1b1530";
const LABEL: Record<UI["app"], string> = { chat: "AI Chat", doc: "Document", sheet: "Spreadsheet", email: "Inbox", browser: "Browser" };

// A clean app-window mockup that shows the step's key text (a prompt, a menu path, a URL).
export const Panel: React.FC<{ ui: UI; since: number }> = ({ ui, since }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: since, fps, config: { damping: 14, stiffness: 130 } });
  const chars = Math.floor(interpolate(since, [6, 6 + ui.text.length * 0.9], [0, ui.text.length], { extrapolateRight: "clamp", extrapolateLeft: "clamp" }));
  const typed = ui.text.slice(0, chars);
  const cursor = chars < ui.text.length || Math.floor(frame / 15) % 2 ? "▍" : "";
  const size = ui.text.length > 70 ? 40 : ui.text.length > 40 ? 46 : 54;

  const body = (() => {
    switch (ui.app) {
      case "chat":
        return (
          <>
            <div style={{ alignSelf: "flex-end", background: "#8b7bff", color: "#fff", borderRadius: "28px 28px 6px 28px",
              padding: "22px 28px", fontSize: size, fontWeight: 700, maxWidth: "88%" }}>{typed}{cursor}</div>
            {chars >= ui.text.length && (
              <div style={{ alignSelf: "flex-start", marginTop: 22, background: "#ecebf7", borderRadius: "28px 28px 28px 6px",
                padding: "22px 28px", display: "flex", gap: 10 }}>
                {[0, 1, 2].map((i) => (
                  <span key={i} style={{ width: 16, height: 16, borderRadius: 8, background: "#8b7bff",
                    opacity: 0.3 + 0.7 * Math.abs(Math.sin((frame + i * 6) / 6)) }} />
                ))}
              </div>
            )}
          </>
        );
      case "browser":
        return (
          <div style={{ background: "#ecebf7", borderRadius: 999, padding: "18px 30px", fontSize: size, fontWeight: 700, color: INK }}>
            🔍 {typed}{cursor}
          </div>
        );
      case "sheet":
        return (
          <>
            <div style={{ fontFamily: "monospace", fontSize: size - 4, fontWeight: 700, color: INK, background: "#e6fff5",
              border: "3px solid #7cf3c5", borderRadius: 12, padding: "14px 20px" }}>ƒx {typed}{cursor}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 18 }}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} style={{ height: 44, background: i % 5 === 0 ? "#d9d4ff" : "#f0eff8", borderRadius: 6 }} />
              ))}
            </div>
          </>
        );
      case "email":
        return (
          <>
            <div style={{ fontSize: size, fontWeight: 800, color: INK, marginBottom: 16 }}>{typed}{cursor}</div>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ display: "flex", gap: 16, alignItems: "center", padding: "12px 0", borderTop: "2px solid #ecebf7" }}>
                <div style={{ width: 44, height: 44, borderRadius: 22, background: ["#ffb4a2", "#9b8cff", "#7cf3c5"][i] }} />
                <div style={{ flex: 1, height: 16, borderRadius: 8, background: "#e2e0f0" }} />
              </div>
            ))}
          </>
        );
      default:
        return (
          <>
            <div style={{ fontSize: size, fontWeight: 800, color: INK, marginBottom: 18 }}>{typed}{cursor}</div>
            {[90, 75, 85, 55].map((w, i) => <div key={i} style={{ height: 16, width: `${w}%`, borderRadius: 8, background: "#e2e0f0", marginTop: 14 }} />)}
          </>
        );
    }
  })();

  return (
    <div style={{ position: "absolute", top: 300, left: 70, right: 70, transform: `translateY(${(1 - s) * 60}px) scale(${0.92 + 0.08 * s})`,
      opacity: s, background: "#fbfbff", borderRadius: 36, boxShadow: "0 30px 80px rgba(0,0,0,.45)", overflow: "hidden", fontFamily: FONT }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "20px 28px", background: "#efeef8" }}>
        {["#ff6b7a", "#ffd166", "#7cf3c5"].map((c) => <span key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />)}
        <span style={{ marginLeft: 16, fontSize: 30, fontWeight: 700, color: "#6b6790" }}>{LABEL[ui.app]}</span>
      </div>
      <div style={{ padding: 36, display: "flex", flexDirection: "column" }}>{body}</div>
    </div>
  );
};
