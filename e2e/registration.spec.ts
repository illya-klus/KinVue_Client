import { expect, test } from "@playwright/test";

const api = "http://localhost:4000/api";

test("registration sends normalized identity fields and returns to sign in", async ({
  page,
}) => {
  let registrationBody: Record<string, unknown> | null = null;

  await page.route(api + "/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { message: "No session" } }),
  );
  await page.route(api + "/auth/register", async (route) => {
    expect(route.request().method()).toBe("POST");
    registrationBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 201, json: { status: "PENDING" } });
  });

  await page.goto("/register");
  await page.getByLabel("Email").fill("alice@example.test");
  await page.getByLabel("Username").fill(" Alice_1 ");
  await page.getByLabel("Name", { exact: true }).fill(" Alice Example ");
  await page.getByLabel("Password", { exact: true }).fill("long-password-123");
  await page.getByLabel("Repeat password").fill("long-password-123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(registrationBody).toEqual({
    email: "alice@example.test",
    username: "alice_1",
    displayName: "Alice Example",
    password: "long-password-123",
  });
});

test("registration shows a taken username on the field and keeps the input", async ({ page }) => {
  await page.route(api + "/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { message: "No session" } }),
  );
  await page.route(api + "/auth/register", (route) =>
    route.fulfill({ status: 409, json: { statusCode: 409, message: "Username is already taken" } }),
  );
  await page.goto("/register");
  await page.getByLabel("Email").fill("alice@example.test");
  await page.getByLabel("Username").fill("alice_1");
  await page.getByLabel("Name", { exact: true }).fill("Alice");
  await page.getByLabel("Password", { exact: true }).fill("long-password-123");
  await page.getByLabel("Repeat password").fill("long-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("That username is already taken.")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toHaveValue("alice@example.test");
  await expect(page).toHaveURL(/\/register$/);
});
