import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DARK, F } from "../theme";
import { Typed } from "../ui";
import { OgPreviewCard, PromoStage, TapPulse } from "./PromoStage";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const WordCheckShare: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardIn = spring({ fps, frame: Math.max(0, frame - 40), config: { damping: 24 } });
  const isCopied = frame >= 124;

  // Crossfade from the web word card view (0..145) into the shared Telegram link preview (148..240)
  const shareTransition = interpolate(frame, [145, 165], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const shareEnter = spring({ fps, frame: Math.max(0, frame - 154), config: { damping: 22 } });

  return (
    <PromoStage
      title="Праверыць слова і падзяліцца"
      sub="Афіцыйны і клясычны правапісы, тлумачэнне і прыклады"
    >
      {/* Screen 1: Word check & Share tap */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "32px 40px",
          display: "flex",
          flexDirection: "column",
          gap: 22,
          opacity: 1 - shareTransition,
          translate: `0px ${-shareTransition * 24}px`,
        }}
      >
        {/* Search input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            height: 62,
            padding: "0 20px",
            borderRadius: 10,
            background: DARK.paper,
            border: `2px solid ${DARK.rust}`,
            fontSize: 26,
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke={DARK.muted}
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <Typed text="снег" start={10} perChar={7} caret={frame < 40} />
        </div>

        {/* Result card */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            borderRadius: 16,
            border: `1px solid ${DARK.line}`,
            background: DARK.paper,
            padding: "28px 32px",
            opacity: cardIn,
            translate: `0px ${(1 - cardIn) * 20}px`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
              <span
                style={{
                  fontFamily: F.serif,
                  fontSize: 72,
                  lineHeight: 1,
                  fontWeight: 500,
                }}
              >
                сне́г
              </span>
              <span style={{ fontSize: 22, color: DARK.muted }}>Назоўнік.</span>
            </div>

            <div style={{ fontSize: 21, lineHeight: 1.45, color: DARK.ink }}>
              Атмасферныя ападкі ў выглядзе крышталікаў лёду, што пакрываюць зямлю.{" "}
              <span style={{ color: DARK.muted }}>— ТСБЛМ-2022</span>
            </div>

            <div
              style={{
                borderLeft: `2px solid ${DARK.lineStrong}`,
                paddingLeft: 14,
                fontSize: 19,
                fontStyle: "italic",
                color: DARK.muted,
              }}
            >
              Выпаў першы с.
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", gap: 12 }}>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  height: 46,
                  padding: "0 16px",
                  borderRadius: 8,
                  background: DARK.yesBg,
                  border: `1px solid ${DARK.yesBorder}`,
                  fontSize: 19,
                  fontWeight: 500,
                }}
              >
                <span>Афіцыйны правапіс</span>
                <span style={{ color: DARK.yesFg }}>✓ ёсць</span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  height: 46,
                  padding: "0 16px",
                  borderRadius: 8,
                  border: `1px solid ${DARK.line}`,
                  background: DARK.raised,
                  fontSize: 18,
                }}
              >
                <span style={{ color: DARK.muted }}>Клясычны:</span>
                <span style={{ fontFamily: F.serif, fontSize: 24, color: DARK.rust }}>сьнег</span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  position: "relative",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  height: 48,
                  padding: "0 20px",
                  borderRadius: 8,
                  border: `1.5px solid ${isCopied ? DARK.rust : DARK.lineStrong}`,
                  background: isCopied ? "rgba(224, 138, 92, 0.14)" : "transparent",
                  color: isCopied ? DARK.rust : DARK.ink,
                  fontSize: 19,
                  fontWeight: 500,
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 15V3" />
                  <path d="m7 8 5-5 5 5" />
                  <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                </svg>
                <span>{isCopied ? "Спасылка скапіяваная" : "Падзяліцца"}</span>
                <TapPulse at={118} x="50%" y="50%" />
              </div>

              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  height: 48,
                  padding: "0 20px",
                  borderRadius: 8,
                  border: `1px solid ${DARK.aiBorder}`,
                  background: DARK.aiBg,
                  color: DARK.aiFg,
                  fontSize: 19,
                  fontWeight: 500,
                }}
              >
                <span>✦</span>
                <span>Разабраць з ШІ</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Screen 2: Shared link + OG hero preview inside Telegram */}
      {shareTransition > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "40px 56px",
            background: "#121519",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 16,
            opacity: shareTransition,
          }}
        >
          <div style={{ fontSize: 18, color: DARK.muted, textAlign: "center" }}>
            Аўтаматычны прагляд спасылкі ў Telegram
          </div>

          <div
            style={{
              alignSelf: "center",
              width: "100%",
              maxWidth: 740,
              borderRadius: 18,
              background: "#1f2730",
              padding: "20px 24px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
              border: "1px solid rgba(255,255,255,0.08)",
              opacity: shareEnter,
              translate: `0px ${(1 - shareEnter) * 24}px`,
            }}
          >
            <div style={{ fontSize: 22, color: "#72b7f2" }}>
              krynica.essentis.xyz/w/снег
            </div>
            <div
              style={{
                borderLeft: `4px solid ${DARK.rust}`,
                paddingLeft: 16,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 500, color: DARK.rust }}>Крыніца</span>
                <span style={{ fontSize: 20, fontWeight: 500, color: "#eef2f6" }}>
                  снег · Крыніца
                </span>
                <span style={{ fontSize: 17, color: "#9eb0c2" }}>
                  Слова «сне́г» ёсць у афіцыйным правапісе.
                </span>
              </div>
              <OgPreviewCard />
            </div>
          </div>
        </div>
      )}
    </PromoStage>
  );
};
