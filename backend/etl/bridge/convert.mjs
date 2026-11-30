// Reads JSON lines {"in": word} on stdin and writes {"in": word, "out": [classical spellings]}.
// Words are converted one at a time, without sentence context.
import { createInterface } from "node:readline";
import { tarask } from "taraskevizer";

const MAX_VARIANTS = 16;
// With and without ґ: the classical word list writes it only in some proper names.
const CONFIGS = [false, true].map((g) => ({ g, variations: "all", doEscapeCapitalized: false }));

// "(горад|места)ў" -> ["гораду", ...]: expand every (a|b) group.
function expand(text) {
  const group = /\(([^()]*\|[^()]*)\)/.exec(text);
  if (!group) return [text];
  const results = [];
  for (const option of group[1].split("|")) {
    results.push(
      ...expand(text.slice(0, group.index) + option + text.slice(group.index + group[0].length)),
    );
    if (results.length >= MAX_VARIANTS) break;
  }
  return results.slice(0, MAX_VARIANTS);
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const { in: word } = JSON.parse(line);
  const out = new Set();
  for (const config of CONFIGS) for (const variant of expand(tarask(word, config))) out.add(variant);
  if (!process.stdout.write(JSON.stringify({ in: word, out: [...out] }) + "\n")) {
    await new Promise((resolve) => process.stdout.once("drain", resolve));
  }
}
