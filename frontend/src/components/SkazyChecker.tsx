"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { aiCheckText, ApiError, scanText } from "@/lib/api";
import { writeModeCookieClient } from "@/lib/mode";
import { wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type {
  Credits,
  DiffSegment,
  EditCategory,
  Standard,
  TextAiResponse,
  TextScanResponse,
  TextStatus,
  TextToken,
} from "@/lib/types";

import { OutOfCreditsPopover } from "./AiCreditsBadge";
import { useCredits } from "./AiPanel";
import { SlidersIcon, SparkleIcon } from "./icons";

const MAX_CHARS = 1000;

const STATUS_LABEL: Record<Exclude<TextStatus, "ok">, string> = {
  russian: "Рускае слова",
  unknown: "Няма ў слоўніках",
  wrong_standard: "Іншы правапіс",
  nonstandard: "Ненарматыўна / да 2008",
};

const CATEGORY_LABEL: Record<EditCategory, string> = {
  russianism: "русізм",
  polonism: "паланізм",
  ukrainianism: "украінізм",
  orthography: "правапіс",
  grammar: "граматыка",
  punctuation: "пунктуацыя",
  typo: "памылка друку",
  other: "праўка",
};

function tokenClasses(status: TextStatus, selected: boolean): string {
  const ring = selected ? "ring-2 ring-rust" : "";
  if (status === "russian" || status === "unknown") {
    return `rounded-[3px] bg-no-bg px-1 text-no-fg underline decoration-no-border decoration-2 underline-offset-2 ${ring}`;
  }
  return `rounded-[3px] bg-ai-bg px-1 text-ai-fg underline decoration-ai-border decoration-2 underline-offset-2 ${ring}`;
}

function errorText(err: Error): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return t.aiUnavailable;
    if (err.status === 429 && err.detail === "no_credits") return t.aiNoCredits;
    if (err.status === 429) return t.aiBusyToday;
    if (err.status === 502) return t.aiFailed;
  }
  return t.loadFailed;
}

