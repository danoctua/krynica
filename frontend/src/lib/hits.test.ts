import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { hasHit, reportHit, resetReported } from "./hits.ts";
import type { CheckResponse } from "./types.ts";

const base: CheckResponse = {
  query: "x",
  key: "x",
  dataset: "1",
  be: [],
  ru: null,
  suggestions: [],
  ai_cached: null,
};

beforeEach(resetReported);

test("a word counts only when something was found", () => {
  assert.equal(hasHit(base), false);
  assert.equal(hasHit({ ...base, suggestions: [{ lemma: "a", key: "a", official: true, classical: true }] }), false);
  assert.equal(hasHit({ ...base, ru: { lemma: "a", key: "a", official: [], classical: [] } }), true);
  assert.equal(hasHit({ ...base, be: [{} as CheckResponse["be"][number]] }), true);
});

test("each word is reported once per tab", () => {
  const sent: string[] = [];
  const send = (key: string) => sent.push(key);
  assert.equal(reportHit("ровар", send), true);
  assert.equal(reportHit("ровар", send), false);
  assert.equal(reportHit("снег", send), true);
  assert.deepEqual(sent, ["ровар", "снег"]);
});
