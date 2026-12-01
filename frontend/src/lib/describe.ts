// Short plain-text summary of a result, for page metadata.

import { t } from "./strings";
import type { CheckResponse, Mode } from "./types";

function truncate(text: string, max = 160): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function describe(data: CheckResponse, mode: Mode = "all"): string {
  const [first] = data.be;
  if (first) {
    if (mode === "official" || mode === "classical") {
      if (first[mode].status === "no") {
        return mode === "official" ? "Афіцыйны: слова не існуе." : "Клясычны: слова не існуе.";
      }
      if (first.definition?.text) {
        return truncate(first.definition.text);
      }
      return `${mode === "official" ? "Афіцыйны" : "Клясычны"}: ${t.status[first[mode].status]}`;
    }
    if (first.definition?.text) {
      return truncate(first.definition.text);
    }
    return `Афіцыйны: ${t.status[first.official.status]} · Клясычны: ${t.status[first.classical.status]}`;
  }
  if (data.ru) {
    if (mode === "official" || mode === "classical") {
      const words = data.ru[mode].map((w) => w.key).join(", ");
      return words ? `Рускае слова. Па-беларуску (${t.tag[mode]}): ${words}.` : t.russianWord;
    }
    const words = data.ru.official.map((w) => w.key).join(", ");
    return words ? `Рускае слова. Па-беларуску: ${words}.` : t.russianWord;
  }
  return "Слова не існуе.";
}
