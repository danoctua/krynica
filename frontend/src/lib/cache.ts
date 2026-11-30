// 7-day caching of server-side API calls and images, off unless CACHE_ENABLED=true.
// Route-segment `revalidate` exports must be literals, so caching is set per fetch.

export const CACHE_TTL = 604800;

export function cacheEnabled(): boolean {
  return process.env.CACHE_ENABLED === "true";
}

export function fetchOpts(): RequestInit {
  return cacheEnabled() ? { next: { revalidate: CACHE_TTL } } : { cache: "no-store" };
}
