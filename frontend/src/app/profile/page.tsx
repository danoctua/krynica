"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { openInvoice } from "@telegram-apps/sdk-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { TelegramLoginButton } from "@/components/TelegramLoginButton";
import { SparkleIcon } from "@/components/icons";
import {
  ApiError,
  clearReferral,
  createStarsInvoice,
  getProfile,
  logoutTelegram,
  redeemReferral,
} from "@/lib/api";
import { formatEventDate, formatResetDate } from "@/lib/dates";
import { botUsernameFromUrl, TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { CreditEvent } from "@/lib/types";

function describeEvent(event: CreditEvent): string {
  if (event.kind === "purchase") return t.profileAction.starsPurchase;
  if (event.kind === "stars_refund") return t.profileAction.starsRefund;
  if (event.kind === "refund") {
    if (event.action === "word_analyze") return t.profileAction.refundWord(event.ref);
    if (event.action === "text_check_deep") return t.profileAction.refundTextDeep;
    if (event.action === "text_check") return t.profileAction.refundText;
    return t.profileAction.refundGeneric;
  }
  if (event.action === "word_analyze") return t.profileAction.wordAnalyze(event.ref);
  if (event.action === "text_check_deep") return t.profileAction.textCheckDeep;
  if (event.action === "text_check") return t.profileAction.textCheck;
  return event.action || t.profileAction.wordAnalyze(event.ref);
}

function clampAmount(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { inTelegram } = useTelegram();
  const [rawAmount, setRawAmount] = useState("10");
  const [buying, setBuying] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [awaitingWebPayment, setAwaitingWebPayment] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoSubmitting, setPromoSubmitting] = useState(false);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ["profile"],
    queryFn: ({ signal }) => getProfile(signal),
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    if (!awaitingWebPayment) return;
    function onFocus() {
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [awaitingWebPayment, queryClient]);

  const data = profileQuery.data;
  const credits = data?.credits;
  const freeRemaining = credits ? (credits.free_remaining ?? credits.remaining) : 0;
  const paidRemaining = credits ? (credits.paid_remaining ?? 0) : 0;
  const minCredits = data?.min_credits ?? 1;
  const maxCredits = data?.max_credits ?? 500;
  const starsPerCredit = data?.stars_per_credit ?? 3;
  const parsedAmount = Number.parseInt(rawAmount, 10);
  const amount = clampAmount(Number.isNaN(parsedAmount) ? minCredits : parsedAmount, minCredits, maxCredits);
  const totalStars = amount * starsPerCredit;

  const botUsername = credits?.bot_username || botUsernameFromUrl(TELEGRAM_URL);
  const userLabel = credits?.user?.username
    ? `@${credits.user.username}`
    : credits?.user?.first_name || (credits?.user ? `#${credits.user.id}` : null);

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["profile"] }),
      queryClient.invalidateQueries({ queryKey: ["ai-credits"] }),
    ]);
  }

  async function onLogout() {
    setLoggingOut(true);
    try {
      const updated = await logoutTelegram();
      queryClient.setQueryData(["ai-credits"], updated);
      await refreshAll();
    } finally {
      setLoggingOut(false);
    }
  }

  function stepDown() {
    const next = amount > 10 ? Math.max(10, amount - 5) : Math.max(minCredits, amount - 1);
    setRawAmount(String(next));
  }

  function stepUp() {
    const next = amount >= 10 ? Math.min(maxCredits, amount + 5) : Math.min(10, amount + 1);
    setRawAmount(String(next));
  }

  function onAmountChange(value: string) {
    const digits = value.replace(/[^0-9]/g, "");
    if (!digits) {
      setRawAmount("");
      return;
    }
    const parsed = Number.parseInt(digits, 10);
    setRawAmount(String(Math.min(maxCredits, parsed)));
  }

  function commitAmount() {
    setRawAmount(String(amount));
  }

  async function onSubmitRefill(event: FormEvent) {
    event.preventDefault();
    commitAmount();
    setBuying(true);
    setCheckoutNotice(null);
    setCheckoutError(null);
    try {
      const invoice = await createStarsInvoice(amount);
      if (inTelegram && openInvoice.isAvailable()) {
        const status = await openInvoice(invoice.invoice_url, "url");
        if (status === "paid") {
          setCheckoutNotice(t.profileStarsPaid);
          await refreshAll();
        }
      } else {
        window.open(invoice.invoice_url, "_blank", "noopener,noreferrer");
        setAwaitingWebPayment(true);
        setCheckoutNotice(t.profileStarsWebHint);
      }
    } catch {
      setCheckoutError(t.profileStarsError);
    } finally {
      setBuying(false);
    }
  }

  async function onSubmitPromo(event: FormEvent) {
    event.preventDefault();
    const trimmed = promoCode.trim();
    if (!trimmed) return;
    setPromoSubmitting(true);
    setPromoNotice(null);
    setPromoError(null);
    try {
      const updated = await redeemReferral(trimmed);
      queryClient.setQueryData(["ai-credits"], updated);
      setPromoCode("");
      setPromoNotice(t.profilePromoSuccess);
      await refreshAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setPromoError(t.profilePromoRateLimited);
      } else if (err instanceof ApiError && (err.status === 404 || err.detail === "invalid_code")) {
        setPromoError(t.profilePromoInvalid);
      } else {
        setPromoError(t.profilePromoError);
      }
    } finally {
      setPromoSubmitting(false);
    }
  }

  async function onClearPromo() {
    setPromoSubmitting(true);
    setPromoNotice(null);
    setPromoError(null);
    try {
      const updated = await clearReferral();
      queryClient.setQueryData(["ai-credits"], updated);
      await refreshAll();
    } catch {
      setPromoError(t.profilePromoError);
    } finally {
      setPromoSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <div className="flex flex-col gap-2">
        <Link href="/" className="self-start text-sm text-muted hover:text-ink">
          {t.profileBack}
        </Link>
        <h1 className="font-display text-[36px] leading-[1.08] font-medium tracking-[-0.03em] md:text-[44px]">
          {t.profileTitle}
        </h1>
      </div>

      {profileQuery.isPending ? (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,360px)_1fr] md:items-start">
          <div className="flex flex-col gap-5">
            <div className="skeleton h-48 rounded-card" />
            <div className="skeleton h-44 rounded-card" />
          </div>
          <div className="skeleton h-64 rounded-card" />
        </div>
      ) : !data || !credits ? (
        <div className="rounded-card border border-line bg-raised p-5 text-sm text-muted">
          {t.loadFailed}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,360px)_1fr] md:items-start">
          <div className="flex flex-col gap-5">
            <section className="flex flex-col rounded-card border border-line border-t-2 border-t-rust bg-raised p-5 md:p-6">
              <div className="flex items-start justify-between gap-3 pb-4">
                <div className="flex flex-col gap-1">
                  <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted">
                    <SparkleIcon size={14} className="text-rust" />
                    <span>{t.profileBalance}</span>
                  </h2>
                  <span className="font-display text-[40px] leading-none font-medium tracking-[-0.02em] text-ink tabular-nums">
                    {credits.remaining}
                  </span>
                </div>
                {credits.user && (
                  <div className="flex flex-col items-end gap-1 text-right text-sm">
                    <span className="font-medium text-ink">{userLabel}</span>
                    {!inTelegram && (
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={onLogout}
                        className="text-sm text-rust hover:text-rust-hover disabled:opacity-50"
                      >
                        {t.tgLogout}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <dl className="divide-y divide-line border-t border-line text-sm">
                <div className="flex items-baseline justify-between gap-4 py-3">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-ink">{t.profileFreeWeekly}</dt>
                    <dd className="text-sm text-muted">
                      {t.aiCreditsResetLabel}: {formatResetDate(credits.resets_at)}
                    </dd>
                  </div>
                  <dd className="shrink-0 text-base font-medium text-ink tabular-nums">
                    {freeRemaining} / {credits.limit}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 pt-3">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-ink">{t.profilePaidBucket}</dt>
                    <dd className="text-sm text-muted">{t.profileNeverExpire}</dd>
                  </div>
                  <dd className="shrink-0 text-base font-medium text-ink tabular-nums">
                    {paidRemaining}
                  </dd>
                </div>
              </dl>

              {!credits.user && !inTelegram && botUsername && (
                <div className="mt-4 flex flex-col gap-2.5 border-t border-line pt-4">
                  <p className="text-sm leading-relaxed text-muted">{t.tgLoginHint}</p>
                  <TelegramLoginButton botUsername={botUsername} onLoggedIn={() => void refreshAll()} />
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-card border border-line bg-raised p-5 md:p-6">
              <h2 className="text-base font-medium text-ink">{t.profileRefillTitle}</h2>
              {!credits.user ? (
                <p className="text-sm leading-relaxed text-muted">{t.profileRefillNeedLogin}</p>
              ) : !data.stars_enabled ? (
                <p className="text-sm leading-relaxed text-muted">{t.profileStarsUnavailable}</p>
              ) : (
                <form onSubmit={onSubmitRefill} className="flex flex-col gap-3">
                  <div className="flex h-12 items-center overflow-hidden rounded-control border border-line-strong bg-paper focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rust">
                    <button
                      type="button"
                      aria-label={t.profileDecrease}
                      disabled={buying || amount <= minCredits}
                      onClick={stepDown}
                      className="flex h-full w-12 shrink-0 items-center justify-center border-r border-line text-lg font-medium text-ink hover:bg-raised disabled:opacity-40"
                    >
                      −
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={t.profileCreditsAmountLabel}
                      value={rawAmount}
                      disabled={buying}
                      onChange={(e) => onAmountChange(e.target.value)}
                      onBlur={commitAmount}
                      className="h-full min-w-0 flex-1 bg-transparent text-center text-lg font-medium text-ink tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      aria-label={t.profileIncrease}
                      disabled={buying || amount >= maxCredits}
                      onClick={stepUp}
                      className="flex h-full w-12 shrink-0 items-center justify-center border-l border-line text-lg font-medium text-ink hover:bg-raised disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>

                  <p className="text-sm text-muted tabular-nums">
                    {t.profileTotalPrice(totalStars)}
                  </p>

                  <button
                    type="submit"
                    disabled={buying}
                    className="flex h-11 w-full items-center justify-center rounded-control bg-rust px-4 text-sm font-medium text-on-rust hover:bg-rust-hover disabled:opacity-50"
                  >
                    {buying ? "…" : t.profileRefillCta(amount)}
                  </button>
                </form>
              )}
              {checkoutNotice && <p className="text-sm text-yes-fg">{checkoutNotice}</p>}
              {checkoutError && <p className="text-sm text-rust">{checkoutError}</p>}
            </section>

            <section className="flex flex-col gap-3 rounded-card border border-line bg-raised p-5 md:p-6">
              <h2 className="text-base font-medium text-ink">{t.profilePromoTitle}</h2>
              {!credits.user ? (
                <p className="text-sm leading-relaxed text-muted">{t.profilePromoNeedLogin}</p>
              ) : (
                <>
                  {data.active_referral && (
                    <div className="flex items-center justify-between gap-3 border-b border-line pb-3 text-sm">
                      <span className="truncate text-ink">
                        {t.profilePromoActive(data.active_referral)}
                      </span>
                      <button
                        type="button"
                        disabled={promoSubmitting}
                        onClick={onClearPromo}
                        className="shrink-0 font-medium text-rust hover:text-rust-hover disabled:opacity-50"
                      >
                        {t.profilePromoClear}
                      </button>
                    </div>
                  )}
                  <form onSubmit={onSubmitPromo} className="flex gap-2">
                    <input
                      type="text"
                      value={promoCode}
                      disabled={promoSubmitting}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder={t.profilePromoPlaceholder}
                      aria-label={t.profilePromoTitle}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-sm text-ink placeholder:text-muted focus:outline-2 focus:outline-offset-2 focus:outline-rust"
                    />
                    <button
                      type="submit"
                      disabled={promoSubmitting || !promoCode.trim()}
                      className="flex h-11 shrink-0 items-center justify-center rounded-control border border-line-strong bg-paper px-4 text-sm font-medium text-ink hover:bg-raised disabled:opacity-50"
                    >
                      {promoSubmitting ? "…" : t.profilePromoApply}
                    </button>
                  </form>
                  {promoNotice && <p className="text-sm text-yes-fg">{promoNotice}</p>}
                  {promoError && <p className="text-sm text-rust">{promoError}</p>}
                </>
              )}
            </section>
          </div>

          <section className="flex flex-col">
            <h2 className="mb-2 text-sm font-medium text-muted">{t.profileLogTitle}</h2>
            {data.events.length === 0 ? (
              <p className="border-t border-line py-4 text-sm text-muted">{t.profileLogEmpty}</p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {data.events.map((event) => {
                  const positive = event.delta > 0;
                  const deltaText = positive ? `+${event.delta}` : String(event.delta);
                  return (
                    <li
                      key={event.id}
                      className="flex items-center justify-between gap-4 py-3.5"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-base font-medium text-ink">
                          {describeEvent(event)}
                        </span>
                        <span className="text-sm text-muted">
                          {formatEventDate(event.created_at)} · {t.profileBucket[event.bucket]}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 text-base font-medium tabular-nums ${
                          positive ? "text-yes-fg" : "text-muted"
                        }`}
                      >
                        {deltaText}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
