"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { suggestWords } from "@/lib/api";
import { t } from "@/lib/strings";
import type { AutocompleteItem, Mode } from "@/lib/types";

import { CloseIcon, SearchIcon } from "./icons";

const SUGGEST_DEBOUNCE = 120;

interface Option {
  value: string;
  label: string;
  isTyped: boolean;
  tags: string[];
}

export function SearchBox({
  value,
  mode,
  onChange,
  onSelect,
  onClear,
  busy,
}: {
  value: string;
  mode: Mode;
  onChange: (value: string) => void;
  onSelect: (value: string) => void;
  onClear: () => void;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [suggestions, setSuggestions] = useState<{ query: string; items: AutocompleteItem[] }>({
    query: "",
    items: [],
  });

  // Focus the empty search on pointer devices; on touch it would open the keyboard.
  useEffect(() => {
    if (!input.current?.value && window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus();
    }
  }, []);

  const trimmed = value.trim();

  useEffect(() => {
    if (!focused || trimmed.length === 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggestWords(trimmed, mode, controller.signal)
        .then((res) => setSuggestions({ query: trimmed, items: res.items }))
        .catch(() => {});
    }, SUGGEST_DEBOUNCE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [focused, trimmed, mode]);

  const options: Option[] = useMemo(() => {
    if (!trimmed) return [];
    const list: Option[] = [{ value: trimmed, label: trimmed, isTyped: true, tags: [] }];
    const typedLower = trimmed.toLowerCase();
    const activeItems = suggestions.query === trimmed ? suggestions.items : [];
    for (const item of activeItems) {
      if (item.key.toLowerCase() === typedLower || item.lemma.toLowerCase() === typedLower) {
        continue;
      }
      const tags: string[] = [];
      if (item.lang === "ru") {
        tags.push(t.inRussianShort);
      } else {
        if (item.official) tags.push(t.tag.official);
        if (item.classical) tags.push(t.tag.classical);
      }
      list.push({ value: item.key, label: item.lemma, isTyped: false, tags });
    }
    return list;
  }, [trimmed, suggestions]);

  const open = focused && !dismissed && options.length > 0;
  const safeActive = Math.min(active, Math.max(0, options.length - 1));

  function choose(selected: string) {
    setDismissed(true);
    setActive(0);
    onSelect(selected);
  }

  return (
    <div className="relative min-w-0">
      <form
        role="search"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          const chosen = options[safeActive]?.value ?? trimmed;
          if (chosen) choose(chosen);
        }}
        className="flex h-14 min-w-0 items-center gap-2.5 rounded-control border border-line-strong bg-raised pr-1 pl-3.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-rust md:h-[60px] md:gap-3 md:pl-[18px]"
      >
        <label htmlFor="q" className="sr-only">
          {t.word}
        </label>
        <SearchIcon className="shrink-0 text-muted" />
        <input
          ref={input}
          id="q"
          name="q"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-autocomplete="list"
          value={value}
          onFocus={() => {
            setFocused(true);
            setDismissed(false);
          }}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            setDismissed(false);
            setActive(0);
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (!options.length) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setDismissed(false);
              setActive((i) => (i + 1) % options.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setDismissed(false);
              setActive((i) => (i - 1 + options.length) % options.length);
            } else if (event.key === "Escape") {
              setDismissed(true);
            }
          }}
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
              setDismissed(true);
              setActive(0);
              onClear();
              input.current?.focus();
            }}
            className="flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink"
          >
            <CloseIcon />
          </button>
        )}
      </form>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          data-testid="search-suggestions"
          className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-control border border-line-strong bg-raised shadow-lg"
        >
          {options.map((opt, index) => {
            const selected = index === safeActive;
            return (
              <li key={`${opt.isTyped ? "typed" : "db"}-${opt.value}-${index}`} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(opt.value)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-base ${
                    selected ? "bg-paper text-ink" : "text-ink hover:bg-paper/60"
                  }`}
                >
                  <span className={opt.isTyped ? "font-medium" : ""}>{opt.label}</span>
                  {opt.tags.length > 0 && (
                    <span className="shrink-0 text-xs text-muted">{opt.tags.join(" · ")}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
