"use client";

import { motion } from "motion/react";
import { useRef } from "react";

import { t } from "@/lib/strings";
import type { Mode } from "@/lib/types";

const MODES: Mode[] = ["all", "official", "classical"];

export function OrthoToggle({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (MODES.indexOf(value) + step + MODES.length) % MODES.length;
    onChange(MODES[next]);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t.orthography}
      onKeyDown={onKeyDown}
      className="flex rounded-control border border-line p-[3px] md:flex-[1_1_320px]"
    >
      {MODES.map((mode, index) => {
        const checked = mode === value;
        return (
          <button
            key={mode}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(mode)}
            // The pseudo-element stretches the tap target to 44px.
            className={`relative h-[38px] flex-1 rounded text-sm font-medium after:absolute after:inset-x-0 after:-inset-y-[3px] md:h-[52px] ${
              checked ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {checked && (
              <motion.span
                layoutId="ortho-highlight"
                aria-hidden="true"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 rounded bg-line"
              />
            )}
            <span className="relative">{t.modes[mode]}</span>
          </button>
        );
      })}
    </div>
  );
}
