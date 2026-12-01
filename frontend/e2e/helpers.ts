import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { expect, test as base, type Page } from "@playwright/test";

export const API = "http://localhost:8100";
export const SHOTS = process.env.SHOTS_DIR ?? path.join("test-results", "screens");

/** Fails a test on page errors or unexpected console errors. */
export const test = base.extend<{ consoleErrors: string[]; allowErrors: RegExp[] }>({
  allowErrors: [[], { option: true }],
  consoleErrors: [
    async ({ page, allowErrors }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      expect(errors.filter((e) => !allowErrors.some((r) => r.test(e)))).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Run SQL against the end-to-end database (see start-backend.sh). */
export function sql(statement: string): void {
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "db", "psql", "-q", "-U", "krynica", "-d", "krynica_e2e", "-c", statement],
    { cwd: path.join(import.meta.dirname, "..", "..", "backend"), stdio: "pipe" },
  );
}

/** CORS headers for responses faked in the browser. */
export const CORS = {
  "Access-Control-Allow-Origin": "http://localhost:3100",
  "Access-Control-Expose-Headers": "Retry-After",
};

export function isMobile(page: Page): boolean {
  return page.viewportSize()!.width < 768;
}

export async function search(page: Page, word: string) {
  await page.getByRole("textbox", { name: "Слова" }).fill(word);
}

export function status(page: Page, standard: "official" | "classical") {
  return page.getByTestId(`status-${standard}`).first();
}

/** Full-page screenshot once fonts and motion have settled; also checks for sideways scroll. */
export async function shoot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `horizontal overflow on ${name}`).toBeLessThanOrEqual(0);
  mkdirSync(SHOTS, { recursive: true });
  const size = isMobile(page) ? "390x844" : "1280x900";
  await page.screenshot({ path: path.join(SHOTS, `${name}-${size}.png`), fullPage: true });
}
