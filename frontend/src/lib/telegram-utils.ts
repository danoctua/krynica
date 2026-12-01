// Pure helpers for the Mini App, kept apart from the SDK so they can be tested.

const THEME_MAP = {
  bg_color: "--paper",
  secondary_bg_color: "--raised",
  text_color: "--ink",
  hint_color: "--muted",
} as const;

function pick(theme: Record<string, string | undefined>, key: string): string | undefined {
  const camel = key.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  return theme[key] ?? theme[camel];
}

function isLight(hex: string): boolean {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return false;
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
}

/** Telegram theme colours as CSS variables. Status colours only follow light or dark. */
export function themeVariables(params: object): {
  variables: Record<string, string>;
  scheme: "light" | "dark" | null;
} {
  const theme = params as Record<string, string | undefined>;
  const variables: Record<string, string> = {};
  for (const [source, target] of Object.entries(THEME_MAP)) {
    const value = pick(theme, source);
    if (value) variables[target] = value;
  }

  const buttonColor = pick(theme, "button_color");
  const accentTextColor = pick(theme, "accent_text_color");
  const linkColor = pick(theme, "link_color");
  const buttonTextColor = pick(theme, "button_text_color");

  const accent = buttonColor ?? accentTextColor ?? linkColor;
  const accentText = accentTextColor ?? linkColor ?? buttonColor;
  if (accent) {
    variables["--rust"] = accent;
    variables["--rust-hover"] = linkColor ?? accent;
    variables["--ai-bg"] = `color-mix(in srgb, ${accent} 16%, transparent)`;
    variables["--ai-border"] = `color-mix(in srgb, ${accent} 48%, transparent)`;
    variables["--ai-fg"] = accentText ?? accent;
  }
  if (buttonTextColor) {
    variables["--on-rust"] = buttonTextColor;
  }

  const background = variables["--paper"];
  return { variables, scheme: background ? (isLight(background) ? "light" : "dark") : null };
}

/** Encode a word key into base64url (UTF-8) for Telegram `startapp`. */
export function encodeStartParam(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `startapp` carries the word key as base64url (UTF-8). */
export function decodeStartParam(value: string): string | null {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Build a `t.me` Mini App link with `startapp=<encoded-word>` when configured. */
export function telegramWordUrl(telegramBaseUrl: string, word: string): string | null {
  const trimmed = telegramBaseUrl.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    url.searchParams.set("startapp", encodeStartParam(word));
    return url.toString();
  } catch {
    return null;
  }
}
