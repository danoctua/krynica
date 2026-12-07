"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { getCorpusExamples } from "@/lib/api";
import { t } from "@/lib/strings";
import type { CorpusExample } from "@/lib/types";

import { EASE } from "./motion";

function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

function formatMeta(example: CorpusExample): string {
  const parts: string[] = [];
  if (example.author) parts.push(example.author);
  if (example.title) parts.push(`«${example.title}»`);
  const head = parts.join(" · ");
  return example.year ? (head ? `${head} (${example.year})` : example.year) : head;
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

export function CorpusExamples({
  query,
  hasLocalExamples = false,
}: {
  query: string;
  hasLocalExamples?: boolean;
}) {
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

  return (
    <div data-testid="corpus-examples" className="flex flex-col gap-2">
      {!open && (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className="w-fit py-0.5 text-sm font-medium text-rust hover:text-rust-hover"
        >
          {hasLocalExamples ? t.corpusMoreTrigger : t.corpusTitle}
        </button>
      )}

      {open && (
        <motion.div
          aria-busy={pending}
          initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
          transition={{ duration: 0.22, ease: EASE }}
          className="flex flex-col gap-2.5 overflow-hidden pt-1 text-base"
        >
          {pending && (
            <div data-testid="corpus-loader" className="flex flex-col gap-2.5 border-l border-line pl-3">
              <div className="flex items-center justify-between gap-3">
                <p role="status" className="text-sm text-muted">
                  {loadingStageText(elapsed)}
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="shrink-0 text-sm font-medium text-rust hover:text-rust-hover"
                >
                  {t.corpusCollapse}
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="skeleton h-3.5 w-11/12" />
                <span className="skeleton h-3.5 w-3/4" />
                <span className="skeleton h-3 w-2/5" />
              </div>
            </div>
          )}

          {!pending && corpusQuery.isError && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-l border-line pl-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-muted">{t.corpusUnavailable}</span>
                <button
                  type="button"
                  onClick={() => corpusQuery.refetch()}
                  className="font-medium text-rust hover:text-rust-hover"
                >
                  {t.retry}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="font-medium text-rust hover:text-rust-hover"
              >
                {t.corpusCollapse}
              </button>
            </div>
          )}

          {!pending && data && data.total_count === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-l border-line pl-3 text-sm">
              <span className="text-muted">{t.corpusEmpty}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="font-medium text-rust hover:text-rust-hover"
              >
                {t.corpusCollapse}
              </button>
            </div>
          )}

          {!pending && data && data.total_count > 0 && (
            <div className="flex flex-col gap-2.5 border-l border-line pl-3">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted tabular-nums">
                  БНК · {formatCount(data.total_count)}
                  {data.subcorpuses.length > 0 &&
                    ` · ${data.subcorpuses.map((sc) => sc.label).join(", ")}`}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="shrink-0 font-medium text-rust hover:text-rust-hover"
                >
                  {t.corpusCollapse}
                </button>
              </div>

              {data.examples.length > 0 && (
                <ul className="flex flex-col gap-2.5">
                  {data.examples.map((ex, idx) => {
                    const meta = formatMeta(ex);
                    return (
                      <li
                        key={`${ex.subcorpus}-${idx}-${ex.text.slice(0, 24)}`}
                        className="flex flex-col gap-0.5"
                      >
                        <p className="leading-relaxed text-ink/90">
                          {ex.tokens.map((tok, tIdx) =>
                            tok.matched ? (
                              <mark
                                key={tIdx}
                                className="rounded-[3px] bg-ai-bg px-0.5 font-medium text-ai-fg"
                              >
                                {tok.text}
                              </mark>
                            ) : (
                              <span key={tIdx}>{tok.text}</span>
                            ),
                          )}
                        </p>
                        {(meta || ex.subcorpus_label) && (
                          <div className="text-sm text-muted">
                            {ex.source_link ? (
                              <a
                                href={ex.source_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-rust"
                              >
                                {meta || ex.subcorpus_label} ↗
                              </a>
                            ) : (
                              <span>{meta || ex.subcorpus_label}</span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <a
                href={data.deep_link}
                target="_blank"
                rel="noopener noreferrer"
                className="w-fit py-0.5 text-sm font-medium text-rust hover:text-rust-hover"
              >
                {t.corpusMore}
              </a>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
