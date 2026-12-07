"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { getCorpusExamples } from "@/lib/api";
import { t } from "@/lib/strings";
import type { CorpusExample } from "@/lib/types";

import { BookIcon, CloseIcon } from "./icons";
import { EASE } from "./motion";

function buildFallbackBnkUrl(word: string): string {
  const params = {
    textStandard: { subcorpuses: ["teksty", "pieraklady", "sajty", "hukavy"] },
    lang: "bel",
    chains: [
      {
        words: [
          {
            mode: "EXACT",
            variants: false,
            word,
            regexp: false,
            grammar: null,
          },
        ],
        seps: ["", ""],
      },
    ],
  };
  return `https://bnkorpus.info/korpus.html#search:${encodeURIComponent(JSON.stringify(params))}`;
}

function formatMeta(example: CorpusExample): string {
  const parts: string[] = [];
  if (example.author) parts.push(example.author);
  if (example.title) parts.push(`«${example.title}»`);
  const head = parts.join(" · ");
  const withYear = example.year ? (head ? `${head} (${example.year})` : example.year) : head;
  if (withYear && example.subcorpus_label) {
    return `${withYear} · ${example.subcorpus_label}`;
  }
  return withYear || example.subcorpus_label;
}

const CORPUS_STAGES = [700, 2200, 4500] as const;

function useElapsed(active: boolean, thresholds: readonly number[]): number {
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timers = thresholds.map((ms) => setTimeout(() => setPassed(ms), ms));
    return () => {
      timers.forEach(clearTimeout);
      setPassed(0);
    };
  }, [active, thresholds]);
  return active ? passed : 0;
}

function loadingStageText(elapsed: number): string {
  if (elapsed >= 4500) return t.corpusStageSlow;
  if (elapsed >= 2200) return t.corpusStageParsing;
  if (elapsed >= 700) return t.corpusStageSearching;
  return t.corpusStagePreparing;
}

export function CorpusExamples({ query }: { query: string }) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();

  const corpusQuery = useQuery({
    queryKey: ["corpus", query],
    queryFn: ({ signal }) => getCorpusExamples(query, signal),
    enabled: open && query.trim().length > 0,
    retry: false,
    staleTime: 1000 * 60 * 30,
  });

  const pending = corpusQuery.isFetching;
  const elapsed = useElapsed(open && pending, CORPUS_STAGES);
  const data = corpusQuery.data;
  const fallbackUrl = buildFallbackBnkUrl(query);
  const deepLink = data?.deep_link ?? fallbackUrl;

  return (
    <div data-testid="corpus-examples" className="flex flex-col gap-3">
      {!open && (
        <div className="flex flex-wrap items-center">
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setOpen(true)}
            className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-line-strong bg-paper px-3.5 text-sm font-medium text-ink transition-colors hover:bg-line sm:px-4"
          >
            <BookIcon size={16} className="text-rust" />
            <span>{t.corpusTitle}</span>
          </button>
        </div>
      )}

      {open && (
        <motion.section
          aria-busy={pending}
          initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
          transition={{ duration: 0.24, ease: EASE }}
          className="overflow-hidden rounded-control border border-line bg-paper/60"
        >
          <div className="flex flex-col gap-3.5 p-4 md:p-5 text-sm">
            <div className="-my-2.5 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-medium">
                <motion.span
                  className="text-rust"
                  animate={pending && !reduced ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
                  transition={pending ? { duration: 1.4, repeat: Infinity } : { duration: 0.2 }}
                >
                  <BookIcon size={17} />
                </motion.span>
                <span>{t.corpusTitle}</span>
              </h2>
              <button
                type="button"
                aria-label={t.corpusClose}
                onClick={() => setOpen(false)}
                className="-mr-2 flex size-11 items-center justify-center rounded-control text-muted hover:text-ink"
              >
                <CloseIcon />
              </button>
            </div>

            {pending && (
              <div data-testid="corpus-loader" className="flex flex-col gap-3">
                <span className="skeleton h-3.5 w-2/5" />
                <div className="flex flex-col gap-2 border-l-2 border-line pl-3">
                  <span className="skeleton h-3.5" />
                  <span className="skeleton h-3.5 w-4/5" />
                  <span className="skeleton h-3 w-1/2" />
                </div>
                <div className="flex flex-col gap-2 border-l-2 border-line pl-3">
                  <span className="skeleton h-3.5 w-11/12" />
                  <span className="skeleton h-3 w-2/5" />
                </div>
                <p role="status" className="min-h-5 text-xs text-muted">
                  {loadingStageText(elapsed)}
                </p>
              </div>
            )}

            {!pending && corpusQuery.isError && (
              <div className="flex flex-col gap-2.5">
                <p className="text-muted">{t.corpusUnavailable}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => corpusQuery.refetch()}
                    className="font-medium text-rust hover:text-rust-hover"
                  >
                    {t.retry}
                  </button>
                  <a
                    href={fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-rust hover:text-rust-hover"
                  >
                    {t.corpusSearchDirect}
                  </a>
                </div>
              </div>
            )}

            {!pending && data && data.total_count === 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-muted">{t.corpusEmpty}</p>
                <a
                  href={deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit text-xs font-medium text-rust hover:text-rust-hover"
                >
                  {t.corpusMore}
                </a>
              </div>
            )}

            {!pending && data && data.total_count > 0 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                  <span className="font-medium text-ink">
                    {t.corpusHitsLabel(data.total_count)}
                  </span>
                  {data.subcorpuses.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.subcorpuses.map((sc) => (
                        <span
                          key={sc.id}
                          className="rounded border border-line bg-raised px-2 py-0.5 text-xs text-muted"
                        >
                          {sc.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {data.examples.length > 0 && (
                  <ul className="flex flex-col gap-3">
                    {data.examples.map((ex, idx) => {
                      const meta = formatMeta(ex);
                      return (
                        <li
                          key={`${ex.subcorpus}-${idx}-${ex.text.slice(0, 24)}`}
                          className="flex flex-col gap-1 border-l-2 border-line-strong pl-3"
                        >
                          <p className="leading-[1.6] text-ink/95">
                            {ex.tokens.map((tok, tIdx) =>
                              tok.matched ? (
                                <mark
                                  key={tIdx}
                                  className="rounded-[3px] bg-ai-bg px-1 font-medium text-ai-fg"
                                >
                                  {tok.text}
                                </mark>
                              ) : (
                                <span key={tIdx}>{tok.text}</span>
                              ),
                            )}
                          </p>
                          {meta && (
                            <div className="text-xs text-muted">
                              {ex.source_link ? (
                                <a
                                  href={ex.source_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:text-rust"
                                >
                                  {meta} ↗
                                </a>
                              ) : (
                                <span>{meta}</span>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                  <span className="text-muted">{t.corpusAttribution}</span>
                  <a
                    href={deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-rust hover:text-rust-hover"
                  >
                    {t.corpusMore}
                  </a>
                </div>
              </>
            )}
          </div>
        </motion.section>
      )}
    </div>
  );
}
