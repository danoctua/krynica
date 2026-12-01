"use client";

import Link from "next/link";

import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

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
      <Link href="/pra-praekt" className="hover:text-ink">
        {t.about}
      </Link>
    </footer>
  );
}
