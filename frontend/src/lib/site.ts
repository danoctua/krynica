export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
export const TELEGRAM_URL = process.env.NEXT_PUBLIC_TELEGRAM_URL ?? "";

/** The address to share for a word. */
export function shareUrl(path: string): string {
  const origin = SITE_URL || (typeof window === "undefined" ? "" : window.location.origin);
  return origin + path;
}

/** Extract the Telegram bot username from a `https://t.me/<username>` URL, if valid. */
export function botUsernameFromUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname !== "t.me" && parsed.hostname !== "telegram.me") return null;
    const segment = parsed.pathname.split("/").filter(Boolean)[0];
    if (!segment || segment.startsWith("+") || !/^[A-Za-z0-9_]{3,64}$/.test(segment)) {
      return null;
    }
    return segment;
  } catch {
    return null;
  }
}
