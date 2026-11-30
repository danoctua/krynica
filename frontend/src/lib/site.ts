export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
export const TELEGRAM_URL = process.env.NEXT_PUBLIC_TELEGRAM_URL ?? "";

/** The address to share for a word. */
export function shareUrl(path: string): string {
  const origin = SITE_URL || (typeof window === "undefined" ? "" : window.location.origin);
  return origin + path;
}
