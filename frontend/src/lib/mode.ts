import type { Mode, Standard } from "./types.ts";

export const MODE_COOKIE = "krynica_mode";
export const DEFAULT_MODE: Mode = "official";

export function parseMode(raw: string | string[] | null | undefined): Mode | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "all" || value === "official" || value === "classical") {
    return value;
  }
  return null;
}

export function modeToStandard(mode: Mode): Standard {
  return mode === "classical" ? "classical" : "official";
}

export function readModeCookieClient(): Mode {
  if (typeof document === "undefined") return DEFAULT_MODE;
  for (const part of document.cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (name !== MODE_COOKIE) continue;
    const raw = decodeURIComponent(part.slice(eq + 1).trim());
    return parseMode(raw) ?? DEFAULT_MODE;
  }
  return DEFAULT_MODE;
}

export function writeModeCookieClient(mode: Mode): void {
  if (typeof document === "undefined") return;
  document.cookie = `${MODE_COOKIE}=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
