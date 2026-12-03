"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { logoutTelegram } from "@/lib/api";
import { formatResetDate } from "@/lib/dates";
import { botUsernameFromUrl, TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { Credits } from "@/lib/types";

import { useCreditsQuery } from "./AiPanel";
import { CloseIcon, SparkleIcon } from "./icons";
import { TelegramLoginButton } from "./TelegramLoginButton";

export function OutOfCreditsPopover({
  open,
  onClose,
  credits,
  requiredCredits,
  align = "right",
}: {
  open: boolean;
  onClose: () => void;
  credits: Credits;
  requiredCredits?: number;
  align?: "left" | "right";
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const { inTelegram } = useTelegram();
  const botUsername = credits.bot_username || botUsernameFromUrl(TELEGRAM_URL);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (popoverRef.current?.contains(target) || target?.closest("[data-credits-trigger]")) {
        return;
      }
      onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={popoverRef}
          role="dialog"
          aria-label={t.aiCreditsTitle}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className={`absolute top-full z-40 mt-2 w-72 rounded-card border border-line-strong bg-raised p-4 text-left shadow-lg ${
            align === "left" ? "left-0" : "right-0"
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <SparkleIcon size={15} className="text-rust" />
              <span>{t.aiCreditsTitle}</span>
            </div>
            <button
              type="button"
              aria-label={t.aiClose}
              onClick={onClose}
              className="-mr-1.5 flex size-7 items-center justify-center rounded text-muted hover:text-ink"
            >
              <CloseIcon size={14} />
            </button>
          </div>
          <p className="text-sm font-medium text-ink">
            {requiredCredits && credits.remaining > 0 && credits.remaining < requiredCredits
              ? t.aiCreditsNotEnough(requiredCredits, credits.remaining)
              : t.aiCreditsPopupExhausted(credits.limit)}
          </p>
          <p className="mt-2.5 border-t border-line pt-2 text-xs text-muted">
            {t.aiCreditsResetLabel}:{" "}
            <span className="text-ink">{formatResetDate(credits.resets_at)}</span>
          </p>
          <div className="mt-2.5 border-t border-line pt-2.5">
            <Link
              href="/profile"
              onClick={onClose}
              className="text-xs font-medium text-rust hover:text-rust-hover"
            >
              {t.profileLink} →
            </Link>
          </div>
          {!inTelegram && !credits.user && botUsername && (
            <div className="mt-2.5 flex flex-col gap-2 border-t border-line pt-2.5">
              <p className="text-xs leading-relaxed text-muted">{t.tgLoginHint}</p>
              <TelegramLoginButton botUsername={botUsername} onLoggedIn={onClose} />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AiCreditsBadge() {
  const { data: credits, isPending } = useCreditsQuery();
  const queryClient = useQueryClient();
  const { inTelegram } = useTelegram();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (isPending) {
    return (
      <span
        aria-hidden="true"
        className={`skeleton inline-block w-[62px] ${
          inTelegram ? "h-9 rounded-full" : "h-8 rounded-control"
        }`}
      />
    );
  }

  if (credits?.enabled !== true) return null;

  const exhausted = credits.remaining === 0;
  const botUsername = credits.bot_username || botUsernameFromUrl(TELEGRAM_URL);
  const userLabel = credits.user?.username
    ? `@${credits.user.username}`
    : credits.user?.first_name || (credits.user ? `#${credits.user.id}` : null);

  async function onLogout() {
    setLoggingOut(true);
    try {
      const updated = await logoutTelegram();
      queryClient.setQueryData(["ai-credits"], updated);
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        data-testid="ai-credits"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t.aiCreditsTitle}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex min-w-[52px] items-center justify-center gap-1.5 border text-xs font-medium tabular-nums transition-colors ${
          inTelegram ? "h-9 rounded-full px-3" : "h-8 rounded-control px-2.5"
        } ${
          exhausted
            ? "border-line bg-raised text-muted hover:border-line-strong hover:text-ink"
            : "border-ai-border/70 bg-ai-bg text-ai-fg hover:brightness-110"
        }`}
      >
        <SparkleIcon size={14} />
        <span>{credits.remaining}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={t.aiCreditsTitle}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-full right-0 z-40 mt-2 w-72 rounded-card border border-line-strong bg-raised p-4 text-left shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
                <SparkleIcon size={15} className="text-rust" />
                <span>{t.aiCreditsTitle}</span>
              </div>
              <button
                type="button"
                aria-label={t.aiClose}
                onClick={() => setOpen(false)}
                className="-mr-1.5 flex size-7 items-center justify-center rounded text-muted hover:text-ink"
              >
                <CloseIcon size={14} />
              </button>
            </div>
            <p className="text-sm font-medium text-ink">
              {exhausted
                ? t.aiCreditsPopupExhausted(credits.limit)
                : t.aiCreditsPopupSummary(credits.remaining, credits.limit)}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {t.aiCreditsPopupExplain}
            </p>
            <p className="mt-2.5 border-t border-line pt-2 text-xs text-muted">
              {t.aiCreditsResetLabel}:{" "}
              <span className="text-ink">{formatResetDate(credits.resets_at)}</span>
            </p>
            {(credits.paid_remaining ?? 0) > 0 && (
              <p className="mt-1 text-xs text-muted">
                {t.profilePaidSummary(credits.paid_remaining ?? 0)}
              </p>
            )}
            {credits.user ? (
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                <Link
                  href="/profile"
                  onClick={() => setOpen(false)}
                  className="truncate text-muted hover:text-ink"
                >
                  {t.profileShort}: <span className="font-medium text-ink">{userLabel}</span>{" "}
                  <span className="text-rust">→</span>
                </Link>
                {!inTelegram && (
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={onLogout}
                    className="shrink-0 font-medium text-rust hover:text-rust-hover disabled:opacity-50"
                  >
                    {t.tgLogout}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-2.5 border-t border-line pt-2.5">
                  <Link
                    href="/profile"
                    onClick={() => setOpen(false)}
                    className="text-xs font-medium text-rust hover:text-rust-hover"
                  >
                    {t.profileLink} →
                  </Link>
                </div>
                {!inTelegram && botUsername && (
                  <div className="mt-2.5 flex flex-col gap-2 border-t border-line pt-2.5">
                    <p className="text-xs leading-relaxed text-muted">{t.tgLoginHint}</p>
                    <TelegramLoginButton botUsername={botUsername} />
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
