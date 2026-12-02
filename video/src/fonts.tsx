import { loadFont } from "@remotion/fonts";
import { useEffect, useState, type ReactNode } from "react";
import { staticFile, useDelayRender } from "remotion";

export const FontsGate: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Loading Krynica fonts"));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([
      loadFont({ family: "Skaryna", url: staticFile("fonts/SkarynaTitle.ttf") }),
      loadFont({ family: "Alegreya", url: staticFile("fonts/Alegreya-Medium.ttf"), weight: "500" }),
      loadFont({ family: "Plex", url: staticFile("fonts/IBMPlexSans-Regular.ttf"), weight: "400" }),
      loadFont({ family: "Plex", url: staticFile("fonts/IBMPlexSans-Medium.ttf"), weight: "500" }),
    ])
      .then(() => {
        setReady(true);
        continueRender(handle);
      })
      .catch((err) => cancelRender(err));
  }, [handle, continueRender, cancelRender]);

  return ready ? <>{children}</> : null;
};
