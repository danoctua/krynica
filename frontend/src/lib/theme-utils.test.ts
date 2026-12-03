import assert from "node:assert/strict";
import { test } from "node:test";

import { parseTheme, resolveScheme } from "./theme-utils.ts";

test("parseTheme accepts light/dark and defaults everything else to system", () => {
  assert.equal(parseTheme("light"), "light");
  assert.equal(parseTheme("dark"), "dark");
  assert.equal(parseTheme("system"), "system");
  assert.equal(parseTheme(null), "system");
  assert.equal(parseTheme(undefined), "system");
  assert.equal(parseTheme(""), "system");
  assert.equal(parseTheme("auto"), "system");
});

test("resolveScheme respects explicit preference or falls back to system preference", () => {
  assert.equal(resolveScheme("light", false), "light");
  assert.equal(resolveScheme("light", true), "light");
  assert.equal(resolveScheme("dark", false), "dark");
  assert.equal(resolveScheme("dark", true), "dark");
  assert.equal(resolveScheme("system", true), "light");
  assert.equal(resolveScheme("system", false), "dark");
});
