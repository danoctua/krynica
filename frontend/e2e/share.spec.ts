// Server rendering, canonical addresses and preview images.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { API, expect, SHOTS, test } from "./helpers";

const word = (value: string) => `/w/${encodeURIComponent(value)}`;

test.beforeEach(() => {
  // These checks do not depend on the viewport.
  test.skip(test.info().project.name !== "desktop", "run once");
});

for (const typed of ["РО́ВАР", "Ровар", "ро́вар", "рoвар"]) {
  test(`${typed} redirects to the canonical address`, async ({ request }) => {
    const response = await request.get(word(typed), { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(word("ровар"));
  });
}

test("a non-word is a 404", async ({ request }) => {
  expect((await request.get("/w/abc")).status()).toBe(404);
  expect((await request.get("/og/abc")).status()).toBe(404);
});

test("the word page is rendered on the server with metadata", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`http://localhost:3100${word("ровар")}`);
  await expect(page).toHaveTitle("ровар · Крыніца");
  const meta = (name: string) =>
    page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute("content");
  expect(await meta("og:description")).toBe("Афіцыйны: ёсць · Клясычны: ёсць");
  const image = new URL((await meta("og:image"))!);
  expect(image.pathname).toBe(`/og/${encodeURIComponent("ровар")}`);
  expect(image.searchParams.get("v")).toMatch(/sample$/);
  expect(image.searchParams.get("ai")).toBe("0");
  await expect(page.locator("h1")).toHaveText("ро́вар");
  await expect(page.locator('[data-testid="status-official"]')).toContainText("ёсць");
  await context.close();
});

test("preview images", async ({ request }) => {
  // The AI journey may not have run: make sure «мейсца» has a stored answer.
  const ai = await request.post(`${API}/api/ai-analyze`, { data: { q: "мейсца" } });
  expect(ai.status()).toBe(200);
  mkdirSync(SHOTS, { recursive: true });
  const images: [string, string][] = [
    ["og-snieh", "сьнег"],
    ["og-rovar", "ровар"],
    ["og-miejsca-polonism", "мейсца"],
    ["og-velosiped", "велосипед"],
    ["og-long", "аўдыёсістэма"],
    ["og-unknown", "жжжжжжжжжжжжжжжжжжжжжжжж"],
    ["og-longest", "щ".repeat(48)],
  ];
  for (const [name, value] of images) {
    const response = await request.get(`/og/${encodeURIComponent(value)}?ai=polonism`);
    expect(response.status(), value).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    expect(response.headers()["cache-control"]).toBe("no-store");
    const body = await response.body();
    // PNG signature, then width and height in the IHDR chunk.
    expect(body.subarray(1, 4).toString()).toBe("PNG");
    expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([1200, 630]);
    writeFileSync(path.join(SHOTS, `${name}.png`), body);
  }
});
