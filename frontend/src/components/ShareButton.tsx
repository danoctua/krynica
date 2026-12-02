"use client";

import { useEffect, useState } from "react";

import { wordPath } from "@/lib/normalize";
import { shareUrl } from "@/lib/site";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { Mode } from "@/lib/types";

import { ShareIcon } from "./icons";

export function ShareButton({ word, mode = "all" }: { word: string; mode?: Mode }) {
  const [copied, setCopied] = useState(false);
  const { inTelegram } = useTelegram();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  // Inside Telegram the native MainButton shares.
  if (inTelegram) return null;

  async function share() {
    const url = shareUrl(wordPath(word, mode));
    // The system share sheet on touch devices, the clipboard elsewhere.
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: word, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt(t.share, url);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-transparent px-3 text-sm font-medium text-muted hover:text-ink sm:px-4"
    >
      <ShareIcon size={16} />
      <span aria-live="polite">{copied ? t.shared : t.share}</span>
    </button>
  );
}
