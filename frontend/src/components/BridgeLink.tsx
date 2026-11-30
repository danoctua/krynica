"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { Bridge } from "@/lib/types";

import { item } from "./motion";
import { WordLink } from "./WordLink";

export function BridgeLink({ bridge }: { bridge: Bridge }) {
  return (
    <motion.div variants={item} data-testid="bridge">
      <WordLink word={bridge.key} className="group flex flex-col gap-0.5 border-y border-line py-3.5">
        <span className="text-sm text-muted">{t.inStandard[bridge.to_standard]}</span>
        <span className="font-serif text-lg font-medium text-rust group-hover:text-rust-hover">
          {bridge.lemma}
        </span>
      </WordLink>
    </motion.div>
  );
}
