import { test, expect } from "@playwright/test";

/**
 * Phase 29 journey placeholders — expand when full stack is wired in CI.
 */
const journeys = [
  "edit profile",
  "user search",
  "friend request and accept",
  "admin creates and publishes movie",
  "user searches movie",
  "watchlist",
  "notification friend + room invite",
];

for (const name of journeys) {
  test(`journey: ${name}`, async ({ page }) => {
    if (process.env.E2E_STACK !== "1") {
      test.skip();
    }
    await page.goto("/");
    await expect(page.getByRole("link", { name: "KinVue", exact: true }).first()).toBeVisible();
  });
}
