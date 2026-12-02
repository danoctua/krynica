import type { CSSProperties, ReactNode } from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { C, F } from "./theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Mark: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 21 21" fill={C.rust}>
    <rect x="7.7" y="0.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="0.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="14.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="7.7" y="14.7" width="5.6" height="5.6" rx="0.6" />
  </svg>
);

/** Fades and lifts its children in, starting at `delay` frames. */
export const Reveal: React.FC<{
  delay: number;
  children: ReactNode;
  y?: number;
  style?: CSSProperties;
}> = ({ delay, children, y = 10, style }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [delay, delay + 14], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  return (
    <div style={{ opacity: p, translate: `0px ${(1 - p) * y}px`, ...style }}>{children}</div>
  );
};

/** Deterministic typewriter with a blinking caret. */
export const Typed: React.FC<{
  text: string;
  start: number;
  perChar: number;
  caret?: boolean;
}> = ({ text, start, perChar, caret = true }) => {
  const frame = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((frame - start) / perChar) + 1));
  const typing = frame >= start;
  const blink = Math.floor(frame / 8) % 2 === 0;
  return (
    <span>
      {typing ? text.slice(0, n) : ""}
      {caret && (typing || blink) && (
        <span style={{ display: "inline-block", width: 1.5, height: "1em", marginLeft: 1, verticalAlign: "-0.12em", background: blink || n < text.length ? C.ink : "transparent" }} />
      )}
    </span>
  );
};

export const CARD_W = 290;
export const CARD_H = 336;

/** The app, drawn at its natural 290x336 size so text stays crisp when scaled. */
export const AppCard: React.FC<{ active: "words" | "skazy"; children: ReactNode }> = ({
  active,
  children,
}) => (
  <div
    style={{
      width: CARD_W,
      height: CARD_H,
      boxSizing: "border-box",
      padding: 12,
      display: "flex",
      flexDirection: "column",
      gap: 6,
      overflow: "hidden",
      background: C.paper,
      border: `1px solid ${C.lineStrong}`,
      borderRadius: 14,
      fontFamily: F.sans,
      color: C.ink,
    }}
  >
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 22 }}>
      <div style={{ display: "flex", padding: 2, background: C.raised, border: `1px solid ${C.line}`, borderRadius: 6, fontSize: 10, fontWeight: 500 }}>
        {(["words", "skazy"] as const).map((tab) => (
          <span
            key={tab}
            style={{
              padding: "2px 8px",
              borderRadius: 4,
              background: tab === active ? C.paper : "transparent",
              color: tab === active ? C.ink : C.muted,
            }}
          >
            {tab === "words" ? "Словы" : "Сказы"}
          </span>
        ))}
      </div>
      <span style={{ padding: "2px 7px", borderRadius: 5, background: C.aiBg, border: `1px solid ${C.aiBorder}`, color: C.aiFg, fontSize: 10, fontWeight: 500 }}>
        ✦ 7/10
      </span>
    </div>
    {children}
  </div>
);

export const SearchBar: React.FC<{ children: ReactNode }> = ({ children }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 36, flexShrink: 0, boxSizing: "border-box", padding: "0 10px", background: C.raised, border: `1.5px solid ${C.rust}`, borderRadius: 6, fontSize: 14 }}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
    {children}
  </div>
);

export const Verdict: React.FC<{ label: string; ok: boolean; word: string }> = ({ label, ok, word }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      height: 30,
      boxSizing: "border-box",
      padding: "0 10px",
      borderRadius: 6,
      fontSize: 12,
      fontWeight: 500,
      background: ok ? C.yesBg : C.noBg,
      border: `1px solid ${ok ? C.yesBg : C.noBorder}`,
      color: ok ? C.yesFg : C.ink,
    }}
  >
    <span>{label}</span>
    <span style={{ display: "flex", alignItems: "center", gap: 5, color: ok ? C.yesFg : C.noFg }}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d={ok ? "m5 12.5 4.5 4.5L19 7.5" : "M7 7l10 10M17 7 7 17"} />
      </svg>
      {word}
    </span>
  </div>
);
