import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  isRoomsSocket,
  liveApi as api,
  roomsSocketFor,
  roomsWsUrl,
} from "./support/live-fixtures";

const liveStack = process.env.E2E_STACK === "1";
const movieId = "aeb60a91-940b-41c9-a011-5b88ea76b387";
const movieTitle = "Rooms live E2E fixture";

type Identity = {
  email: string;
  password: string;
  userId: string;
  username: string;
  displayName: string;
  token: string;
};
type RoomRole = "OWNER" | "CONTROLLER" | "VIEWER";
type RoomFrame = {
  type?: string;
  version?: number;
  playbackStatus?: string;
  positionSeconds?: number;
};
let soloPlaybackIdentity: Pick<Identity, "email" | "password"> | undefined;
let liveIdentities:
  | {
      owner: Identity;
      friend: Identity;
      outsider: Identity;
      ownerStorageState: Awaited<ReturnType<BrowserContext["storageState"]>>;
      friendStorageState: Awaited<ReturnType<BrowserContext["storageState"]>>;
    }
  | undefined;

function tokenSubject(token: string) {
  const payload = JSON.parse(
    Buffer.from(token.split(".")[1]!, "base64url").toString(),
  ) as {
    sub?: string;
  };
  expect(payload.sub).toMatch(/^[0-9a-f-]{36}$/i);
  return payload.sub!;
}

const isPost = (path: string) => (response: { url(): string; request(): { method(): string } }) =>
  response.url() === `${api}${path}` && response.request().method() === "POST";

async function openMovieFixture(page: Page) {
  await page.goto("/movies/search");
  await page.getByLabel("Search films").fill(movieTitle);
  const movieLink = page
    .getByRole("link", { name: movieTitle, exact: true })
    .first();
  await expect(movieLink).toBeVisible({ timeout: 30_000 });
  await movieLink.click();
  await expect(page).toHaveURL(new RegExp(`/movies/${movieId}$`));
  await expect(
    page.getByRole("heading", { name: movieTitle, level: 1 }),
  ).toBeVisible();
}

