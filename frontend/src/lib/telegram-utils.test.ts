import assert from "node:assert/strict";
import { test } from "node:test";

import {
  decodeStartParam,
  encodeStartParam,
  parseStartWord,
  telegramWordUrl,
  themeVariables,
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

test("theme colours map onto the palette", () => {
  const { variables, scheme } = themeVariables({
    bg_color: "#f1f1f4",
    secondaryBgColor: "#ffffff",
    text_color: "#000000",
  });
  assert.deepEqual(variables, {
    "--paper": "#f1f1f4",
    "--raised": "#ffffff",
    "--ink": "#000000",
  });
  assert.equal(scheme, "light");
  assert.equal(themeVariables({ bg_color: "#17212b" }).scheme, "dark");
  assert.equal(themeVariables({}).scheme, null);
});

test("telegram accent colours override rust and AI button tokens", () => {
  const { variables } = themeVariables({
    button_color: "#8774e1",
    accent_text_color: "#a695e7",
    button_text_color: "#ffffff",
  });
  assert.deepEqual(variables, {
    "--rust": "#8774e1",
    "--rust-hover": "#8774e1",
    "--ai-bg": "color-mix(in srgb, #8774e1 16%, transparent)",
    "--ai-border": "color-mix(in srgb, #8774e1 48%, transparent)",
    "--ai-fg": "#a695e7",
    "--on-rust": "#ffffff",
  });
});

test("telegram light mode darkens low-contrast hint and accent tokens", () => {
  const { variables, scheme } = themeVariables({
    bg_color: "#ffffff",
    secondary_bg_color: "#f4f4f5",
    text_color: "#000000",
    hint_color: "#999999",
    link_color: "#2481cc",
    button_color: "#3390ec",
    accent_text_color: "#3390ec",
    button_text_color: "#ffffff",
  });
  assert.equal(scheme, "light");
  assert.notEqual(variables["--muted"], "#999999");
  assert.notEqual(variables["--ai-fg"], "#3390ec");
  assert.notEqual(variables["--rust"], "#3390ec");
});
