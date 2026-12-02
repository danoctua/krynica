"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { aiAnalyze, ApiError, getCredits } from "@/lib/api";
import { t } from "@/lib/strings";
import type { AiResponse, Alternative, Credits, Standard } from "@/lib/types";

import { OutOfCreditsPopover } from "./AiCreditsBadge";
import { CloseIcon, SparkleIcon } from "./icons";
import { card, EASE, item } from "./motion";
import { WordLink } from "./WordLink";

const CREDITS_KEY = ["ai-credits"];

/** Full React Query result for the visitor's AI credits. */
export function useCreditsQuery() {
  return useQuery({
    queryKey: CREDITS_KEY,
    queryFn: ({ signal }) => getCredits(signal),
    staleTime: 60_000,
    retry: false,
  });
}

/** This visitor's AI breakdowns left this week; null until known or when it cannot be fetched. */
export function useCredits(): Credits | null {
  return useCreditsQuery().data ?? null;
}

export function AiTrigger({
  onClick,
  cached,
  className,
}: {
  onClick: () => void;
  /** The word already has a stored answer, which costs no credit. */
  cached: boolean;
  className?: string;
}) {
  const credits = useCredits();
  const [limitOpen, setLimitOpen] = useState(false);
  const counted = credits?.enabled === true;
  const spent = counted && credits.remaining === 0 && !cached;
  return (
    <div className="relative inline-flex">
      <button
        type="button"
        data-credits-trigger={spent ? "true" : undefined}
        onClick={() => {
          if (spent) {
            setLimitOpen((prev) => !prev);
            return;
          }
          onClick();
        }}
        aria-disabled={spent || undefined}
        aria-expanded={spent ? limitOpen : undefined}
        title={spent ? t.aiNoCredits : undefined}
        data-testid="ai-trigger"
        className={`inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border px-3.5 text-sm font-medium sm:px-4 ${
          spent
            ? "cursor-not-allowed border-line bg-paper text-muted"
            : "border-ai-border bg-ai-bg text-ai-fg hover:brightness-110"
        } ${className ?? ""}`}
      >
        <SparkleIcon size={16} />
        {t.askAi}
      </button>
      {spent && credits && (
        <OutOfCreditsPopover
          open={limitOpen}
          onClose={() => setLimitOpen(false)}
          credits={credits}
          align="left"
        />
      )}
    </div>
  );
}

/** Milliseconds elapsed milestones while `active`: 0, then each passed threshold. */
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

const CACHED_GRACE = 400;
const STAGES = [CACHED_GRACE, 2000, 5000] as const;

function errorMessage(error: Error): string {
  if (error instanceof ApiError) {
    if (error.detail === "no_credits") return t.aiNoCredits;
    if (error.status === 429) return t.aiBusyToday;
    if (error.status === 503) return t.aiUnavailable;
  }
  return t.aiFailed;
}

