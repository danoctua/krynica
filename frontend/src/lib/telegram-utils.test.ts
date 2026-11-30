import assert from "node:assert/strict";
import { test } from "node:test";

import { decodeStartParam, themeVariables } from "./telegram-utils.ts";

test("start parameter is base64url UTF-8", () => {
  const encoded = Buffer.from("сям'я", "utf8").toString("base64url");
  assert.equal(decodeStartParam(encoded), "сям'я");
  assert.equal(decodeStartParam("!!!"), null);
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
