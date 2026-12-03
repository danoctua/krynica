"use client";

import { motion } from "motion/react";
import { useState } from "react";

import { t } from "@/lib/strings";
import type { BeResult, Mode, Standard } from "@/lib/types";

import { BridgeLink } from "./BridgeLink";
import { card, item } from "./motion";
import { SourceList } from "./SourceList";
import { StatusRow } from "./StatusRow";

const MAX_FORMS = 14;
const MOBILE_PREVIEW_FORMS = 5;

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

function shownForms(result: BeResult, mode: Mode): string[] {
  const wanted: Standard =
    mode !== "all" ? mode : result.official.status === "yes" ? "official" : "classical";
  return result.forms
    .filter((f) => f.standard === wanted && f.form !== result.key)
    .map((f) => f.form.replaceAll("'", "ʼ"))
    .slice(0, MAX_FORMS);
}

export function WordCard({
  result,
  mode,
  primary,
  actions,
  onSwitchMode,
}: {
  result: BeResult;
  mode: Mode;
  primary: boolean;
  actions?: React.ReactNode;
  onSwitchMode?: (mode: Mode) => void;
}) {
  const [formsExpanded, setFormsExpanded] = useState(false);
  const Title = primary ? "h1" : "h2";
  const line = subline(result);
  const forms = shownForms(result, mode);
  const hasMoreMobile = forms.length > MOBILE_PREVIEW_FORMS;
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
          <Title className="font-serif text-[48px] leading-none font-medium tracking-[-0.02em] break-words md:text-[88px] md:leading-[0.95] md:tracking-[-0.03em]">
            {result.lemma}
          </Title>
          {(line || result.definition || (result.note && t.notes[result.note])) && (
            <div className="flex flex-col gap-2">
              {line && <p className="text-sm leading-normal text-muted md:text-base">{line}</p>}
              {result.definition && (
                <div className="flex flex-col gap-1.5">
                  <p
                    data-testid="definition"
                    className="text-sm leading-relaxed text-ink/90 md:text-base"
                  >
                    {result.definition.text}{" "}
                    <span className="text-muted">— {result.definition.source}</span>
                  </p>
                  {result.definition.examples && result.definition.examples.length > 0 && (
                    <ul
                      data-testid="definition-examples"
                      className="flex flex-col gap-0.5 pl-3 text-sm italic leading-relaxed text-muted border-l border-line"
                    >
                      {result.definition.examples.slice(0, 2).map((example) => (
                        <li key={example}>{example}</li>
                      ))}
                    </ul>
                  )}
                </div>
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
        <div className="order-5">
          <SourceList result={result} mode={mode} />
        </div>
        {forms.length > 0 && (
          <motion.section variants={item} className="order-6 flex flex-col gap-1.5 border-t border-line pt-4 md:border-t-0 md:pt-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-muted">
                {t.forms} ({forms.length})
              </h2>
              {hasMoreMobile && (
                <button
                  type="button"
                  onClick={() => setFormsExpanded((prev) => !prev)}
                  className="inline-flex min-h-11 items-center text-xs font-medium text-rust hover:text-rust-hover md:hidden"
                >
                  {formsExpanded ? "Згарнуць" : `+ яшчэ (${forms.length - MOBILE_PREVIEW_FORMS})`}
                </button>
              )}
            </div>
            <p data-testid="forms" className="font-serif text-base leading-normal md:text-lg">
              <span className="md:hidden">
                {(formsExpanded ? forms : forms.slice(0, MOBILE_PREVIEW_FORMS)).join(", ")}
                {!formsExpanded && hasMoreMobile ? "…" : ""}
              </span>
              <span className="hidden md:inline">{forms.join(", ")}</span>
            </p>
          </motion.section>
        )}
      </div>
    </motion.article>
  );
}
