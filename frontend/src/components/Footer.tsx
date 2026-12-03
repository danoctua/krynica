"use client";

import Link from "next/link";

import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

import { ThemeToggle } from "./ThemeToggle";

export function Footer() {
  if (useTelegram().inTelegram) {
    return (
      <div className="flex justify-center pt-6 pb-5 text-xs text-muted">
        <Link href="/pra-praekt" className="hover:text-ink">
          {t.about}
        </Link>
      </div>
    );
  }
  const year = new Date().getFullYear();
  return (
    <footer className="flex items-center justify-between gap-4 border-line pt-6 pb-8 text-sm leading-normal text-muted md:border-t">
      <span>
        <a href="https://essentis.xyz" className="text-rust hover:text-rust-hover">
          essentis
        </a>{" "}
        @ {year}
      </span>
      <div className="flex items-center gap-4">
        <ThemeToggle />
        <Link href="/pra-praekt" className="hover:text-ink">
          {t.about}
        </Link>
      </div>
    </footer>
  );
}
