import { expect, test } from "@playwright/test";
import { isRoomsSocket, liveApi as api, roomsWsUrl } from "./support/live-fixtures";

const email = process.env.E2E_USER_EMAIL;
const password = process.env.E2E_USER_PASSWORD;
const movieId = process.env.E2E_ROOM_MOVIE_ID;

test.describe("Private room creation (KIN-268)", () => {
  test.skip(
    process.env.E2E_STACK !== "1" || !email || !password || !movieId,
    "Requires E2E_STACK=1, a provisioned E2E user, and E2E_ROOM_MOVIE_ID",
  );

  test("the owner creates a private room for a movie and joins it over the public socket", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    let accessToken: string | undefined;
    let roomId: string | undefined;
    const sockets: string[] = [];

    page.on("websocket", (socket) => {
      if (isRoomsSocket(socket.url())) sockets.push(socket.url());
    });
    page.on("response", async (response) => {
      if (response.url() !== `${api}/auth/login`) return;
      const body = (await response.json()) as { accessToken?: string };
      accessToken = body.accessToken;
    });

    try {
      await page.goto("/login");
      await page.getByLabel("Email").fill(email!);
      await page.getByLabel("Password", { exact: true }).fill(password!);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "Tonight" })).toBeVisible();
      await expect.poll(() => accessToken).toBeTruthy();

      await page.goto(`/movies/${movieId}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // R3: the "Watch together" sheet replaces the inline "Watch room" form.
      await page.getByRole("button", { name: "Watch together", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Watch together" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("radio", { name: "Private" })).toBeChecked();
      await sheet.getByRole("button", { name: "Open the room" }).click();

      await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]+$/i, { timeout: 30_000 });
      roomId = new URL(page.url()).pathname.split("/").at(-1);
      // R3 shows the role on the caller's seat; the server-side role is checked too.
      await expect(page.getByRole("img", { name: /^You, Host/ })).toBeAttached({
        timeout: 30_000,
      });
      const members = await page.request.get(`${api}/rooms/${roomId}/members`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(members.ok()).toBe(true);
      expect(await members.json()).toMatchObject({
        currentUserRole: "OWNER",
        visibility: "PRIVATE",
      });
      await expect.poll(() => sockets.length).toBeGreaterThan(0);

      const socketUrl = new URL(sockets[0]);
      expect(socketUrl.host).toBe(roomsWsUrl.host);
      expect(socketUrl.pathname).toBe(roomsWsUrl.pathname);
      expect(socketUrl.searchParams.get("roomId")).toBe(roomId);
      expect(socketUrl.searchParams.get("token")).toBe(accessToken);
    } finally {
      if (roomId && accessToken) {
        const response = await page.request.delete(`${api}/rooms/${roomId}`, {
          headers: { authorization: `Bearer ${accessToken}` },
        });
        expect(response.ok(), `room cleanup failed: ${response.status()}`).toBe(true);
      }
    }
  });
});
