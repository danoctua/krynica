"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";

import { t } from "@/lib/strings";
import type { BeResult, Mode, Standard } from "@/lib/types";

import { item } from "./motion";

type FormEntry = BeResult["forms"][number];
type TagIndex = Map<string, FormEntry[]>;

type HintRow = readonly [string, string, string, string];

const CASES: readonly HintRow[] = [
  ["N", "Н", "Назоўны", "хто? што?"],
  ["G", "Р", "Родны", "каго? чаго?"],
  ["D", "Д", "Давальны", "каму? чаму?"],
  ["A", "В", "Вінавальны", "каго? што?"],
  ["I", "Т", "Творны", "кім? чым?"],
  ["L", "М", "Месны", "аб кім? аб чым?"],
];

const ADJ_GENDERS: readonly [string, string][] = [
  ["M", "Мужчынскі"],
  ["F", "Жаночы"],
  ["N", "Ніякі"],
  ["P", "Множны"],
];

const VERB_PERSONS: readonly HintRow[] = [
  ["1", "1-я", "1-я асоба", "я / мы"],
  ["2", "2-я", "2-я асоба", "ты / вы"],
  ["3", "3-я", "3-я асоба", "ён, яна / яны"],
];

const VERB_PAST: readonly [string, string][] = [
  ["PMS", "мужч."],
  ["PFS", "жан."],
  ["PNS", "ніяк."],
  ["PXP", "мн."],
];

function formatForm(entry: FormEntry): string {
  return (entry.display ?? entry.form).replaceAll("'", "ʼ");
}

