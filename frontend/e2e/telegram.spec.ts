// The Mini App, driven the way Telegram drives it: launch parameters in the URL hash,
// calls to the app's host recorded, host events delivered to the page.
import { expect, search, shoot, test } from "./helpers";

type Posted = { type: string; data: Record<string, unknown> };

const LIGHT = {
  bg_color: "#f1f1f4",
  secondary_bg_color: "#ffffff",
  text_color: "#000000",
  hint_color: "#5e6266",
  link_color: "#1c6fb0",
  button_color: "#1c6fb0",
  button_text_color: "#ffffff",
};

function launch(startParam?: string): string {
  const params = new URLSearchParams({
    tgWebAppData: new URLSearchParams({
      auth_date: "1",
      hash: "test",
      signature: "test",
      user: JSON.stringify({ id: 1, first_name: "Test" }),
    }).toString(),
    tgWebAppVersion: "8.0",
    tgWebAppPlatform: "ios",
    tgWebAppThemeParams: JSON.stringify(LIGHT),
  });
  if (startParam) {
    params.set("tgWebAppStartParam", Buffer.from(startParam, "utf8").toString("base64url"));
  }
  return `#${params}`;
}

test.beforeEach(async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "phones only");
  await page.addInitScript(() => {
    const posted: Posted[] = [];
    Object.assign(window, {
      posted,
      TelegramWebviewProxy: {
        postEvent: (type: string, data: string) =>
          posted.push({ type, data: JSON.parse(data || "null") }),
      },
    });
  });
});

const posted = (page: import("@playwright/test").Page, type: string) =>
  page.evaluate(
    (wanted) =>
      (window as unknown as { posted: Posted[] }).posted
        .filter((e) => e.type === wanted)
        .map((e) => e.data),
    type,
  );

test("theme, chrome, MainButton sharing and the start word", async ({ page }) => {
  await page.goto(`/${launch("ровар")}`);
  // startapp opens the word.
  await expect(page).toHaveURL(new RegExp(`/w/${encodeURIComponent("ровар")}`));
  await expect(page.getByTestId("word-card")).toBeVisible();
  // No web header, footer or share button.
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Падзяліцца" })).toHaveCount(0);
  // Theme colours come from Telegram.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(241, 241, 244)");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(page.locator("html")).toHaveAttribute("data-scheme", "light");
  await expect(page.getByTestId("status-official")).toHaveCSS(
    "background-color",
    "rgb(232, 244, 236)",
  );
  await expect
    .poll(async () => (await posted(page, "web_app_setup_main_button")).at(-1))
    .toMatchObject({ text: "Падзяліцца ў чаце", is_visible: true });
  expect(await posted(page, "web_app_ready")).toHaveLength(1);
  await shoot(page, "12-telegram");

  // Pressing the native button opens Telegram's share dialog for the current word.
  await search(page, "снег");
  await expect(page.getByTestId("word-card")).toContainText("сне́г");
  await page.evaluate(() =>
    (
      window as unknown as {
        TelegramGameProxy: { receiveEvent: (type: string, data?: unknown) => void };
      }
    ).TelegramGameProxy.receiveEvent("main_button_pressed"),
  );
  await expect.poll(() => posted(page, "web_app_open_tg_link")).toHaveLength(1);
  const [link] = await posted(page, "web_app_open_tg_link");
  const shared = new URL(`https://t.me${link.path_full}`);
  expect(shared.pathname).toBe("/share/url");
  expect(shared.searchParams.get("url")).toBe(
    `http://localhost:3100/w/${encodeURIComponent("снег")}`,
  );

  // With no word there is nothing to share.
  await page.getByRole("button", { name: "Ачысціць" }).click();
  await expect
    .poll(async () => (await posted(page, "web_app_setup_main_button")).at(-1))
    .toMatchObject({ is_visible: false });
});

test("a plain browser never touches the Telegram SDK", async ({ page }) => {
  await page.goto(`/w/${encodeURIComponent("ровар")}`);
  await expect(page.getByTestId("word-card")).toBeVisible();
  await expect(page.locator("header")).toBeVisible();
  await expect(page.getByRole("button", { name: "Падзяліцца" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { posted: unknown[] }).posted)).toEqual([]);
});
