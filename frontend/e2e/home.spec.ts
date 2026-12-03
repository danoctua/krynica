// Word of the day and popular searches, rendered on the server from the real API.
import { API, expect, shoot, sql, test } from "./helpers";

test("the word of the day opens its card", async ({ page, request }) => {
  const day = await (await request.get(`${API}/api/word-of-day`)).json();
  await page.goto("/");
  const block = page.getByTestId("word-of-day");
  await expect(block.getByRole("heading", { name: "Слова дня" })).toBeVisible();
  await expect(block.getByRole("link")).toContainText(day.result.lemma);
  await block.getByRole("link").click();
  await expect(page).toHaveURL(`/w/${encodeURIComponent(day.result.key)}`);
  await expect(page.getByTestId("word-card").first()).toBeVisible();
  // Back home, the block comes back without a full page load.
  await page.goBack();
  await expect(page.getByTestId("word-of-day")).toContainText(day.result.lemma);
});

test.describe("word of the day spelling", () => {
  const choose = (key: string) =>
    sql(
      `INSERT INTO word_of_day (day, key) VALUES ((now() AT TIME ZONE 'UTC')::date, '${key}') ` +
        "ON CONFLICT (day) DO UPDATE SET key = EXCLUDED.key",
    );
  test.afterAll(() => sql("TRUNCATE word_of_day"));

  test("shows official spelling in official and all modes, without brackets", async ({ page }) => {
    choose("снег");
    for (const url of ["/", "/?mode=all"]) {
      await page.goto(url);
      const block = page.getByTestId("word-of-day");
      await expect(block.getByRole("link")).toContainText("сне́г");
      await expect(block).not.toContainText("кл.");
      await expect(block).not.toContainText("сьнег");
      await expect(block).not.toContainText("афіцыйны");
    }
    await shoot(page, "16-word-of-day-pair");
  });

  test("shows classical spelling with official definition when classical mode is on", async ({
    page,
  }) => {
    choose("снег");
    await page.goto("/?mode=classical");
    const block = page.getByTestId("word-of-day");
    await expect(block.getByRole("link")).toContainText("сьнег");
    await expect(block).not.toContainText("сне́г");
    await expect(block).not.toContainText("кл.");
    await block.getByRole("link").click();
    await expect(page).toHaveURL(`/w/${encodeURIComponent("сьнег")}?mode=official`);
  });

  test("one spelling for both is shown once", async ({ page }) => {
    choose("ровар");
    await page.goto("/");
    await expect(page.getByTestId("word-of-day")).toContainText("ро́вар");
    await expect(page.getByTestId("word-of-day")).not.toContainText("кл.");
  });
});

test.describe("popular searches", () => {
  test.afterEach(() => sql("TRUNCATE search_hits"));

  test("are listed once three visitors found a word", async ({ page, request }) => {
    sql("TRUNCATE search_hits");
    const seen = async (word: string, visitors: number) => {
      for (let n = 1; n <= visitors; n++) {
        const response = await request.post(`${API}/api/hits`, {
          data: { q: word },
          // Uvicorn trusts forwarded addresses from localhost, so each is a different visitor.
          headers: { "X-Forwarded-For": `10.9.${n}.1` },
        });
        expect(response.status()).toBe(204);
      }
    };
    await seen("роварамі", 4);
    await seen("велосипеды", 3);
    await seen("сьнег", 3);
    await seen("месца", 2);
    await seen("мейсца", 5);
    await page.goto("/");
    const list = page.getByTestId("popular");
    await expect(list.getByRole("heading")).toHaveText("Папулярнае за тыдзень");
    await expect(list.getByRole("link")).toHaveText([
      /^ро́вар\s*абодва правапісы$/,
      /^велосипе́д\s*па-руску$/,
      /^сьнег\s*клясычны$/,
    ]);
    await expect(page.getByTestId("examples")).toHaveCount(0);
    await shoot(page, "15-home-popular");
  });

  test("a word counts after a pause or a click, once", async ({ page }) => {
    const reports: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/hits")) reports.push(JSON.parse(r.postData()!).q);
    });
    await page.goto("/");
    const box = page.getByRole("textbox", { name: "Слова" });
    // Shown for under 1.5 s, then replaced: not counted.
    await box.fill("снег");
    await expect(page.getByTestId("word-card").first()).toBeVisible();
    await page.waitForTimeout(600);
    await box.fill("ровар");
    await expect(page.getByTestId("word-card").first()).toContainText("ро́вар");
    expect(reports).toEqual([]);
    await page.waitForTimeout(1700);
    expect(reports).toEqual(["ровар"]);
    // Enter on a word already counted sends nothing more.
    await box.press("Enter");
    await page.waitForTimeout(300);
    expect(reports).toEqual(["ровар"]);
    // A link the visitor follows from a result counts straight away.
    await page.getByTestId("bridge").or(page.getByTestId("forms")).first().waitFor({ state: "attached" });
    await box.fill("сьнег");
    await page.getByTestId("word-card").first().getByRole("link", { name: /сне́г/ }).click();
    await expect.poll(() => reports.at(-1), { timeout: 1000 }).toBe("снег");
  });

  test("the site's own suggestions on the home page are not counted", async ({ page }) => {
    const reports: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/hits")) reports.push(JSON.parse(r.postData()!).q);
    });
    await page.goto("/");
    await page.getByTestId("word-of-day").getByRole("link").click();
    await expect(page.getByTestId("word-card").first()).toBeVisible();
    await page.waitForTimeout(1800);
    await page.goBack();
    await page.getByTestId("examples").getByRole("link", { name: /^роварамі/ }).click();
    await expect(page.getByTestId("word-card").first()).toBeVisible();
    await page.waitForTimeout(1800);
    expect(reports).toEqual([]);
    // Typing a word afterwards still counts.
    await page.getByRole("textbox", { name: "Слова" }).fill("планета");
    await expect.poll(() => reports, { timeout: 3000 }).toEqual(["планета"]);
  });
});
