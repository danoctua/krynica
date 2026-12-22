import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DARK, F } from "../theme";
import { Typed } from "../ui";
import { PromoStage, TapPulse } from "./PromoStage";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const RussianToBelarusian: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const ruCardIn = spring({ fps, frame: Math.max(0, frame - 52), config: { damping: 24 } });
  const switchToBe = interpolate(frame, [142, 162], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const beCardIn = spring({ fps, frame: Math.max(0, frame - 154), config: { damping: 22 } });

  return (
    <PromoStage
      title="Ад рускага слова да беларускага"
      sub="Правераныя адпаведнікі для афіцыйнага і клясычнага правапісаў"
    >
      {/* Screen 1: Russian lookup -> Belarusian equivalents */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "32px 40px",
          display: "flex",
          flexDirection: "column",
          gap: 22,
          opacity: 1 - switchToBe,
          translate: `0px ${-switchToBe * 24}px`,
        }}
      >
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
          <Typed text="велосипед" start={8} perChar={4} caret={frame < 52} />
        </div>

        <div
          style={{
            flex: 1,
            borderRadius: 16,
            border: `1px solid ${DARK.line}`,
            background: DARK.paper,
            padding: "28px 32px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            opacity: ruCardIn,
            translate: `0px ${(1 - ruCardIn) * 20}px`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontFamily: F.serif, fontSize: 64, lineHeight: 1, fontWeight: 500 }}>
              велосипед
            </div>
            <div style={{ fontSize: 20, color: DARK.muted }}>
              Рускае слова. Беларускія адпаведнікі паводле правапісу (РБС).
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 24,
              borderTop: `1px solid ${DARK.line}`,
              paddingTop: 22,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 18, fontWeight: 500, color: DARK.muted }}>
                У афіцыйным правапісе
              </div>
              <div style={{ fontFamily: F.serif, fontSize: 34, color: DARK.rust }}>веласіпед</div>
              <div
                style={{
                  position: "relative",
                  alignSelf: "flex-start",
                  fontFamily: F.serif,
                  fontSize: 34,
                  color: DARK.rust,
                  padding: "2px 10px",
                  marginLeft: -10,
                  borderRadius: 8,
                  background: frame >= 124 ? "rgba(224, 138, 92, 0.16)" : "transparent",
                }}
              >
                ровар
                <TapPulse at={124} x="50%" y="50%" />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 18, fontWeight: 500, color: DARK.muted }}>
                У клясычным правапісе
              </div>
              <div style={{ fontFamily: F.serif, fontSize: 34, color: DARK.rust }}>вэлясыпэд</div>
              <div style={{ fontFamily: F.serif, fontSize: 34, color: DARK.rust }}>ровар</div>
            </div>
          </div>
        </div>
      </div>

      {/* Screen 2: Opened Belarusian word card («ро́вар») */}
      {switchToBe > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "32px 40px",
            display: "flex",
            flexDirection: "column",
            gap: 22,
            opacity: switchToBe,
          }}
        >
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
            <span>ровар</span>
          </div>

          <div
            style={{
              flex: 1,
              borderRadius: 16,
              border: `1px solid ${DARK.line}`,
              background: DARK.paper,
              padding: "28px 32px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              opacity: beCardIn,
              translate: `0px ${(1 - beCardIn) * 20}px`,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
                <span style={{ fontFamily: F.serif, fontSize: 74, lineHeight: 1, fontWeight: 500 }}>
                  ро́вар
                </span>
                <span style={{ fontSize: 22, color: DARK.muted }}>Назоўнік.</span>
              </div>
              <div style={{ fontSize: 20, color: DARK.muted }}>
                Беларускі адпаведнік у абодвух стандартах · БРС, СБМ-2012, Клясычны (2005)
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  height: 48,
                  padding: "0 18px",
                  borderRadius: 8,
                  background: DARK.yesBg,
                  border: `1px solid ${DARK.yesBorder}`,
                  fontSize: 20,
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
                  justifyContent: "space-between",
                  height: 48,
                  padding: "0 18px",
                  borderRadius: 8,
                  background: DARK.yesBg,
                  border: `1px solid ${DARK.yesBorder}`,
                  fontSize: 20,
                  fontWeight: 500,
                }}
              >
                <span>Клясычны правапіс</span>
                <span style={{ color: DARK.yesFg }}>✓ ёсць</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </PromoStage>
  );
};
