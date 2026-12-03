"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { checkWord, sendHit } from "@/lib/api";
import { hasHit, HIT_AFTER, reportHit } from "@/lib/hits";
import { DEFAULT_MODE, writeModeCookieClient } from "@/lib/mode";
import { normalize, safeDecode, wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { CheckResponse, Mode } from "@/lib/types";

import { HomeSections, type HomeData } from "./Home";
import { SlidersIcon } from "./icons";
import { OrthoToggle } from "./OrthoToggle";
import { Result } from "./Result";
import { SearchBox } from "./SearchBox";
import { Skeleton } from "./Skeleton";
import { OpenWord } from "./WordLink";

const SKELETON_AFTER = 150;

/** True once `active` has lasted for `ms`. */
function useDelayed(active: boolean, ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setElapsed(true), ms);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, ms]);
  return active && elapsed;
}

function wordFromPath(path: string): string {
  const match = /^\/w\/([^/]+)\/?$/.exec(path);
  return match ? match[1] : "";
}

export function Search({
  initialKey = "",
  initialMode = DEFAULT_MODE,
  initialOverrideMode = null,
  initialData,
  initialHome,
}: {
  initialKey?: string;
  initialMode?: Mode;
  initialOverrideMode?: Mode | null;
  initialData?: CheckResponse;
  /** The server-rendered home data, when the page opened on the home address. */
  initialHome?: HomeData;
}) {
  const [text, setText] = useState(initialKey);
  const [word, setWord] = useState(initialKey);
  const [savedMode, setSavedMode] = useState<Mode>(initialMode);
  const [overrideMode, setOverrideMode] = useState<Mode | null>(initialOverrideMode);
  const mode = overrideMode ?? savedMode;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const key = normalize(word);
  const pathname = safeDecode(usePathname());
  // The path this component last wrote, to tell it apart from back/forward and links.
  const written = useRef(initialKey ? `/w/${initialKey}` : "/");
  const { setShareWord } = useTelegram();
  // A word the visitor clearly chose (Enter, autocomplete click, link, page address) counts at once.
  const chosen = useRef<string | null>(initialKey || null);
  // A word opened from a link the site offered (home blocks): not counted.
  const uncounted = useRef<string | null>(null);

  const commit = useCallback(
    (value: string, history: "push" | "replace") => {
      setWord(value);
      setOverrideMode(null);
      const next = normalize(value);
      // Unfinished or invalid input keeps the previous address.
      if (!next && value.trim()) return;
      const path = next ? `/w/${next}` : "/";
      if (path === written.current) return;
      written.current = path;
      const url = next ? wordPath(next, savedMode) : "/";
      window.history[history === "push" ? "pushState" : "replaceState"](null, "", url);
    },
    [savedMode],
  );

  const handleModeChange = useCallback(
    (next: Mode) => {
      setSavedMode(next);
      setOverrideMode(null);
      writeModeCookieClient(next);
      if (key) {
        window.history.replaceState(null, "", wordPath(key, next));
      }
    },
    [key],
  );

  const previewMode = useCallback(
    (next: Mode) => {
      setOverrideMode(next);
      if (key) {
        window.history.replaceState(null, "", wordPath(key, next));
      }
    },
    [key],
  );

  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) setSeenPath(pathname);
  useEffect(() => {
    if (seenPath === written.current) return;
    written.current = seenPath;
    const next = wordFromPath(seenPath);
    chosen.current = normalize(next);
    setText(next);
    setWord(next);
  }, [seenPath]);

  const openWord = useCallback(
    (next: string, counted = true) => {
      chosen.current = counted ? normalize(next) : null;
      uncounted.current = counted ? null : normalize(next);
      setText(next);
      commit(next, "push");
      window.scrollTo({ top: 0 });
    },
    [commit],
  );

  const query = useQuery({
    queryKey: ["check", key, mode],
    queryFn: ({ signal }) => checkWord(key!, mode, { signal }),
    enabled: key !== null,
    initialData:
      key === initialKey && mode === (initialOverrideMode ?? initialMode) ? initialData : undefined,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const data = key ? query.data : undefined;
  const loading = key !== null && (query.isPending || query.isPlaceholderData);
  const slow = useDelayed(loading, SKELETON_AFTER);
  const failed = key !== null && query.isError;
  const skeleton = slow && data?.key !== key;
  const home = key === null;

  const shown = data && data.key === key && !query.isPlaceholderData ? data : undefined;
  useEffect(() => {
    if (!shown || !hasHit(shown)) return;
    if (shown.key === uncounted.current) return;
    uncounted.current = null;
    const timer = setTimeout(
      () => reportHit(shown.key, sendHit),
      chosen.current === shown.key ? 0 : HIT_AFTER,
    );
    return () => clearTimeout(timer);
  }, [shown]);

  useEffect(() => {
    setShareWord(key);
    return () => setShareWord(null);
  }, [key, setShareWord]);

  return (
    <OpenWord.Provider value={openWord}>
      <div className="flex flex-col gap-5 md:gap-6 md:pt-4">
        {home && (
          <div className="flex max-w-[640px] flex-col gap-3 pt-2 md:pt-4">
            <h1 className="font-display text-[38px] leading-[1.05] font-medium tracking-[-0.03em] md:text-[52px]">
              {t.heroTitle}
            </h1>
            <p className="text-base leading-[1.55] text-muted">{t.heroText}</p>
          </div>
        )}

        {/* Search bar + orthography settings toggle. */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchBox
                value={text}
                mode={mode}
                onChange={setText}
                onSelect={(selected) => {
                  chosen.current = normalize(selected);
                  uncounted.current = null;
                  setText(selected);
                  commit(selected, "push");
                }}
                onClear={() => {
                  chosen.current = null;
                  uncounted.current = null;
                  setText("");
                  commit("", "push");
                }}
                busy={loading}
              />
            </div>
            <button
              type="button"
              aria-expanded={settingsOpen}
              aria-label={`${t.settings} (${t.modes[savedMode]})`}
              title={`${t.settings}: ${t.modes[savedMode]}`}
              onClick={() => setSettingsOpen((prev) => !prev)}
              className={`relative flex size-14 shrink-0 items-center justify-center rounded-control border bg-raised transition-colors md:size-[60px] ${
                savedMode !== DEFAULT_MODE
                  ? "border-rust/60 text-rust hover:border-rust"
                  : settingsOpen
                    ? "border-line-strong bg-line/40 text-ink"
                    : "border-line-strong text-muted hover:text-ink"
              }`}
            >
              <SlidersIcon size={20} />
              {savedMode !== DEFAULT_MODE && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 size-2 rounded-full bg-rust"
                />
              )}
            </button>
          </div>
          <AnimatePresence initial={false}>
            {settingsOpen && (
              <motion.div
                key="search-settings"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control border border-line bg-raised p-3 text-sm">
                  <span className="text-xs text-muted">{t.orthography}:</span>
                  <OrthoToggle value={savedMode} onChange={handleModeChange} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {home && word.trim() !== "" && (
          <p role="status" className="text-sm text-muted">
            {t.invalidInput}
          </p>
        )}

        {home && (
          <div className="pt-2 md:pt-4">
            <HomeSections initial={initialHome} mode={mode} />
          </div>
        )}

        {failed && !loading && (
          <div role="alert" className="flex flex-col items-start gap-1">
            <p className="text-base">{t.loadFailed}</p>
            <button
              type="button"
              onClick={() => query.refetch()}
              className="h-11 text-base font-medium text-rust hover:text-rust-hover"
            >
              {t.retry}
            </button>
          </div>
        )}

        {!home && !failed && (
          <div aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {skeleton ? (
                <motion.div
                  key="skeleton"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                >
                  <Skeleton />
                </motion.div>
              ) : data ? (
                <motion.div key={data.key} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                  <Result data={data} mode={mode} onSwitchMode={previewMode} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        )}
      </div>
    </OpenWord.Provider>
  );
}
