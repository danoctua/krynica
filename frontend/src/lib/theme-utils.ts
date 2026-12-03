// Pure theme helpers, kept apart from React/DOM so they can be unit-tested directly.

export type ThemePreference = "system" | "light" | "dark";
export type ColorScheme = "light" | "dark";

export const THEME_STORAGE_KEY = "krynica_theme";
export const THEME_COLORS: Record<ColorScheme, `#${string}`> = {
  light: "#f6f1e9",
  dark: "#1a1714",
};

export function parseTheme(raw: string | null | undefined): ThemePreference {
  if (raw === "light" || raw === "dark") return raw;
  return "system";
}

export function resolveScheme(pref: ThemePreference, prefersLight: boolean): ColorScheme {
  if (pref === "light" || pref === "dark") return pref;
  return prefersLight ? "light" : "dark";
}
