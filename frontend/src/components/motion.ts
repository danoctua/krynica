import type { Variants } from "motion/react";

export const EASE = [0.22, 1, 0.36, 1] as const;

/** A result card rises 8px as it fades in; its blocks follow 40ms apart. */
export const card: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE, staggerChildren: 0.04 },
  },
};

export const item: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE } },
};
