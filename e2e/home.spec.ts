import { test, expect } from "@playwright/test";

test("signed-out home is the landing with the KinVue lockup", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Same film\./ })).toBeVisible();
  await expect(page.getByRole("link", { name: "KinVue", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});
