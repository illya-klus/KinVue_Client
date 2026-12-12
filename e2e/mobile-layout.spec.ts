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
