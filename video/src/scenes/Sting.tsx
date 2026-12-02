import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, F } from "../theme";
import { Mark } from "../ui";

/** Intro and outro: the mark, the name, one line of text. */
export const Sting: React.FC<{ line: string }> = ({ line }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const vertical = height > width;
  const k = vertical ? 3 : 1;

  const pop = spring({ fps, frame, config: { damping: 14, stiffness: 120 } });
  const name = spring({ fps, frame: frame - 8, config: { damping: 200 } });
  const text = spring({ fps, frame: frame - 18, config: { damping: 200 } });

  return (
    <AbsoluteFill style={{ background: C.paper, alignItems: "center", justifyContent: "center", color: C.ink }}>
      <div style={{ scale: String(pop), opacity: Math.min(1, pop) }}>
        <Mark size={64 * k} />
      </div>
      <div style={{ marginTop: 14 * k, fontFamily: F.display, fontSize: 48 * k, opacity: name, translate: `0px ${(1 - name) * 14 * k}px` }}>
        крыніца
      </div>
      <div style={{ marginTop: 8 * k, fontFamily: F.sans, fontSize: 15 * k, color: C.muted, opacity: text, translate: `0px ${(1 - text) * 10 * k}px` }}>
        {line}
      </div>
    </AbsoluteFill>
  );
};
