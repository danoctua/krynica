"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { aiCheckText, ApiError, scanText } from "@/lib/api";
import { writeModeCookieClient } from "@/lib/mode";
import { wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type {
  Credits,
  DiffSegment,
  EditCategory,
  Standard,
  TextAiMode,
  TextAiResponse,
  TextScanResponse,
  TextStatus,
  TextToken,
} from "@/lib/types";

import { OutOfCreditsPopover } from "./AiCreditsBadge";
import { useCredits } from "./AiPanel";
import { ChevronIcon, CloseIcon, SparkleIcon } from "./icons";

const MAX_CHARS = 4096;
const CHARS_PER_CREDIT = 200;
const POPUP_WIDTH = 340;
const AI_STAGES = [900, 2800, 6000] as const;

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

function aiStageText(mode: TextAiMode, elapsed: number): string {
  const stages = mode === "deep" ? t.skazyAiStagesDeep : t.skazyAiStagesSimple;
  if (elapsed >= 6000) return stages[3];
  if (elapsed >= 2800) return stages[2];
  if (elapsed >= 900) return stages[1];
  return stages[0];
}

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
  usage: "ужыванне",
  collocation: "спалучальнасць",
  other: "праўка",
};

function isUsageCategory(cat: EditCategory | null | undefined): boolean {
  return cat === "usage" || cat === "collocation";
}

function scanTokenClasses(status: TextStatus, selected: boolean): string {
  const ring = selected ? "ring-2 ring-rust" : "";
  if (status === "russian" || status === "unknown") {
    return `inline break-words [overflow-wrap:anywhere] rounded-[3px] bg-no-bg px-1 text-left text-no-fg underline decoration-no-border decoration-2 underline-offset-4 hover:brightness-110 ${ring}`;
  }
  return `inline break-words [overflow-wrap:anywhere] rounded-[3px] bg-ai-bg px-1 text-left text-ai-fg underline decoration-ai-border decoration-2 underline-offset-4 hover:brightness-110 ${ring}`;
}

function errorText(err: Error): string {
  if (err instanceof ApiError) {
    if (err.status === 503 && err.detail === "corpus_unavailable") return t.skazyCorpusUnavailable;
    if (err.status === 503) return t.aiUnavailable;
    if (err.status === 429 && err.detail === "no_credits") return t.aiNoCredits;
    if (err.status === 429) return t.aiBusyToday;
    if (err.status === 502) return t.aiFailed;
  }
  return t.loadFailed;
}

function assembleAiText(segments: DiffSegment[], rolledBack: Record<number, boolean>): string {
  return segments
    .map((seg, idx) => (seg.kind === "equal" ? seg.replacement : rolledBack[idx] ? seg.original : seg.replacement))
    .join("");
}

function assembleScanText(tokens: TextToken[], appliedFixes: Record<number, string>): string {
  return tokens.map((tok, idx) => appliedFixes[idx] ?? tok.text).join("");
}

type AnchorPos = { left: number; top: number; placement: "below" | "above" };

