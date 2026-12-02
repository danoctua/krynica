import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, F } from "../theme";
import { CARD_H, CARD_W } from "../ui";

/** Caption on one side, the app card on the other (stacked on vertical canvases). */
export const SceneFrame: React.FC<{
  tag: string;
  title: string;
  sub: string;
  children: ReactNode;
}> = ({ tag, title, sub, children }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const vertical = height > width;

  const enter = spring({ fps, frame, config: { damping: 200 } });
  const cardScale = vertical ? 3.2 : 1;

  return (
    <AbsoluteFill style={{ background: C.paper, fontFamily: F.sans, color: C.ink }}>
      <div
        style={
          vertical
            ? { position: "absolute", left: 80, right: 80, top: 130, display: "flex", flexDirection: "column" }
            : { position: "absolute", left: 28, width: 270, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center" }
        }
      >
        <div
          style={{
            alignSelf: "flex-start",
            padding: vertical ? "8px 22px" : "3px 9px",
            borderRadius: vertical ? 14 : 5,
            background: C.aiBg,
            border: `${vertical ? 2 : 1}px solid ${C.aiBorder}`,
            color: C.aiFg,
            fontSize: vertical ? 38 : 11,
            fontWeight: 500,
            opacity: enter,
            translate: `${(1 - enter) * -24}px 0px`,
          }}
        >
          {tag}
        </div>
        <div
          style={{
            marginTop: vertical ? 36 : 12,
            fontSize: vertical ? 84 : 25,
            lineHeight: 1.1,
            fontWeight: 500,
            opacity: interpolate(frame, [4, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) }),
            translate: `0px ${interpolate(frame, [4, 20], [18, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) })}px`,
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: vertical ? 28 : 10,
            fontSize: vertical ? 44 : 14,
            lineHeight: 1.4,
            color: C.muted,
            opacity: interpolate(frame, [12, 28], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          {sub}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          width: CARD_W,
          height: CARD_H,
          left: vertical ? (width - CARD_W * cardScale) / 2 : 326,
          top: vertical ? 700 : 12,
          transformOrigin: "top left",
          scale: String(cardScale),
          opacity: enter,
          translate: `0px ${(1 - enter) * 24}px`,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
