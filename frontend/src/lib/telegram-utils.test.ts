import assert from "node:assert/strict";
import { test } from "node:test";

import {
  decodeStartParam,
  encodeStartParam,
  telegramWordUrl,
  themeVariables,
} from "./telegram-utils.ts";

test("start parameter is base64url UTF-8", () => {
  const encoded = encodeStartParam("сям'я");
  assert.equal(encoded, Buffer.from("сям'я", "utf8").toString("base64url"));
  assert.equal(decodeStartParam(encoded), "сям'я");
  assert.equal(decodeStartParam("!!!"), null);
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
