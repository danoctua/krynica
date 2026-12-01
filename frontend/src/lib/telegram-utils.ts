// Pure helpers for the Mini App, kept apart from the SDK so they can be tested.

const THEME_MAP = {
  bg_color: "--paper",
  secondary_bg_color: "--raised",
  text_color: "--ink",
  hint_color: "--muted",
  link_color: "--rust",
  button_color: "--rust-hover",
  button_text_color: "--on-rust",
} as const;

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
    // The SDK reports keys in either snake_case or camelCase.
    const camel = source.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
    const value = theme[source] ?? theme[camel];
    if (value) variables[target] = value;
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
