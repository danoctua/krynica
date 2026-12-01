// Short plain-text summary of a result, for page metadata.

import { t } from "./strings";
import type { CheckResponse, Mode } from "./types";

export function describe(data: CheckResponse, mode: Mode = "all"): string {
  const [first] = data.be;
  if (first) {
    if (mode === "official") {
      return `Афіцыйны: ${t.status[first.official.status]}`;
    }
    if (mode === "classical") {
      return `Клясычны: ${t.status[first.classical.status]}`;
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
  return t.notFound;
}