export function SkazyChecker({ initialStandard = "official" }: { initialStandard?: Standard }) {
  const queryClient = useQueryClient();
  const credits = useCredits();
  const [text, setText] = useState("");
  const [standard, setStandard] = useState<Standard>(initialStandard);
  const [scanResult, setScanResult] = useState<TextScanResponse | null>(null);
  const [selectedTokenIndex, setSelectedTokenIndex] = useState<number | null>(null);
  const [aiResult, setAiResult] = useState<TextAiResponse | null>(null);
  const [selectedSegIndex, setSelectedSegIndex] = useState<number | null>(null);
  const [diffView, setDiffView] = useState<"highlights" | "inline">("highlights");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const scanMut = useMutation({
    mutationFn: ({ input, std }: { input: string; std: Standard }) => scanText(input, std),
    onSuccess: (res) => {
      setScanResult(res);
      const firstFlagged = res.tokens.findIndex((tok) => tok.is_word && tok.status !== "ok");
      setSelectedTokenIndex(firstFlagged >= 0 ? firstFlagged : null);
    },
  });

  const aiMut = useMutation({
    mutationFn: ({ input, std }: { input: string; std: Standard }) => aiCheckText(input, std),
    onSuccess: (res) => {
      if (res.credits) queryClient.setQueryData(["ai-credits"], res.credits);
      setAiResult(res);
      const firstChange = res.segments.findIndex((seg) => seg.kind === "change");
      setSelectedSegIndex(firstChange >= 0 ? firstChange : null);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.body?.credits) {
        queryClient.setQueryData(["ai-credits"], err.body.credits as Credits);
      }
    },
  });

  const trimmed = text.trim();
  const aiCounted = credits?.enabled === true;
  const noCredits = aiCounted && credits.remaining === 0;
  const busy = scanMut.isPending || aiMut.isPending;

  function handleTextChange(next: string) {
    setText(next);
    setScanResult(null);
    setAiResult(null);
    setSelectedTokenIndex(null);
    setSelectedSegIndex(null);
  }

  function runScan() {
    if (!trimmed) return;
    setAiResult(null);
    scanMut.mutate({ input: text, std: standard });
  }

  function runAi() {
    if (!trimmed || noCredits) return;
    aiMut.mutate({ input: text, std: standard });
  }

  function copyCorrected() {
    if (!aiResult || typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(aiResult.corrected).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const selectedToken: TextToken | null =
    scanResult && selectedTokenIndex !== null ? (scanResult.tokens[selectedTokenIndex] ?? null) : null;
  const selectedSeg: DiffSegment | null =
    aiResult && selectedSegIndex !== null ? (aiResult.segments[selectedSegIndex] ?? null) : null;

  return (
    <div className="flex flex-col gap-6 pt-4 md:pt-6">
      <div className="flex max-w-[68ch] flex-col gap-2">
        <h1 className="font-display text-[36px] leading-[1.08] font-medium tracking-[-0.02em] md:text-[46px]">
          {t.skazyTitle}
        </h1>
        <p className="text-sm leading-[1.55] text-muted md:text-base">{t.skazyLead}</p>
      </div>

      <section className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4 md:p-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-control border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-line-strong"
          >
            <SlidersIcon size={14} />
            <span>{t.settings}</span>
            <span className="text-muted">· {t.modes[standard]}</span>
            <span className="text-muted" aria-hidden="true">
              {settingsOpen ? "▴" : "▾"}
            </span>
          </button>
          <span className="text-xs text-muted">
            {text.length} / {MAX_CHARS}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {settingsOpen && (
            <motion.div
              key="skazy-settings"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-control border border-line bg-paper p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">{t.orthography}:</span>
                  <div
                    role="radiogroup"
                    aria-label={t.orthography}
                    className="inline-flex rounded-control border border-line bg-raised p-0.5 text-xs"
                  >
                    {(["official", "classical"] as const).map((std) => {
                      const active = standard === std;
                      return (
                        <button
                          key={std}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setStandard(std);
                            writeModeCookieClient(std);
                            setScanResult(null);
                            setAiResult(null);
                          }}
                          className={`rounded-[4px] px-2.5 py-1 font-medium transition-colors ${
                            active
                              ? "border border-line/70 bg-paper text-ink shadow-xs"
                              : "text-muted hover:text-ink"
                          }`}
                        >
                          {t.modes[std]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">Паказ правак:</span>
                  <div
                    role="radiogroup"
                    aria-label="Паказ правак"
                    className="inline-flex rounded-control border border-line bg-raised p-0.5 text-xs"
                  >
                    {(
                      [
                        ["highlights", t.skazyCleanText],
                        ["inline", t.skazyInlineDiff],
                      ] as const
                    ).map(([modeKey, label]) => {
                      const active = diffView === modeKey;
                      return (
                        <button
                          key={modeKey}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setDiffView(modeKey)}
                          className={`rounded-[4px] px-2.5 py-1 font-medium transition-colors ${
                            active
                              ? "border border-line/70 bg-paper text-ink shadow-xs"
                              : "text-muted hover:text-ink"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <textarea
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          maxLength={MAX_CHARS}
          rows={5}
          placeholder={t.skazyPlaceholder}
          aria-label={t.skazyTitle}
          className="w-full resize-y rounded-control border border-line-strong bg-paper p-3.5 text-base leading-[1.6] text-ink outline-none placeholder:text-muted focus:border-rust"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!trimmed || busy}
              onClick={runScan}
              className="inline-flex h-11 items-center justify-center rounded-control border border-line-strong bg-paper px-4 text-sm font-medium text-ink hover:bg-line disabled:text-ink/70 disabled:opacity-60"
            >
              {scanMut.isPending ? t.skazyScanning : t.skazyScan}
            </button>
            <div className="relative inline-flex">
              <button
                type="button"
                data-credits-trigger={noCredits ? "true" : undefined}
                disabled={!trimmed || busy}
                aria-disabled={(trimmed && !busy && noCredits) || undefined}
                aria-expanded={noCredits ? limitOpen : undefined}
                title={noCredits ? t.aiNoCredits : undefined}
                onClick={() => {
                  if (noCredits) {
                    setLimitOpen((prev) => !prev);
                    return;
                  }
                  runAi();
                }}
                className={`inline-flex h-11 items-center justify-center gap-2 rounded-control border px-4 text-sm font-medium disabled:border-line-strong disabled:bg-paper disabled:text-ink/70 disabled:opacity-60 disabled:hover:brightness-100 ${
                  noCredits
                    ? "cursor-not-allowed border-line-strong bg-paper text-muted"
                    : "border-ai-border bg-ai-bg text-ai-fg hover:brightness-110"
                }`}
              >
                <SparkleIcon size={16} />
                {aiMut.isPending ? "…" : t.skazyAskAi}
              </button>
              {noCredits && credits && (
                <OutOfCreditsPopover
                  open={limitOpen}
                  onClose={() => setLimitOpen(false)}
                  credits={credits}
                  align="left"
                />
              )}
            </div>
            {text && (
              <button
                type="button"
                onClick={() => handleTextChange("")}
                className="px-2 text-sm text-muted hover:text-ink"
              >
                {t.clear}
              </button>
            )}
          </div>
        </div>
      </section>

      {scanMut.error && (
        <div role="alert" className="rounded-control border border-no-border bg-no-bg p-3 text-sm text-no-fg">
          {errorText(scanMut.error)}
        </div>
      )}

      {aiMut.error && (
        <div role="alert" className="rounded-control border border-no-border bg-no-bg p-3 text-sm text-no-fg">
          {errorText(aiMut.error)}
        </div>
      )}

      {scanResult && !aiResult && (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-raised p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-sm">
            <span className="font-medium text-ink">
              Слоўнікавая праверка ({t.modes[scanResult.standard].toLowerCase()})
            </span>
            <span className="text-muted">
              Слоў: <strong className="text-ink">{scanResult.summary.total_words}</strong> · З
              заўвагамі: <strong className="text-ink">{scanResult.summary.flagged}</strong>
            </span>
          </div>

          <p className="whitespace-pre-wrap text-base leading-[1.75] text-ink">
            {scanResult.tokens.map((tok, idx) =>
              tok.is_word && tok.status !== "ok" ? (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedTokenIndex(idx)}
                  onMouseEnter={() => setSelectedTokenIndex(idx)}
                  className={tokenClasses(tok.status, idx === selectedTokenIndex)}
                >
                  {tok.text}
                </button>
              ) : (
                <span key={idx}>{tok.text}</span>
              ),
            )}
          </p>

          {selectedToken && selectedToken.status !== "ok" && (
            <div className="flex flex-col gap-2 rounded-control border border-line bg-paper p-3.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="font-serif text-lg text-ink">{selectedToken.text}</strong>
                  <span className="rounded bg-raised px-2 py-0.5 text-xs text-muted">
                    {STATUS_LABEL[selectedToken.status]}
                  </span>
                </div>
                {selectedToken.key && (
                  <Link
                    href={wordPath(selectedToken.key)}
                    className="text-xs font-medium text-rust hover:text-rust-hover"
                  >
                    Адкрыць у слоўніку →
                  </Link>
                )}
              </div>
              {selectedToken.note && <p className="text-muted">{selectedToken.note}</p>}
              {selectedToken.suggestions.length > 0 && (
                <p className="text-ink">
                  Варыянты са слоўнікаў:{" "}
                  <span className="font-medium text-rust">
                    {selectedToken.suggestions.join(", ")}
                  </span>
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {aiResult && (
        <section className="flex flex-col gap-4 rounded-card border border-ai-border/60 bg-raised p-4 md:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <SparkleIcon size={16} className="text-rust" />
              <span className="text-sm font-medium text-ink">
                Выпраўлены тэкст ({aiResult.edits_count})
              </span>
            </div>
            <button
              type="button"
              onClick={copyCorrected}
              className="rounded-control border border-line-strong bg-paper px-3 py-1 text-xs font-medium text-ink hover:bg-line"
            >
              {copied ? t.skazyCopied : t.skazyCopy}
            </button>
          </div>

          {aiResult.edits_count === 0 ? (
            <p className="text-sm text-muted">{t.skazyNoEdits}</p>
          ) : (
            <p className="whitespace-pre-wrap text-base leading-[1.8] text-ink">
              {aiResult.segments.map((seg, idx) => {
                if (seg.kind === "equal") {
                  return <span key={idx}>{seg.replacement}</span>;
                }
                const selected = idx === selectedSegIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedSegIndex(idx)}
                    onMouseEnter={() => setSelectedSegIndex(idx)}
                    className={`inline rounded-[3px] px-1 text-left transition-colors ${
                      selected ? "ring-2 ring-rust" : ""
                    } bg-ai-bg text-ink underline decoration-ai-border decoration-2 underline-offset-2`}
                  >
                    {diffView === "inline" && seg.original && (
                      <del className="mr-1.5 text-no-fg decoration-no-fg/80">{seg.original}</del>
                    )}
                    <span className="font-medium text-ai-fg">
                      {seg.replacement || (diffView === "highlights" ? "∅" : "")}
                    </span>
                  </button>
                );
              })}
            </p>
          )}

          {selectedSeg && selectedSeg.kind === "change" && (
            <div className="flex flex-col gap-2 rounded-control border border-line bg-paper p-3.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedSeg.original && (
                    <span className="text-no-fg line-through">{selectedSeg.original}</span>
                  )}
                  <span className="text-muted">→</span>
                  <span className="font-medium text-ink">
                    {selectedSeg.replacement || "(выдалена)"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {selectedSeg.category && (
                    <span className="rounded bg-raised px-2 py-0.5 text-muted">
                      {CATEGORY_LABEL[selectedSeg.category]}
                    </span>
                  )}
                  {selectedSeg.verified !== null && (
                    <span
                      className={`rounded px-2 py-0.5 ${
                        selectedSeg.verified
                          ? "bg-yes-bg text-yes-fg"
                          : "bg-raised text-muted"
                      }`}
                    >
                      {selectedSeg.verified ? "ёсць у слоўніках" : t.aiUnverified}
                    </span>
                  )}
                </div>
              </div>
              {selectedSeg.reason && <p className="text-ink/90">{selectedSeg.reason}</p>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
