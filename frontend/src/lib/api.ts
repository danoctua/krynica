import type { AiResponse, CheckResponse, Credits, Mode } from "./types";

function baseUrl(): string {
  const url =
    typeof window === "undefined"
      ? (process.env.BACKEND_API_URL ?? process.env.NEXT_PUBLIC_API_URL)
      : process.env.NEXT_PUBLIC_API_URL;
  return (url || "http://localhost:8000").replace(/\/$/, "");
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly retryAfter: number | null;
  /** The parsed error body, for fields beyond `detail`. */
  readonly body: Record<string, unknown> | null;

  constructor(
    status: number,
    detail: string,
    retryAfter: number | null = null,
    body: Record<string, unknown> | null = null,
  ) {
    super(`API ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
    this.retryAfter = retryAfter;
    this.body = body;
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(baseUrl() + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const retryAfter = Number(response.headers.get("retry-after")) || null;
    throw new ApiError(response.status, String(body?.detail ?? "error"), retryAfter, body);
  }
  return response.json() as Promise<T>;
}

export function checkWord(q: string, mode: Mode, init: RequestInit = {}): Promise<CheckResponse> {
  return request(`/api/check?${new URLSearchParams({ q, mode })}`, init);
}

export function aiAnalyze(q: string, signal?: AbortSignal): Promise<AiResponse> {
  return request("/api/ai-analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
    signal,
  });
}

export function getCredits(signal?: AbortSignal): Promise<Credits> {
  return request("/api/ai-credits", { signal, cache: "no-store" });
}
