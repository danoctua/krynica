import { API, expect, isMobile, search, shoot, status, test } from "./helpers";

test("home page offers examples and asks nothing of the API", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => r.url().startsWith(API) && calls.push(r.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ці ёсць такое слова?");
  await expect(page.getByRole("textbox", { name: "Слова" })).toHaveAttribute(
    "placeholder",
    "Напрыклад, ровар",
  );
  await expect(page.getByRole("radio")).toHaveText(["Усе", "Афіцыйны", "Клясычны"]);
  for (const word of ["роварамі", "сьнег", "велосипед", "мейсца"]) {
    await expect(page.getByRole("link", { name: new RegExp(`^${word}`) })).toBeVisible();
  }
  await shoot(page, "01-home");
  expect(calls).toEqual([]);
});

test("typing a word form shows its lemma with both ticks", async ({ page }) => {
  await page.goto("/");
  await search(page, "роварамі");
  const card = page.getByTestId("word-card");
  await expect(card.getByRole("heading", { level: 1 })).toHaveText("ро́вар");
  await expect(card).toContainText("Вы шукалі форму «роварамі».");
  await expect(card).toContainText("Па-руску: велосипед.");
  await expect(status(page, "official")).toHaveAttribute("data-status", "yes");
  await expect(status(page, "official")).toContainText("ёсць");
  await expect(status(page, "classical")).toHaveAttribute("data-status", "yes");
  await expect(page.getByTestId("sources")).toContainText("СБМ-2012");
  await expect(page.getByTestId("sources")).toContainText("Клясычны (2005)");
  await expect(page).toHaveURL(`/w/${encodeURIComponent("роварамі")}`);
  if (!isMobile(page)) {
    await expect(page.getByTestId("forms")).toContainText("ровару");
    // Sources come above the forms.
    const sources = (await page.getByTestId("sources").boundingBox())!;
    expect((await page.getByTestId("forms").boundingBox())!.y).toBeGreaterThan(sources.y);
  }
  else await expect(page.getByTestId("forms")).toBeHidden();
  await shoot(page, "02-rovarami");
});

test("a classical word bridges to the official spelling and back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^сьнег/ }).click();
  await expect(status(page, "official")).toHaveAttribute("data-status", "no");
  await expect(status(page, "official")).toContainText("няма");
  await expect(status(page, "classical")).toHaveAttribute("data-status", "yes");
  const bridge = page.getByTestId("bridge");
  await expect(bridge).toContainText("У афіцыйным правапісе");
  await shoot(page, "03-snieh");

  await bridge.getByRole("link").click();
  await expect(page).toHaveURL(`/w/${encodeURIComponent("снег")}`);
  await expect(status(page, "official")).toHaveAttribute("data-status", "yes");
  await expect(page.getByTestId("bridge")).toContainText("У клясычным правапісе");
  await expect(page.getByTestId("bridge")).toContainText("сьнег");
  // «снег» is a Russian word too.
  await expect(page.getByTestId("ru-card")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`/w/${encodeURIComponent("сьнег")}`);
  await expect(page.getByRole("textbox", { name: "Слова" })).toHaveValue("сьнег");
  await expect(status(page, "official")).toHaveAttribute("data-status", "no");
  await page.goForward();
  await expect(page.getByRole("textbox", { name: "Слова" })).toHaveValue("снег");
});

test("a Russian word lists equivalents in both standards", async ({ page }) => {
  await page.goto("/");
  await search(page, "велосипед");
  const official = page.getByTestId("ru-official");
  await expect(official.getByRole("link")).toHaveCount(2);
  await expect(official).toContainText("веласіпе́д");
  await expect(official).toContainText("РБС");
  const classical = page.getByTestId("ru-classical");
  await expect(classical.getByRole("link", { name: /вэлясыпэд/ })).toContainText(
    "паводле правілаў",
  );
  await expect(classical.getByRole("link", { name: /ро́вар/ })).toContainText("РБС");
  await shoot(page, "04-velosiped");
  await official.getByRole("link", { name: /ро́вар/ }).click();
  await expect(page.getByTestId("word-card")).toBeVisible();
});

test("legacy, nonstandard and apostrophe words", async ({ page }) => {
  await page.goto("/");
  await search(page, "аўдыёсістэма");
  await expect(status(page, "official")).toContainText("толькі да 2008");
  await shoot(page, "05-legacy");
  await search(page, "супермэнам");
  await expect(status(page, "official")).toContainText("ненарматыўна");
  await expect(page.getByTestId("word-card")).toContainText(
    "Вы шукалі ненарматыўную форму «супермэнам».",
  );
  await search(page, "сям’я");
  await expect(page.getByTestId("word-card").first()).toBeVisible();
  await expect(page).toHaveURL(`/w/${encodeURIComponent("сям'я")}`);
});

test("the orthography filter never hides a status", async ({ page }) => {
  await page.goto(`/w/${encodeURIComponent("ровар")}`);
  const sources = page.getByTestId("sources");
  await expect(sources).toContainText("Клясычны (2005)");
  for (const [mode, shown, hidden] of [
    ["Афіцыйны", "СБМ-2012", "Клясычны (2005)"],
    ["Клясычны", "Клясычны (2005)", "СБМ-2012"],
  ]) {
    await page.getByRole("radio", { name: mode }).click();
    await expect(page.getByRole("radio", { name: mode })).toBeChecked();
    await expect(sources).toContainText(shown);
    await expect(sources).not.toContainText(hidden);
    await expect(status(page, "official")).toBeVisible();
    await expect(status(page, "classical")).toBeVisible();
  }
});

