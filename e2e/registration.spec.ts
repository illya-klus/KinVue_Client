import { expect, test, type Page } from "@playwright/test";

const api = "http://localhost:4000/api";

async function anonymous(page: Page) {
  await page.route(api + "/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { code: "UNAUTHENTICATED", message: "Authentication required" } }),
  );
}

async function fillForm(page: Page, values: Partial<Record<string, string>> = {}) {
  await page.getByLabel("Email").fill(values.email ?? "alice@example.test");
  await page.getByLabel("Username").fill(values.username ?? "alice_1");
  await page.getByLabel("Name", { exact: true }).fill(values.name ?? "Alice");
  await page.getByLabel("Password", { exact: true }).fill("long-password-123");
  await page.getByLabel("Repeat password").fill("long-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
}

test("registration signs in right away and lands on Home without a second form (D3)", async ({
  page,
  context,
}) => {
  await anonymous(page);
  let registrationBody: Record<string, unknown> | null = null;
  let loginBody: Record<string, unknown> | null = null;
  await page.route(api + "/auth/register", async (route) => {
    expect(route.request().method()).toBe("POST");
    registrationBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 201, json: { userId: "u-1", status: "ACTIVE" } });
  });
  await page.route(api + "/auth/login", async (route) => {
    loginBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      json: { accessToken: "after-register-access" },
      headers: {
        "set-cookie":
          "kinvue_refresh=fresh-cookie; Path=/api/auth; Max-Age=2592000; HttpOnly; SameSite=Strict",
      },
    });
  });

  await page.goto("/register");
  await fillForm(page, { username: " Alice_1 ", name: " Олена 🎬 " });

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Tonight" })).toBeVisible();
  expect(registrationBody).toEqual({
    email: "alice@example.test",
    username: "alice_1",
    displayName: "Олена 🎬",
    password: "long-password-123",
  });
  expect(loginBody).toEqual({ email: "alice@example.test", password: "long-password-123" });
  expect(
    (await context.cookies()).some((c) => c.name === "kinvue_refresh" && c.httpOnly),
  ).toBe(true);
  await expect(page.getByText("Sign in to continue")).toHaveCount(0);

  // A signed-in person who goes Back or opens /register or /login lands on Home.
  // /register was replaced in history, so Back never shows the empty form.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/register/);
  await page.goto("/");
  await page.unroute(api + "/auth/refresh");
  await page.route(api + "/auth/refresh", (route) =>
    route.request().headers()["cookie"]?.includes("kinvue_refresh=fresh-cookie")
      ? route.fulfill({ json: { accessToken: "restored-access" } })
      : route.fulfill({ status: 401, json: { code: "UNAUTHENTICATED", message: "Authentication required" } }),
  );
  for (const path of ["/register", "/login"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/$/);
  }
});

test("registration honours a safe returnTo after the automatic sign-in", async ({ page }) => {
  await anonymous(page);
  await page.route(api + "/auth/register", (route) =>
    route.fulfill({ status: 201, json: { userId: "u-1", status: "ACTIVE" } }),
  );
  await page.route(api + "/auth/login", (route) =>
    route.fulfill({ json: { accessToken: "after-register-access" } }),
  );
  await page.goto("/register?returnTo=%2Fwatchlist");
  await fillForm(page);
  await expect(page).toHaveURL(/\/watchlist$/);
});

test("if the automatic sign-in fails the account still exists and the person goes to Sign in", async ({
  page,
}) => {
  await anonymous(page);
  await page.route(api + "/auth/register", (route) =>
    route.fulfill({ status: 201, json: { userId: "u-1", status: "ACTIVE" } }),
  );
  await page.route(api + "/auth/login", (route) =>
    route.fulfill({ status: 429, json: { code: "RATE_LIMITED", message: "Too many requests" } }),
  );
  await page.goto("/register");
  await fillForm(page);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Account created. Sign in to continue.")).toBeVisible();
});

for (const { reason, message, field, other } of [
  { reason: "EMAIL_TAKEN", message: "That email is already registered", field: "Email", other: "Username" },
  { reason: "USERNAME_TAKEN", message: "That username is already taken", field: "Username", other: "Email" },
]) {
  test(`a real 409 ${reason} body marks the ${field} field and keeps the input (D1)`, async ({ page }) => {
    await anonymous(page);
    await page.route(api + "/auth/register", (route) =>
      route.fulfill({
        status: 409,
        json: { code: "CONFLICT", reason, message, requestId: "req-1" },
      }),
    );
    await page.goto("/register");
    await fillForm(page);
    await expect(page.getByText(`${message}.`)).toBeVisible();
    await expect(page.getByLabel(field)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel(other)).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel(field)).toBeFocused();
    await expect(page.getByLabel("Email")).toHaveValue("alice@example.test");
    await expect(page).toHaveURL(/\/register$/);
  });
}

test("a 409 without a known reason falls back to the generic banner", async ({ page }) => {
  await anonymous(page);
  await page.route(api + "/auth/register", (route) =>
    route.fulfill({
      status: 409,
      json: { code: "CONFLICT", message: "Request conflicts with current state" },
    }),
  );
  await page.goto("/register");
  await fillForm(page);
  await expect(page.getByText("That email or username is already taken.")).toBeVisible();
});
