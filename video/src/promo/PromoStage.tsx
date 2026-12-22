import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DARK, F } from "../theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const SquareMark: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = DARK.rust,
}) => (
  <svg width={size} height={size} viewBox="0 0 21 21" fill={color}>
    <rect x="7.7" y="0.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="0.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="14.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
    <rect x="7.7" y="14.7" width="5.6" height="5.6" rx="0.6" />
  </svg>
);

export const PromoStage: React.FC<{
  title: string;
  sub: string;
  badge?: string;
  children: ReactNode;
}> = ({ title, sub, badge = "@krynica_ai", children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ fps, frame, config: { damping: 200 } });
  const titleY = interpolate(frame, [0, 16], [16, 0], {
    ...clamp,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const stageEnter = spring({ fps, frame: Math.max(0, frame - 4), config: { damping: 22 } });

  return (
    <AbsoluteFill
      style={{
        background: DARK.paper,
        color: DARK.ink,
        fontFamily: F.sans,
        overflow: "hidden",
      }}
    >
      {/* Subtle warm wool atmospheric glow */}
      <div
        style={{
          position: "absolute",
          top: -220,
          left: 140,
          width: 800,
          height: 520,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(224, 138, 92, 0.14) 0%, rgba(26, 23, 20, 0) 70%)",
          pointerEvents: "none",
        }}
      />

      {/* Top brand bar */}
      <div
        style={{
          position: "absolute",
          top: 46,
          left: 56,
          right: 56,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: enter,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <SquareMark size={26} />
          <span
            style={{
              fontFamily: F.display,
              fontSize: 30,
              lineHeight: 1,
              marginTop: 4,
              letterSpacing: "-0.01em",
              color: DARK.ink,
            }}
          >
            крыніца
          </span>
        </div>
        <span style={{ fontSize: 22, fontWeight: 500, color: DARK.muted }}>{badge}</span>
      </div>

      {/* Headline + subtitle */}
      <div
        style={{
          position: "absolute",
          top: 112,
          left: 56,
          right: 56,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          opacity: enter,
          translate: `0px ${titleY}px`,
        }}
      >
        <div
          style={{
            fontSize: 48,
            lineHeight: 1.08,
            fontWeight: 500,
            letterSpacing: "-0.025em",
            color: DARK.ink,
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: 24,
            lineHeight: 1.35,
            color: DARK.muted,
          }}
        >
          {sub}
        </div>
      </div>

      {/* Centered 968x700 rounded stage */}
      <div
        style={{
          position: "absolute",
          left: 56,
          top: 266,
          width: 968,
          height: 700,
          borderRadius: 24,
          border: `1.5px solid ${DARK.lineStrong}`,
          background: DARK.raised,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.45)",
          overflow: "hidden",
          opacity: stageEnter,
          translate: `0px ${(1 - stageEnter) * 18}px`,
        }}
      >
        {children}
      </div>

      {/* Bottom URL mark */}
      <div
        style={{
          position: "absolute",
          bottom: 34,
          left: 56,
          right: 56,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 20,
          color: DARK.muted,
        }}
      >
        <span>krynica.essentis.xyz</span>
        <span>t.me/krynica_ai</span>
      </div>
    </AbsoluteFill>
  );
};

/** Visual tap indicator so silent viewers catch button interactions immediately. */
export const TapPulse: React.FC<{
  at: number;
  x?: number | string;
  y?: number | string;
}> = ({ at, x = "50%", y = "50%" }) => {
  const frame = useCurrentFrame();
  if (frame < at || frame > at + 24) return null;
  const p = interpolate(frame, [at, at + 22], [0, 1], clamp);
  const scale = interpolate(p, [0, 1], [0.45, 2.2]);
  const opacity = interpolate(p, [0, 0.25, 1], [0, 0.85, 0]);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 44,
        height: 44,
        marginLeft: -22,
        marginTop: -22,
        borderRadius: "50%",
        border: `3px solid ${DARK.rust}`,
        background: "rgba(224, 138, 92, 0.22)",
        transform: `scale(${scale})`,
        opacity,
        pointerEvents: "none",
      }}
    />
  );
};

/** Crisp miniature of Krynica's dark wool OG card (matching frontend/src/app/og/[key]/route.tsx). */
export const OgPreviewCard: React.FC<{
  word?: string;
  pos?: string;
  definition?: string;
  domain?: string;
  width?: number | string;
}> = ({
  word = "сне́г",
  pos = "назоўнік",
  definition = "Атмасферныя ападкі ў выглядзе крышталікаў лёду, што пакрываюць зямлю.",
  domain = "krynica.essentis.xyz",
  width = "100%",
}) => (
  <div
    style={{
      width,
      boxSizing: "border-box",
      borderRadius: 16,
      border: `1.5px solid ${DARK.lineStrong}`,
      background: DARK.paper,
      padding: "24px 28px",
      display: "flex",
      flexDirection: "column",
      gap: 16,
      fontFamily: F.sans,
      color: DARK.ink,
    }}
  >
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <SquareMark size={16} />
          <span style={{ fontFamily: F.display, fontSize: 20, lineHeight: 1, marginTop: 2 }}>
            крыніца
          </span>
        </div>
        <span style={{ fontSize: 13, color: DARK.muted }}>{domain}</span>
      </div>
    </div>

    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
        <span style={{ fontFamily: F.serif, fontSize: 64, lineHeight: 1, fontWeight: 500 }}>
          {word}
        </span>
        <span style={{ fontSize: 22, color: DARK.muted }}>({pos})</span>
      </div>
      <div style={{ fontSize: 20, lineHeight: 1.4, color: "#c2b8aa" }}>{definition}</div>
    </div>
  </div>
);
