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

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return null;
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function mixRgb(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

function darkenUntilContrast(fgHex: string, bg: Rgb, minRatio: number): string {
  const fg = parseHex(fgHex);
  if (!fg) return fgHex;
  if (contrastRatio(fg, bg) >= minRatio) return fgHex;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const candidate: Rgb = [fg[0] * mid, fg[1] * mid, fg[2] * mid];
    if (contrastRatio(candidate, bg) >= minRatio) lo = mid;
    else hi = mid;
  }
  return toHex([fg[0] * lo, fg[1] * lo, fg[2] * lo]);
}

function isLight(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150;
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

  const background = variables["--paper"];
  const scheme = background ? (isLight(background) ? "light" : "dark") : null;

  // Compute the darker light-surface background so contrast holds on both paper and raised cards.
  const paperRgb = background ? parseHex(background) : null;
  const raisedRgb = variables["--raised"] ? parseHex(variables["--raised"]) : null;
  const lightSurface: Rgb =
    paperRgb && raisedRgb
      ? luminance(paperRgb) < luminance(raisedRgb)
        ? paperRgb
        : raisedRgb
      : (paperRgb ?? raisedRgb ?? [244, 244, 245]);

  if (scheme === "light" && variables["--muted"]) {
    variables["--muted"] = darkenUntilContrast(variables["--muted"], lightSurface, 5.5);
  }

  const buttonColor = pick(theme, "button_color");
  const accentTextColor = pick(theme, "accent_text_color");
  const linkColor = pick(theme, "link_color");
  const buttonTextColor = pick(theme, "button_text_color");

  const accent = buttonColor ?? accentTextColor ?? linkColor;
  const accentText = accentTextColor ?? linkColor ?? buttonColor;
  if (accent) {
    const aiAlpha = scheme === "light" ? 0.12 : 0.16;
    const aiBorderAlpha = scheme === "light" ? 0.45 : 0.48;
    const accentRgb = parseHex(accent);
    const aiSurface =
      scheme === "light" && accentRgb ? mixRgb(accentRgb, lightSurface, aiAlpha) : lightSurface;

    variables["--rust"] =
      scheme === "light" ? darkenUntilContrast(accent, lightSurface, 4.5) : accent;
    variables["--rust-hover"] =
      scheme === "light"
        ? darkenUntilContrast(linkColor ?? accent, lightSurface, 5.5)
        : (linkColor ?? accent);
    variables["--ai-bg"] = `color-mix(in srgb, ${accent} ${Math.round(aiAlpha * 100)}%, transparent)`;
    variables["--ai-border"] =
      `color-mix(in srgb, ${accent} ${Math.round(aiBorderAlpha * 100)}%, transparent)`;
    variables["--ai-fg"] =
      scheme === "light"
        ? darkenUntilContrast(accentText ?? accent, aiSurface, 5.5)
        : (accentText ?? accent);
  }
  if (buttonTextColor) {
    variables["--on-rust"] = buttonTextColor;
  }

  return { variables, scheme };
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
