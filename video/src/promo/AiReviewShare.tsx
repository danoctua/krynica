import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DARK, F } from "../theme";
import { PromoStage, TapPulse } from "./PromoStage";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const AiReviewShare: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const isLoading = frame >= 44 && frame < 68;
  const aiOpen = frame >= 44;
  const aiResultReady = frame >= 68;
  const isCopied = frame >= 176;

  const panelEnter = spring({ fps, frame: Math.max(0, frame - 44), config: { damping: 24 } });
  const resultIn = spring({ fps, frame: Math.max(0, frame - 68), config: { damping: 22 } });
  const overlayIn = interpolate(frame, [192, 210], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  return (
    <PromoStage
      title="Разбор ШІ па слоўніках"
      sub="Этымалогія з ЭСБМ, правераныя прыклады і капіяванне"
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "28px 36px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          opacity: 1 - overlayIn * 0.72,
        }}
      >
        {/* Compact header of checked word */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderRadius: 14,
            border: `1px solid ${DARK.line}`,
            background: DARK.paper,
            padding: "18px 24px",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
            <span style={{ fontFamily: F.serif, fontSize: 52, lineHeight: 1, fontWeight: 500 }}>
              сне́г
            </span>
            <span style={{ fontSize: 19, color: DARK.muted }}>Назоўнік · ТСБЛМ-2022</span>
          </div>

          {!aiOpen && (
            <div
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                height: 46,
                padding: "0 18px",
                borderRadius: 8,
                border: `1px solid ${DARK.aiBorder}`,
                background: DARK.aiBg,
                color: DARK.aiFg,
                fontSize: 18,
                fontWeight: 500,
              }}
            >
              <span>✦ Разабраць з ШІ</span>
              <TapPulse at={32} x="50%" y="50%" />
            </div>
          )}
        </div>

        {/* Pre-AI word status summary (collapsed once AI panel opens) */}
        {!aiOpen && (
          <div
            style={{
              flex: 1,
              borderRadius: 14,
              border: `1px solid ${DARK.line}`,
              background: DARK.paper,
              padding: "24px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ fontSize: 21, lineHeight: 1.45 }}>
              Атмасферныя ападкі ў выглядзе крышталікаў лёду, што пакрываюць зямлю.
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: 44,
                padding: "0 16px",
                borderRadius: 8,
                background: DARK.yesBg,
                border: `1px solid ${DARK.yesBorder}`,
                fontSize: 18,
              }}
            >
              <span>Афіцыйны правапіс</span>
              <span style={{ color: DARK.yesFg, fontWeight: 500 }}>✓ ёсць</span>
            </div>
          </div>
        )}

        {/* AI Breakdown Panel */}
        {aiOpen && (
          <div
            style={{
              flex: 1,
              borderRadius: 14,
              border: `1.5px solid ${DARK.aiBorder}`,
              background: DARK.paper,
              padding: "22px 26px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
              opacity: panelEnter,
              translate: `0px ${(1 - panelEnter) * 16}px`,
            }}
          >
            {/* AI panel header with Copy button */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 22, fontWeight: 500 }}>
                <span style={{ color: DARK.rust }}>✦</span>
                <span>Разбор ШІ</span>
              </div>

              {aiResultReady && (
                <div
                  style={{
                    position: "relative",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    height: 38,
                    padding: "0 14px",
                    borderRadius: 8,
                    border: `1px solid ${isCopied ? DARK.rust : DARK.lineStrong}`,
                    background: isCopied ? "rgba(224, 138, 92, 0.16)" : DARK.raised,
                    color: isCopied ? DARK.rust : DARK.ink,
                    fontSize: 17,
                    fontWeight: 500,
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="9" y="9" width="11" height="11" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>{isCopied ? "Скапіявана" : "Скапіяваць"}</span>
                  <TapPulse at={170} x="50%" y="50%" />
                </div>
              )}
            </div>

            {isLoading && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 12 }}>
                <div style={{ height: 18, width: "55%", borderRadius: 6, background: DARK.line }} />
                <div style={{ height: 18, width: "92%", borderRadius: 6, background: DARK.lineStrong }} />
                <div style={{ height: 18, width: "78%", borderRadius: 6, background: DARK.line }} />
              </div>
            )}

            {aiResultReady && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  opacity: resultIn,
                  translate: `0px ${(1 - resultIn) * 12}px`,
                }}
              >
                <div style={{ display: "flex", gap: 28, fontSize: 17 }}>
                  <div>
                    <span style={{ color: DARK.muted }}>Паходжанне: </span>
                    <span>беларускае слова</span>
                  </div>
                  <div>
                    <span style={{ color: DARK.muted }}>Упэўненасць: </span>
                    <span>высокая</span>
                  </div>
                </div>

                <div style={{ fontSize: 20, lineHeight: 1.45 }}>
                  Норма афіцыйнага правапісу. У клясычным правапісе пішацца з мяккім знакам — «сьнег».
                </div>

                <div style={{ borderTop: `1px solid ${DARK.line}`, paddingTop: 12 }}>
                  <div style={{ fontSize: 16, fontWeight: 500, color: DARK.muted, marginBottom: 4 }}>
                    Этымалогія
                  </div>
                  <div style={{ fontSize: 18, lineHeight: 1.45, color: DARK.ink }}>
                    Праславянскае *sněgъ, роднаснае літоўскаму sniẽgas і гоцкаму snaiws (ЭСБМ).
                  </div>
                </div>

                <div style={{ borderTop: `1px solid ${DARK.line}`, paddingTop: 12 }}>
                  <div style={{ fontSize: 16, fontWeight: 500, color: DARK.muted, marginBottom: 6 }}>
                    Прыклады ўжывання
                  </div>
                  <div
                    style={{
                      borderLeft: `2px solid ${DARK.lineStrong}`,
                      paddingLeft: 12,
                      fontSize: 18,
                      fontStyle: "italic",
                    }}
                  >
                    Выпаў першы с.
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating preview of what the Copy button puts onto the clipboard */}
      {overlayIn > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 48,
            background: `rgba(26, 23, 20, ${overlayIn * 0.72})`,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 740,
              borderRadius: 18,
              border: `1.5px solid ${DARK.rust}`,
              background: DARK.raised,
              padding: "26px 30px",
              boxShadow: "0 20px 56px rgba(0,0,0,0.6)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              fontSize: 19,
              lineHeight: 1.45,
              opacity: overlayIn,
              translate: `0px ${(1 - overlayIn) * 28}px`,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 500, color: DARK.rust }}>
              У буферы абмену — гатова да ўстаўкі ў чат:
            </div>
            <div style={{ fontFamily: F.serif, fontSize: 28, fontWeight: 500 }}>снег</div>
            <div style={{ color: DARK.muted }}>Паходжанне: беларускае слова</div>
            <div>Норма афіцыйнага правапісу. У клясычным правапісе пішацца «сьнег».</div>
            <div>
              <span style={{ color: DARK.muted }}>Этымалогія: </span>
              Праславянскае *sněgъ, роднаснае літоўскаму sniẽgas і гоцкаму snaiws (ЭСБМ).
            </div>
            <div style={{ color: DARK.muted }}>• Выпаў першы с.</div>
            <div style={{ color: DARK.rust, marginTop: 4 }}>
              https://krynica.essentis.xyz/w/снег
            </div>
          </div>
        </div>
      )}
    </PromoStage>
  );
};
