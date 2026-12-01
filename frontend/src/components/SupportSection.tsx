"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

import { useTelegram } from "@/lib/telegram";

const KOFI_ID = "M0K2253574";
const DEFAULT_ACCENT = "#e08a5c";
const KOFI_LABEL = "Support me on Ko-fi";
const TON_ADDRESS = "UQBL-TK18c15IE1ogY99esufbdcEBZjxLdDQHPR5177oM0rL";

declare global {
  interface Window {
    kofiwidget2?: {
      init: (label: string, color: string, id: string) => void;
      getHTML: () => string;
    };
  }
}

function pageAccent(): string {
  if (typeof window === "undefined") return DEFAULT_ACCENT;
  return (
    getComputedStyle(document.documentElement).getPropertyValue("--rust").trim() || DEFAULT_ACCENT
  );
}

export function SupportSection() {
  const { inTelegram } = useTelegram();
  const kofiRef = useRef<HTMLDivElement>(null);
  const [widgetLoaded, setWidgetLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  const renderKofi = useCallback(() => {
    const widget = window.kofiwidget2;
    const container = kofiRef.current;
    if (!widget || !container) return;
    widget.init(KOFI_LABEL, pageAccent(), KOFI_ID);
    container.innerHTML = widget.getHTML();
    setWidgetLoaded(true);
  }, []);

  useEffect(() => {
    if (window.kofiwidget2) renderKofi();
  }, [renderKofi, inTelegram]);

  function copyAddress() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(TON_ADDRESS).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-raised p-5">
      <h2 className="font-display text-lg font-medium">Падтрымаць праект</h2>

      <div className="flex flex-wrap items-center gap-3">
        <Script
          src="https://storage.ko-fi.com/cdn/widget/Widget_2.js"
          strategy="afterInteractive"
          onLoad={renderKofi}
        />
        <div ref={kofiRef} className={widgetLoaded ? "" : "hidden"} />
        {!widgetLoaded && (
          <a
            href={`https://ko-fi.com/${KOFI_ID}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center rounded-control bg-rust px-4 text-sm font-medium text-on-rust hover:bg-rust-hover"
          >
            {KOFI_LABEL}
          </a>
        )}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-line pt-3">
        <span className="text-sm text-muted">USDT / TON</span>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-paper px-3 py-2">
          <code className="font-mono text-xs break-all text-ink md:text-sm">{TON_ADDRESS}</code>
          <button
            type="button"
            onClick={copyAddress}
            className="shrink-0 rounded-control border border-line-strong px-3 py-1 text-xs font-medium text-ink hover:bg-line"
          >
            {copied ? "Скапіявана" : "Скапіяваць"}
          </button>
        </div>
      </div>
    </section>
  );
}