/** R3 "Watch together" sheet replaces the old inline "Watch room" form. */
async function openRoom(page: Page, visibility: "Private" | "Public") {
  await page.getByRole("button", { name: "Watch together", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Watch together" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await sheet.getByRole("radio", { name: visibility }).check();
  await sheet.getByRole("button", { name: "Open the room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]+$/i, { timeout: 30_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** Server-side role check: GET /rooms/:id/members as the given user. */
async function currentRole(page: Page, token: string, roomId: string) {
  const response = await page.request.get(`${api}/rooms/${roomId}/members`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok()) return `HTTP ${response.status()}`;
  return ((await response.json()) as { currentUserRole: RoomRole })
    .currentUserRole;
}

async function memberRole(
  page: Page,
  token: string,
  roomId: string,
  userId: string,
) {
  const response = await page.request.get(`${api}/rooms/${roomId}/members`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok()) return `HTTP ${response.status()}`;
  const body = (await response.json()) as {
    members: { userId: string; role: RoomRole }[];
  };
  return body.members.find((member) => member.userId === userId)?.role;
}

/** R3 shows the role on the caller's own seat ("You, Host|Co-host|Guest"). */
async function expectRole(
  page: Page,
  token: string,
  roomId: string,
  role: RoomRole,
) {
  await expect
    .poll(() => currentRole(page, token, roomId), { timeout: 30_000 })
    .toBe(role);
  const label = { OWNER: "Host", CONTROLLER: "Co-host", VIEWER: "Guest" }[role];
  await expect(
    page.getByRole("img", { name: new RegExp(`^You, ${label}`) }),
  ).toBeAttached({ timeout: 30_000 });
}

/** Viewer: no playback controls at all (not even hidden ones), the lock pill instead. */
async function expectNoPlaybackControls(page: Page) {
  await expect(page.getByLabel("Host controls playback")).toBeAttached({
    timeout: 30_000,
  });
  await expect(
    page.getByRole("button", { name: /for everyone$/, includeHidden: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("slider", { name: "Position in film", includeHidden: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("progressbar", {
      name: "Position in film",
      includeHidden: true,
    }),
  ).toHaveCount(1);
}

const syncPill = (page: Page) => page.locator(".topline").getByRole("status");

/** Reads the room's current shared state from Rooms over a fresh authenticated socket. */
async function probeRoomState(page: Page, roomId: string, token: string) {
  return page.evaluate(
    (url) =>
      new Promise<RoomFrame>((resolve, reject) => {
        const socket = new WebSocket(url);
        const timeout = window.setTimeout(() => {
          socket.close();
          reject(new Error("Room state probe timed out"));
        }, 10_000);
        socket.addEventListener("message", (event) => {
          const message = JSON.parse(String(event.data)) as RoomFrame;
          if (message.type !== "room.state_sync") return;
          window.clearTimeout(timeout);
          socket.close();
          resolve(message);
        });
        socket.addEventListener("error", () => {
          window.clearTimeout(timeout);
          reject(new Error("Room state probe could not be opened"));
        });
      }),
    roomsSocketFor(roomId, token),
  );
}

const notificationsButton = (page: Page) =>
  page
    .getByRole("button", { name: /^Notifications(, \d+ new)?$/ })
    .first();

async function waitForNotification(
  page: Page,
  token: string,
  type: string,
  relatedUserId: string,
) {
  await expect
    .poll(
      async () => {
        const response = await page.request.get(`${api}/notifications`, {
          headers: { authorization: `Bearer ${token}` },
        });
        if (!response.ok()) return false;
        const data = (await response.json()) as {
          items: Array<{ type: string; payload: Record<string, unknown> }>;
        };
        return data.items.some(
          (item) =>
            item.type === type &&
            JSON.stringify(item.payload).includes(relatedUserId),
        );
      },
      { timeout: 30_000, intervals: [500, 1_000, 2_000] },
    )
    .toBe(true);
}

async function signIn(page: Page, email: string, password: string) {
  const login = page.waitForResponse(isPost("/auth/login"));
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const loginResponse = await login;
  expect(loginResponse.status()).toBe(201);
  return ((await loginResponse.json()) as { accessToken: string }).accessToken;
}

async function registerAndSignIn(page: Page, label: string): Promise<Identity> {
  const id = randomUUID().replaceAll("-", "").slice(0, 16);
  const email = `kinvue-${label}-${id}@example.test`;
  const password = `E2e-password-${id}-!`;
  const displayName = `E2E ${label}`;
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Username").fill(`e2e_${id}`);
  await page.getByLabel("Name", { exact: true }).fill(displayName);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Repeat password").fill(password);
  const registration = page.waitForResponse(isPost("/auth/register"));
  // Registration signs the user in through the existing login endpoint.
  const autoLogin = page.waitForResponse(isPost("/auth/login"));
  await page.getByRole("button", { name: "Create account" }).click();
  expect((await registration).status()).toBe(201);
  const loginResponse = await autoLogin;
  expect(loginResponse.status()).toBe(201);
  const { accessToken } = (await loginResponse.json()) as {
    accessToken: string;
  };
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Tonight" })).toBeVisible();
  return {
    email,
    password,
    displayName,
    token: accessToken,
    userId: tokenSubject(accessToken),
    username: `e2e_${id}`,
  };
}

async function closeSheet(sheet: Locator) {
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet).toBeHidden();
}

test.describe("Live Rooms journeys through Gateway and Rooms (KIN-268/272/275/279/290)", () => {
  test.describe.configure({ mode: "serial", retries: 0 });
  test.skip(
    !liveStack,
    "Run with E2E_STACK=1 against the disposable live stack",
  );

  test("private invitation, public discovery, member roles and playback authorization", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const ownerContext = await browser.newContext();
    const friendContext = await browser.newContext();
    const outsiderContext = await browser.newContext();
    await ownerContext.grantPermissions(["clipboard-read", "clipboard-write"]);
    const ownerPage = await ownerContext.newPage();
    const friendPage = await friendContext.newPage();
    const outsiderPage = await outsiderContext.newPage();
    const ownerSockets: { url: string; frames: RoomFrame[] }[] = [];
    ownerPage.on("websocket", (socket) => {
      const entry = { url: socket.url(), frames: [] as RoomFrame[] };
      ownerSockets.push(entry);
      socket.on("framereceived", (frame) => {
        if (typeof frame.payload === "string")
          entry.frames.push(JSON.parse(frame.payload) as RoomFrame);
      });
    });

    let owner: Identity | undefined;
    const roomIds: string[] = [];
    try {
      owner = await registerAndSignIn(ownerPage, "owner");
      // Reuse this account in the following solo-playback test. Gateway deliberately
      // limits registration to three requests per minute, and this journey already
      // creates the owner, friend, and outsider accounts.
      soloPlaybackIdentity = { email: owner.email, password: owner.password };
      const friend = await registerAndSignIn(friendPage, "friend");
      const outsider = await registerAndSignIn(outsiderPage, "outsider");
      await openMovieFixture(ownerPage);
      const privateRoomId = await openRoom(ownerPage, "Private");
      roomIds.push(privateRoomId);
      await expectRole(ownerPage, owner.token, privateRoomId, "OWNER");

      const ownerRoomSocket = () =>
        ownerSockets.find(
          (socket) =>
            isRoomsSocket(socket.url) &&
            new URL(socket.url).searchParams.get("roomId") === privateRoomId,
        );
      await expect.poll(() => ownerRoomSocket()).toBeTruthy();
      const ownerSocketUrl = new URL(ownerRoomSocket()!.url);
      expect(ownerSocketUrl.host).toBe(roomsWsUrl.host);
      expect(ownerSocketUrl.pathname).toBe(roomsWsUrl.pathname);
      // R3 keeps the access token in memory only: every full page load restores
      // the session through the refresh cookie and gets a fresh access token, so
      // the socket carries the owner's current token, not the one from sign-in.
      // It must still be the owner's own, server-accepted access token.
      const socketToken = ownerSocketUrl.searchParams.get("token");
      expect(socketToken).toBeTruthy();
      expect(tokenSubject(socketToken!)).toBe(owner.userId);
      const tokenCheck = await ownerPage.request.get(`${api}/users/me`, {
        headers: { authorization: `Bearer ${socketToken}` },
      });
      expect(tokenCheck.status()).toBe(200);

      // The topline "Invite" button and the waiting-room "Invite" action open the same sheet.
      await ownerPage
        .getByRole("button", { name: "Invite", exact: true })
        .first()
        .click();
      const inviteSheet = ownerPage.getByRole("dialog", { name: "Invite" });
      await inviteSheet
        .getByRole("button", { name: "Create and copy invite link" })
        .click();
      await expect(
        ownerPage.getByRole("status").filter({ hasText: "Link copied" }),
      ).toBeVisible();
      const privateInvite = await ownerPage.evaluate(() =>
        navigator.clipboard.readText(),
      );
      expect(privateInvite).toMatch(
        new RegExp(`/invite/${privateRoomId}#token=`),
      );
      await expect(inviteSheet.getByLabel("Invite link")).toHaveValue(
        privateInvite,
      );
      await closeSheet(inviteSheet);

      const outsiderJoin = await outsiderPage.request.post(
        `${api}/rooms/${privateRoomId}/invites/accept`,
        {
          headers: { authorization: `Bearer ${outsider.token}` },
          data: { token: "invalid-invite-token" },
        },
      );
      expect(outsiderJoin.status()).toBe(403);

      // R3 invite page: the token stays in the fragment until "Take your seat" redeems it.
      await friendPage.goto(privateInvite);
      const takeSeat = friendPage.getByRole("button", { name: "Take your seat" });
      const signInToJoin = friendPage.getByRole("link", {
        name: "Sign in to join",
      });
      await expect(takeSeat.or(signInToJoin)).toBeVisible({ timeout: 30_000 });
      if (await signInToJoin.isVisible()) {
        await signInToJoin.click();
        await expect(friendPage).toHaveURL(/\/login\?returnTo=/);
        friend.token = await signIn(friendPage, friend.email, friend.password);
        await expect(friendPage).toHaveURL(
          new RegExp(`/invite/${privateRoomId}`),
          { timeout: 30_000 },
        );
      }
      const accepted = friendPage.waitForResponse(
        isPost(`/rooms/${privateRoomId}/invites/accept`),
      );
      await takeSeat.click();
      expect((await accepted).ok()).toBe(true);
      await expect(friendPage).toHaveURL(
        new RegExp(`/rooms/${privateRoomId}$`),
        { timeout: 30_000 },
      );
      await expectRole(friendPage, friend.token, privateRoomId, "VIEWER");
      await expectNoPlaybackControls(friendPage);

      // Try the forbidden command over a second, real authenticated socket. Rooms must
      // reject it server-side and keep the shared playback version unchanged.
      const rejection = friendPage.evaluate(
        ({ id, url }) =>
          new Promise<string>((resolve, reject) => {
            const socket = new WebSocket(url);
            const timeout = window.setTimeout(() => {
              socket.close();
              reject(new Error("Unauthorized playback command timed out"));
            }, 10_000);
            socket.addEventListener("message", (event) => {
              const message = JSON.parse(String(event.data)) as {
                type?: string;
              };
              if (message.type === "room.state_sync")
                socket.send(
                  JSON.stringify({
                    type: "room.play",
                    roomId: id,
                    eventId: crypto.randomUUID(),
                    positionSeconds: 0,
                  }),
                );
              if (message.type === "room.error") {
                window.clearTimeout(timeout);
                socket.close();
                resolve(message.type);
              }
            });
            socket.addEventListener("error", () => {
              window.clearTimeout(timeout);
              reject(new Error("Unauthorized socket could not be opened"));
            });
          }),
        { id: privateRoomId, url: roomsSocketFor(privateRoomId, friend.token) },
      );
      await expect(rejection).resolves.toBe("room.error");
      // R3 no longer prints the state version, so read it from Rooms directly and
      // check the owner's socket never received a playback change.
      expect(
        await probeRoomState(friendPage, privateRoomId, friend.token),
      ).toMatchObject({ version: 0, playbackStatus: "PAUSED", positionSeconds: 0 });
      expect(
        ownerRoomSocket()!.frames.filter(
          (frame) => frame.type === "room.playback_state_changed",
        ),
      ).toHaveLength(0);
      await expect(
        ownerPage.getByRole("button", { name: "Start", exact: true }),
      ).toBeVisible();

      // R3 names members (unknown people read "Guest") instead of showing UUIDs;
      // the friend is the only non-owner member, so the single role select is theirs.
      await expect
        .poll(() =>
          memberRole(ownerPage, owner!.token, privateRoomId, friend.userId),
        )
        .toBe("VIEWER");
      await ownerPage.getByRole("button", { name: /^People, \d+ of 20$/ }).click();
      const peopleSheet = ownerPage.getByRole("dialog");
      const friendRole = peopleSheet.getByLabel(/^Role for /);
      await expect(friendRole).toHaveCount(1);
      await expect(friendRole).toHaveValue("VIEWER", { timeout: 30_000 });
      await friendRole.selectOption("CONTROLLER");
      await expect
        .poll(() =>
          memberRole(ownerPage, owner!.token, privateRoomId, friend.userId),
        )
        .toBe("CONTROLLER");
      await closeSheet(peopleSheet);
      await expect
        .poll(() => currentRole(friendPage, friend.token, privateRoomId), {
          timeout: 30_000,
        })
        .toBe("CONTROLLER");
      await expect(friendPage.getByLabel("Host controls playback")).toHaveCount(
        0,
        { timeout: 30_000 },
      );
      const friendStart = friendPage.getByRole("button", {
        name: "Start for everyone",
        includeHidden: true,
      });
      await expect(friendStart).toBeEnabled();
      // R3 hides the bottom controls until the film starts and shows "Start" only to
      // the host; a co-host starts with the room's keyboard shortcut (K).
      await friendPage.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await friendPage.keyboard.press("k");
      await expect(syncPill(ownerPage)).toContainText("In sync with the room", {
        timeout: 10_000,
      });
      await expect(
        ownerPage.getByRole("button", { name: "Pause for everyone" }),
      ).toBeVisible();
      expect(
        await probeRoomState(friendPage, privateRoomId, friend.token),
      ).toMatchObject({ playbackStatus: "PLAYING" });

      await openMovieFixture(ownerPage);
      const publicRoomId = await openRoom(ownerPage, "Public");
      roomIds.push(publicRoomId);
      await expectRole(ownerPage, owner.token, publicRoomId, "OWNER");

      await expect
        .poll(async () => {
          const response = await friendPage.request.get(
            `${api}/rooms/public`,
            { headers: { authorization: `Bearer ${friend.token}` } },
          );
          return response.ok() ? JSON.stringify(await response.json()) : "";
        })
        .toContain(publicRoomId);
      await friendPage.goto("/rooms");
      await expect(
        friendPage.getByRole("heading", { name: "Live now" }),
      ).toBeVisible();
      const roomTile = friendPage
        .getByRole("link", { name: new RegExp(`^Join Live ${movieTitle}`) })
        .and(friendPage.locator(`[href="/rooms/${publicRoomId}"]`));
      await expect(roomTile).toBeVisible({ timeout: 30_000 });
      await roomTile.click();
      await expect(friendPage).toHaveURL(new RegExp(`/rooms/${publicRoomId}$`));
      await expectRole(friendPage, friend.token, publicRoomId, "VIEWER");
      await expectNoPlaybackControls(friendPage);

      await friendPage.getByRole("button", { name: "Room menu" }).click();
      const friendMenu = friendPage.getByRole("dialog", { name: "Room" });
      await expect(
        friendMenu.getByRole("button", { name: "Leave room" }),
      ).toBeVisible();
      await expect(
        friendMenu.getByRole("button", { name: "Close for everyone" }),
      ).toHaveCount(0);
      await closeSheet(friendMenu);

      const closeResponse = ownerPage.waitForResponse(
        (response) =>
          response.url() === `${api}/rooms/${publicRoomId}` &&
          response.request().method() === "DELETE",
      );
      await ownerPage.getByRole("button", { name: "Room menu" }).click();
      const ownerMenu = ownerPage.getByRole("dialog", { name: "Room" });
      await ownerMenu.getByRole("button", { name: "Close for everyone" }).click();
      await ownerMenu.getByRole("button", { name: "Close room" }).click();
      expect((await closeResponse).status()).toBe(200);
      roomIds.splice(roomIds.indexOf(publicRoomId), 1);
      await expect(ownerPage).toHaveURL(/\/$/);
      await expect(
        friendPage.getByRole("heading", { name: "The host closed the room" }),
      ).toBeVisible({ timeout: 10_000 });
      liveIdentities = {
        owner,
        friend,
        outsider,
        ownerStorageState: await ownerContext.storageState(),
        friendStorageState: await friendContext.storageState(),
      };
    } finally {
      if (owner) {
        for (const roomId of roomIds) {
          const response = await ownerPage.request.delete(
            `${api}/rooms/${roomId}`,
            {
              headers: { authorization: `Bearer ${owner.token}` },
            },
          );
          expect(
            response.ok(),
            `room cleanup for ${roomId} failed: ${response.status()}`,
          ).toBe(true);
        }
      }
      await ownerContext.close();
      await friendContext.close();
      await outsiderContext.close();
    }
  });

  test("solo playback requests signed media access without opening a room socket", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const roomSockets: string[] = [];
    page.on("websocket", (socket) => {
      if (isRoomsSocket(socket.url())) roomSockets.push(socket.url());
    });

    try {
      expect(
        soloPlaybackIdentity,
        "the preceding room journey must create the solo test account",
      ).toBeDefined();
      await page.goto("/login");
      await signIn(
        page,
        soloPlaybackIdentity!.email,
        soloPlaybackIdentity!.password,
      );
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "Tonight" })).toBeVisible();
      await openMovieFixture(page);
      // R3 loads the film only when the person chooses "Watch alone".
      const mediaAccess = page.waitForResponse(
        isPost(`/movies/${movieId}/media-access`),
      );
      await page.getByRole("button", { name: "Watch alone" }).click();
      const response = await mediaAccess;
      expect(response.status()).toBe(200);

      const access = (await response.json()) as {
        url: string;
        expiresAt: string;
      };
      const signedUrl = new URL(access.url);
      expect(signedUrl.pathname).toMatch(
        /\/kinvue-media\/_access\/[0-9a-f-]+\/master\.m3u8$/i,
      );
      expect(signedUrl.searchParams.get("X-Amz-Expires")).toBe("600");
      expect(Date.parse(access.expiresAt)).toBeGreaterThan(Date.now());
      expect(roomSockets).toEqual([]);

      const loginCookie = (await context.cookies()).find(
        (cookie) => cookie.name === "kinvue_refresh",
      );
      expect(loginCookie?.httpOnly).toBe(true);
      expect(loginCookie?.path).toBe("/api/auth");
      const refreshResponse = page.waitForResponse(isPost("/auth/refresh"));
      await page.reload();
      const restoredSession = await refreshResponse;
      const refreshCookieHeader = (await restoredSession.request().allHeaders())[
        "cookie"
      ];
      expect(refreshCookieHeader).toContain("kinvue_refresh=");
      expect(
        refreshCookieHeader
          ?.split(";")
          .some(
            (cookie) =>
              cookie.trim() === `kinvue_refresh=${loginCookie?.value}`,
          ),
      ).toBe(true);
      expect(
        restoredSession.status(),
        `refresh response: ${await restoredSession.text()}`,
      ).toBe(201);
      const account = page.getByRole("button", { name: "Account" }).first();
      await expect(account).toBeVisible();
      const restoredCookie = (await context.cookies()).find(
        (cookie) => cookie.name === "kinvue_refresh",
      );
      expect(restoredCookie?.httpOnly).toBe(true);
      await account.click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      await expect(
        page.getByRole("link", { name: "Sign in", exact: true }).first(),
      ).toBeVisible();
      await expect
        .poll(async () =>
          (await context.cookies()).some(
            (cookie) => cookie.name === "kinvue_refresh",
          ),
        )
        .toBe(false);
    } finally {
      await context.close();
    }
  });

  test("live profile, friend request, notification and watchlist journeys", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    expect(
      liveIdentities,
      "the preceding room journey must create reusable live identities",
    ).toBeDefined();
    const ownerContext = await browser.newContext({
      storageState: liveIdentities!.ownerStorageState,
    });
    const friendContext = await browser.newContext({
      storageState: liveIdentities!.friendStorageState,
    });
    const ownerPage = await ownerContext.newPage();
    const friendPage = await friendContext.newPage();

    try {
      const { owner, friend } = liveIdentities!;
      const ownerProfileName = "E2E owner acceptance profile";
      await ownerPage.goto("/profile");
      await expect(
        ownerPage.getByRole("heading", { name: owner.displayName, level: 1 }),
      ).toBeVisible();
      await expect(ownerPage.getByText(`@${owner.username}`)).toBeVisible();
      await ownerPage.getByLabel("Name", { exact: true }).fill(ownerProfileName);
      await ownerPage.getByRole("button", { name: "Save", exact: true }).click();
      await expect(ownerPage.getByText("Profile saved")).toBeVisible();

      await ownerPage.goto("/users/search");
      await ownerPage
        .getByPlaceholder("Name or username")
        .fill(friend.username);
      await ownerPage.getByRole("button", { name: "Search people" }).click();
      const friendRow = ownerPage
        .getByRole("listitem")
        .filter({ hasText: `@${friend.username}` });
      await expect(friendRow).toBeVisible({ timeout: 30_000 });
      await friendRow
        .getByRole("button", { name: `Add ${friend.displayName}` })
        .click();
      await expect(
        ownerPage.getByText(`Request sent to ${friend.displayName}`),
      ).toBeVisible();
      await expect(friendRow.getByText("Sent", { exact: true })).toBeVisible();

      await friendPage.goto("/profile");
      await expect(
        friendPage.getByRole("heading", { name: friend.displayName, level: 1 }),
      ).toBeVisible();
      await waitForNotification(
        friendPage,
        friend.token,
        "FRIEND_REQUEST_CREATED",
        owner.userId,
      );
      // R3 names the sender instead of printing "Friend request from <uuid>".
      const friendRequestNotice = friendPage.getByText(
        `${ownerProfileName} wants to be friends`,
      );
      const friendNotificationLoad = friendPage.waitForResponse(
        (response) =>
          response.url() === `${api}/notifications` &&
          response.request().method() === "GET",
      );
      await notificationsButton(friendPage).click();
      expect((await friendNotificationLoad).status()).toBe(200);
      await expect(friendRequestNotice).toBeVisible({ timeout: 30_000 });

      // R3 has no PENDING badge: the pending state is checked on the API, the row in UI.
      const incomingResponse = await friendPage.request.get(
        `${api}/friend-requests/incoming`,
        { headers: { authorization: `Bearer ${friend.token}` } },
      );
      expect(incomingResponse.ok()).toBe(true);
      const incomingBody = (await incomingResponse.json()) as {
        items: { fromUserId: string; status: string }[];
      };
      expect(
        incomingBody.items.find((r) => r.fromUserId === owner.userId)?.status,
      ).toBe("PENDING");
      await friendPage.goto("/friends?tab=requests");
      const incoming = friendPage
        .getByRole("region", { name: "Received" })
        .getByRole("listitem")
        .filter({ hasText: `@${owner.username}` });
      await expect(incoming).toBeVisible({ timeout: 30_000 });
      await incoming.getByRole("button", { name: "Accept", exact: true }).click();
      await expect(
        friendPage.getByText(`You and ${ownerProfileName} are friends`),
      ).toBeVisible();
      await friendPage.goto("/friends");
      await expect(friendPage.getByText(`@${owner.username}`)).toBeVisible();

      await openMovieFixture(ownerPage);
      await ownerPage.getByRole("button", { name: "Save to library" }).click();
      await expect(
        ownerPage.getByRole("button", { name: "Saved to library" }),
      ).toBeVisible();
      await ownerPage.goto("/watchlist");
      await expect(
        ownerPage.getByRole("link", { name: movieTitle, exact: true }),
      ).toBeVisible();
      await ownerPage
        .getByRole("button", { name: `Remove ${movieTitle}`, exact: true })
        .click();
      await expect(ownerPage.getByText("Nothing saved yet")).toBeVisible();

      await waitForNotification(
        ownerPage,
        owner.token,
        "FRIEND_REQUEST_ACCEPTED",
        friend.userId,
      );
      const ownerNotificationLoad = ownerPage.waitForResponse(
        (response) =>
          response.url() === `${api}/notifications` &&
          response.request().method() === "GET",
      );
      await notificationsButton(ownerPage).click();
      expect((await ownerNotificationLoad).status()).toBe(200);
      await expect(
        ownerPage.getByText(`${friend.displayName} accepted your request`),
      ).toBeVisible({ timeout: 30_000 });
    } finally {
      await ownerContext.close();
      await friendContext.close();
    }
  });
});
