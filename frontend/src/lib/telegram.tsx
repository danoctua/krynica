"use client";

// Telegram Mini App support. Nothing here runs outside Telegram.

import {
  init,
  isTMA,
  miniApp,
  mountMainButton,
  onMainButtonClick,
  openTelegramLink,
  retrieveLaunchParams,
  setMainButtonParams,
  themeParams,
} from "@telegram-apps/sdk-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { normalize, wordPath } from "./normalize";
import { shareUrl } from "./site";
import { t } from "./strings";
import { decodeStartParam, themeVariables } from "./telegram-utils";

interface TelegramState {
  inTelegram: boolean;
  /** The word the native MainButton shares; null hides the button. */
  setShareWord: (word: string | null) => void;
}

const TelegramContext = createContext<TelegramState>({
  inTelegram: false,
  setShareWord: () => undefined,
});

export const useTelegram = () => useContext(TelegramContext);

let started = false;

function start() {
  if (started) return;
  started = true;
  init();
  themeParams.mountSync.ifAvailable();
  const apply = () => {
    const root = document.documentElement;
    const { variables, scheme } = themeVariables(themeParams.state());
    for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
    if (scheme) root.dataset.scheme = scheme;
  };
  apply();
  themeParams.state.sub(apply);
  miniApp.mountSync.ifAvailable();
  miniApp.ready.ifAvailable();
  mountMainButton.ifAvailable();
}

export function TelegramProvider({ children }: { children: ReactNode }) {
  const [inTelegram, setInTelegram] = useState(false);
  const [word, setShareWord] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!isTMA()) return;
    start();
    // Detection needs the browser, so the first render is always the plain web one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInTelegram(true);

    const encoded = retrieveLaunchParams().tgWebAppStartParam;
    const key = encoded ? normalize(decodeStartParam(encoded) ?? "") : null;
    // Open the linked word once; reloads and later navigation are left alone.
    if (key && window.location.pathname === "/" && !sessionStorage.getItem("startapp")) {
      sessionStorage.setItem("startapp", key);
      router.replace(wordPath(key));
    }
  }, [router]);

  useEffect(() => {
    if (!inTelegram) return;
    setMainButtonParams.ifAvailable({
      text: t.shareInChat,
      isVisible: word !== null,
      isEnabled: word !== null,
    });
    if (!word) return;
    const off = onMainButtonClick.ifAvailable(() => {
      const url = encodeURIComponent(shareUrl(wordPath(word)));
      openTelegramLink.ifAvailable(`https://t.me/share/url?url=${url}`);
    });
    return () => {
      if (off[0]) off[1]();
    };
  }, [inTelegram, word]);

  const value = useMemo(() => ({ inTelegram, setShareWord }), [inTelegram]);
  return <TelegramContext.Provider value={value}>{children}</TelegramContext.Provider>;
}
