"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { Suggestion } from "@/lib/types";

import { item } from "./motion";
import { WordLink } from "./WordLink";

function standards(s: Suggestion): string {
  if (s.official && s.classical) return t.bothStandards;
  return s.official ? t.tag.official : t.tag.classical;
}

export function Suggestions({ items }: { items: Suggestion[] }) {
  return (
    <motion.section variants={item} data-testid="suggestions" className="flex flex-col">
      <h2 className="mb-1.5 text-sm font-medium text-muted">{t.didYouMean}</h2>
      <ul>
        {items.map((suggestion) => (
          <li key={suggestion.key} className="border-t border-line">
            <WordLink
              word={suggestion.key}
              className="flex min-h-[52px] items-center justify-between gap-3 text-rust hover:text-rust-hover"
            >
              <span className="font-serif text-lg font-medium break-words">{suggestion.lemma}</span>
              <span className="text-sm text-muted">{standards(suggestion)}</span>
            </WordLink>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}
