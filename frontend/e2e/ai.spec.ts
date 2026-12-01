// The AI journey against the real API with the fake model (6 s per uncached answer).
// The answer is cached on the server, so only the first project sees the slow path.
import { API, CORS, expect, search, shoot, sql, status, test } from "./helpers";

test("not found, then an AI breakdown that is cached afterwards", async ({ page, request }) => {
  const first = test.info().project.name === "mobile";
  await page.goto("/");
  await search(page, "мейсца");
  const missing = page.getByTestId("not-found");
  await expect(missing).toContainText("Не знойдзена ні ў адным слоўніку.");
  await expect(status(page, "official")).toHaveAttribute("data-status", "no");
  await expect(status(page, "classical")).toHaveAttribute("data-status", "no");
  const suggestions = page.getByTestId("suggestions");
  await expect(suggestions).toContainText("Магчыма, вы мелі на ўвазе");
  await expect(suggestions.getByRole("link").first()).toContainText("ме́сца");
  await expect(suggestions.getByRole("link").first()).toContainText("абодва правапісы");
  if (first) await shoot(page, "08-not-found");

  // Nothing is sent to the AI endpoint until asked.
  const aiCalls: string[] = [];
  page.on("request", (r) => r.url().endsWith("/api/ai-analyze") && aiCalls.push(r.method()));
  await page.waitForTimeout(500);
  expect(aiCalls).toEqual([]);

  await page.getByRole("button", { name: "Разабраць з ШІ" }).click();
  const panel = page.getByTestId("ai-panel");
  if (first) {
    await expect(panel.getByTestId("ai-loader")).toBeVisible();
    await expect(panel.getByRole("status")).toHaveText("");
    await shoot(page, "09-ai-pending");
    await expect(panel.getByRole("status")).toHaveText("Атрымліваем разбор ад ШІ…", {
      timeout: 3000,
    });
    await shoot(page, "10-ai-slow");
    await expect(panel.getByRole("status")).toHaveText(
      "Амаль гатова. Правяраем адказ па слоўніках.",
      { timeout: 4000 },
    );
  }
  const answer = panel.getByTestId("ai-answer");
  await expect(answer).toBeVisible({ timeout: 10_000 });
  await expect(answer).toHaveAttribute("data-cached", first ? "false" : "true");
  await expect(answer).toContainText("паланізм");
  await expect(answer).toContainText("сярэдняя");
  await expect(answer).toContainText("ШІ можа памыляцца. Факты вышэй узятыя са слоўнікаў.");
  await expect(answer.getByRole("link", { name: "месца" }).first()).toBeVisible();
  await expect(answer.getByTestId("unverified")).toContainText("мейсцовасьць");
  await expect(answer.getByTestId("unverified")).toContainText("няма ў слоўніках");
  await shoot(page, "11-ai-done");

  // Reopening uses what is already loaded.
  await panel.getByRole("button", { name: "Схаваць разбор" }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: "Разабраць з ШІ" }).click();
  await expect(page.getByTestId("ai-answer")).toBeVisible({ timeout: 1000 });
  expect(aiCalls).toHaveLength(1);

  // After a reload the stored answer arrives without any loader.
  await page.reload();
  await expect(page.getByTestId("not-found")).toBeVisible();
  let loaderSeen = false;
  await page.exposeFunction("sawLoader", () => {
    loaderSeen = true;
  });
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="ai-loader"]')) {
        (window as unknown as { sawLoader: () => void }).sawLoader();
      }
    }).observe(document.body, { subtree: true, childList: true });
  });
  await page.getByRole("button", { name: "Разабраць з ШІ" }).click();
  await expect(page.getByTestId("ai-answer")).toHaveAttribute("data-cached", "true", {
    timeout: 2000,
  });
  expect(loaderSeen).toBe(false);

  const check = await request.get(`${API}/api/check`, { params: { q: "мейсца" } });
  expect((await check.json()).ai_cached).toEqual({
    likely_origin: "polonism",
    suggestion: "месца",
  });
});

