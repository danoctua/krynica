"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { BeResult, Mode, Standard } from "@/lib/types";

import { BridgeLink } from "./BridgeLink";
import { card, item } from "./motion";
import { SourceList } from "./SourceList";
import { StatusRow } from "./StatusRow";

const MAX_FORMS = 14;

function subline(result: BeResult): string {
  const parts: string[] = [];
  const pos = result.pos ? t.pos[result.pos] : null;
  if (pos) parts.push(`${pos}.`);
  const form = result.matched_form;
  if (form) {
    const nonstandard = result.official.status === "nonstandard";
    parts.push(nonstandard ? t.searchedNonstandard(form) : t.searchedForm(form));
  }
  if (result.gloss) parts.push(t.inRussian(result.gloss.ru));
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
}: {
  result: BeResult;
  mode: Mode;
  primary: boolean;
  actions?: React.ReactNode;
}) {
  const Title = primary ? "h1" : "h2";
  const line = subline(result);
  const forms = shownForms(result, mode);
  const missing = (["official", "classical"] as const).filter(
    (standard) => result[standard].status === "yes" && !result[standard].form_found,
  );
  return (
    <motion.article
      variants={card}
      initial="hidden"
      animate="shown"
      data-testid="word-card"
      // One column on phones (children ordered), two columns from 768px.
      className="flex flex-col gap-5 rounded-card bg-raised px-[18px] py-5 md:grid md:grid-cols-2 md:items-start md:gap-12 md:p-10"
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
                <p
                  data-testid="definition"
                  className="text-sm leading-relaxed text-ink/90 md:text-base"
                >
                  {result.definition.text}{" "}
                  <span className="text-muted">— {result.definition.source}</span>
                </p>
              )}
              {result.note && t.notes[result.note] && (
                <p className="text-sm leading-normal text-muted">{t.notes[result.note]}</p>
              )}
            </div>
          )}
        </motion.div>
        <div className="order-2 flex flex-col gap-1.5">
          <StatusRow standard="official" status={result.official.status} />
          <StatusRow standard="classical" status={result.classical.status} />
          {missing.map((standard) => (
            <p key={standard} className="text-sm text-muted">
              {t.formMissing[standard](result.matched_form ?? "")}
            </p>
          ))}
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
          <motion.section variants={item} className="order-6 hidden flex-col gap-2 md:flex">
            <h2 className="text-sm font-medium text-muted">{t.forms}</h2>
            <p data-testid="forms" className="font-serif text-lg leading-normal">
              {forms.join(", ")}
            </p>
          </motion.section>
        )}
      </div>
    </motion.article>
  );
}
