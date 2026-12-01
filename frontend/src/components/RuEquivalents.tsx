"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { Mode, RuResult, Standard } from "@/lib/types";

import { ChevronIcon } from "./icons";
import { card, item } from "./motion";
import { WordLink } from "./WordLink";

export function RuEquivalents({
  ru,
  mode,
  primary,
  actions,
}: {
  ru: RuResult;
  mode: Mode;
  primary: boolean;
  actions?: React.ReactNode;
}) {
  const Title = primary ? "h1" : "h2";
  const standards: Standard[] = mode === "all" ? ["official", "classical"] : [mode];
  return (
    <motion.article
      variants={card}
      initial="hidden"
      animate="shown"
      data-testid="ru-card"
      className="flex flex-col gap-[22px] rounded-card border border-line bg-raised px-[18px] py-5 md:p-10"
    >
      <motion.div variants={item} className="flex flex-col gap-2.5 md:gap-3">
        <Title
          lang="ru"
          className="font-serif text-[44px] leading-none font-medium tracking-[-0.02em] break-words md:text-[64px]"
        >
          {ru.lemma}
        </Title>
        <p className="text-sm leading-normal text-muted md:text-base">{t.russianWord}</p>
      </motion.div>
      <div
        className={`grid gap-[22px] ${standards.length === 2 ? "md:grid-cols-2 md:gap-12" : ""}`}
      >
        {standards.map((standard) => (
          <motion.section
            key={standard}
            variants={item}
            data-testid={`ru-${standard}`}
            className="flex flex-col"
          >
            <h2 className="mb-1.5 text-sm font-medium text-muted">{t[standard]}</h2>
            {ru[standard].length === 0 && (
              <p className="border-t border-line py-3 text-sm text-muted">{t.noEquivalent}</p>
            )}
            <ul>
              {ru[standard].map((word) => (
                <li key={word.key} className="border-t border-line">
                  <WordLink word={word.key} className="group flex min-h-[52px] items-center gap-3">
                    <span className="min-w-0 flex-1 font-serif text-lg font-medium break-words group-hover:text-rust">
                      {word.lemma}
                    </span>
                    <span className="text-sm text-muted">
                      {"source" in word
                        ? word.source
                        : word.derived
                          ? t.byRules
                          : t.fromDictionary}
                    </span>
                    <ChevronIcon className="shrink-0 text-muted" />
                  </WordLink>
                </li>
              ))}
            </ul>
          </motion.section>
        ))}
      </div>
      {actions}
    </motion.article>
  );
}