test("clearing, invalid input and going home", async ({ page }) => {
  await page.goto(`/w/${encodeURIComponent("ровар")}`);
  await page.getByRole("button", { name: "Ачысціць" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ці ёсць такое слова?");
  await search(page, "bicycle");
  await expect(page.getByRole("status")).toHaveText("Увядзіце адно слова кірыліцай.");
  await search(page, "ровар");
  await expect(page.getByTestId("word-card")).toBeVisible();
  // Inside Telegram there is no header; on the web the brand leads home.
  await page.getByRole("link", { name: "крыніца" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox", { name: "Слова" })).toHaveValue("");
});

test("share copies the word address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/w/${encodeURIComponent("ровар")}`);
  await page.getByRole("button", { name: "Падзяліцца" }).click();
  await expect(page.getByRole("button", { name: "Спасылка скапіяваная" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`http://localhost:3100/w/${encodeURIComponent("ровар")}`);
});

test("a skeleton appears only when the lookup is slow", async ({ page }) => {
  let delay = 0;
  await page.route(`${API}/api/check**`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.continue();
  });
  await page.goto("/");
  await search(page, "ровар");
  await expect(page.getByTestId("word-card")).toBeVisible();
  delay = 1500;
  await search(page, "планета");
  await expect(page.getByTestId("skeleton")).toBeVisible();
  await shoot(page, "06-skeleton");
  await expect(page.getByTestId("word-card")).toContainText("плане́та");
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
});

test.describe("backend unreachable", () => {
  test.use({ allowErrors: [/Failed to load resource/] });

  test("shows an error with a retry", async ({ page }) => {
    let broken = true;
    await page.route(`${API}/api/check**`, (route) =>
      broken ? route.abort() : route.continue(),
    );
    await page.goto("/");
    await search(page, "ровар");
    const failure = page.getByRole("alert").filter({ hasText: "Не атрымалася праверыць слова." });
    await expect(failure).toBeVisible({ timeout: 15_000 });
    broken = false;
    await page.getByRole("button", { name: "Паспрабаваць яшчэ раз" }).click();
    await expect(page.getByTestId("word-card")).toBeVisible();
  });
});

test("keyboard reaches the input, filter, share and AI action with a visible focus", async ({
  page,
}) => {
  await page.goto(`/w/${encodeURIComponent("мейсца")}`);
  await expect(page.getByTestId("not-found")).toBeVisible();
  const wanted = ["input", "radio:Усе", "button:Падзяліцца", "button:Разабраць з ШІ"];
  const seen: string[] = [];
  for (let i = 0; i < 16 && seen.length < wanted.length; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      // The search input shows its ring on the surrounding box.
      const ringed = el.tagName === "INPUT" ? (el.closest("form") as HTMLElement) : el;
      const style = getComputedStyle(ringed);
      const name =
        el.tagName === "INPUT"
          ? "input"
          : `${el.getAttribute("role") ?? el.tagName.toLowerCase()}:${el.textContent?.trim()}`;
      return { name, ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2 };
    });
    if (wanted.includes(focus.name)) {
      expect(focus.ring, `focus ring on ${focus.name}`).toBe(true);
      seen.push(focus.name);
    }
    // One ring only: the input draws none inside its box.
    if (focus.name === "input") {
      await expect(page.getByRole("textbox")).toHaveCSS("outline-style", "none");
    }
  }
  expect(seen).toEqual(wanted);
  // Arrow keys move within the filter.
  await page.getByRole("radio", { name: "Усе" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Афіцыйны" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Афіцыйны" })).toBeFocused();
});

test("tap targets are at least 44px", async ({ page }) => {
  await page.goto(`/w/${encodeURIComponent("сьнег")}`);
  await expect(page.getByTestId("word-card")).toBeVisible();
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("a, button, input")]
      .filter((el) => el.offsetParent !== null && !el.closest("footer"))
      .map((el) => {
        const box = el.getBoundingClientRect();
        // A stretched ::after counts towards the target.
        const after = getComputedStyle(el, "::after");
        const extra = after.content !== "none" ? -2 * parseFloat(after.top || "0") : 0;
        return { text: el.textContent?.trim() || el.id, height: box.height + extra };
      })
      .filter((el) => el.height < 43.5),
  );
  expect(small).toEqual([]);
});

test("about page lists sources and licences", async ({ page }) => {
  await page.goto("/about");
  for (const text of ["CC BY-SA 4.0", "CC BY-SA 3.0", "verbum.by", "taraskevizer", "pymorphy3"]) {
    await expect(page.getByRole("main")).toContainText(text);
  }
  await shoot(page, "07-about");
});

test("reduced motion still shows results", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await search(page, "ровар");
  await expect(page.getByTestId("word-card")).toBeVisible();
  await expect(page.getByTestId("word-card")).toHaveCSS("opacity", "1");
});
