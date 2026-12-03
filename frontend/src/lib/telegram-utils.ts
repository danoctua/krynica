// Pure helpers for the Mini App, kept apart from the SDK so they can be tested.

function pick(theme: Record<string, string | undefined>, key: string): string | undefined {
  const camel = key.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  return theme[key] ?? theme[camel];
}

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return null;
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

function isLight(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150;
}

/** Detect whether Telegram is in light or dark mode, falling back to `fallbackDark`. */
export function telegramScheme(params: object, fallbackDark = true): "light" | "dark" {
  const theme = params as Record<string, string | undefined>;
  const bg = pick(theme, "bg_color");
  if (bg && parseHex(bg)) {
    return isLight(bg) ? "light" : "dark";
  }
  return fallbackDark ? "dark" : "light";
}

/** Encode a word key into base64url (UTF-8) for Telegram `startapp`. */
export function encodeStartParam(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `startapp` carries the word key as base64url (UTF-8), optionally prefixed with `<mode>:`. */
export function decodeStartParam(value: string): string | null {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function parseStartWord(
  encoded: string,
): { word: string; mode?: "all" | "official" | "classical" } | null {
  const decoded = decodeStartParam(encoded);
  if (!decoded) return null;
  const colon = decoded.indexOf(":");
  if (colon > 0) {
    const prefix = decoded.slice(0, colon);
    if (prefix === "official" || prefix === "classical" || prefix === "all") {
      return { word: decoded.slice(colon + 1), mode: prefix };
    }
  }
  return { word: decoded };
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