export function AiPanel({
  word,
  expectCached,
  onClose,
}: {
  word: string;
  /** The check already reported a stored answer, so it should arrive without a loader. */
  expectCached: boolean;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["ai", word],
    queryFn: async ({ signal }) => {
      try {
        const answer = await aiAnalyze(word, signal);
        if (answer.credits) client.setQueryData(CREDITS_KEY, answer.credits);
        return answer;
      } catch (error) {
        const credits = error instanceof ApiError ? error.body?.credits : undefined;
        if (credits) client.setQueryData(CREDITS_KEY, credits as Credits);
        throw error;
      }
    },
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    refetchOnMount: false,
  });
  const pending = query.isFetching;
  const elapsed = useElapsed(pending, STAGES);
  const showLoader = pending && (!expectCached || elapsed >= CACHED_GRACE);
  const rateLimited = query.error instanceof ApiError && query.error.status === 429;

  return (
    <motion.section
      data-testid="ai-panel"
      aria-busy={pending}
      initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
      transition={{ duration: 0.24, ease: EASE }}
      className="overflow-hidden rounded-control border border-ai-border/60 bg-paper/60"
    >
      <div className="flex flex-col gap-3.5 p-4 md:p-5">
        <div className="-my-2.5 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-medium">
            <motion.span
              className="text-rust"
              animate={showLoader && !reduced ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
              transition={showLoader ? { duration: 1.4, repeat: Infinity } : { duration: 0.2 }}
            >
              <SparkleIcon />
            </motion.span>
            {t.aiTitle}
          </h2>
          <button
            type="button"
            aria-label={t.aiClose}
            onClick={onClose}
            className="-mr-3 flex size-11 items-center justify-center rounded-control text-muted hover:text-ink"
          >
            <CloseIcon />
          </button>
        </div>

        {showLoader && (
          <div data-testid="ai-loader" className="flex flex-col gap-3.5">
            <span className="skeleton h-3.5 w-3/5" />
            <span className="skeleton h-3.5" />
            <span className="skeleton h-3.5 w-4/5" />
            <p role="status" className="min-h-5 text-sm text-muted">
              {elapsed >= 5000 ? t.aiSlower : elapsed >= 2000 ? t.aiSlow : ""}
            </p>
          </div>
        )}

        {!pending && query.error && (
          <div role="alert" className="flex flex-col items-start gap-1">
            <p className="text-base">{errorMessage(query.error)}</p>
            {!rateLimited && (
              <button
                type="button"
                onClick={() => query.refetch()}
                className="h-11 text-base font-medium text-rust hover:text-rust-hover"
              >
                {t.retry}
              </button>
            )}
          </div>
        )}

        {!pending && query.data && <Answer answer={query.data} />}
      </div>
    </motion.section>
  );
}

function Answer({ answer }: { answer: AiResponse }) {
  const groups: [Standard, Alternative[]][] = [
    ["official", answer.alternatives_official],
    ["classical", answer.alternatives_classical],
  ];
  const hasAlternatives = groups.some(([, words]) => words.length > 0);
  return (
    <motion.div
      variants={card}
      initial="hidden"
      animate="shown"
      data-testid="ai-answer"
      data-cached={answer.cached}
      className="flex flex-col gap-3.5"
    >
      <motion.dl variants={item} className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted">{t.aiOrigin}</dt>
        <dd>{t.origin[answer.likely_origin]}</dd>
        <dt className="text-muted">{t.aiConfidence}</dt>
        <dd>{t.confidence[answer.confidence]}</dd>
      </motion.dl>
      <motion.p variants={item} className="text-base leading-[1.55]">
        {answer.summary}
      </motion.p>
      {hasAlternatives && (
        <motion.dl
          variants={item}
          className="grid grid-cols-[max-content_1fr] items-baseline gap-x-4 gap-y-1 border-t border-line pt-3"
        >
          {groups
            .filter(([, words]) => words.length > 0)
            .map(([standard, words]) => (
              <div key={standard} className="contents">
                <dt className="text-sm text-muted capitalize">{t.tag[standard]}</dt>
                <dd className="flex flex-wrap items-baseline gap-x-4">
                  {words.map((alternative) =>
                    alternative.verified && alternative.key ? (
                      <WordLink
                        key={alternative.word}
                        word={alternative.key}
                        className="flex min-h-11 items-center font-serif text-lg font-medium text-rust hover:text-rust-hover"
                      >
                        {alternative.word}
                      </WordLink>
                    ) : (
                      <span
                        key={alternative.word}
                        data-testid="unverified"
                        className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-muted"
                      >
                        <span className="font-serif text-lg">{alternative.word}</span>
                        <span className="text-sm whitespace-nowrap">({t.aiUnverified})</span>
                      </span>
                    ),
                  )}
                </dd>
              </div>
            ))}
        </motion.dl>
      )}
      <motion.p variants={item} className="text-sm leading-normal text-muted">
        {t.aiDisclaimer}
      </motion.p>
    </motion.div>
  );
}
