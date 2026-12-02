import { AbsoluteFill } from "remotion";
import { C } from "./theme";
import { Mark } from "./ui";

export const Avatar: React.FC = () => (
  <AbsoluteFill style={{ background: C.paper, alignItems: "center", justifyContent: "center" }}>
    <Mark size={576} />
  </AbsoluteFill>
);
