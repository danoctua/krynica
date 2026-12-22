import { AbsoluteFill } from "remotion";
import { DARK, F, LIGHT, type Palette } from "../theme";
import { SquareMark } from "./PromoStage";

const WordScreen: React.FC<{ p: Palette }> = ({ p }) => (
  <AbsoluteFill
    style={{
      background: p.paper,
      color: p.ink,
      fontFamily: F.sans,
      padding: "76px 72px",
      display: "flex",
      flexDirection: "column",
      gap: 32,
    }}
  >
    {/* Header */}
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <SquareMark size={26} color={p.rust} />
        <span
          style={{
            fontFamily: F.display,
            fontSize: 30,
            lineHeight: 1,
            marginTop: 4,
            letterSpacing: "-0.01em",
          }}
        >
          крыніца
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 28, fontSize: 20 }}>
        <span style={{ fontWeight: 500, textDecoration: `underline 2px ${p.rust}`, textUnderlineOffset: 8 }}>
          Словы
        </span>
        <span style={{ color: p.muted }}>Сказы</span>
        <span
          style={{
            padding: "6px 14px",
            borderRadius: 8,
            border: `1px solid ${p.aiBorder}`,
            background: p.aiBg,
            color: p.aiFg,
            fontSize: 18,
            fontWeight: 500,
          }}
        >
          ✦ 10
        </span>
      </div>
    </div>

    {/* Search input */}
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: 66,
        padding: "0 22px",
        borderRadius: 10,
        background: p.raised,
        border: `2px solid ${p.rust}`,
        fontSize: 28,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke={p.muted}
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span>снег</span>
      </div>
      <span style={{ color: p.muted, fontSize: 22 }}>✕</span>
    </div>

    {/* Main Word Card */}
    <div
      style={{
        flex: 1,
        borderRadius: 18,
        border: `1.5px solid ${p.line}`,
        background: p.raised,
        padding: "42px 44px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
          <span style={{ fontFamily: F.serif, fontSize: 104, lineHeight: 0.95, fontWeight: 500 }}>
            сне́г
          </span>
          <span style={{ fontSize: 24, color: p.muted }}>Назоўнік.</span>
        </div>

        <div style={{ fontSize: 24, lineHeight: 1.5 }}>
          Атмасферныя ападкі ў выглядзе крышталікаў лёду, а таксама суцэльная маса такіх
          ападкаў, што пакрывае зямлю. <span style={{ color: p.muted }}>— ТСБЛМ-2022</span>
        </div>

        <div
          style={{
            borderLeft: `3px solid ${p.lineStrong}`,
            paddingLeft: 16,
            fontSize: 22,
            fontStyle: "italic",
            color: p.muted,
          }}
        >
          Выпаў першы с.
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 56,
            padding: "0 20px",
            borderRadius: 10,
            background: p.yesBg,
            border: `1.5px solid ${p.yesBorder}`,
            fontSize: 22,
            fontWeight: 500,
          }}
        >
          <span>Афіцыйны правапіс</span>
          <span style={{ color: p.yesFg }}>✓ ёсць</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 21 }}>
            <span style={{ color: p.muted }}>У клясычным правапісе:</span>
            <span style={{ fontFamily: F.serif, fontSize: 28, fontWeight: 500, color: p.rust }}>
              сьнег
            </span>
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              height: 48,
              padding: "0 20px",
              borderRadius: 8,
              border: `1.5px solid ${p.aiBorder}`,
              background: p.aiBg,
              color: p.aiFg,
              fontSize: 20,
              fontWeight: 500,
            }}
          >
            <span>✦ Разабраць з ШІ</span>
          </div>
        </div>
      </div>
    </div>

    {/* Footer bar */}
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        borderTop: `1px solid ${p.line}`,
        paddingTop: 18,
        fontSize: 20,
        color: p.muted,
      }}
    >
      <span>
        <span style={{ color: p.rust }}>essentis</span> @ 2026
      </span>
      <span>krynica.essentis.xyz</span>
    </div>
  </AbsoluteFill>
);

export const ThemeSplit: React.FC = () => (
  <AbsoluteFill>
    {/* Left half: Dark Wool */}
    <div style={{ position: "absolute", inset: 0, clipPath: "inset(0 50% 0 0)" }}>
      <WordScreen p={DARK} />
    </div>

    {/* Right half: Light Parchment */}
    <div style={{ position: "absolute", inset: 0, clipPath: "inset(0 0 0 50%)" }}>
      <WordScreen p={LIGHT} />
    </div>

    {/* Center crisp split divider */}
    <div
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: "50%",
        width: 3,
        marginLeft: -1.5,
        background: DARK.rust,
      }}
    />

    {/* Mode labels near bottom center */}
    <div
      style={{
        position: "absolute",
        bottom: 24,
        left: "50%",
        transform: "translateX(-100%)",
        marginLeft: -14,
        padding: "6px 14px",
        borderRadius: 999,
        background: DARK.raised,
        border: `1px solid ${DARK.lineStrong}`,
        color: DARK.ink,
        fontFamily: F.sans,
        fontSize: 16,
        fontWeight: 500,
      }}
    >
      Цёмная
    </div>
    <div
      style={{
        position: "absolute",
        bottom: 24,
        left: "50%",
        marginLeft: 14,
        padding: "6px 14px",
        borderRadius: 999,
        background: LIGHT.raised,
        border: `1px solid ${LIGHT.lineStrong}`,
        color: LIGHT.ink,
        fontFamily: F.sans,
        fontSize: 16,
        fontWeight: 500,
      }}
    >
      Светлая
    </div>
  </AbsoluteFill>
);
