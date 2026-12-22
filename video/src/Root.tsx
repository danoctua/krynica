import { Composition, Still } from "remotion";
import { Avatar } from "./Avatar";
import { FontsGate } from "./fonts";
import { KrynicaDemo } from "./KrynicaDemo";
import { AiReviewShare } from "./promo/AiReviewShare";
import { RussianToBelarusian } from "./promo/RussianToBelarusian";
import { TelegramInline } from "./promo/TelegramInline";
import { ThemeSplit } from "./promo/ThemeSplit";
import { WordCheckShare } from "./promo/WordCheckShare";
import { FPS, TOTAL } from "./theme";

const WordCheckShareGated: React.FC = () => (
  <FontsGate>
    <WordCheckShare />
  </FontsGate>
);
const AiReviewShareGated: React.FC = () => (
  <FontsGate>
    <AiReviewShare />
  </FontsGate>
);
const TelegramInlineGated: React.FC = () => (
  <FontsGate>
    <TelegramInline />
  </FontsGate>
);
const RussianToBelarusianGated: React.FC = () => (
  <FontsGate>
    <RussianToBelarusian />
  </FontsGate>
);
const ThemeSplitGated: React.FC = () => (
  <FontsGate>
    <ThemeSplit />
  </FontsGate>
);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="BotFatherDemo" component={KrynicaDemo} durationInFrames={TOTAL} fps={FPS} width={640} height={360} />
    <Composition id="KrynicaVertical" component={KrynicaDemo} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
    <Still id="KrynicaAvatar" component={Avatar} width={1024} height={1024} />
    <Composition id="PromoWordCheckShare" component={WordCheckShareGated} durationInFrames={240} fps={FPS} width={1080} height={1080} />
    <Composition id="PromoAiReviewShare" component={AiReviewShareGated} durationInFrames={270} fps={FPS} width={1080} height={1080} />
    <Composition id="PromoTelegramInline" component={TelegramInlineGated} durationInFrames={255} fps={FPS} width={1080} height={1080} />
    <Composition id="PromoRussianToBelarusian" component={RussianToBelarusianGated} durationInFrames={240} fps={FPS} width={1080} height={1080} />
    <Still id="PromoThemeSplit" component={ThemeSplitGated} width={1080} height={1080} />
  </>
);
