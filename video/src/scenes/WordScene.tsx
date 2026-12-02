import { C, F } from "../theme";
import { AppCard, Reveal, SearchBar, Typed, Verdict } from "../ui";
import { SceneFrame } from "./SceneFrame";

export const WordScene: React.FC = () => (
  <SceneFrame tag="Слоўнікі" title="Праверка слоў" sub="Афіцыйны і клясычны правапісы, крыніцы і тлумачэнні">
    <AppCard active="words">
      <SearchBar>
        <Typed text="снег" start={10} perChar={6} />
      </SearchBar>
      <Reveal delay={40}>
        <div style={{ fontFamily: F.serif, fontSize: 40, lineHeight: 1.05, fontWeight: 500 }}>сне́г</div>
      </Reveal>
      <Reveal delay={50}>
        <div style={{ fontSize: 11, lineHeight: 1.4 }}>
          Атмасферныя ападкі ў выглядзе крышталікаў лёду. <span style={{ color: C.muted }}>— ТСБЛМ-2022</span>
        </div>
      </Reveal>
      <Reveal delay={62}>
        <Verdict label="Афіцыйны правапіс" ok word="ёсць" />
      </Reveal>
      <Reveal delay={72}>
        <Verdict label="Клясычны правапіс" ok={false} word="няма" />
      </Reveal>
      <Reveal delay={88}>
        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 6, fontSize: 10, color: C.muted }}>
          У клясычным правапісе
          <div style={{ fontFamily: F.serif, fontSize: 18, color: C.rust, fontWeight: 500 }}>сьнег</div>
        </div>
      </Reveal>
    </AppCard>
  </SceneFrame>
);
