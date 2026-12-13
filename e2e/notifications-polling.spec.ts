import { expect, test, type Page } from "@playwright/test";

const api = "http://localhost:4000/api";

async function signedIn(page: Page) {
  await page.context().addCookies([
    { name: "kinvue_refresh", value: "c", domain: "localhost", path: "/api/auth", httpOnly: true, sameSite: "Strict" },
  ]);
  await page.route(api + "/auth/refresh", (route) => route.fulfill({ json: { accessToken: "access" } }));
  for (const path of ["/friends?**", "/friend-requests/incoming?**", "/friend-requests/outgoing?**"]) {
    await page.route(api + path, (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  }
}

async function setVisibility(page: Page, state: "visible" | "hidden") {
  await page.evaluate((s) => {
    Object.defineProperty(document, "visibilityState", { value: s, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("bell polls every ~10 s while visible, stops while hidden, refetches on return and focus (D4)", async ({
  page,
}) => {
  await page.clock.install();
  await signedIn(page);
  let calls = 0;
  await page.route(api + "/notifications", (route) => {
    calls += 1;
    return route.fulfill({
      json: {
        unreadCount: 73,
        items: [
          { id: "n1", type: "FRIEND_REQUEST_ACCEPTED", payload: {}, readAt: null, createdAt: new Date(0).toISOString() },
        ],
      },
    });
  });

  await page.goto("/");
  // The badge shows the server's unread total, not the count inside one capped page.
  await expect(page.getByRole("button", { name: "Notifications, 73 new" })).toBeVisible();
  await expect.poll(() => calls).toBeGreaterThanOrEqual(1);
  const start = calls;

  await page.clock.runFor(10_500);
  await expect.poll(() => calls).toBe(start + 1);
  await page.clock.runFor(10_000);
  await expect.poll(() => calls).toBe(start + 2);

  await setVisibility(page, "hidden");
  await page.clock.runFor(120_000);
  expect(calls).toBe(start + 2);

  await setVisibility(page, "visible");
  await expect.poll(() => calls).toBe(start + 3);

  await page.clock.runFor(3_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => calls).toBe(start + 4);
  // A focus right after a fetch does not cause another request.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(500);
  expect(calls).toBe(start + 4);
});

test("a friend action refreshes the bell right away (D4)", async ({ page }) => {
  await page.clock.install();
  await signedIn(page);
  let calls = 0;
  await page.route(api + "/notifications", (route) => {
    calls += 1;
    return route.fulfill({ json: { unreadCount: 0, items: [] } });
  });
  await page.route(api + "/users/search?**", (route) =>
    route.fulfill({
      json: { items: [{ userId: "u-2", username: "olena", displayName: "Олена" }], nextCursor: null },
    }),
  );
  await page.route(api + "/friend-requests", (route) => route.fulfill({ status: 201, json: { id: "fr-1" } }));

  await page.goto("/users/search");
  await expect.poll(() => calls).toBeGreaterThanOrEqual(1);
  await page.getByLabel("Name or username").fill("olena");
  await page.keyboard.press("Enter");
  const before = calls;
  await page.getByRole("button", { name: "Add Олена" }).click();
  await expect.poll(() => calls).toBe(before + 1);
});
