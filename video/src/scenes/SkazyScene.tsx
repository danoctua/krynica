import { interpolate, useCurrentFrame } from "remotion";
import { C, F } from "../theme";
import { AppCard, Reveal, Typed } from "../ui";
import { SceneFrame } from "./SceneFrame";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Sentence: React.FC = () => {
  const frame = useCurrentFrame();
  const mark = interpolate(frame, [78, 90], [0, 1], clamp);
  return (
    <div style={{ fontSize: 13, lineHeight: 1.5 }}>
      Дзень добры! Гэта важнае{" "}
      <span
        style={{
          padding: "0 3px",
          borderRadius: 3,
          background: `rgba(58, 28, 25, ${mark})`,
          color: mark > 0.5 ? C.noFg : C.ink,
          boxShadow: `0 0 0 1px rgba(110, 47, 40, ${mark})`,
        }}
      >
        мерапрыяціе
      </span>
      .
    </div>
  );
};

const CheckButton: React.FC = () => {
  const frame = useCurrentFrame();
  const press = interpolate(frame, [58, 62, 68], [0, 1, 0], clamp);
  return (
    <div
      style={{
        padding: "0 12px",
        height: 28,
        display: "flex",
        alignItems: "center",
        borderRadius: 6,
        border: `1px solid ${C.lineStrong}`,
        background: press > 0.5 ? C.line : C.paper,
        scale: String(1 - press * 0.04),
        fontSize: 11,
        fontWeight: 500,
      }}
    >
      Праверыць
    </div>
  );
};

export const SkazyScene: React.FC = () => (
  <SceneFrame tag="Тэксты і ШІ" title="Праверка сказаў" sub="Знаходзіць русізмы і памылкі праз слоўнікі і ШІ">
    <AppCard active="skazy">
      <div style={{ height: 50, boxSizing: "border-box", padding: 8, background: C.paper, border: `1px solid ${C.lineStrong}`, borderRadius: 6, fontSize: 12, lineHeight: 1.45, flexShrink: 0 }}>
        <Typed text="Дзень добры! Гэта важнае мерапрыяціе." start={8} perChar={1.2} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <CheckButton />
        <div style={{ padding: "0 12px", height: 28, display: "flex", alignItems: "center", borderRadius: 6, border: `1px solid ${C.aiBorder}`, background: C.aiBg, color: C.aiFg, fontSize: 11, fontWeight: 500 }}>
          ✦ Выправіць з ШІ
        </div>
      </div>
      <Reveal delay={68} style={{ background: C.raised, border: `1px solid ${C.line}`, borderRadius: 8, padding: 10 }}>
        <div style={{ fontSize: 10, fontWeight: 500, marginBottom: 6 }}>Слоўнікавая праверка (афіцыйны)</div>
        <Sentence />
      </Reveal>
      <Reveal delay={94} style={{ background: C.paper, border: `1px solid ${C.line}`, borderRadius: 6, padding: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontFamily: F.serif, fontSize: 16, fontWeight: 500 }}>мерапрыяціе</span>
          <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 4, background: C.raised, color: C.muted }}>Няма ў слоўніках</span>
        </div>
        <div style={{ fontSize: 11, marginTop: 4 }}>
          Варыянты са слоўнікаў: <span style={{ color: C.rust, fontWeight: 500 }}>мерапрыемства</span>
        </div>
      </Reveal>
    </AppCard>
  </SceneFrame>
);