function splitTags(tag: string | null | undefined): string[] {
  if (!tag) return [];
  return tag
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildTagIndex(forms: FormEntry[]): TagIndex {
  const index: TagIndex = new Map();
  for (const form of forms) {
    for (const tag of splitTags(form.tag)) {
      const list = index.get(tag);
      if (list) {
        if (!list.some((x) => x.form === form.form)) list.push(form);
      } else {
        index.set(tag, [form]);
      }
    }
  }
  return index;
}

type ParadigmKind = "noun" | "verb" | "adj" | "list";

function detectKind(index: TagIndex): ParadigmKind {
  const nounTags = ["NS", "GS", "DS", "AS", "IS", "LS", "NP", "GP", "DP", "AP", "IP", "LP"];
  if (nounTags.some((tag) => index.has(tag))) return "noun";

  const verbTags = ["0", "R1S", "R3S", "F1S", "F3S", "PMS", "PFS", "PXP", "I2S", "I2P"];
  if (verbTags.some((tag) => index.has(tag)) && (index.has("R1S") || index.has("F1S") || index.has("PMS"))) {
    return "verb";
  }

  if (index.has("MNS") || index.has("FNS") || index.has("NNS") || index.has("PNP")) return "adj";

  return "list";
}

function pickByTags(index: TagIndex, tags: readonly string[]): FormEntry[] {
  const seen = new Set<string>();
  const picked: FormEntry[] = [];
  for (const tag of tags) {
    const first = index.get(tag)?.[0];
    if (first && !seen.has(first.form)) {
      seen.add(first.form);
      picked.push(first);
    }
  }
  return picked;
}

function previewForms(
  kind: ParadigmKind,
  index: TagIndex,
  forms: FormEntry[],
  lemmaKey: string,
  matchedForm: string | null,
): FormEntry[] {
  let picked: FormEntry[] = [];
  if (kind === "noun") {
    picked = pickByTags(index, ["NS", "GS", "NP"]);
  } else if (kind === "verb") {
    const presentOrFuture = index.has("R1S") || index.has("R3S") ? ["0", "R1S", "R3S", "PMS"] : ["0", "F1S", "F3S", "PMS"];
    picked = pickByTags(index, presentOrFuture);
  } else if (kind === "adj") {
    picked = pickByTags(index, ["MNS", "FNS", "NNS", "PNP"]);
  }

  if (picked.length === 0) {
    picked = forms.filter((f) => f.form !== lemmaKey).slice(0, 5);
  }

  if (matchedForm) {
    const matchedEntry = forms.find((f) => f.form === matchedForm);
    if (matchedEntry && !picked.some((f) => f.form === matchedForm)) {
      picked = [...picked, matchedEntry];
    }
  }
  return picked;
}

function FormCell({
  entries,
  matchedForm,
}: {
  entries: FormEntry[] | undefined;
  matchedForm: string | null;
}) {
  if (!entries || entries.length === 0) {
    return <span className="text-muted">—</span>;
  }
  return (
    <span className="inline-flex flex-wrap gap-x-1.5">
      {entries.map((entry, idx) => {
        const active = matchedForm !== null && entry.form === matchedForm;
        return (
          <span
            key={entry.form}
            className={
              active ? "-mx-1 rounded bg-rust/10 px-1 font-medium text-rust" : undefined
            }
          >
            {formatForm(entry)}
            {idx < entries.length - 1 ? "," : ""}
          </span>
        );
      })}
    </span>
  );
}

function useRowTooltip() {
  const [activeCode, setActiveCode] = useState<string | null>(null);

  useEffect(() => {
    if (!activeCode) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      const el = target instanceof Element ? target : target?.parentElement;
      if (el?.closest("[data-form-hint='true']")) return;
      setActiveCode(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [activeCode]);

  return [activeCode, setActiveCode] as const;
}

function RowHeaderTooltip({
  label,
  fullName,
  question,
  open,
  widthClass = "w-8",
  onToggle,
  onClose,
}: {
  label: string;
  fullName: string;
  question: string;
  open: boolean;
  widthClass?: string;
  onToggle: () => void;
  onClose: () => void;
}) {
  return (
    <th scope="row" className={`${widthClass} py-1.5 pr-2 font-sans text-xs font-medium`}>
      <span className="group relative inline-flex">
        <button
          type="button"
          data-form-hint="true"
          onClick={onToggle}
          onBlur={onClose}
          aria-expanded={open}
          className={`underline decoration-dotted underline-offset-4 transition-colors ${
            open ? "decoration-rust text-rust" : "decoration-line-strong text-muted hover:text-ink"
          }`}
        >
          {label}
        </button>
        <span
          role="tooltip"
          className={`pointer-events-none absolute bottom-full left-0 z-20 mb-1.5 whitespace-nowrap rounded-control border border-line-strong bg-paper px-2.5 py-1 text-xs font-normal text-ink shadow-lg transition-opacity ${
            open ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
          }`}
        >
          <strong className="font-medium">{fullName}</strong> —{" "}
          <span className="text-muted">{question}</span>
        </span>
      </span>
    </th>
  );
}

function NounTable({ index, matchedForm }: { index: TagIndex; matchedForm: string | null }) {
  const [activeHint, setActiveHint] = useRowTooltip();

  const rows = CASES.filter(
    ([code]) => index.has(`${code}S`) || index.has(`${code}P`),
  );
  if (index.has("VS") || index.has("VP")) {
    rows.push(["V", "К", "Клічны", "зварот"]);
  }
  const hasPlural = rows.some(([code]) => index.has(`${code}P`));
  const hasSingular = rows.some(([code]) => index.has(`${code}S`));

  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b border-line text-xs font-medium text-muted">
          <th className="w-8 py-1.5 pr-2 font-medium" aria-label="Склон" />
          {hasSingular && <th className="py-1.5 pr-3 font-medium">Адз. лік</th>}
          {hasPlural && <th className="py-1.5 font-medium">Мн. лік</th>}
        </tr>
      </thead>
      <tbody className="font-serif text-base leading-snug md:text-[17px]">
        {rows.map(([code, label, fullName, question]) => (
          <tr key={code} className="border-b border-line/60 last:border-b-0">
            <RowHeaderTooltip
              label={label}
              fullName={fullName}
              question={question}
              open={activeHint === code}
              onToggle={() => setActiveHint((prev) => (prev === code ? null : code))}
              onClose={() => setActiveHint((prev) => (prev === code ? null : prev))}
            />
            {hasSingular && (
              <td className="py-1.5 pr-3">
                <FormCell entries={index.get(`${code}S`)} matchedForm={matchedForm} />
              </td>
            )}
            {hasPlural && (
              <td className="py-1.5">
                <FormCell entries={index.get(`${code}P`)} matchedForm={matchedForm} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function VerbTable({ index, matchedForm }: { index: TagIndex; matchedForm: string | null }) {
  const [activeHint, setActiveHint] = useRowTooltip();

  const inf = index.get("0");
  const hasPresent = VERB_PERSONS.some(([p]) => index.has(`R${p}S`) || index.has(`R${p}P`));
  const hasFuture = VERB_PERSONS.some(([p]) => index.has(`F${p}S`) || index.has(`F${p}P`));
  const tensePrefix = hasPresent ? "R" : "F";
  const tenseTitle = hasPresent ? "Цяперашні час" : "Будучы час";
  const hasPast = VERB_PAST.some(([tag]) => index.has(tag));
  const hasImp = index.has("I2S") || index.has("I2P") || index.has("I1P");
  const hasGerund = index.has("RG") || index.has("PG");

  return (
    <div className="flex flex-col gap-3">
      {inf && (
        <div className="flex items-baseline gap-3 border-b border-line/60 pb-2">
          <span className="w-20 shrink-0 font-sans text-xs font-medium text-muted">Інфінітыў</span>
          <span className="font-serif text-base md:text-[17px]">
            <FormCell entries={inf} matchedForm={matchedForm} />
          </span>
        </div>
      )}

      {(hasPresent || hasFuture) && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted">{tenseTitle}</span>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-muted">
                <th className="w-10 py-1 pr-2 font-medium" aria-label="Асоба" />
                <th className="py-1 pr-3 font-medium">Адз. лік</th>
                <th className="py-1 font-medium">Мн. лік</th>
              </tr>
            </thead>
            <tbody className="font-serif text-base leading-snug md:text-[17px]">
              {VERB_PERSONS.map(([person, label, fullName, question]) => (
                <tr key={person} className="border-b border-line/60 last:border-b-0">
                  <RowHeaderTooltip
                    label={label}
                    fullName={fullName}
                    question={question}
                    widthClass="w-10"
                    open={activeHint === person}
                    onToggle={() => setActiveHint((prev) => (prev === person ? null : person))}
                    onClose={() => setActiveHint((prev) => (prev === person ? null : prev))}
                  />
                  <td className="py-1.5 pr-3">
                    <FormCell entries={index.get(`${tensePrefix}${person}S`)} matchedForm={matchedForm} />
                  </td>
                  <td className="py-1.5">
                    <FormCell entries={index.get(`${tensePrefix}${person}P`)} matchedForm={matchedForm} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasPast && (
        <div className="flex flex-col gap-1 border-t border-line/60 pt-2">
          <span className="text-xs font-medium text-muted">Прошлы час</span>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 font-serif text-base md:text-[17px]">
            {VERB_PAST.filter(([tag]) => index.has(tag)).map(([tag, label]) => (
              <div key={tag} className="flex items-baseline gap-2">
                <dt className="w-11 shrink-0 font-sans text-xs font-medium text-muted">{label}</dt>
                <dd>
                  <FormCell entries={index.get(tag)} matchedForm={matchedForm} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {hasImp && (
        <div className="flex flex-col gap-1 border-t border-line/60 pt-2">
          <span className="text-xs font-medium text-muted">Загадны лад</span>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 font-serif text-base md:text-[17px]">
            {index.has("I2S") && (
              <div className="flex items-baseline gap-2">
                <dt className="w-8 shrink-0 font-sans text-xs font-medium text-muted">адз.</dt>
                <dd>
                  <FormCell entries={index.get("I2S")} matchedForm={matchedForm} />
                </dd>
              </div>
            )}
            {index.has("I2P") && (
              <div className="flex items-baseline gap-2">
                <dt className="w-8 shrink-0 font-sans text-xs font-medium text-muted">мн.</dt>
                <dd>
                  <FormCell entries={index.get("I2P")} matchedForm={matchedForm} />
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {hasGerund && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line/60 pt-2">
          <span className="font-sans text-xs font-medium text-muted">Дзеепрыслоўе</span>
          <span className="font-serif text-base md:text-[17px]">
            <FormCell
              entries={[...(index.get("RG") ?? []), ...(index.get("PG") ?? [])]}
              matchedForm={matchedForm}
            />
          </span>
        </div>
      )}
    </div>
  );
}

function defaultAdjTab(index: TagIndex, available: string[], matchedForm: string | null): string {
  if (matchedForm) {
    for (const gender of available) {
      const suffix = gender === "P" ? "P" : "S";
      for (const [c] of CASES) {
        const entries = index.get(`${gender}${c}${suffix}`);
        if (entries?.some((e) => e.form === matchedForm)) return gender;
      }
    }
  }
  return available[0] ?? "M";
}

function AdjTable({ index, matchedForm }: { index: TagIndex; matchedForm: string | null }) {
  const available = ADJ_GENDERS.map(([g]) => g).filter((g) => {
    const suffix = g === "P" ? "P" : "S";
    return CASES.some(([c]) => index.has(`${g}${c}${suffix}`));
  });
  const [gender, setGender] = useState(() => defaultAdjTab(index, available, matchedForm));
  const [activeHint, setActiveHint] = useRowTooltip();

  const active = available.includes(gender) ? gender : (available[0] ?? "M");
  const suffix = active === "P" ? "P" : "S";
  const visibleCases = CASES.filter(([c]) => index.has(`${active}${c}${suffix}`));

  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" aria-label="Род або лік" className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-control border border-line bg-paper p-0.5 text-xs">
        {ADJ_GENDERS.filter(([g]) => available.includes(g)).map(([g, label]) => {
          const selected = g === active;
          return (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setGender(g)}
              className={`h-8 rounded-[4px] px-2.5 font-medium transition-colors ${
                selected ? "bg-raised text-ink shadow-xs" : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <table className="w-full border-collapse text-left">
        <tbody className="font-serif text-base leading-snug md:text-[17px]">
          {visibleCases.map(([c, label, fullName, question]) => (
            <tr key={c} className="border-b border-line/60 last:border-b-0">
              <RowHeaderTooltip
                label={label}
                fullName={fullName}
                question={question}
                open={activeHint === c}
                onToggle={() => setActiveHint((prev) => (prev === c ? null : c))}
                onClose={() => setActiveHint((prev) => (prev === c ? null : prev))}
              />
              <td className="py-1.5">
                <FormCell entries={index.get(`${active}${c}${suffix}`)} matchedForm={matchedForm} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FormsTable({ result, mode }: { result: BeResult; mode: Mode }) {
  const [expanded, setExpanded] = useState(false);

  const wanted: Standard =
    mode !== "all" ? mode : result.official.status === "yes" ? "official" : "classical";
  const standardForms = result.forms.filter((f) => f.standard === wanted);
  const otherFormsCount = standardForms.filter((f) => f.form !== result.key).length;
  if (otherFormsCount === 0) return null;

  const index = buildTagIndex(standardForms);
  const kind = detectKind(index);
  const preview = previewForms(kind, index, standardForms, result.key, result.matched_form);
  const displayCount = kind === "list" ? otherFormsCount : standardForms.length;
  const listEntries = standardForms.filter((f) => f.form !== result.key);

  return (
    <motion.section
      variants={item}
      className="order-5 flex flex-col gap-2 border-t border-line pt-4 md:border-t-0 md:pt-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted">
          {t.forms} ({displayCount})
        </h2>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          data-testid="forms-toggle"
          className="inline-flex min-h-9 items-center text-xs font-medium text-rust hover:text-rust-hover"
        >
          {expanded ? "Згарнуць ▴" : `Усе формы ▾`}
        </button>
      </div>

      <div data-testid="forms">
        {!expanded ? (
          <p className="font-serif text-base leading-normal md:text-lg">
            {preview.map((entry, idx) => {
              const active = result.matched_form !== null && entry.form === result.matched_form;
              return (
                <span key={entry.form}>
                  <span
                    className={
                      active ? "-mx-0.5 rounded bg-rust/10 px-1 font-medium text-rust" : undefined
                    }
                  >
                    {formatForm(entry)}
                  </span>
                  {idx < preview.length - 1 ? " · " : ""}
                </span>
              );
            })}
          </p>
        ) : (
          <div className="rounded-control border border-line bg-paper/50 px-3.5 py-2.5">
            {kind === "noun" && <NounTable index={index} matchedForm={result.matched_form} />}
            {kind === "verb" && <VerbTable index={index} matchedForm={result.matched_form} />}
            {kind === "adj" && <AdjTable index={index} matchedForm={result.matched_form} />}
            {kind === "list" && (
              <p className="font-serif text-base leading-normal md:text-lg">
                {listEntries.map((entry, idx) => {
                  const active =
                    result.matched_form !== null && entry.form === result.matched_form;
                  return (
                    <span key={entry.form}>
                      <span
                        className={
                          active
                            ? "-mx-0.5 rounded bg-rust/10 px-1 font-medium text-rust"
                            : undefined
                        }
                      >
                        {formatForm(entry)}
                      </span>
                      {idx < listEntries.length - 1 ? ", " : ""}
                    </span>
                  );
                })}
              </p>
            )}
          </div>
        )}
      </div>
    </motion.section>
  );
}
