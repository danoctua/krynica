import { getTelegramInitData } from "./telegram";
import type {
  AdminOverview,
  AiResponse,
  AutocompleteResponse,
  CheckResponse,
  CorpusResponse,
  Credits,
  InvoiceResponse,
  Mode,
  Popular,
  ProfileResponse,
  ReferralCode,
  Standard,
  TelegramGrant,
  TelegramLoginPayload,
  TextAiMode,
  TextAiResponse,
  TextScanResponse,
  WordOfDay,
} from "./types";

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
  const headers = new Headers(init.headers);
  const initData = typeof window !== "undefined" ? getTelegramInitData() : "";
  if (initData) {
    headers.set("X-Telegram-Init-Data", initData);
  }
  const response = await fetch(baseUrl() + path, {
    ...init,
    headers,
    ...(typeof window !== "undefined" ? { credentials: "include" as const } : {}),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const retryAfter = Number(response.headers.get("retry-after")) || null;
    throw new ApiError(response.status, String(body?.detail ?? "error"), retryAfter, body);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export function checkWord(q: string, mode: Mode, init: RequestInit = {}): Promise<CheckResponse> {
  return request(`/api/check?${new URLSearchParams({ q, mode })}`, init);
}

export function getCorpusExamples(q: string, signal?: AbortSignal): Promise<CorpusResponse> {
  return request(`/api/corpus?${new URLSearchParams({ q })}`, { signal });
}

export function suggestWords(
  q: string,
  mode: Mode,
  signal?: AbortSignal,
): Promise<AutocompleteResponse> {
  return request(`/api/suggest?${new URLSearchParams({ q, mode })}`, { signal });
}

export function aiAnalyze(
  q: string,
  options?: { lemma?: string | null; pos?: string | null; signal?: AbortSignal },
): Promise<AiResponse> {
  return request("/api/ai-analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q,
      ...(options?.lemma ? { lemma: options.lemma } : {}),
      ...(options?.pos ? { pos: options.pos } : {}),
    }),
    signal: options?.signal,
  });
}

export function getCredits(signal?: AbortSignal): Promise<Credits> {
  return request("/api/ai-credits", { signal, cache: "no-store" });
}

export function loginWithTelegram(payload: TelegramLoginPayload): Promise<Credits> {
  return request("/api/auth/telegram", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function logoutTelegram(): Promise<Credits> {
  return request("/api/auth/logout", { method: "POST" });
}

export function getProfile(signal?: AbortSignal): Promise<ProfileResponse> {
  return request("/api/profile", { signal, cache: "no-store" });
}

export function createStarsInvoice(credits: number): Promise<InvoiceResponse> {
  return request("/api/payments/stars/invoice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credits }),
  });
}

export function redeemReferral(code: string): Promise<Credits> {
  return request("/api/referral", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

export function clearReferral(): Promise<Credits> {
  return request("/api/referral", { method: "DELETE" });
}

export function getWordOfDay(init: RequestInit = {}): Promise<WordOfDay> {
  return request("/api/word-of-day", init);
}

export function getPopular(init: RequestInit = {}): Promise<Popular> {
  return request("/api/popular", init);
}

/** Tell the API a word was looked at. Fire and forget: it always answers 204. */
export function sendHit(q: string): void {
  fetch(baseUrl() + "/api/hits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
  }).catch(() => {});
}

export function getAdminOverview(signal?: AbortSignal): Promise<AdminOverview> {
  return request("/api/admin/overview", { signal, cache: "no-store" });
}

export function createReferralCode(body: {
  code?: string;
  label?: string;
  extra_credits: number;
}): Promise<ReferralCode> {
  return request("/api/admin/codes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateReferralCode(
  code: string,
  body: { label?: string; extra_credits?: number; enabled?: boolean },
): Promise<ReferralCode> {
  return request(`/api/admin/codes/${encodeURIComponent(code)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteReferralCode(code: string): Promise<void> {
  return request(`/api/admin/codes/${encodeURIComponent(code)}`, { method: "DELETE" });
}

export function createTelegramGrant(body: {
  telegram_user_id: number;
  label?: string;
  extra_credits: number;
}): Promise<TelegramGrant> {
  return request("/api/admin/telegram", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateTelegramGrant(
  telegramUserId: number,
  body: { label?: string; extra_credits?: number; enabled?: boolean },
): Promise<TelegramGrant> {
  return request(`/api/admin/telegram/${telegramUserId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteTelegramGrant(telegramUserId: number): Promise<void> {
  return request(`/api/admin/telegram/${telegramUserId}`, { method: "DELETE" });
}

export function scanText(
  text: string,
  standard: Standard,
  signal?: AbortSignal,
): Promise<TextScanResponse> {
  return request("/api/text-scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, standard }),
    signal,
  });
}

export function aiCheckText(
  text: string,
  standard: Standard,
  mode: TextAiMode = "simple",
  signal?: AbortSignal,
): Promise<TextAiResponse> {
  return request("/api/ai-check-text", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, standard, mode }),
    signal,
  });
}
