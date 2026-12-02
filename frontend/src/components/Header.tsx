"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

import { AiCreditsBadge } from "./AiCreditsBadge";
import { useCredits } from "./AiPanel";
import { Mark } from "./icons";

export function Header() {
  const { inTelegram } = useTelegram();
  const isAdmin = useCredits()?.is_admin === true;
  const pathname = usePathname();
  const onWords = pathname === "/" || pathname.startsWith("/w/");
  const onSkazy = pathname.startsWith("/skazy");

  // Telegram draws its own header; show a compact Sloвы / Skazy switcher (and Admin if allowed).
  if (inTelegram) {
    return (
      <div className="flex items-center justify-between gap-3 pt-3 pb-3 text-sm">
        <nav
          aria-label="Раздзелы"
          className="inline-flex rounded-control border border-line bg-raised p-0.5"
        >
          <Link
            href="/"
            className={`rounded-[4px] px-3 py-1 font-medium transition-colors ${
              onWords
                ? "border border-line/70 bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
          >
            {t.words}
          </Link>
          <Link
            href="/skazy"
            className={`rounded-[4px] px-3 py-1 font-medium transition-colors ${
              onSkazy
                ? "border border-line/70 bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
          >
            {t.sentences}
          </Link>
        </nav>
        <div className="flex items-center gap-3">
          {isAdmin && (
            <Link href="/admin" className="flex min-h-9 items-center text-rust hover:text-rust-hover">
              Admin
            </Link>
          )}
          <AiCreditsBadge />
        </div>
      </div>
    );
  }

  return (
    <header className="flex h-[76px] items-center justify-between gap-2 min-[440px]:gap-4">
      <Link
        href="/"
        aria-label={t.brand}
        className="flex min-h-11 shrink-0 items-center gap-2.5 md:gap-3"
      >
        <Mark />
        <span className="hidden translate-y-[3px] font-display text-xl leading-none font-medium tracking-[-0.01em] min-[440px]:inline md:text-2xl">
          {t.brand}
        </span>
      </Link>
      <nav className="flex items-center gap-3 text-sm min-[440px]:gap-5 md:gap-6">
        <Link
          href="/"
          className={`flex min-h-11 shrink-0 items-center font-medium ${
            onWords ? "text-ink underline decoration-rust decoration-2 underline-offset-8" : "text-muted hover:text-ink"
          }`}
        >
          {t.words}
        </Link>
        <Link
          href="/skazy"
          className={`flex min-h-11 shrink-0 items-center font-medium ${
            onSkazy ? "text-ink underline decoration-rust decoration-2 underline-offset-8" : "text-muted hover:text-ink"
          }`}
        >
          {t.sentences}
        </Link>
        {isAdmin && (
          <Link href="/admin" className="flex min-h-11 shrink-0 items-center text-rust hover:text-rust-hover">
            Admin
          </Link>
        )}
        {TELEGRAM_URL && (
          <a href={TELEGRAM_URL} className="flex min-h-11 shrink-0 items-center text-muted hover:text-ink">
            {t.telegram}
          </a>
        )}
        <AiCreditsBadge />
      </nav>
    </header>
  );
}
