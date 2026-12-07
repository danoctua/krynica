"use client";

import { motion } from "motion/react";
import { useState } from "react";

import { t } from "@/lib/strings";
import type { BeResult, Mode, Standard } from "@/lib/types";

import { BridgeLink } from "./BridgeLink";
import { CorpusExamples } from "./CorpusExamples";
import { FormsTable } from "./FormsTable";
import { card, item } from "./motion";
import { SourceList } from "./SourceList";
import { StatusRow } from "./StatusRow";

const PREVIEW_SENSES = 2;

function DefinitionBlock({
  definition,
}: {
  definition: NonNullable<BeResult["definition"]>;
}) {
  const [expanded, setExpanded] = useState(false);
  const senses =
    definition.senses && definition.senses.length > 0 ? definition.senses : [definition.text];
  const hasMore = senses.length > PREVIEW_SENSES;
  const shown = expanded ? senses : senses.slice(0, PREVIEW_SENSES);

  return (
    <div className="flex flex-col gap-1.5">
      {senses.length > 1 ? (
        <div className="flex flex-col gap-1 text-sm leading-relaxed text-ink/90 md:text-base">
          <ol data-testid="definition" className="flex flex-col gap-1">
            {shown.map((sense, idx) => (
              <li key={sense} className="flex items-baseline gap-1.5">
                <span className="shrink-0 text-xs font-medium text-muted">{idx + 1}.</span>
                <span>
                  {sense}
                  {idx === shown.length - 1 && (
                    <>
                      {" "}
                      <span className="text-muted">— {definition.source}</span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {hasMore && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="w-fit text-xs font-medium text-rust hover:text-rust-hover"
            >
              {expanded ? "Згарнуць" : `+ яшчэ (${senses.length - PREVIEW_SENSES})`}
            </button>
          )}
        </div>
      ) : (
        <p data-testid="definition" className="text-sm leading-relaxed text-ink/90 md:text-base">
          {definition.text} <span className="text-muted">— {definition.source}</span>
        </p>
      )}
    </div>
  );
}

function subline(result: BeResult): string {
  const parts: string[] = [];
  const pos = result.pos ? t.pos[result.pos] : null;
  if (pos) parts.push(`${pos}.`);
  const form = result.matched_form;
  if (form) {
    const nonstandard = result.official.status === "nonstandard";
    parts.push(nonstandard ? t.searchedNonstandard(form) : t.searchedForm(form));
  }
  return parts.join(" ");
}

export function WordCard({
  result,
  mode,
  primary,
  actions,
  lemmaTabs,
  onSwitchMode,
}: {
  result: BeResult;
  mode: Mode;
  primary: boolean;
  actions?: React.ReactNode;
  lemmaTabs?: { items: BeResult[]; activeIndex: number; onSelect: (index: number) => void };
  onSwitchMode?: (mode: Mode) => void;
}) {
  const Title = primary ? "h1" : "h2";
  const line = subline(result);
  const corpusQuery = result.matched_form ?? result.key;
  const localExamples = result.definition?.examples ?? [];
  const standards: Standard[] = mode === "all" ? ["official", "classical"] : [mode];
  const missing = standards.filter(
    (standard) => result[standard].status === "yes" && !result[standard].form_found,
  );
  const other: Standard | null =
    mode === "all" ? null : mode === "official" ? "classical" : "official";
  const onlyInOther =
    other !== null && result[mode as Standard].status !== "yes" && result[other].status === "yes";

  return (
    <motion.article
      variants={card}
      initial="hidden"
      animate="shown"
      data-testid="word-card"
      // One column on phones (children ordered), two columns from 768px.
      className="flex flex-col gap-5 rounded-card border border-line bg-raised px-[18px] py-5 md:grid md:grid-cols-2 md:items-start md:gap-12 md:p-10"
    >
      <div className="contents md:flex md:min-w-0 md:flex-col md:gap-6">
        <motion.div variants={item} className="order-1 flex flex-col gap-3 md:gap-4">
          {lemmaTabs && lemmaTabs.items.length > 1 && (
            <div
              role="tablist"
              aria-label="Словы"
              data-testid="lemma-tabs"
              className="flex flex-wrap gap-1.5"
            >
              {lemmaTabs.items.map((tab, idx) => {
                const selected = idx === lemmaTabs.activeIndex;
                const duplicate = lemmaTabs.items.some(
                  (otherTab, otherIdx) =>
                    otherIdx !== idx && otherTab.lemma.toLowerCase() === tab.lemma.toLowerCase(),
                );
                const hint =
                  mode === "all" && tab.official.status === "no" && tab.classical.status === "yes"
                    ? t.classicalShort
                    : duplicate && tab.pos && t.pos[tab.pos]
                      ? t.pos[tab.pos].toLowerCase()
                      : null;
                return (
                  <button
                    key={`${tab.lemma}-${tab.pos}-${tab.key}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => lemmaTabs.onSelect(idx)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-control border px-2.5 text-sm transition-colors ${
                      selected
                        ? "border-rust bg-rust/10 font-medium text-rust"
                        : "border-line bg-paper/60 text-muted hover:text-ink"
                    }`}
                  >
                    <span className="font-serif text-base leading-none">{tab.lemma}</span>
                    {hint && <span className="text-xs opacity-80">({hint})</span>}
                  </button>
                );
              })}
            </div>
          )}
          <Title className="font-serif text-[48px] leading-none font-medium tracking-[-0.02em] break-words md:text-[88px] md:leading-[0.95] md:tracking-[-0.03em]">
            {result.lemma}
          </Title>
          {(line || result.definition || (result.note && t.notes[result.note])) && (
            <div className="flex flex-col gap-2">
              {line && <p className="text-sm leading-normal text-muted md:text-base">{line}</p>}
              {result.definition && (
                <DefinitionBlock
                  key={`${result.lemma}-${result.pos}-${result.key}`}
                  definition={result.definition}
                />
              )}
              {result.note && t.notes[result.note] && (
                <p className="text-sm leading-normal text-muted">{t.notes[result.note]}</p>
              )}
            </div>
          )}
        </motion.div>
        <div className="order-2 flex flex-col gap-1.5">
          {standards.map((standard) => (
            <StatusRow key={standard} standard={standard} status={result[standard].status} />
          ))}
          {missing.map((standard) => (
            <p key={standard} className="text-sm text-muted">
              {t.formMissing[standard](result.matched_form ?? "")}
            </p>
          ))}
          {onlyInOther && other && (
            <div className="mt-1 flex items-center justify-between gap-3 rounded-control border border-line bg-paper/60 px-3.5 py-2.5 text-sm">
              <span className="text-muted">{t.onlyInOther[other]}</span>
              {onSwitchMode && (
                <button
                  type="button"
                  onClick={() => onSwitchMode(other)}
                  className="shrink-0 font-medium text-rust hover:text-rust-hover"
                >
                  {t.showOtherStandard}
                </button>
              )}
            </div>
          )}
        </div>
        {result.bridge && (
          <div className="order-3">
            <BridgeLink bridge={result.bridge} />
          </div>
        )}
        {actions}
      </div>
      <div className="contents md:flex md:min-w-0 md:flex-col md:gap-7">
        <FormsTable
          key={`${result.lemma}-${result.pos}-${result.key}`}
          result={result}
          mode={mode}
        />
        <motion.section
          variants={item}
          data-testid="examples-section"
          className="order-6 flex flex-col gap-2.5 border-t border-line pt-4 md:border-t-0 md:pt-0"
        >
          <h2 className="text-sm font-medium text-muted">{t.aiExamples}</h2>
          {localExamples.length > 0 && (
            <ul
              data-testid="definition-examples"
              className="flex flex-col gap-1.5 border-l border-line pl-3 text-sm leading-relaxed text-ink/90"
            >
              {localExamples.map((example) => (
                <li key={example}>{example}</li>
              ))}
            </ul>
          )}
          <CorpusExamples
            key={corpusQuery}
            query={corpusQuery}
            hasLocalExamples={localExamples.length > 0}
          />
        </motion.section>
        <div className="order-7 border-t border-line pt-4 md:border-t-0 md:pt-0">
          <SourceList result={result} mode={mode} />
        </div>
      </div>
    </motion.article>
  );
}
