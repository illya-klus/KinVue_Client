import { defineConfig, devices } from "@playwright/test";

// PLAYWRIGHT_PORT avoids silently reusing an unrelated app that already listens
// on :3000. PLAYWRIGHT_CHANNEL (for example "chrome") runs an installed browser
// when the bundled Playwright browser is not downloaded on this machine.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: process.env.CI
          ? `pnpm start -p ${port}`
          : `pnpm dev -p ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
