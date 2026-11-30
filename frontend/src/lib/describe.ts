// Short plain-text summary of a result, for page metadata.

import { t } from "./strings";
import type { CheckResponse } from "./types";

export function describe(data: CheckResponse): string {
  const [first] = data.be;
  if (first) {
    return `Афіцыйны: ${t.status[first.official.status]} · Клясычны: ${t.status[first.classical.status]}`;
  }
  if (data.ru) {
    const words = data.ru.official.map((w) => w.key).join(", ");
    return words ? `Рускае слова. Па-беларуску: ${words}.` : t.russianWord;
  }
  return t.notFound;
}
