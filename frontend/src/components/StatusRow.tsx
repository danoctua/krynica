"use client";

import { motion } from "motion/react";

import { t } from "@/lib/strings";
import type { Standard, Status } from "@/lib/types";

import { CheckIcon, CrossIcon } from "./icons";
import { item } from "./motion";

const STYLES: Record<Status, string> = {
  yes: "border-yes-bg bg-yes-bg text-yes-fg",
  no: "border-no-border bg-no-bg text-no-fg",
  legacy: "border-line-strong text-muted",
  nonstandard: "border-line-strong text-muted",
};

export function StatusRow({ standard, status }: { standard: Standard; status: Status }) {
  return (
    <motion.div
      variants={item}
      data-testid={`status-${standard}`}
      data-status={status}
      className={`flex h-12 items-center justify-between gap-3 rounded-control border px-3.5 text-base font-medium md:h-[52px] md:px-4 ${STYLES[status]}`}
    >
      <span className={status === "yes" ? "" : "text-ink"}>{t[standard]}</span>
      <span className="flex items-center gap-1.5">
        {status === "yes" && <CheckIcon />}
        {status === "no" && <CrossIcon />}
        {t.status[status]}
      </span>
    </motion.div>
  );
}
