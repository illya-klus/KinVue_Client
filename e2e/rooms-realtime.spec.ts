import { test, expect, type Page, type WebSocketRoute } from "@playwright/test";
test.setTimeout(60000);
const roomId = "61c316d0-148d-4139-a6f0-231025742d04",
  userId = "ca909eab-586e-4a1a-8c0e-4a8ce57a2b35";
const api = "http://localhost:4000/api";
const sync = (role = "OWNER", version = 0) => ({
  type: "room.state_sync",
  roomId,
  userId,
  role,
  movieId: "fixture",
  playbackStatus: "PAUSED",
  positionSeconds: 7,
  updatedAt: new Date().toISOString(),
  version,
});
async function setup(
  page: Page,
  title = "Fixture film",
  visibility: "PUBLIC" | "PRIVATE" = "PUBLIC",
) {
  const sockets: WebSocketRoute[] = [],
    sent: Record<string, unknown>[] = [];
  await page.route(api + "/auth/refresh", (r) =>
    r.fulfill({ json: { accessToken: "room-test-token" } }),
  );
  await page.route(api + "/notifications**", (r) =>
    r.fulfill({ json: { items: [] } }),
  );
  await page.route(api + "/rooms/" + roomId + "/members", (r) =>
    r.fulfill({
      json: {
        roomId,
        ownerId: userId,
        currentUserRole: "OWNER",
        visibility,
        members: [],
      },
    }),
  );
  await page.route(api + "/movies/fixture", (r) =>
    r.fulfill({ json: { movieId: "fixture", title, durationSeconds: 600 } }),
  );
  await page.route(api + "/movies/fixture/media-access", (r) =>
    r.fulfill({
      status: 503,
      json: { message: "Media belongs to the next sprint" },
    }),
  );
  await page.routeWebSocket("ws://localhost:4014/rooms**", (route) => {
    const url = new URL(route.url());
    expect(url.searchParams.get("roomId")).toBe(roomId);
    expect(url.searchParams.get("token")).toBe("room-test-token");
    sockets.push(route);
    route.onMessage((raw) => {
      const event = JSON.parse(String(raw));
      sent.push(event);
      if (event.type === "room.leave")
        route.close({ code: 1000, reason: "Left room" });
    });
  });
  await page.goto("/rooms/" + roomId);
  await expect.poll(() => sockets.length).toBe(1);
  return { sockets, sent };
}
const playButton = (page: Page) => page.getByRole("button", { name: /for everyone$/ });
const timeline = (page: Page) => page.getByLabel("Position in film");

