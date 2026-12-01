import assert from "node:assert/strict";
import { test } from "node:test";

import { modeToStandard, parseMode } from "./mode.ts";
import { wordPath } from "./normalize.ts";

test("parseMode accepts valid modes and rejects invalid input", () => {
  assert.equal(parseMode("all"), "all");
  assert.equal(parseMode("official"), "official");
  assert.equal(parseMode("classical"), "classical");
  assert.equal(parseMode(["classical", "official"]), "classical");
  assert.equal(parseMode(["other"]), null);
  assert.equal(parseMode(""), null);
  assert.equal(parseMode(undefined), null);
  assert.equal(parseMode(null), null);
});

test("modeToStandard maps all/official to official and classical to classical", () => {
  assert.equal(modeToStandard("all"), "official");
  assert.equal(modeToStandard("official"), "official");
  assert.equal(modeToStandard("classical"), "classical");
});

test("wordPath appends mode query param only for official or classical", () => {
  assert.equal(wordPath("снег"), "/w/%D1%81%D0%BD%D0%B5%D0%B3");
  assert.equal(wordPath("снег", "all"), "/w/%D1%81%D0%BD%D0%B5%D0%B3");
  assert.equal(wordPath("снег", "official"), "/w/%D1%81%D0%BD%D0%B5%D0%B3?mode=official");
  assert.equal(wordPath("снег", "classical"), "/w/%D1%81%D0%BD%D0%B5%D0%B3?mode=classical");
});
