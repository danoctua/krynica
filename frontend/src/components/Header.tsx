"use client";

import Link from "next/link";

import { TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

import { Mark } from "./icons";

export function Header() {
  // Telegram draws its own header.
  if (useTelegram().inTelegram) return <div className="h-3" />;
  return (
    <header className="flex h-[76px] items-center justify-between gap-4">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 md:gap-3">
        <Mark />
        <span className="text-lg font-medium tracking-[-0.01em] md:text-2xl">{t.brand}</span>
      </Link>
      <nav className="flex gap-6 text-sm">
        <Link href="/about" className="flex min-h-11 items-center text-muted hover:text-ink">
          {t.about}
        </Link>
        {TELEGRAM_URL && (
          <a href={TELEGRAM_URL} className="flex min-h-11 items-center text-muted hover:text-ink">
            {t.telegram}
          </a>
        )}
      </nav>
    </header>
  );
}
