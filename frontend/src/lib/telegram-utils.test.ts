import assert from "node:assert/strict";
import { test } from "node:test";

import {
  decodeStartParam,
  encodeStartParam,
  parseStartWord,
  telegramScheme,
  telegramWordUrl,
} from "./telegram-utils.ts";

test("start parameter is base64url UTF-8", () => {
  const encoded = encodeStartParam("сям'я");
  assert.equal(encoded, Buffer.from("сям'я", "utf8").toString("base64url"));
  assert.equal(decodeStartParam(encoded), "сям'я");
  assert.equal(decodeStartParam("!!!"), null);
});

test("parseStartWord extracts word and optional orthography mode", () => {
  assert.deepEqual(parseStartWord(encodeStartParam("ровар")), { word: "ровар" });
  assert.deepEqual(parseStartWord(encodeStartParam("official:снег")), {
    word: "снег",
    mode: "official",
  });
  assert.deepEqual(parseStartWord(encodeStartParam("classical:сьнег")), {
    word: "сьнег",
    mode: "classical",
  });
  assert.equal(parseStartWord("!!!"), null);
});

test("telegramWordUrl builds startapp link when configured", () => {
  const link = telegramWordUrl("https://t.me/krynica_bot/app", "ровар");
  assert.ok(link);
  const parsed = new URL(link);
  assert.equal(parsed.origin, "https://t.me");
  assert.equal(parsed.pathname, "/krynica_bot/app");
  assert.equal(decodeStartParam(parsed.searchParams.get("startapp") ?? ""), "ровар");
  assert.equal(telegramWordUrl("", "ровар"), null);
});

test("telegramScheme detects light or dark mode with safe fallback", () => {
  assert.equal(telegramScheme({ bg_color: "#f1f1f4" }), "light");
  assert.equal(telegramScheme({ bgColor: "#ffffff" }), "light");
  assert.equal(telegramScheme({ bg_color: "#17212b" }), "dark");
  assert.equal(telegramScheme({ bg_color: "#1a2016" }), "dark");
  assert.equal(telegramScheme({}, true), "dark");
  assert.equal(telegramScheme({}, false), "light");
  assert.equal(telegramScheme({ bg_color: "not-a-color" }, false), "light");
});
