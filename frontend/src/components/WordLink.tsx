"use client";

import { createContext, useContext, type ReactNode } from "react";

import { wordPath } from "@/lib/normalize";

/**
 * Opens a word inside the current search page; the href still works in a new tab.
 * `counted: false` keeps the visit out of popular searches (links the site itself offers).
 */
export const OpenWord = createContext<((key: string, counted?: boolean) => void) | null>(null);

export function WordLink({
  word,
  className,
  lang,
  counted = true,
  children,
}: {
  word: string;
  className?: string;
  lang?: string;
  counted?: boolean;
  children: ReactNode;
}) {
  const open = useContext(OpenWord);
  return (
    <a
      href={wordPath(word)}
      lang={lang}
      className={className}
      onClick={(event) => {
        const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
        if (!open || modified || event.button !== 0) return;
        event.preventDefault();
        open(word, counted);
      }}
    >
      {children}
    </a>
  );
}
