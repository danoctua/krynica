// A port of backend/app/core/normalize.py. Both are tested against
// backend/tests/normalize_vectors.json, so change them together.

import type { Mode } from "./types.ts";

const MAX_WORD = 48;
const STRESS_MARKS = /[̀́­]/g;
const APOSTROPHES = /['’‘ʼʹ`´]/g;
const LOOKALIKES: Record<string, string> = {
  i: "і",
  a: "а",
  e: "е",
  o: "о",
  c: "с",
  p: "р",
  x: "х",
  y: "у",
};
const CYRILLIC = /[Ѐ-ӿ]/;
const WORD = /^[а-яёіўґ'-]+$/;
const LETTER = /[а-яёіўґ]/;

export function stripStress(text: string): string {
  return text.normalize("NFD").replace(STRESS_MARKS, "").normalize("NFC");
}

/** The index key for what the user typed, or null when it is not a single Cyrillic word. */
export function normalize(text: string): string | null {
  if (text.includes("+")) return null;
  let key = stripStress(text).trim().toLowerCase().replace(APOSTROPHES, "'");
  if (CYRILLIC.test(key)) key = key.replace(/[iaeocpxy]/g, (c) => LOOKALIKES[c]);
  if (key.length < 1 || key.length > MAX_WORD || !WORD.test(key) || !LETTER.test(key)) return null;
  return key;
}

export function loose(key: string): string {
  return key.replaceAll("ё", "е");
}

export function wordPath(key: string, mode?: Mode): string {
  const base = `/w/${encodeURIComponent(key)}`;
  if (mode === "official" || mode === "classical") {
    return `${base}?mode=${mode}`;
  }
  return base;
}

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
