import { expect, test } from "@playwright/test";

const api = "http://localhost:4000/api";

// Regression: the decorative Hall behind empty states bled 40 px past a phone screen,
// widening the layout viewport to 414 px (horizontal scroll on /watchlist, /scheduled, /friends).
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("empty states fit a 390 px phone without horizontal scroll", async ({ page }) => {
  await page.route(api + "/auth/refresh", (r) => r.fulfill({ json: { accessToken: "test-token" } }));
  await page.route(api + "/watchlist", (r) => r.fulfill({ json: { items: [] } }));
  await page.route(api + "/scheduled-rooms", (r) => r.fulfill({ json: { items: [] } }));
  await page.route(api + "/friends?**", (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  for (const [path, text] of [
    ["/watchlist", "Nothing saved yet"],
    ["/friends", "No friends yet"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(text)).toBeVisible();
    const widths = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      vw: window.innerWidth,
    }));
    expect(widths, path).toEqual({ doc: 390, vw: 390 });
  }
});

// D9 (QA-FINAL, axe at 390): names must contain the visible text (WCAG 2.5.3),
// the logo keeps a 44 px target, and the genre input shows focus.
test("account button and live tiles say what they show; logo keeps its target at 390 px", async ({
  page,
}) => {
  await page.route(api + "/auth/refresh", (r) => r.fulfill({ json: { accessToken: "test-token" } }));
  await page.route(api + "/users/me", (r) =>
    r.fulfill({ json: { userId: "u-1", username: "olena_k", displayName: "Олена 🎬 Коваль" } }),
  );
  await page.route(api + "/friends?**", (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route(api + "/users/search?**", (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.goto("/users/search");
  const account = page.getByRole("button", { name: "Account, ОК" });
  await expect(account).toBeVisible();
  // Emoji are not initials and never get cut in half (surrogate pairs).
  await expect(account).toHaveText("ОК");

  const logo = page.getByRole("link", { name: "KinVue home" }).last();
  const box = await logo.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test("live tile has no aria-label that hides its visible text", async ({ page }) => {
  await page.route(api + "/auth/refresh", (r) => r.fulfill({ json: { accessToken: "test-token" } }));
  await page.route(api + "/rooms/public", (r) =>
    r.fulfill({
      json: {
        items: ["m-1", "m-2", "m-3"].map((movieId, i) => ({ id: `r-${i}`, movieId, memberCount: 3, status: "ACTIVE" })),
      },
    }),
  );
  await page.route(api + "/movies/*", (r) => {
    const id = new URL(r.request().url()).pathname.split("/").pop();
    return r.fulfill({ json: { movieId: id, title: "Тіні 🎬" } });
  });
  await page.goto("/");
  const tile = page.locator(".tile.live").first();
  await expect(tile).toBeVisible();
  await expect(tile).not.toHaveAttribute("aria-label", /.*/);
  await expect(tile).toHaveAccessibleName("Join Live Тіні 🎬");
  await expect(tile).toHaveAccessibleDescription("3 of 20 seats");
});

test("the genre input shows its own focus ring at 390 px", async ({ page }) => {
  await page.route(api + "/auth/refresh", (r) => r.fulfill({ json: { accessToken: "test-token" } }));
  await page.route(api + "/users/me", (r) =>
    r.fulfill({ json: { userId: "u-1", username: "olena_k", displayName: "Olena", favoriteGenres: [] } }),
  );
  await page.goto("/profile");
  const input = page.getByRole("textbox", { name: "Add a genre" });
  await input.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  const style = await input.evaluate((el) => {
    const s = getComputedStyle(el);
    return { outline: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
  });
  expect(style.outline !== "none" && style.width >= 2 ? true : style.shadow !== "none").toBe(true);
});
