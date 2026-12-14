import { expect, test } from "@playwright/test";

const publicRoomId = "b8c9dbfa-8ec0-4500-a47c-a708d4983332";
const ownerId = "e080c5e5-440e-4140-9617-a526748669d1";
const viewerId = "3f8632a5-0bb2-46e6-8c34-0efad23a4d86";

test("public room list shows only API results and joins the selected room", async ({ page }) => {
  await page.route("http://localhost:4000/api/auth/refresh", route => route.fulfill({json:{accessToken:"test-token"}}));
  await page.route("http://localhost:4000/api/rooms/public", (route) =>
    route.fulfill({
      json: {
        items: [
          { id: publicRoomId, movieId: "movie-1", visibility: "PUBLIC", memberCount: 2 },
        ],
      },
    }),
  );
  await page.route("http://localhost:4000/api/movies/movie-1", (route) =>
    route.fulfill({ json: { movieId: "movie-1", title: "Night of the Test" } }),
  );
  await page.route(`http://localhost:4000/api/rooms/${publicRoomId}/members`, (route) =>
    route.fulfill({
      json: {
        roomId: publicRoomId,
        movieId: "movie-1",
        visibility: "PUBLIC",
        ownerId,
        currentUserRole: "VIEWER",
        members: [
          { userId: ownerId, role: "OWNER", presence: "ONLINE" },
          { userId: viewerId, role: "VIEWER", presence: "ONLINE" },
        ],
      },
    }),
  );

  await page.goto("/rooms");
  await expect(page.getByRole("heading", { name: "Live now" })).toBeVisible();
  const join = page.getByRole("link", { name: "Join Live Night of the Test" });
  await expect(join).toHaveAccessibleDescription("2 of 20 seats");
  await expect(join).toHaveAttribute("href", `/rooms/${publicRoomId}`);
  await expect(page.getByRole("listitem")).toHaveCount(1);
  // The film is named; room and film ids never appear.
  await expect(page.getByText(publicRoomId)).toHaveCount(0);
  await expect(page.getByText("movie-1")).toHaveCount(0);
  await join.click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${publicRoomId}$`));
  await expect(page.getByRole("img", { name: /, Host$/ })).toBeAttached();
  await expect(page.getByRole("img", { name: /, Guest$/ })).toBeAttached();
  await expect(page.getByText(viewerId)).toHaveCount(0);
});
