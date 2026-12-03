"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { useTelegram } from "./telegram";
import {
  parseTheme,
  resolveScheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme-utils";

interface ThemeState {
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
  mounted: boolean;
}

const ThemeContext = createContext<ThemeState>({
  theme: "system",
  setTheme: () => undefined,
  mounted: false,
});

export const useTheme = () => useContext(ThemeContext);

const CHANGE_EVENT = "krynica-theme-change";
const noopSubscribe = () => () => {};

function subscribeTheme(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function readStoredTheme(): ThemePreference {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function updateThemeMeta(color: string) {
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length === 0) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = color;
    document.head.appendChild(meta);
    return;
  }
  metas.forEach((meta) => meta.setAttribute("content", color));
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { inTelegram } = useTelegram();
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const theme = useSyncExternalStore<ThemePreference>(
    subscribeTheme,
    readStoredTheme,
    () => "system",
  );

  const setTheme = useCallback((next: ThemePreference) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors (private browsing / restricted storage).
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  useEffect(() => {
    if (!mounted || inTelegram) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const scheme = resolveScheme(theme, mq.matches);
      document.documentElement.dataset.scheme = scheme;
      updateThemeMeta(THEME_COLORS[scheme]);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, inTelegram, mounted]);

  const value = useMemo(() => ({ theme, setTheme, mounted }), [theme, setTheme, mounted]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