test.describe("AI errors", () => {
  test.use({ allowErrors: [/Failed to load resource/] });

  for (const [code, headers, message, retry] of [
    [502, {}, "Не атрымалася атрымаць разбор.", true],
    [503, {}, "Разбор ШІ пакуль недаступны.", true],
    [429, { "Retry-After": "600" }, "Сёння разборы ШІ скончыліся для ўсіх. Паспрабуйце заўтра.", false],
  ] as const) {
    test(`status ${code}`, async ({ page }) => {
      await page.route(`${API}/api/ai-analyze`, (route) =>
        route.fulfill({
          status: code,
          headers: { ...headers, ...CORS },
          json: { detail: "x" },
        }),
      );
      await page.goto(`/w/${encodeURIComponent("ровар")}`);
      await page.getByRole("button", { name: "Разабраць з ШІ" }).click();
      await expect(page.getByTestId("ai-panel").getByRole("alert")).toContainText(message);
      await expect(page.getByRole("button", { name: "Паспрабаваць яшчэ раз" })).toHaveCount(
        retry ? 1 : 0,
      );
    });
  }
});

test.describe("weekly AI credits", () => {
  test.use({ allowErrors: [/Failed to load resource/] });

  const resetsAt = "2026-12-07T00:00:00Z";

  test("a new breakdown spends one, a stored one is free", async ({ page }) => {
    // A word per project, so each one asks the (fake) model.
    const word = test.info().project.name === "mobile" ? "горад" : "рабіць";
    await page.goto(`/w/${encodeURIComponent(word)}`);
    const note = page.getByTestId("ai-credits").locator("visible=true");
    await expect(note).toHaveText(/^Засталося \d+ з 10 на гэтым тыдні$/);
    const before = Number((await note.textContent())!.match(/\d+/)![0]);
    await page.getByRole("button", { name: "Разабраць з ШІ" }).locator("visible=true").click();
    await expect(page.getByTestId("ai-answer")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Схаваць разбор" }).click();
    await expect(note).toHaveText(`Засталося ${before - 1} з 10 на гэтым тыдні`);
    // The answer is stored now, so it no longer costs anything.
    await page.reload();
    await expect(note).toHaveText("Гатовы разбор, у ліміт не лічыцца");
  });

  test("with none left, only stored answers open", async ({ page }) => {
    await page.route(`${API}/api/ai-credits`, (route) =>
      route.fulfill({
        headers: CORS,
        json: { enabled: true, limit: 10, remaining: 0, resets_at: resetsAt },
      }),
    );
    await page.goto(`/w/${encodeURIComponent("сьнег")}`);
    const button = page.getByRole("button", { name: "Разабраць з ШІ" }).locator("visible=true");
    await expect(button).toBeDisabled();
    await expect(page.getByTestId("ai-credits").locator("visible=true")).toHaveText(
      "Разборы на гэты тыдзень скончыліся. Новыя будуць у панядзелак.",
    );
    await shoot(page, "14-no-credits");
    // «мейсца» has a stored answer from the first test in this file.
    await page.goto(`/w/${encodeURIComponent("мейсца")}`);
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.getByTestId("ai-answer")).toHaveAttribute("data-cached", "true");
  });

  test("running out while asking disables the button", async ({ page }) => {
    await page.route(`${API}/api/ai-analyze`, (route) =>
      route.fulfill({
        status: 429,
        headers: { "Retry-After": "3600", ...CORS },
        json: {
          detail: "no_credits",
          credits: { enabled: true, limit: 10, remaining: 0, resets_at: resetsAt },
        },
      }),
    );
    await page.goto(`/w/${encodeURIComponent("сьнег")}`);
    await page.getByRole("button", { name: "Разабраць з ШІ" }).locator("visible=true").click();
    await expect(page.getByTestId("ai-panel").getByRole("alert")).toContainText(
      "Разборы на гэты тыдзень скончыліся.",
    );
    await page.getByRole("button", { name: "Схаваць разбор" }).click();
    await expect(
      page.getByRole("button", { name: "Разабраць з ШІ" }).locator("visible=true"),
    ).toBeDisabled();
  });

  test("the server keeps no addresses", async () => {
    // Visitor identities are hashes; checked here against the real tables.
    sql("DO $$ BEGIN IF EXISTS (SELECT 1 FROM ai_credits WHERE subject LIKE '%127.0.0.1%') OR EXISTS (SELECT 1 FROM search_hits WHERE visitor LIKE '%127.0.0.1%') THEN RAISE 'address stored'; END IF; END $$");
  });
});
