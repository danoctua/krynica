"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { openInvoice } from "@telegram-apps/sdk-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { formatResetDate } from "@/components/AiCreditsBadge";
import { TelegramLoginButton } from "@/components/TelegramLoginButton";
import { SparkleIcon } from "@/components/icons";
import { createStarsInvoice, getProfile, logoutTelegram } from "@/lib/api";
import { botUsernameFromUrl, TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { CreditEvent, StarPack } from "@/lib/types";

function formatEventDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("be-BY", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function describeEvent(event: CreditEvent): string {
  if (event.kind === "purchase") return t.profileAction.starsPurchase;
  if (event.kind === "stars_refund") return t.profileAction.starsRefund;
  if (event.kind === "refund") {
    if (event.action === "word_analyze") return t.profileAction.refundWord(event.ref);
    if (event.action === "text_check") return t.profileAction.refundText;
    return t.profileAction.refundGeneric;
  }
  if (event.action === "word_analyze") return t.profileAction.wordAnalyze(event.ref);
  if (event.action === "text_check") return t.profileAction.textCheck;
  return event.action || t.profileAction.wordAnalyze(event.ref);
}

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { inTelegram } = useTelegram();
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [awaitingWebPayment, setAwaitingWebPayment] = useState(false);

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

  async function onBuyPack(pack: StarPack) {
    setBuyingPackId(pack.id);
    setCheckoutNotice(null);
    setCheckoutError(null);
    try {
      const invoice = await createStarsInvoice(pack.id);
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
      setBuyingPackId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-6 pt-2 md:pt-6">
      <div className="flex flex-col gap-2">
        <Link href="/" className="self-start text-sm text-muted hover:text-ink">
          {t.profileBack}
        </Link>
        <h1 className="font-display text-[32px] leading-[1.1] font-medium tracking-[-0.02em] md:text-[38px]">
          {t.profileTitle}
        </h1>
      </div>

      {profileQuery.isPending ? (
        <div className="flex flex-col gap-4">
          <div className="skeleton h-40 rounded-card" />
          <div className="skeleton h-28 rounded-card" />
          <div className="skeleton h-48 rounded-card" />
        </div>
      ) : !data || !credits ? (
        <div className="rounded-card border border-line bg-raised p-5 text-sm text-muted">
          {t.loadFailed}
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-4 rounded-card border border-line border-t-2 border-t-rust bg-raised p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-muted">
                  <SparkleIcon size={15} className="text-rust" />
                  <span>{t.profileBalance}</span>
                </span>
                <span className="font-display text-3xl font-medium text-ink md:text-4xl">
                  {credits.remaining}
                </span>
              </div>
              {credits.user && (
                <div className="flex items-center gap-2.5 text-sm">
                  <span className="rounded-control border border-line bg-paper px-2.5 py-1 font-medium text-ink">
                    {userLabel}
                  </span>
                  {!inTelegram && (
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={onLogout}
                      className="text-xs font-medium text-rust hover:text-rust-hover disabled:opacity-50"
                    >
                      {t.tgLogout}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1 rounded-control border border-line bg-paper p-3.5">
                <span className="text-xs text-muted">{t.profileFreeWeekly}</span>
                <span className="text-lg font-medium text-ink">
                  {freeRemaining} / {credits.limit}
                </span>
                <span className="text-xs text-muted">
                  {t.aiCreditsResetLabel}: {formatResetDate(credits.resets_at)}
                </span>
              </div>
              <div className="flex flex-col gap-1 rounded-control border border-line bg-paper p-3.5">
                <span className="text-xs text-muted">{t.profilePaidBucket}</span>
                <span className="text-lg font-medium text-ink">{paidRemaining}</span>
                <span className="text-xs text-muted">{t.profileNeverExpire}</span>
              </div>
            </div>

            {!credits.user && !inTelegram && botUsername && (
              <div className="flex flex-col gap-2 border-t border-line pt-4">
                <p className="text-xs leading-relaxed text-muted">{t.tgLoginHint}</p>
                <TelegramLoginButton botUsername={botUsername} onLoggedIn={() => void refreshAll()} />
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-card border border-line bg-raised p-5 md:p-6">
            <h2 className="text-base font-medium text-ink">{t.profileRefillTitle}</h2>
            {!credits.user ? (
              <p className="text-sm text-muted">{t.profileRefillNeedLogin}</p>
            ) : !data.stars_enabled ? (
              <p className="text-sm text-muted">{t.profileStarsUnavailable}</p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {data.packs.map((pack) => {
                  const busy = buyingPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={buyingPackId !== null}
                      onClick={() => onBuyPack(pack)}
                      className="flex items-center justify-between gap-2 rounded-control border border-line-strong bg-paper px-4 py-3 text-left transition-colors hover:border-rust disabled:opacity-50 sm:flex-col sm:items-start"
                    >
                      <span className="text-base font-medium text-ink">+{pack.credits}</span>
                      <span className="text-sm font-medium text-rust">
                        {busy ? "…" : `${pack.stars} ⭐`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {checkoutNotice && <p className="text-xs text-yes-fg">{checkoutNotice}</p>}
            {checkoutError && <p className="text-xs text-rust">{checkoutError}</p>}
          </section>

          <section className="flex flex-col gap-3 rounded-card border border-line bg-raised p-5 md:p-6">
            <h2 className="text-base font-medium text-ink">{t.profileLogTitle}</h2>
            {data.events.length === 0 ? (
              <p className="text-sm text-muted">{t.profileLogEmpty}</p>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {data.events.map((event) => {
                  const positive = event.delta > 0;
                  const deltaText = positive ? `+${event.delta}` : String(event.delta);
                  return (
                    <li
                      key={event.id}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-medium text-ink">
                          {describeEvent(event)}
                        </span>
                        <span className="text-xs text-muted">
                          {formatEventDate(event.created_at)} · {t.profileBucket[event.bucket]}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                          positive
                            ? "bg-yes-bg text-yes-fg"
                            : "border border-line bg-paper text-muted"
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
        </>
      )}
    </div>
  );
}
