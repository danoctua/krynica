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
  retrieveRawInitData,
  setMainButtonParams,
  themeParams,
} from "@telegram-apps/sdk-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { normalize, wordPath } from "./normalize";
import { shareUrl, TELEGRAM_URL } from "./site";
import { t } from "./strings";
import { parseStartWord, telegramScheme, telegramWordUrl } from "./telegram-utils";
import { THEME_COLORS } from "./theme-utils";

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
let rawInitData = "";

export function getTelegramInitData(): string {
  if (!rawInitData && typeof window !== "undefined" && isTMA()) {
    try {
      rawInitData = retrieveRawInitData() ?? "";
    } catch {
      rawInitData = "";
    }
  }
  return rawInitData;
}

function start() {
  if (started) return;
  started = true;
  init();
  try {
    rawInitData = retrieveRawInitData() ?? "";
  } catch {
    rawInitData = "";
  }
  themeParams.mountSync.ifAvailable();
  miniApp.mountSync.ifAvailable();
  const apply = () => {
    let fallbackDark = true;
    try {
      if (miniApp.isMounted()) fallbackDark = miniApp.isDark();
    } catch {
      fallbackDark = true;
    }
    const scheme = telegramScheme(themeParams.state(), fallbackDark);
    const color = THEME_COLORS[scheme];
    document.documentElement.dataset.scheme = scheme;
    if (miniApp.setHeaderColor.isAvailable() && miniApp.setHeaderColor.supports.rgb()) {
      miniApp.setHeaderColor(color);
    }
    if (miniApp.setBackgroundColor.isAvailable()) {
      miniApp.setBackgroundColor(color);
    }
    if (miniApp.setBottomBarColor.isAvailable()) {
      miniApp.setBottomBarColor(color);
    }
  };
  apply();
  themeParams.state.sub(apply);
  miniApp.ready.ifAvailable();
  mountMainButton.ifAvailable();
}

export function TelegramProvider({ children }: { children: ReactNode }) {
  const [inTelegram, setInTelegram] = useState(false);
  const [word, setShareWord] = useState<string | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isTMA()) return;
    start();
    // Detection needs the browser, so the first render is always the plain web one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInTelegram(true);
    if (rawInitData) {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
    }

    const encoded = retrieveLaunchParams().tgWebAppStartParam;
    if (encoded === "admin" && window.location.pathname !== "/admin" && !sessionStorage.getItem("startapp")) {
      sessionStorage.setItem("startapp", "admin");
      router.replace("/admin");
      return;
    }
    const parsed = encoded ? parseStartWord(encoded) : null;
    const key = parsed ? normalize(parsed.word) : null;
    // Open the linked word once; reloads and later navigation are left alone.
    if (key && window.location.pathname === "/" && !sessionStorage.getItem("startapp")) {
      sessionStorage.setItem("startapp", encoded ?? key);
      router.replace(wordPath(key, parsed?.mode));
    }
  }, [queryClient, router]);

  useEffect(() => {
    if (!inTelegram) return;
    setMainButtonParams.ifAvailable({
      text: t.shareInChat,
      isVisible: word !== null,
      isEnabled: word !== null,
    });
    if (!word) return;
    const off = onMainButtonClick.ifAvailable(() => {
      const target = telegramWordUrl(TELEGRAM_URL, word) ?? shareUrl(wordPath(word));
      openTelegramLink.ifAvailable(`https://t.me/share/url?url=${encodeURIComponent(target)}`);
    });
    return () => {
      if (off[0]) off[1]();
    };
  }, [inTelegram, word]);

  const value = useMemo(() => ({ inTelegram, setShareWord }), [inTelegram]);
  return <TelegramContext.Provider value={value}>{children}</TelegramContext.Provider>;
}
