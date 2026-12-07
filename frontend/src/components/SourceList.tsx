"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { t } from "@/lib/strings";
import type { BeResult, Mode, Standard } from "@/lib/types";

import { ChevronIcon } from "./icons";
import { EASE, item } from "./motion";

function isBelRusSource(id: string, short: string): boolean {
  return id === "krapivabr2012" || id === "brs" || short.startsWith("БРС");
}

export function SourceList({ result, mode }: { result: BeResult; mode: Mode }) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const standards: Standard[] = mode === "all" ? ["official", "classical"] : [mode];
  // Dictionaries that share a short label (the grammatical ones) are one row.
  const rows = standards.flatMap((standard) =>
    result[standard].sources.map((source) => ({ ...source, standard })),
  );
  return (
    <motion.section variants={item} data-testid="sources" className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 py-1 text-left text-sm font-medium text-muted transition-colors hover:text-ink"
      >
        <span>
          {t.sources} ({rows.length})
        </span>
        <ChevronIcon
          size={15}
          className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <motion.div
          initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
          transition={{ duration: 0.2, ease: EASE }}
          className="overflow-hidden pt-1.5"
        >
          {rows.length === 0 && (
            <p className="border-t border-line py-3 text-sm text-muted">{t.noSources}</p>
          )}
          <ul>
            {rows.map((row) => {
              const translation =
                result.gloss && isBelRusSource(row.id, row.short) ? result.gloss.ru : null;
              return (
                <li key={row.id} className="border-t border-line">
                  {row.url ? (
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col gap-0.5 py-3 md:py-3.5"
                    >
                      <div className="flex justify-between gap-3">
                        <span className="text-base font-medium group-hover:text-rust">
                          {row.short}{" "}
                          <span
                            className="text-xs text-muted group-hover:text-rust"
                            aria-hidden="true"
                          >
                            ↗
                          </span>
                        </span>
                        <span className="text-sm text-muted">{t.tag[row.standard]}</span>
                      </div>
                      <span className="text-sm leading-[1.45] text-muted">{row.title}</span>
                      {translation && (
                        <span className="mt-0.5 text-sm text-ink/90">Пераклад: {translation}</span>
                      )}
                    </a>
                  ) : (
                    <div className="flex flex-col gap-0.5 py-3 md:py-3.5">
                      <div className="flex justify-between gap-3">
                        <span className="text-base font-medium">{row.short}</span>
                        <span className="text-sm text-muted">{t.tag[row.standard]}</span>
                      </div>
                      <span className="text-sm leading-[1.45] text-muted">{row.title}</span>
                      {translation && (
                        <span className="mt-0.5 text-sm text-ink/90">Пераклад: {translation}</span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </motion.div>
      )}
    </motion.section>
  );
}