test("sync gates control, commands contain IDs, and stale versions are ignored", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page);
  // No transport before the room has synchronised (it is hidden until the film has started).
  await expect(playButton(page)).toHaveCount(0);
  sockets[0].send(JSON.stringify({ ...sync(), role: "INVALID" }));
  await expect(playButton(page)).toHaveCount(0);
  sockets[0].send(JSON.stringify(sync()));
  await expect(page.getByRole("button", { name: "Play for everyone" })).toBeEnabled();
  await page.getByRole("button", { name: "Play for everyone" }).click();
  await timeline(page).focus();
  await page.keyboard.press("ArrowRight");
  expect(sent.map((event) => event.type)).toEqual(["room.play", "room.seek"]);
  expect(sent[0]).toMatchObject({ roomId, positionSeconds: 7 });
  expect(sent[1]).toMatchObject({ roomId, positionSeconds: 17 });
  expect(sent[0].eventId).toMatch(/^[a-f0-9-]{36}$/);
  sockets[0].send(
    JSON.stringify({
      ...sync("OWNER", 4),
      type: "room.playback_state_changed",
      playbackStatus: "PAUSED",
      positionSeconds: 13.5,
    }),
  );
  await expect(timeline(page)).toHaveAttribute("aria-valuenow", "14");
  sockets[0].send(
    JSON.stringify({
      ...sync("OWNER", 3),
      type: "room.playback_state_changed",
      positionSeconds: 999,
    }),
  );
  await page.waitForTimeout(300);
  await expect(timeline(page)).toHaveAttribute("aria-valuenow", "14");
});
test("pause sends the live room position, not the last anchor (regression)", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page);
  sockets[0].send(
    JSON.stringify({
      ...sync("OWNER", 1),
      playbackStatus: "PLAYING",
      positionSeconds: 10,
      updatedAt: new Date(Date.now() - 20_000).toISOString(),
    }),
  );
  await page.getByRole("button", { name: "Pause for everyone" }).click();
  expect(sent[0]).toMatchObject({ type: "room.pause", roomId });
  // 10 s anchor + ~20 s of playback since the anchor.
  expect(Number(sent[0].positionSeconds)).toBeGreaterThanOrEqual(29.5);
  expect(Number(sent[0].positionSeconds)).toBeLessThan(40);
});
test("viewer cannot control playback but can chat and react without duplicate messages", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page);
  sockets[0].send(JSON.stringify(sync("VIEWER")));
  await expect(page.getByLabel("Host controls playback")).toBeVisible();
  await expect(playButton(page)).toHaveCount(0);
  await expect(page.getByRole("progressbar", { name: "Position in film" })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText("The host controls playback")).toBeVisible();
  expect(sent).toEqual([]);
  await page.getByLabel("Message", { exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  expect(sent[0]).toMatchObject({
    type: "chat.message",
    roomId,
    text: "Hello",
  });
  expect(sent[0].messageId).toMatch(/^[a-f0-9-]{36}$/);
  const message = { ...sent[0], type: "chat.message_created", userId };
  sockets[0].send(JSON.stringify(message));
  sockets[0].send(JSON.stringify(message));
  await expect(page.getByText("Hello", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^React / })).toHaveCount(5);
  await page.getByRole("button", { name: "React fire", exact: true }).click();
  expect(sent[1]).toMatchObject({ type: "chat.reaction", emoji: "fire" });
  sockets[0].send(
    JSON.stringify({ ...sent[1], type: "chat.reaction_created", userId }),
  );
  await expect(page.locator(".timeline .tick")).toHaveCount(1);
  await expect(page.getByLabel("Message", { exact: true })).toHaveAttribute(
    "maxlength",
    "1000",
  );
  await page.getByLabel("Message", { exact: true }).fill("x".repeat(1001));
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("x".repeat(1000));
  await page.getByRole("button", { name: "Send", exact: true }).click();
  expect(String(sent.at(-1)?.text).length).toBe(1000);
});
test("reconnect waits for state_sync and live role changes disable controls", async ({
  page,
}) => {
  const { sockets } = await setup(page);
  sockets[0].send(JSON.stringify(sync("CONTROLLER", 2)));
  await expect(page.getByRole("button", { name: "Play for everyone" })).toBeEnabled();
  sockets[0].close({ code: 1012, reason: "Resync" });
  await expect(playButton(page)).toBeDisabled();
  await expect(page.getByText(/Reconnecting…/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connection lost" })).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toBeDisabled();
  await expect.poll(() => sockets.length).toBe(2);
  sockets[1].send(
    JSON.stringify({
      ...sync("CONTROLLER", 8),
      type: "room.playback_state_changed",
    }),
  );
  await expect(playButton(page)).toBeDisabled();
  sockets[1].send(JSON.stringify(sync("CONTROLLER", 9)));
  await expect(page.getByRole("button", { name: "Play for everyone" })).toBeEnabled();
  sockets[1].send(
    JSON.stringify({
      type: "room.role_changed",
      roomId,
      userId,
      role: "VIEWER",
    }),
  );
  await expect(playButton(page)).toHaveCount(0);
  await expect(page.getByLabel("Host controls playback")).toBeVisible();
});
test("access denied (1008) ends the session without reconnecting", async ({ page }) => {
  const { sockets } = await setup(page);
  sockets[0].close({ code: 1008, reason: "Forbidden" });
  await expect(page.getByRole("heading", { name: "No access to this room" })).toBeVisible();
  await page.waitForTimeout(1200);
  expect(sockets.length).toBe(1);
});
test("heartbeat follows 30 seconds and leaving stops participation", async ({
  page,
}) => {
  await page.clock.install();
  const { sockets, sent } = await setup(page);
  sockets[0].send(JSON.stringify(sync()));
  await expect(page.getByRole("button", { name: "Room menu" })).toBeEnabled();
  await page.clock.runFor(30001);
  expect(sent.some((event) => event.type === "room.heartbeat")).toBe(true);
  await page.getByRole("button", { name: "Room menu" }).click();
  await page.getByRole("button", { name: "Leave room" }).click();
  await expect(playButton(page)).toBeDisabled();
  await expect(page.getByRole("heading", { name: "You left the room" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to rooms" })).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ type: "room.leave", roomId });
});
test("leaving a private room asks first and says the invite link is needed again (D5)", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page, "Fixture film", "PRIVATE");
  sockets[0].send(JSON.stringify(sync()));
  await page.getByRole("button", { name: "Room menu" }).click();
  const menu = page.getByRole("dialog", { name: "Room" });
  await menu.getByRole("button", { name: "Leave room" }).click();
  await expect(menu).toContainText("you'll need the invite link again");
  expect(sent.some((event) => event.type === "room.leave")).toBe(false);

  await menu.getByRole("button", { name: "Stay" }).click();
  await expect(menu).toHaveCount(0);
  expect(sent.some((event) => event.type === "room.leave")).toBe(false);

  await page.getByRole("button", { name: "Room menu" }).click();
  await menu.getByRole("button", { name: "Leave room" }).click();
  await menu.getByRole("button", { name: "Leave anyway" }).click();
  await expect(page.getByRole("heading", { name: "You left the room" })).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ type: "room.leave", roomId });
});
test("opening a room from the film sheet does not leave the skip link on screen (D10)", async ({
  page,
}) => {
  await page.route(api + "/auth/refresh", (r) => r.fulfill({ json: { accessToken: "room-test-token" } }));
  await page.route(api + "/notifications**", (r) => r.fulfill({ json: { items: [] } }));
  await page.route(api + "/movies/fixture", (r) =>
    r.fulfill({ json: { movieId: "fixture", title: "Fixture film", durationSeconds: 600, status: "PUBLISHED" } }),
  );
  await page.route(api + "/movies/fixture/media-access", (r) =>
    r.fulfill({ status: 503, json: { message: "No media in fixtures" } }),
  );
  await page.route(api + "/rooms", (r) => r.fulfill({ status: 201, json: { id: roomId } }));
  await page.route(api + "/rooms/" + roomId + "/members", (r) =>
    r.fulfill({
      json: { roomId, movieId: "fixture", ownerId: userId, currentUserRole: "OWNER", visibility: "PRIVATE", members: [] },
    }),
  );
  await page.routeWebSocket("ws://localhost:4014/rooms**", () => undefined);
  await page.goto("/movies/fixture?start=1");
  const sheet = page.getByRole("dialog", { name: "Watch together" });
  await sheet.getByRole("button", { name: "Open the room" }).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${roomId}$`));
  await expect(page.getByRole("button", { name: "Room menu" })).toBeVisible();
  const skip = page.getByRole("link", { name: "Skip to chat" });
  await expect(skip).not.toBeFocused();
  const top = await skip.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(top).toBeLessThanOrEqual(0);
});
test("reaction announcements use a named log region, not a bare div with aria-label (N2)", async ({
  page,
}) => {
  const { sockets } = await setup(page);
  sockets[0].send(JSON.stringify(sync()));
  const log = page.getByRole("log", { name: "Recent reactions" });
  await expect(log).toHaveAttribute("aria-live", "polite");
  sockets[0].send(
    JSON.stringify({
      type: "chat.reaction_created",
      roomId,
      reactionId: "11111111-1111-4111-8111-111111111111",
      userId: "22222222-2222-4222-8222-222222222222",
      emoji: "fire",
      createdAt: new Date().toISOString(),
    }),
  );
  await expect(log).toContainText("reacted");
});
test("on a 390 px phone every top-bar control stays on screen (regression)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { sockets } = await setup(page, "A rather long film title for a small phone screen");
  sockets[0].send(JSON.stringify(sync()));
  await expect(page.getByRole("button", { name: "Room menu" })).toBeEnabled();
  for (const name of ["Back to film", "Invite", "Chat", "Room menu"]) {
    const box = await page.getByRole(name === "Back to film" ? "link" : "button", { name, exact: true }).first().boundingBox();
    expect(box, name).not.toBeNull();
    expect(box!.x + box!.width, name).toBeLessThanOrEqual(390);
    expect(box!.x, name).toBeGreaterThanOrEqual(0);
  }
});
test("a room clock past the end of the film is clamped to the film length (regression)", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page);
  // Fixture film is 600 s; the room has been "playing" for 20 minutes since a 10 s anchor.
  sockets[0].send(
    JSON.stringify({
      ...sync("OWNER", 1),
      playbackStatus: "PLAYING",
      positionSeconds: 10,
      updatedAt: new Date(Date.now() - 1_200_000).toISOString(),
    }),
  );
  await expect(timeline(page)).toHaveAttribute("aria-valuemax", "600");
  await expect(timeline(page)).toHaveAttribute("aria-valuenow", "600");
  await page.getByRole("button", { name: "Pause for everyone" }).click();
  expect(sent[0]).toMatchObject({ type: "room.pause", roomId });
  expect(Number(sent[0].positionSeconds)).toBeLessThanOrEqual(600);
});
test("rapid seeks build on the last sent target, not the unacknowledged old position (regression)", async ({
  page,
}) => {
  const { sockets, sent } = await setup(page);
  sockets[0].send(JSON.stringify({ ...sync("OWNER", 1), playbackStatus: "PLAYING", positionSeconds: 300 }));
  await expect(page.getByRole("button", { name: "Pause for everyone" })).toBeVisible();
  await timeline(page).focus();
  // No server acknowledgement between the two keys.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  expect(sent.map((e) => [e.type, e.positionSeconds])).toEqual([
    ["room.seek", 0],
    ["room.seek", 10],
    ["room.seek", 20],
  ]);
});
test("going offline shows the reconnect state at once and coming back resyncs (regression)", async ({
  page,
  context,
}) => {
  const { sockets } = await setup(page);
  sockets[0].send(JSON.stringify(sync("OWNER", 1)));
  await expect(page.getByRole("button", { name: "Play for everyone" })).toBeEnabled();
  await context.setOffline(true);
  // A dead network does not close a WebSocket quickly on its own; the room must not keep saying "in sync".
  await expect(page.getByRole("heading", { name: "Connection lost" })).toBeVisible({ timeout: 3000 });
  await expect(page.getByLabel("Message", { exact: true })).toBeDisabled();
  await page.waitForTimeout(1500);
  expect(sockets.length).toBe(1); // no reconnect storm while offline
  await context.setOffline(false);
  await expect.poll(() => sockets.length, { timeout: 5000 }).toBe(2);
  sockets[1].send(JSON.stringify(sync("OWNER", 2)));
  await expect(page.getByRole("button", { name: "Play for everyone" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Connection lost" })).toHaveCount(0);
});
