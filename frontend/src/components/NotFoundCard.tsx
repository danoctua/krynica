"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { Suggestion } from "@/lib/types";

import { CorpusExamples } from "./CorpusExamples";
import { card, item } from "./motion";
import { StatusRow } from "./StatusRow";
import { Suggestions } from "./Suggestions";

export function NotFoundCard({
  word,
  suggestions,
  actions,
}: {
  word: string;
  suggestions: Suggestion[];
  actions?: React.ReactNode;
}) {
  return (
    <motion.article
      variants={card}
      initial="hidden"
      animate="shown"
      data-testid="not-found"
      className="flex flex-col gap-5 rounded-card border border-line bg-raised px-[18px] py-5 md:grid md:grid-cols-2 md:items-start md:gap-12 md:p-10"
    >
      <div className="contents md:flex md:min-w-0 md:flex-col md:gap-6">
        <motion.div variants={item} className="order-1 flex flex-col gap-2.5 md:gap-3">
          <h1 className="font-serif text-[48px] leading-none font-medium tracking-[-0.02em] break-words md:text-[72px]">
            {word.replaceAll("'", "ʼ")}
          </h1>
          <p className="text-sm leading-normal text-muted md:text-base">{t.notFound}</p>
        </motion.div>
        <div className="order-2 flex flex-col gap-1.5">
          <StatusRow standard="official" status="no" />
          <StatusRow standard="classical" status="no" />
        </div>
        {actions}
      </div>
      <div className="contents md:flex md:min-w-0 md:flex-col md:gap-7">
        {suggestions.length > 0 && (
          <div className="order-5">
            <Suggestions items={suggestions} />
          </div>
        )}
        <motion.section
          variants={item}
          data-testid="examples-section"
          className="order-6 flex flex-col gap-2.5 border-t border-line pt-4 md:border-t-0 md:pt-0"
        >
          <h2 className="text-sm font-medium text-muted">{t.aiExamples}</h2>
          <CorpusExamples key={word} query={word} />
        </motion.section>
      </div>
    </motion.article>
  );
}
