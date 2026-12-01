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
  return (
    <footer className="flex flex-wrap justify-between gap-x-4 gap-y-2 border-line pt-6 pb-8 text-sm leading-normal text-muted md:border-t">
      <span>
        {t.footerData} <span className="hidden md:inline">{t.footerScope}</span>
      </span>
      <span className="flex items-center gap-4">
        <Link href="/pra-praekt" className="hover:text-ink">
          {t.about}
        </Link>
        <span>
          {t.footerProject}{" "}
          <a href="https://essentis.xyz" className="text-rust hover:text-rust-hover">
            essentis
          </a>
        </span>
      </span>
    </footer>
  );
}
