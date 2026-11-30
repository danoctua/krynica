import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { loose, normalize } from "./normalize.ts";

const vectors: {
  valid: [string, string][];
  invalid: string[];
  loose: [string, string][];
} = JSON.parse(
  readFileSync(new URL("../../../backend/tests/normalize_vectors.json", import.meta.url), "utf8"),
);

test("valid input matches the backend", () => {
  for (const [raw, expected] of vectors.valid) {
    assert.equal(normalize(raw), expected, JSON.stringify(raw));
  }
});

test("invalid input is rejected like the backend", () => {
  for (const raw of vectors.invalid) assert.equal(normalize(raw), null, JSON.stringify(raw));
});

test("loose key", () => {
  for (const [raw, expected] of vectors.loose) assert.equal(loose(raw), expected);
});

test("length limit", () => {
  assert.equal(normalize("а".repeat(48)), "а".repeat(48));
  assert.equal(normalize("а".repeat(49)), null);
});
