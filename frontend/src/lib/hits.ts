// Popular searches are reported by the browser, not counted by the API: lookups run on every
// pause in typing, so the API would mostly count unfinished words.

import type { CheckResponse } from "./types";

/** How long a found word stays on screen before it counts as looked at. */
export const HIT_AFTER = 1500;

export function hasHit(data: CheckResponse): boolean {
  return data.be.length > 0 || data.ru !== null;
}

const reported = new Set<string>();

/** Report a word once per tab. Returns whether it was sent. */
export function reportHit(key: string, send: (key: string) => void): boolean {
  if (reported.has(key)) return false;
  reported.add(key);
  send(key);
  return true;
}

export function resetReported(): void {
  reported.clear();
}
