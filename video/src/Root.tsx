import { Composition, Still } from "remotion";
import { Avatar } from "./Avatar";
import { KrynicaDemo } from "./KrynicaDemo";
import { FPS, TOTAL } from "./theme";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="BotFatherDemo" component={KrynicaDemo} durationInFrames={TOTAL} fps={FPS} width={640} height={360} />
    <Composition id="KrynicaVertical" component={KrynicaDemo} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
    <Still id="KrynicaAvatar" component={Avatar} width={1024} height={1024} />
  </>
);
