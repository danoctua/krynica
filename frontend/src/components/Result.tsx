"use client";

import { useState } from "react";

import type { CheckResponse, Mode } from "@/lib/types";

import { AiPanel, AiTrigger } from "./AiPanel";
import { NotFoundCard } from "./NotFoundCard";
import { RuEquivalents } from "./RuEquivalents";
import { ShareButton } from "./ShareButton";
import { WordCard } from "./WordCard";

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
  const cached = data.ai_cached !== null;

  // Lives inside the primary verdict block on both desktop and mobile (above sources on mobile).
  const actions = (
    <div className="order-4 flex flex-col gap-3 pt-1" data-testid="ai-action">
      <div className="flex items-center gap-2 sm:gap-2.5">
        <ShareButton word={data.key} mode={mode} />
        {!aiOpen && <AiTrigger onClick={() => setAiOpen(true)} cached={cached} />}
      </div>
      {aiOpen && (
        <AiPanel
          word={data.key}
          mode={mode}
          expectCached={cached}
          onClose={() => setAiOpen(false)}
        />
      )}
    </div>
  );

  const found = data.be.length > 0 || data.ru !== null;
  const primaryBe = data.be[0];
  const extraBe = data.be.slice(1);

  return (
    <div className="flex flex-col gap-5">
      {primaryBe && (
        <WordCard
          key={`${primaryBe.lemma}-${primaryBe.pos}-${primaryBe.key}`}
          result={primaryBe}
          mode={mode}
          primary
          actions={actions}
          onSwitchMode={onSwitchMode}
        />
      )}
      {extraBe.map((result) => (
        <WordCard
          key={`${result.lemma}-${result.pos}-${result.key}`}
          result={result}
          mode={mode}
          primary={false}
          onSwitchMode={onSwitchMode}
        />
      ))}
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
