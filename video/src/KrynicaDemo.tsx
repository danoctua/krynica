import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { FontsGate } from "./fonts";
import { RussianScene } from "./scenes/RussianScene";
import { SkazyScene } from "./scenes/SkazyScene";
import { Sting } from "./scenes/Sting";
import { WordScene } from "./scenes/WordScene";
import { FADE, INTRO, OUTRO, SCENE } from "./theme";

const cut = <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />;

export const KrynicaDemo: React.FC = () => (
  <FontsGate>
    <TransitionSeries>
      <TransitionSeries.Sequence name="Intro" durationInFrames={INTRO}>
        <Sting line="Праверка беларускіх слоў і тэкстаў" />
      </TransitionSeries.Sequence>
      {cut}
      <TransitionSeries.Sequence name="Праверка слоў" durationInFrames={SCENE}>
        <WordScene />
      </TransitionSeries.Sequence>
      {cut}
      <TransitionSeries.Sequence name="Адпаведнікі" durationInFrames={SCENE}>
        <RussianScene />
      </TransitionSeries.Sequence>
      {cut}
      <TransitionSeries.Sequence name="Праверка сказаў" durationInFrames={SCENE}>
        <SkazyScene />
      </TransitionSeries.Sequence>
      {cut}
      <TransitionSeries.Sequence name="Outro" durationInFrames={OUTRO}>
        <Sting line="krynica.essentis.xyz" />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  </FontsGate>
);
