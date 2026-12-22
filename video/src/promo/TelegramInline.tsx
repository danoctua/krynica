import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DARK, F } from "../theme";
import { Typed } from "../ui";
import { OgPreviewCard, PromoStage, TapPulse } from "./PromoStage";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const TelegramInline: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const showPicker = frame >= 66 && frame < 134;
  const sent = frame >= 134;

  const pickerProgress = spring({ fps, frame: Math.max(0, frame - 66), config: { damping: 22 } });
  const sentProgress = spring({ fps, frame: Math.max(0, frame - 134), config: { damping: 22 } });
  const composerScale = interpolate(frame, [130, 136], [1, 0.99], clamp);

  return (
    <PromoStage
      title="Хуткі пошук у любым чаце"
      sub="Увядзіце @krynica_ai і слова проста ў радку паведамлення"
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "#121519",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Telegram chat header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "16px 28px",
            background: "#191e24",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              background: DARK.aiBg,
              border: `1.5px solid ${DARK.rust}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              fontWeight: 500,
              color: DARK.rust,
            }}
          >
            К
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 22, fontWeight: 500, color: "#eef2f6" }}>Беларускі чат</span>
            <span style={{ fontSize: 16, color: "#7f91a4" }}>@krynica_ai працуе ў інлайне</span>
          </div>
        </div>

        {/* Chat message area */}
        <div
          style={{
            flex: 1,
            padding: "20px 32px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            gap: 14,
            position: "relative",
          }}
        >
          {/* Sent inline message + OG card + Mini App button */}
          {sent && (
            <div
              style={{
                alignSelf: "flex-start",
                width: "100%",
                maxWidth: 690,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                opacity: sentProgress,
                translate: `0px ${(1 - sentProgress) * 24}px`,
              }}
            >
              <div
                style={{
                  borderRadius: 16,
                  background: "#1f2730",
                  padding: "16px 20px",
                  border: "1px solid rgba(255,255,255,0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 22, color: "#eef2f6" }}>
                  <span style={{ fontWeight: 600 }}>сне́г</span> —{" "}
                  <span style={{ color: "#72b7f2", textDecoration: "underline" }}>Крыніца</span>
                </div>
                <OgPreviewCard />
              </div>

              <div
                style={{
                  height: 48,
                  borderRadius: 12,
                  background: "rgba(114, 183, 242, 0.14)",
                  border: "1px solid rgba(114, 183, 242, 0.28)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 500,
                  color: "#8cc8fa",
                }}
              >
                Адкрыць у Telegram ↗
              </div>
            </div>
          )}

          {/* Telegram inline query popup */}
          {showPicker && (
            <div
              style={{
                borderRadius: 16,
                background: "#1c222a",
                border: "1px solid rgba(255,255,255,0.12)",
                boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
                overflow: "hidden",
                opacity: pickerProgress,
                translate: `0px ${(1 - pickerProgress) * 20}px`,
              }}
            >
              <div
                style={{
                  position: "relative",
                  padding: "18px 24px",
                  borderBottom: "1px solid rgba(255,255,255,0.08)",
                  background: frame >= 120 ? "rgba(224, 138, 92, 0.14)" : "transparent",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ fontSize: 22, fontWeight: 500, color: "#eef2f6" }}>
                  ✓ <span style={{ fontFamily: F.serif, fontSize: 25 }}>сне́г</span> · Афіцыйны
                </div>
                <div style={{ fontSize: 17, color: "#9eb0c2" }}>
                  Атмасферныя ападкі ў выглядзе крышталікаў лёду, што пакрываюць зямлю…
                </div>
                <TapPulse at={122} x="45%" y="50%" />
              </div>

              <div
                style={{
                  padding: "18px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ fontSize: 22, fontWeight: 500, color: "#eef2f6" }}>
                  ✗ <span style={{ fontFamily: F.serif, fontSize: 25 }}>снег</span> · Клясычны
                </div>
                <div style={{ fontSize: 17, color: "#9eb0c2" }}>
                  Ёсць у афіцыйным правапісе
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Telegram composer bar */}
        <div
          style={{
            padding: "16px 28px",
            background: "#191e24",
            borderTop: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            transform: `scale(${composerScale})`,
          }}
        >
          <div style={{ fontSize: 22, color: sent ? "#7f91a4" : "#eef2f6" }}>
            {sent ? (
              <span>Паведамленне</span>
            ) : (
              <span>
                <span style={{ color: "#72b7f2" }}>@krynica_ai </span>
                <Typed text="снег" start={28} perChar={8} caret={!sent} />
              </span>
            )}
          </div>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: "50%",
              background: "#72b7f2",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: sent ? 0.35 : interpolate(frame, [28, 60], [0.4, 1], { ...clamp, easing: Easing.linear }),
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#121519">
              <path d="M2 21l21-9L2 3v7l15 2-15 2z" />
            </svg>
          </div>
        </div>
      </div>
    </PromoStage>
  );
};
