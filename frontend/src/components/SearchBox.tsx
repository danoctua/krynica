"use client";

import { useEffect, useRef } from "react";

import { t } from "@/lib/strings";

import { CloseIcon, SearchIcon } from "./icons";

export function SearchBox({
  value,
  onChange,
  onSubmit,
  busy,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);

  // Focus the empty search on pointer devices; on touch it would open the keyboard.
  useEffect(() => {
    if (!input.current?.value && window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus();
    }
  }, []);

  return (
    <form
      role="search"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex h-14 min-w-0 items-center gap-2.5 rounded-control border border-line-strong bg-raised pr-1 pl-3.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-rust md:h-[60px] md:flex-[999_1_420px] md:gap-3 md:pl-[18px]"
    >
      <label htmlFor="q" className="sr-only">
        {t.word}
      </label>
      <SearchIcon className="shrink-0 text-muted" />
      <input
        ref={input}
        id="q"
        name="q"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t.placeholder}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={80}
        className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted"
      />
      {value && (
        <button
          type="button"
          aria-label={t.clear}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
          className="flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink"
        >
          <CloseIcon />
        </button>
      )}
    </form>
  );
}
