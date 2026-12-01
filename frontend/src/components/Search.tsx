"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { checkWord, sendHit } from "@/lib/api";
import { hasHit, HIT_AFTER, reportHit } from "@/lib/hits";
import { normalize, safeDecode, wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import type { CheckResponse, Mode } from "@/lib/types";

import { HomeSections } from "./Home";
import { OrthoToggle } from "./OrthoToggle";
import { Result } from "./Result";
import { SearchBox } from "./SearchBox";
import { Skeleton } from "./Skeleton";
import { OpenWord } from "./WordLink";

const DEBOUNCE = 250;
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
  initialData,
  home: homeSections,
}: {
  initialKey?: string;
  initialData?: CheckResponse;
  /** The server-rendered home blocks, when the page opened on the home address. */
  home?: ReactNode;
}) {
  const [text, setText] = useState(initialKey);
  const [word, setWord] = useState(initialKey);
  const [mode, setMode] = useState<Mode>("all");
  const key = normalize(word);
  const pathname = safeDecode(usePathname());
  // The path this component last wrote, to tell it apart from back/forward and links.
  const written = useRef(initialKey ? `/w/${initialKey}` : "/");
  const { setShareWord } = useTelegram();
  // A word the visitor clearly chose (Enter, a link, the page address) counts as looked at at once.
  const chosen = useRef<string | null>(initialKey || null);
  // A word opened from a link the site offered (home blocks): not counted.
  const uncounted = useRef<string | null>(null);

  const commit = useCallback((value: string, history: "push" | "replace") => {
    setWord(value);
    const next = normalize(value);
    // Unfinished or invalid input keeps the previous address.
    if (!next && value.trim()) return;
    const path = next ? `/w/${next}` : "/";
    if (path === written.current) return;
    written.current = path;
    const url = next ? wordPath(next) : "/";
    window.history[history === "push" ? "pushState" : "replaceState"](null, "", url);
  }, []);

  useEffect(() => {
    if (text === word) return;
    const timer = setTimeout(() => commit(text, "replace"), DEBOUNCE);
    return () => clearTimeout(timer);
  }, [text, word, commit]);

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
    initialData: key === initialKey && mode === "all" ? initialData : undefined,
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
      <div
        className={
          home
            ? "flex w-full max-w-[640px] flex-col gap-8 pt-10 md:mx-auto md:pt-[72px]"
            : "flex flex-col gap-5 md:gap-6 md:pt-4"
        }
      >
        {home && (
          <div className="flex flex-col gap-3">
            <h1 className="text-[40px] leading-[1.05] font-medium tracking-[-0.03em] md:text-[56px]">
              {t.heroTitle}
            </h1>
            <p className="text-base leading-[1.55] text-muted">{t.heroText}</p>
          </div>
        )}

        {/* Side by side on wide result pages; the flex sizes would become heights in a column. */}
        <div
          className={`flex flex-col gap-2.5 ${
            home
              ? ""
              : "md:flex-row md:flex-wrap md:items-center md:gap-3 md:[&>:first-child]:flex-[999_1_420px] md:[&>:last-child]:flex-[1_1_320px]"
          }`}
        >
          <SearchBox
            value={text}
            onChange={setText}
            onSubmit={() => {
              chosen.current = normalize(text);
              uncounted.current = null;
              commit(text, "replace");
            }}
            busy={loading}
          />
          <OrthoToggle value={mode} onChange={setMode} />
        </div>

        {home && word.trim() !== "" && (
          <p role="status" className="text-sm text-muted">
            {t.invalidInput}
          </p>
        )}

        {home && (homeSections ?? <HomeSections />)}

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
                  <Result data={data} mode={mode} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        )}
      </div>
    </OpenWord.Provider>
  );
}
