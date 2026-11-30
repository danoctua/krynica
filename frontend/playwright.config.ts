import { defineConfig, devices } from "@playwright/test";

// Ports of their own, so the tests never talk to a development server.
const API_PORT = 8100;
const WEB_PORT = 3100;
const API = `http://localhost:${API_PORT}`;
const WEB = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // One database and one AI cache are shared, and some tests depend on what is cached.
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: WEB, trace: "retain-on-failure", locale: "be-BY" },
  projects: [
    {
      name: "mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: [
    {
      command: "./e2e/start-backend.sh",
      url: `${API}/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_PORT: String(WEB_PORT) },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: `pnpm build && pnpm start --port ${WEB_PORT}`,
      url: `${WEB}/about`,
      env: {
        NEXT_PUBLIC_API_URL: API,
        BACKEND_API_URL: API,
        NEXT_PUBLIC_SITE_URL: WEB,
        CACHE_ENABLED: "false",
      },
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
