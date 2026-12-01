"use client";

import Link from "next/link";

import { TELEGRAM_URL } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

import { useCredits } from "./AiPanel";
import { Mark } from "./icons";

export function Header() {
  const { inTelegram } = useTelegram();
  const isAdmin = useCredits()?.is_admin === true;

  // Telegram draws its own header; only show the Admin shortcut when the caller is an admin.
  if (inTelegram) {
    if (!isAdmin) return <div className="h-3" />;
    return (
      <div className="flex items-center justify-end pt-2 text-sm">
        <Link href="/admin" className="flex min-h-10 items-center text-rust hover:text-rust-hover">
          Admin
        </Link>
      </div>
    );
  }
  return (
    <header className="flex h-[76px] items-center justify-between gap-4">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 md:gap-3">
        <Mark />
        <span className="font-display text-xl font-medium tracking-[-0.01em] md:text-2xl">
          {t.brand}
        </span>
      </Link>
      <nav className="flex gap-6 text-sm">
        <Link href="/about" className="flex min-h-11 items-center text-muted hover:text-ink">
          {t.about}
        </Link>
        {isAdmin && (
          <Link href="/admin" className="flex min-h-11 items-center text-rust hover:text-rust-hover">
            Admin
          </Link>
        )}
        {TELEGRAM_URL && (
          <a href={TELEGRAM_URL} className="flex min-h-11 items-center text-muted hover:text-ink">
            {t.telegram}
          </a>
        )}
      </nav>
    </header>
  );
}
