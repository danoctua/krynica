"use client";

import { useState } from "react";

import { useTelegram } from "@/lib/telegram";
import type { CheckResponse, Mode } from "@/lib/types";

import { AiPanel, AiTrigger } from "./AiPanel";
import { NotFoundCard } from "./NotFoundCard";
import { RuEquivalents } from "./RuEquivalents";
import { ShareButton } from "./ShareButton";
import { WordCard } from "./WordCard";

/** Everything shown for one checked word. */
export function Result({ data, mode }: { data: CheckResponse; mode: Mode }) {
  const [aiOpen, setAiOpen] = useState(false);
  const open = () => setAiOpen(true);
  const cached = data.ai_cached !== null;
  // In Telegram phones have nothing to put here: no empty row.
  const { inTelegram } = useTelegram();
  // Share sits in the first card. The AI action is beside it on wide screens and
  // below the card on phones.
  const actions = (
    <div
      className={`order-6 flex-col md:flex md:flex-row md:flex-wrap md:items-center md:gap-5 ${
        inTelegram ? "hidden" : "flex"
      }`}
    >
      <ShareButton word={data.key} />
      {!aiOpen && <AiTrigger onClick={open} cached={cached} className="hidden md:flex" />}
    </div>
  );
  const found = data.be.length > 0 || data.ru !== null;
  return (
    <div className="flex flex-col gap-5">
      {data.be.map((result, index) => (
        <WordCard
          key={`${result.lemma}-${result.pos}-${result.key}`}
          result={result}
          mode={mode}
          primary={index === 0}
          actions={index === 0 ? actions : undefined}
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
      {aiOpen ? (
        <AiPanel
          word={data.key}
          expectCached={cached}
          onClose={() => setAiOpen(false)}
        />
      ) : (
        <AiTrigger onClick={open} cached={cached} className="flex md:hidden" />
      )}
    </div>
  );
}
