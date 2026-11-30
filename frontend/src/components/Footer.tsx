"use client";

import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";

export function Footer() {
  if (useTelegram().inTelegram) return null;
  return (
    <footer className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-line pt-6 pb-8 text-sm leading-normal text-muted md:border-t">
      <span>
        {t.footerData} <span className="hidden md:inline">{t.footerScope}</span>
      </span>
      <span>
        {t.footerProject}{" "}
        <a href="https://essentis.xyz" className="text-rust hover:text-rust-hover">
          essentis
        </a>
      </span>
    </footer>
  );
}
