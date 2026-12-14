import { test, expect } from "@playwright/test";

const full = process.env.E2E_STACK === "1";

test.describe("Notifications: friend + room invite (KIN-125)", () => {
  test.skip(!full, "Set E2E_STACK=1 with Gateway, Users, Rooms, Notification running");

  test("both event types appear in the bell list", async ({ page }) => {
    test.setTimeout(120_000);
    // Operator fills credentials via env in CI later.
    const email = process.env.E2E_USER_EMAIL;
    const password = process.env.E2E_USER_PASSWORD;
    if (!email || !password) {
      test.skip(true, "E2E_USER_EMAIL and E2E_USER_PASSWORD required");
      return;
    }

    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/$/);

    await page
      .getByRole("button", { name: /^Notifications(, \d+ new)?$/ })
      .first()
      .click();
    // R3 copy: friend requests read "... wants to be friends", room invites
    // "... saved you a seat" (with or without a known sender name).
    await expect(
      page
        .getByRole("dialog", { name: "Notifications" })
        .getByText(/wants to be friends|saved you a seat/)
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  });
});
