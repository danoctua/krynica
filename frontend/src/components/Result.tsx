"use client";

import { useState } from "react";

import type { BeResult, CheckResponse, Mode } from "@/lib/types";

import { AiPanel, AiTrigger } from "./AiPanel";
import { NotFoundCard } from "./NotFoundCard";
import { RuEquivalents } from "./RuEquivalents";
import { ShareButton } from "./ShareButton";
import { WordCard } from "./WordCard";

function visibleLemmas(items: BeResult[], mode: Mode): BeResult[] {
  if (mode === "all") return items;
  const matching = items.filter((item) => item[mode].status !== "no");
  return matching.length > 0 ? matching : items;
}

function defaultTabIndex(items: BeResult[], key: string, mode: Mode): number {
  if (mode === "classical" && items.length > 1) {
    const exactClassical = items.findIndex(
      (item) => item.key === key && item.classical.status === "yes",
    );
    if (exactClassical >= 0) return exactClassical;
    const anyClassical = items.findIndex((item) => item.classical.status === "yes");
    if (anyClassical >= 0) return anyClassical;
  }
  return 0;
}

/** Everything shown for one checked word. */
export function Result({
  data,
  mode,
  onSwitchMode,
}: {
  data: CheckResponse;
  mode: Mode;
  onSwitchMode?: (mode: Mode) => void;
}) {
  const [aiOpen, setAiOpen] = useState(false);
  const [selection, setSelection] = useState<{ key: string; mode: Mode; index: number } | null>(
    null,
  );
  const cached = data.ai_cached !== null;
  const found = data.be.length > 0 || data.ru !== null;
  const visible = visibleLemmas(data.be, mode);
  const fallbackIdx = defaultTabIndex(visible, data.key, mode);
  const rawIdx =
    selection && selection.key === data.key && selection.mode === mode
      ? selection.index
      : fallbackIdx;
  const activeIdx = Math.min(rawIdx, Math.max(0, visible.length - 1));
  const activeBe = visible[activeIdx];
  const hasMultipleLemmas = visible.length > 1;
  const selectedLemma = hasMultipleLemmas ? (activeBe?.lemma ?? null) : null;
  const selectedPos = hasMultipleLemmas ? (activeBe?.pos ?? null) : null;
  const lemmaTabs = hasMultipleLemmas
    ? {
        items: visible,
        activeIndex: activeIdx,
        onSelect: (index: number) => {
          setSelection({ key: data.key, mode, index });
          setAiOpen(false);
        },
      }
    : undefined;

  // Lives inside the primary verdict block on both desktop and mobile (above sources on mobile).
  const actions = (
    <div className="order-4 flex flex-col gap-3 pt-1" data-testid="ai-action">
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        <ShareButton word={data.key} mode={mode} />
        {!aiOpen && (
          <AiTrigger
            onClick={() => setAiOpen(true)}
            cached={hasMultipleLemmas ? false : cached}
          />
        )}
      </div>
      {aiOpen && (
        <AiPanel
          word={data.key}
          mode={mode}
          lemma={selectedLemma}
          pos={selectedPos}
          expectCached={hasMultipleLemmas ? false : cached}
          onClose={() => setAiOpen(false)}
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {activeBe && (
        <WordCard
          result={activeBe}
          mode={mode}
          primary
          actions={actions}
          lemmaTabs={lemmaTabs}
          onSwitchMode={onSwitchMode}
        />
      )}
      {data.ru && (
        <RuEquivalents
          ru={data.ru}
          mode={mode}
          primary={data.be.length === 0}
          actions={data.be.length === 0 ? actions : undefined}
        />
      )}
      {!found && (
        <NotFoundCard word={data.key} suggestions={data.suggestions} actions={actions} />
      )}
    </div>
  );
}
