import { C, F } from "../theme";
import { AppCard, Reveal, SearchBar, Typed } from "../ui";
import { SceneFrame } from "./SceneFrame";

const Row: React.FC<{ word: string; source: string }> = ({ word, source }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 26, borderTop: `1px solid ${C.line}` }}>
    <span style={{ fontFamily: F.serif, fontSize: 16, fontWeight: 500 }}>{word}</span>
    <span style={{ fontSize: 10, color: C.muted }}>{source} ›</span>
  </div>
);

const Label: React.FC<{ children: string }> = ({ children }) => (
  <div style={{ fontSize: 10, fontWeight: 500, color: C.muted, marginTop: 2 }}>{children}</div>
);

export const RussianScene: React.FC = () => (
  <SceneFrame tag="Пераклад" title="Беларускія адпаведнікі" sub="Падкажа беларускія словы замест рускіх">
    <AppCard active="words">
      <SearchBar>
        <Typed text="велосипед" start={10} perChar={5} />
      </SearchBar>
      <Reveal delay={62}>
        <div style={{ fontFamily: F.serif, fontSize: 32, lineHeight: 1.05, fontWeight: 500 }}>велосипе́д</div>
        <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>Рускае слова. Беларускія адпаведнікі паводле правапісу.</div>
      </Reveal>
      <Reveal delay={76}>
        <Label>Афіцыйны правапіс</Label>
        <Row word="веласіпе́д" source="РБС" />
        <Row word="ро́вар" source="РБС" />
      </Reveal>
      <Reveal delay={92}>
        <Label>Клясычны правапіс</Label>
        <Row word="вэласыпэ́д" source="паводле правілаў" />
        <Row word="ро́вар" source="РБС" />
      </Reveal>
    </AppCard>
  </SceneFrame>
);