export function SkazyChecker({ initialStandard = "official" }: { initialStandard?: Standard }) {
  const queryClient = useQueryClient();
  const credits = useCredits();
  const reduced = useReducedMotion();

  const [text, setText] = useState("");
  const [standard, setStandard] = useState<Standard>(initialStandard);
  const [aiMode, setAiMode] = useState<TextAiMode>("simple");
  const [scanResult, setScanResult] = useState<TextScanResponse | null>(null);
  const [selectedTokenIndex, setSelectedTokenIndex] = useState<number | null>(null);
  const [appliedScanFixes, setAppliedScanFixes] = useState<Record<number, string>>({});

  const [aiResult, setAiResult] = useState<TextAiResponse | null>(null);
  const [selectedSegIndex, setSelectedSegIndex] = useState<number | null>(null);
  const [rolledBack, setRolledBack] = useState<Record<number, boolean>>({});

  const [anchorPos, setAnchorPos] = useState<AnchorPos | null>(null);
  const [limitOpen, setLimitOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const desktopPopupRef = useRef<HTMLDivElement>(null);
  const mobilePopupRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);

  const inReview = scanResult !== null || aiResult !== null;
  const popupOpen = selectedTokenIndex !== null || selectedSegIndex !== null;

  const closePopup = useCallback(() => {
    setSelectedTokenIndex(null);
    setSelectedSegIndex(null);
    setAnchorPos(null);
  }, []);

  const positionPopoverFor = useCallback((el: HTMLElement) => {
    const container = surfaceRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const tRect = el.getBoundingClientRect();
    const rawLeft = tRect.left - cRect.left;
    const clampedLeft = Math.max(12, Math.min(rawLeft, cRect.width - POPUP_WIDTH - 12));
    const spaceBelow = window.innerHeight - tRect.bottom;
    const placement: "below" | "above" = spaceBelow >= 220 ? "below" : "above";
    const top = placement === "below" ? tRect.bottom - cRect.top + 8 : tRect.top - cRect.top - 8;
    setAnchorPos({ left: clampedLeft, top, placement });
  }, []);

  useEffect(() => {
    if (!popupOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopup();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (desktopPopupRef.current?.contains(target) || mobilePopupRef.current?.contains(target)) {
        return;
      }
      const element = target instanceof Element ? target : target.parentElement;
      if (element?.closest("[data-skazy-token='true']")) {
        return;
      }
      closePopup();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [popupOpen, closePopup]);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModeMenuOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && modeMenuRef.current?.contains(target)) return;
      setModeMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [modeMenuOpen]);

  const currentText = useMemo(() => {
    if (aiResult) return assembleAiText(aiResult.segments, rolledBack);
    if (scanResult) return assembleScanText(scanResult.tokens, appliedScanFixes);
    return text;
  }, [aiResult, rolledBack, scanResult, appliedScanFixes, text]);

  const activeAiEditsCount = useMemo(() => {
    if (!aiResult) return 0;
    return aiResult.segments.reduce(
      (acc, seg, idx) => acc + (seg.kind === "change" && !rolledBack[idx] ? 1 : 0),
      0,
    );
  }, [aiResult, rolledBack]);

  const scanMut = useMutation({
    mutationFn: ({ input, std }: { input: string; std: Standard }) => scanText(input, std),
    onSuccess: (res) => {
      setAiResult(null);
      setRolledBack({});
      setSelectedSegIndex(null);
      setScanResult(res);
      setAppliedScanFixes({});
      setSelectedTokenIndex(null);
      setAnchorPos(null);
    },
  });

  const aiMut = useMutation({
    mutationFn: ({ input, std, mode }: { input: string; std: Standard; mode: TextAiMode }) =>
      aiCheckText(input, std, mode),
    onSuccess: (res) => {
      if (res.credits) queryClient.setQueryData(["ai-credits"], res.credits);
      setScanResult(null);
      setAppliedScanFixes({});
      setSelectedTokenIndex(null);
      setAiResult(res);
      setRolledBack({});
      setSelectedSegIndex(null);
      setAnchorPos(null);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.body?.credits) {
        queryClient.setQueryData(["ai-credits"], err.body.credits as Credits);
      }
    },
  });

  const trimmed = currentText.trim();
  const baseAiCost = trimmed ? Math.max(1, Math.ceil(trimmed.length / CHARS_PER_CREDIT)) : 1;
  const deepAiCost = Math.ceil(baseAiCost * 1.5);
  const aiCost = aiMode === "deep" ? deepAiCost : baseAiCost;
  const aiCounted = credits?.enabled === true;
  const noCredits = aiCounted && credits.remaining < aiCost;
  const busy = scanMut.isPending || aiMut.isPending;
  const pendingAiMode = aiMut.variables?.mode ?? aiMode;
  const aiElapsed = useElapsed(aiMut.isPending, AI_STAGES);

  function returnToEdit() {
    setText(currentText);
    setScanResult(null);
    setAiResult(null);
    setRolledBack({});
    setAppliedScanFixes({});
    closePopup();
  }

  function runScan() {
    if (!trimmed || busy) return;
    scanMut.mutate({ input: currentText, std: standard });
  }

  function runAi(overrideMode?: TextAiMode) {
    const mode = overrideMode ?? aiMode;
    const needed = mode === "deep" ? deepAiCost : baseAiCost;
    if (!trimmed || (aiCounted && credits.remaining < needed) || busy) return;
    aiMut.mutate({ input: currentText, std: standard, mode });
  }

  function copyCurrent() {
    if (!currentText || typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(currentText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const selectedToken: TextToken | null =
    scanResult && selectedTokenIndex !== null ? (scanResult.tokens[selectedTokenIndex] ?? null) : null;
  const selectedSeg: DiffSegment | null =
    aiResult && selectedSegIndex !== null ? (aiResult.segments[selectedSegIndex] ?? null) : null;

  const popupBody = selectedSeg && selectedSegIndex !== null ? (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 break-words [overflow-wrap:anywhere]">
          {selectedSeg.original && (
            <span className="font-medium text-no-fg line-through">{selectedSeg.original}</span>
          )}
          <span className="text-muted">→</span>
          <span className="font-semibold text-ink">
            {selectedSeg.replacement || "(выдалена)"}
          </span>
        </div>
        <button
          type="button"
          onClick={closePopup}
          aria-label="Закрыць"
          className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink"
        >
          <CloseIcon size={15} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        {selectedSeg.category && (
          <span
            className={`rounded px-2 py-0.5 ${
              isUsageCategory(selectedSeg.category)
                ? "border border-usage-border bg-usage-bg text-usage-fg"
                : "bg-raised text-muted"
            }`}
          >
            {CATEGORY_LABEL[selectedSeg.category]}
          </span>
        )}
        {selectedSeg.verified !== null && (
          <span
            className={`rounded px-2 py-0.5 ${
              selectedSeg.verified_by === "corpus"
                ? "border border-usage-border bg-usage-bg text-usage-fg"
                : selectedSeg.verified
                  ? "border border-yes-border bg-yes-bg text-yes-fg"
                  : "bg-raised text-muted"
            }`}
          >
            {selectedSeg.verified_by === "corpus"
              ? t.skazyVerifiedCorpus
              : selectedSeg.verified
                ? "ёсць у слоўніках"
                : t.aiUnverified}
          </span>
        )}
        {rolledBack[selectedSegIndex] && (
          <span className="rounded bg-line/60 px-2 py-0.5 text-muted">адменена</span>
        )}
      </div>

      {selectedSeg.reason && <p className="leading-relaxed text-ink/90">{selectedSeg.reason}</p>}

      {selectedSeg.evidence && (
        <div className="flex flex-col gap-1.5 rounded-control border border-line bg-raised/70 p-2.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">
              БНК: <strong className="font-medium text-ink">{selectedSeg.evidence.query}</strong> (
              {selectedSeg.evidence.total_count})
            </span>
            <a
              href={selectedSeg.evidence.deep_link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-rust hover:underline"
            >
              {t.skazyCorpusLink}
            </a>
          </div>
          {selectedSeg.evidence.example && (
            <p className="font-serif leading-snug text-ink/90">«{selectedSeg.evidence.example}»</p>
          )}
        </div>
      )}

      <div className="flex items-center justify-end border-t border-line pt-2.5">
        {rolledBack[selectedSegIndex] ? (
          <button
            type="button"
            onClick={() => {
              setRolledBack((prev) => ({ ...prev, [selectedSegIndex]: false }));
              closePopup();
            }}
            className={`inline-flex min-h-9 items-center rounded-control border px-3.5 text-sm font-medium hover:brightness-110 ${
              isUsageCategory(selectedSeg.category)
                ? "border-usage-border bg-usage-bg text-usage-fg"
                : "border-ai-border bg-ai-bg text-ai-fg"
            }`}
          >
            {t.skazyReapply}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setRolledBack((prev) => ({ ...prev, [selectedSegIndex]: true }));
              closePopup();
            }}
            className="inline-flex min-h-9 items-center rounded-control border border-line-strong bg-raised px-3.5 text-sm font-medium text-ink hover:bg-line"
          >
            {t.skazyRollback}
          </button>
        )}
      </div>
    </div>
  ) : selectedToken && selectedTokenIndex !== null && selectedToken.status !== "ok" ? (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <strong className="break-words [overflow-wrap:anywhere] font-serif text-lg text-ink">
            {selectedToken.text}
          </strong>
          <span className="rounded bg-raised px-2 py-0.5 text-sm text-muted">
            {STATUS_LABEL[selectedToken.status]}
          </span>
        </div>
        <button
          type="button"
          onClick={closePopup}
          aria-label="Закрыць"
          className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink"
        >
          <CloseIcon size={15} />
        </button>
      </div>

      {selectedToken.note && <p className="leading-relaxed text-muted">{selectedToken.note}</p>}

      {appliedScanFixes[selectedTokenIndex] ? (
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
          <span className="text-sm text-yes-fg">
            Заменена на «{appliedScanFixes[selectedTokenIndex]}»
          </span>
          <button
            type="button"
            onClick={() => {
              setAppliedScanFixes((prev) => {
                const next = { ...prev };
                delete next[selectedTokenIndex];
                return next;
              });
              closePopup();
            }}
            className="inline-flex min-h-9 items-center rounded-control border border-line-strong bg-raised px-3 text-sm font-medium text-ink hover:bg-line"
          >
            {t.skazyRevertFix}
          </button>
        </div>
      ) : (
        selectedToken.suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-line pt-2.5">
            <span className="text-sm text-muted">Варыянты са слоўнікаў:</span>
            <div className="flex flex-wrap gap-1.5">
              {selectedToken.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setAppliedScanFixes((prev) => ({ ...prev, [selectedTokenIndex]: suggestion }));
                    closePopup();
                  }}
                  className="inline-flex min-h-9 items-center rounded-control border border-rust/40 bg-ai-bg/60 px-2.5 text-sm font-medium text-rust hover:border-rust"
                >
                  → {suggestion}
                </button>
              ))}
            </div>
          </div>
        )
      )}

      {selectedToken.key && (
        <div className="border-t border-line pt-2">
          <Link
            href={wordPath(selectedToken.key)}
            className="text-sm font-medium text-rust hover:text-rust-hover"
          >
            Адкрыць у слоўніку →
          </Link>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-5 pt-2 md:gap-6 md:pt-8">
      <div className="flex max-w-[640px] flex-col gap-3">
        <h1 className="font-display text-[38px] leading-[1.05] font-medium tracking-[-0.03em] md:text-[52px]">
          {t.skazyTitle}
        </h1>
        <p className="text-base leading-[1.55] text-muted">{t.skazyLead}</p>
      </div>

      {/* Single unified writing & interactive pop-up review surface */}
      <section
        ref={surfaceRef}
        className="relative flex min-w-0 flex-col rounded-card border border-line bg-raised"
      >
        {/* Top bar */}
        <div
          className={`flex items-center justify-between gap-2 border-b border-line px-4 py-3 md:px-6 ${
            inReview ? "flex-nowrap" : "flex-wrap"
          }`}
        >
          {!inReview ? (
            <div
              role="radiogroup"
              aria-label={t.orthography}
              className="inline-flex rounded-control border border-line bg-paper p-0.5 text-sm"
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
                    }}
                    className={`min-h-8 rounded-[4px] px-3 py-1 font-medium transition-colors ${
                      active
                        ? "border border-line-strong bg-raised text-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {t.modes[std]}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={returnToEdit}
                className="inline-flex min-h-9 shrink-0 items-center rounded-control border border-line-strong bg-paper px-3 text-sm font-medium text-ink hover:bg-line"
              >
                {t.skazyEditText}
              </button>
              <span className="hidden text-sm text-muted sm:inline">
                {aiResult
                  ? `${t.modes[aiResult.standard]} · правак: ${activeAiEditsCount} з ${aiResult.edits_count}`
                  : scanResult
                    ? `${t.modes[scanResult.standard]} · заўваг: ${scanResult.summary.flagged}`
                    : null}
              </span>
            </div>
          )}

          <div className="flex items-center gap-3">
            {!inReview && !text && (
              <button
                type="button"
                onClick={() => setText(t.skazyExampleText)}
                className="min-h-9 text-sm font-medium text-rust hover:text-rust-hover"
              >
                {t.skazyExamplePrompt}
              </button>
            )}
            {!inReview && text && (
              <button
                type="button"
                onClick={() => setText("")}
                className="min-h-9 text-sm text-muted hover:text-ink"
              >
                {t.clear}
              </button>
            )}
            {!inReview ? (
              <span className="text-sm text-muted">
                {text.length} / {MAX_CHARS}
              </span>
            ) : (
              <button
                type="button"
                onClick={copyCurrent}
                className="inline-flex min-h-9 items-center rounded-control border border-line-strong bg-paper px-3 text-sm font-medium text-ink hover:bg-line"
              >
                {copied ? t.skazyCopied : t.skazyCopy}
              </button>
            )}
          </div>
        </div>

        {/* Body: textarea in edit mode, skeleton while AI works, clickable tokens in review mode */}
        <div aria-busy={aiMut.isPending} className="min-w-0 px-4 py-4 md:px-6 md:py-5">
          {aiMut.isPending && (
            <div
              data-testid="skazy-ai-loader"
              className="flex min-h-[180px] flex-col justify-between gap-5 md:min-h-[220px]"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2 text-base font-medium text-ink">
                  <motion.span
                    className="text-rust"
                    animate={reduced ? { opacity: 1 } : { opacity: [1, 0.35, 1] }}
                    transition={reduced ? { duration: 0.2 } : { duration: 1.4, repeat: Infinity }}
                  >
                    <SparkleIcon size={18} />
                  </motion.span>
                  <p role="status">{aiStageText(pendingAiMode, aiElapsed)}</p>
                </div>
                <div className="flex flex-col gap-2.5">
                  <span className="skeleton h-4 w-11/12" />
                  <span className="skeleton h-4 w-full" />
                  <span className="skeleton h-4 w-4/5" />
                  <span className="skeleton h-4 w-5/6" />
                  <span className="skeleton h-4 w-2/3" />
                </div>
              </div>
            </div>
          )}

          {!inReview && !aiMut.isPending && (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_CHARS}
              rows={6}
              placeholder={t.skazyPlaceholder}
              aria-label={t.skazyTitle}
              className="min-h-[180px] w-full resize-y bg-transparent text-base leading-[1.7] text-ink outline-none placeholder:text-muted break-words [overflow-wrap:anywhere] md:min-h-[220px] md:text-lg"
            />
          )}

          {aiResult && !aiMut.isPending && (
            <div className="flex min-w-0 flex-col gap-3">
              {aiResult.edits_count === 0 ? (
                <p className="text-sm text-yes-fg">{t.skazyNoEdits}</p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                  <p>Націсніце на выдзеленую праўку, каб праглядзець або адмяніць яе.</p>
                  {aiResult.segments.some(
                    (s) => s.kind === "change" && isUsageCategory(s.category),
                  ) && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block size-2.5 rounded-full border border-ai-border bg-ai-bg"
                        />
                        {t.skazyLegendBasic}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block size-2.5 rounded-full border border-usage-border bg-usage-bg"
                        />
                        {aiResult.mode === "deep" ? t.skazyLegendUsage : t.skazyLegendUsageSimple}
                      </span>
                    </div>
                  )}
                </div>
              )}
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-base leading-[1.85] text-ink md:text-lg">
                {aiResult.segments.map((seg, idx) => {
                  if (seg.kind === "equal") {
                    return <span key={idx}>{seg.replacement}</span>;
                  }
                  const isRolledBack = Boolean(rolledBack[idx]);
                  const selected = idx === selectedSegIndex;
                  const usageEdit = isUsageCategory(seg.category);
                  const shownText = isRolledBack
                    ? seg.original || "∅"
                    : seg.replacement || "∅";
                  return (
                    <button
                      key={idx}
                      type="button"
                      data-skazy-token="true"
                      onClick={(e) => {
                        setSelectedTokenIndex(null);
                        setSelectedSegIndex(idx);
                        positionPopoverFor(e.currentTarget);
                      }}
                      className={`inline break-words [overflow-wrap:anywhere] text-left transition-colors ${
                        selected ? (usageEdit ? "ring-2 ring-usage-fg/70" : "ring-2 ring-rust") : ""
                      } ${
                        isRolledBack
                          ? "rounded-[3px] bg-line/45 px-1 text-ink underline decoration-muted/85 decoration-dashed decoration-2 underline-offset-4 hover:bg-line/70"
                          : usageEdit
                            ? "rounded-[4px] border border-usage-border bg-usage-bg px-1.5 font-medium text-usage-fg hover:brightness-110"
                            : "rounded-[3px] bg-ai-bg px-1 font-medium text-ai-fg underline decoration-ai-border decoration-2 underline-offset-4 hover:brightness-110"
                      }`}
                    >
                      {shownText}
                    </button>
                  );
                })}
              </p>
              {aiResult.corpus_queries && aiResult.corpus_queries.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3 text-sm">
                  <span className="text-muted">{t.skazyCorpusChecked}</span>
                  {aiResult.corpus_queries.map((q) => (
                    <a
                      key={q.word}
                      href={q.deep_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-line bg-paper/70 px-2 py-0.5 text-ink hover:border-rust hover:text-rust"
                    >
                      <span>{q.word}</span>
                      <span className="text-muted">({q.total_count})</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {scanResult && !aiResult && !aiMut.isPending && (
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-sm text-muted">
                {scanResult.summary.flagged > 0
                  ? "Націсніце на выдзеленае слова, каб убачыць тлумачэнне і варыянты."
                  : "Словы правераны — заўваг няма."}
              </p>
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-base leading-[1.85] text-ink md:text-lg">
                {scanResult.tokens.map((tok, idx) => {
                  const applied = appliedScanFixes[idx];
                  if (applied) {
                    const selected = idx === selectedTokenIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        data-skazy-token="true"
                        onClick={(e) => {
                          setSelectedSegIndex(null);
                          setSelectedTokenIndex(idx);
                          positionPopoverFor(e.currentTarget);
                        }}
                        className={`inline break-words [overflow-wrap:anywhere] rounded-[3px] border border-yes-border/60 bg-yes-bg px-1 text-left font-medium text-yes-fg underline decoration-yes-border decoration-2 underline-offset-4 ${
                          selected ? "ring-2 ring-rust" : ""
                        }`}
                      >
                        {applied}
                      </button>
                    );
                  }
                  if (tok.is_word && tok.status !== "ok") {
                    const selected = idx === selectedTokenIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        data-skazy-token="true"
                        onClick={(e) => {
                          setSelectedSegIndex(null);
                          setSelectedTokenIndex(idx);
                          positionPopoverFor(e.currentTarget);
                        }}
                        className={scanTokenClasses(tok.status, selected)}
                      >
                        {tok.text}
                      </button>
                    );
                  }
                  return <span key={idx}>{tok.text}</span>;
                })}
              </p>
            </div>
          )}
        </div>

        {/* Bottom action bar */}
        {!aiResult && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 md:px-6">
            <span className="hidden text-sm text-muted sm:inline">
              Слоўнікавая праверка працуе без ліміту ШІ
            </span>
            <div className="flex w-full flex-wrap items-center justify-end gap-2.5 sm:w-auto sm:flex-nowrap">
              <button
                type="button"
                disabled={!trimmed || busy}
                onClick={runScan}
                className="inline-flex h-11 min-w-[140px] flex-1 items-center justify-center rounded-control border border-line-strong bg-paper px-4 text-sm font-medium text-ink hover:bg-line disabled:text-ink/70 disabled:opacity-60 sm:min-w-0 sm:flex-initial"
              >
                {scanMut.isPending ? t.skazyScanning : t.skazyScan}
              </button>
              <div
                ref={modeMenuRef}
                className="relative inline-flex min-w-[220px] flex-1 sm:min-w-0 sm:flex-initial"
              >
                <div
                  className={`inline-flex h-11 w-full overflow-hidden rounded-control border sm:w-auto ${
                    !trimmed || busy
                      ? "border-line-strong bg-paper text-ink/70 opacity-60"
                      : noCredits
                        ? "border-line-strong bg-paper text-muted"
                        : "border-ai-border bg-ai-bg text-ai-fg"
                  }`}
                >
                  <button
                    type="button"
                    data-credits-trigger={noCredits ? "true" : undefined}
                    disabled={!trimmed || busy}
                    aria-disabled={(trimmed && !busy && noCredits) || undefined}
                    aria-expanded={noCredits ? limitOpen : undefined}
                    title={noCredits ? t.aiNoCredits : undefined}
                    onClick={() => {
                      setModeMenuOpen(false);
                      if (noCredits) {
                        setLimitOpen((prev) => !prev);
                        return;
                      }
                      runAi();
                    }}
                    className={`inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-medium transition-colors ${
                      !trimmed || busy
                        ? ""
                        : noCredits
                          ? "cursor-not-allowed"
                          : "hover:brightness-110"
                    }`}
                  >
                    <motion.span
                      className="inline-flex"
                      animate={
                        aiMut.isPending && !reduced ? { opacity: [1, 0.35, 1] } : { opacity: 1 }
                      }
                      transition={
                        aiMut.isPending && !reduced
                          ? { duration: 1.4, repeat: Infinity }
                          : { duration: 0.2 }
                      }
                    >
                      <SparkleIcon size={16} />
                    </motion.span>
                    <span>
                      {aiMut.isPending
                        ? t.skazyAiLoading
                        : trimmed
                          ? `${t.skazyAskAi} · ${aiCost}${aiMode === "deep" ? "★" : ""}`
                          : aiMode === "deep"
                            ? `${t.skazyAskAi} ★`
                            : t.skazyAskAi}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={modeMenuOpen}
                    aria-label={t.skazyModeMenuLabel}
                    disabled={busy}
                    onClick={() => {
                      setLimitOpen(false);
                      setModeMenuOpen((prev) => !prev);
                    }}
                    className={`inline-flex w-10 shrink-0 items-center justify-center border-l transition-colors ${
                      !trimmed || busy
                        ? "border-line-strong"
                        : noCredits
                          ? "border-line-strong hover:bg-raised"
                          : "border-ai-border hover:brightness-110"
                    }`}
                  >
                    <ChevronIcon
                      size={15}
                      className={`transition-transform ${modeMenuOpen ? "-rotate-90" : "rotate-90"}`}
                    />
                  </button>
                </div>

                {modeMenuOpen && (
                  <div
                    role="menu"
                    aria-label={t.skazyModeMenuLabel}
                    className="absolute right-0 bottom-full z-40 mb-2 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-card border border-line-strong bg-paper p-1.5 shadow-xl"
                  >
                    {(
                      [
                        {
                          id: "simple" as const,
                          title: t.skazyModeSimple,
                          cost: String(baseAiCost),
                          hint: t.skazySimpleHint,
                        },
                        {
                          id: "deep" as const,
                          title: t.skazyModeDeep,
                          cost: `${deepAiCost}★`,
                          hint: t.skazyDeepHint,
                        },
                      ]
                    ).map((opt) => {
                      const active = aiMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            setAiMode(opt.id);
                            setModeMenuOpen(false);
                          }}
                          className={`flex flex-col gap-0.5 rounded-control px-3 py-2 text-left transition-colors ${
                            active ? "bg-raised text-ink" : "text-ink/90 hover:bg-raised/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-medium">
                            <span className="flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className={`inline-block size-1.5 rounded-full ${
                                  active ? "bg-rust" : "bg-transparent"
                                }`}
                              />
                              {opt.title}
                            </span>
                            <span className="text-sm text-muted tabular-nums">{opt.cost}</span>
                          </div>
                          <span className="pl-3 text-sm leading-snug text-muted">{opt.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {noCredits && credits && (
                  <OutOfCreditsPopover
                    open={limitOpen}
                    onClose={() => setLimitOpen(false)}
                    credits={credits}
                    requiredCredits={aiCost}
                    align="right"
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Desktop anchored popover */}
        {popupBody && anchorPos && (
          <div
            ref={desktopPopupRef}
            role="dialog"
            aria-label="Дэталі праўкі"
            style={{
              left: anchorPos.left,
              top: anchorPos.top,
              width: POPUP_WIDTH,
              transform: anchorPos.placement === "above" ? "translateY(-100%)" : undefined,
            }}
            className="absolute z-30 hidden rounded-card border border-line-strong bg-paper p-4 shadow-2xl md:block"
          >
            {popupBody}
          </div>
        )}
      </section>

      {/* Mobile / Telegram bottom-pinned card */}
      {popupBody && (
        <div
          ref={mobilePopupRef}
          role="dialog"
          aria-label="Дэталі праўкі"
          className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 max-h-[70dvh] overflow-y-auto rounded-card border border-line-strong bg-paper p-4 shadow-2xl md:hidden"
        >
          {popupBody}
        </div>
      )}

      {scanMut.error && (
        <div role="alert" className="rounded-control border border-no-border bg-no-bg p-3 text-sm text-no-fg">
          {errorText(scanMut.error)}
        </div>
      )}

      {aiMut.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-no-border bg-no-bg p-3 text-sm text-no-fg"
        >
          <span>{errorText(aiMut.error)}</span>
          {aiMode === "deep" &&
            aiMut.error instanceof ApiError &&
            aiMut.error.detail === "corpus_unavailable" && (
              <button
                type="button"
                onClick={() => {
                  setAiMode("simple");
                  runAi("simple");
                }}
                className="font-medium underline underline-offset-4 hover:opacity-85"
              >
                {t.skazyModeSimple} ({baseAiCost})
              </button>
            )}
        </div>
      )}
    </div>
  );
}
