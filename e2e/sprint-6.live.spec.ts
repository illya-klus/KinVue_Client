import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  cleanFixtures,
  createComposeFault,
  grantFixtureAdmin,
  liveApi as api,
  roomsWsUrl,
} from "./support/live-fixtures";

type Identity = {
  userId: string;
  email: string;
  password: string;
  username: string;
  displayName: string;
  token: string;
};
type Frame = { type: string; version?: number; [key: string]: unknown };
type RoomRole = "OWNER" | "CONTROLLER" | "VIEWER";

/** Signed storage origin: E2E_S3_URL when set, otherwise MinIO on :9000. */
const storageBase = process.env.E2E_S3_URL
  ? new URL(process.env.E2E_S3_URL)
  : undefined;

async function waitForFriendRequest(
  page: Page,
  token: string,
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
            item.type === "FRIEND_REQUEST_CREATED" &&
            JSON.stringify(item.payload).includes(relatedUserId),
        );
      },
      { timeout: 30_000, intervals: [500, 1_000, 2_000] },
    )
    .toBe(true);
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

const ROLE_LABEL: Record<RoomRole, string> = {
  OWNER: "Host",
  CONTROLLER: "Co-host",
  VIEWER: "Guest",
};
/** The room's sync pill: "In sync with the room" (playing) / "Paused for everyone". */
const syncPill = (page: Page) => page.locator(".topline").getByRole("status");
/** R3 timeline replaces the old "@ Ns" status text; aria-valuenow is whole seconds. */
const timeline = (page: Page) =>
  page.getByRole("slider", { name: "Position in film" });

async function seekTo(page: Page, seconds: number) {
  const slider = timeline(page);
  await expect(slider).toBeVisible();
  await expect(slider).toHaveAttribute("aria-valuemax", /^\d+$/);
  const length = await page
    .locator("video")
    .evaluate((el: HTMLVideoElement) => el.duration);
  expect(length).toBeGreaterThan(seconds + 1);
  const box = (await slider.boundingBox())!;
  await slider.click({
    position: { x: (box.width * seconds) / length, y: box.height / 2 },
  });
}

test.describe("Sprint 6 disposable full-stack acceptance", () => {
  test.describe.configure({ retries: 0 });
  test.skip(
    process.env.E2E_SPRINT6 !== "1",
    "Requires the isolated Sprint 6 backend and generated media fixture",
  );
  test("profiles, friendship, publication, private HLS, realtime and recovery", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(600_000);
    expect(
      process.env.E2E_DISPOSABLE_STACK,
      "Live faults require an explicitly disposable stack",
    ).toBe("1");
    // Validates E2E_COMPOSE_PROJECT up front: never the default compose project.
    const composeFault = createComposeFault();
    const appOrigin = baseURL ? new URL(baseURL).origin : "";
    const isStorage = (url: URL) =>
      storageBase
        ? url.origin === storageBase.origin &&
          // Behind one origin, only the bucket path is storage.
          (url.origin !== appOrigin ||
            url.pathname.startsWith(
              `${storageBase.pathname.replace(/\/$/, "")}/kinvue-media/`,
            ))
        : url.port === "9000";
    const userIds: string[] = [],
      movieIds: string[] = [],
      roomIds: string[] = [],
      sessions: string[] = [];
    const contexts = [await browser.newContext(), await browser.newContext()];
    const ownerPage = await contexts[0].newPage(),
      friendPage = await contexts[1].newPage();
    const sockets: Frame[][] = [],
      pageSockets = new Map<Page, Frame[][]>(),
      storageRequests: string[] = [],
      forbidden: string[] = [];
    let owner: Identity | undefined;
    for (const page of [ownerPage, friendPage]) {
      page.setDefaultTimeout(10_000);
      pageSockets.set(page, []);
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (["4001", "4002", "4003", "4004"].includes(url.port))
          forbidden.push(url.origin + url.pathname);
        if (isStorage(url) && request.method() === "GET") {
          expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
          storageRequests.push(url.pathname);
        }
      });
      page.on("response", async (response) => {
        if (response.url().endsWith("/media-access") && response.ok()) {
          const access = await response.json().catch(() => null);
          const session = access?.url?.match(
            /\/_access\/([0-9a-f-]{36})\//,
          )?.[1];
          if (session && !sessions.includes(session)) sessions.push(session);
        }
      });
      page.on("websocket", (socket) => {
        const url = new URL(socket.url());
        if (url.pathname !== roomsWsUrl.pathname) return;
        expect(url.host).toBe(roomsWsUrl.host);
        const frames: Frame[] = [];
        sockets.push(frames);
        pageSockets.get(page)!.push(frames);
        socket.on("framereceived", (frame) => {
          if (typeof frame.payload === "string")
            frames.push(JSON.parse(frame.payload));
        });
      });
    }
    /** Latest shared playback state this page received from Rooms. */
    const latestPlayback = (page: Page) =>
      pageSockets
        .get(page)!
        .flat()
        .filter(
          (frame) =>
            frame.type === "room.state_sync" ||
            frame.type === "room.playback_state_changed",
        )
        .sort((a, b) => (a.version ?? -1) - (b.version ?? -1))
        .at(-1);
    async function expectPlayback(
      page: Page,
      status: "PLAYING" | "PAUSED",
      positionSeconds?: number,
    ) {
      await expect
        .poll(() => latestPlayback(page)?.playbackStatus, { timeout: 10_000 })
        .toBe(status);
      if (positionSeconds !== undefined) {
        await expect
          .poll(() => Number(latestPlayback(page)?.positionSeconds))
          .toBeCloseTo(positionSeconds, 0);
        await expect(timeline(page)).toHaveAttribute(
          "aria-valuenow",
          String(positionSeconds),
          { timeout: 30_000 },
        );
      } else {
        await expect(syncPill(page)).toContainText(
          status === "PLAYING" ? "In sync with the room" : "Paused for everyone",
        );
      }
    }
    async function expectRole(
      page: Page,
      token: string,
      roomId: string,
      role: RoomRole,
    ) {
      await expect
        .poll(() => currentRole(page, token, roomId), { timeout: 30_000 })
        .toBe(role);
      await expect(
        page.getByRole("img", {
          name: new RegExp(`^You, ${ROLE_LABEL[role]}`),
        }),
      ).toBeAttached({ timeout: 30_000 });
    }
    async function signIn(
      page: Page,
      identity: Omit<Identity, "token">,
    ): Promise<Identity> {
      await page.goto("/login");
      await page.getByLabel("Email").fill(identity.email);
      await page
        .getByLabel("Password", { exact: true })
        .fill(identity.password);
      const response = page.waitForResponse(
        (r) =>
          r.url() === api + "/auth/login" && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      const result = await response;
      expect(result.status()).toBe(201);
      const { accessToken } = await result.json();
      await expect(page).toHaveURL(/\/$/);
      await expect(
        page.getByRole("heading", { name: "Tonight" }),
      ).toBeVisible();
      return { ...identity, token: accessToken };
    }
    async function register(page: Page, label: string): Promise<Identity> {
      const unique = randomUUID().replaceAll("-", "").slice(0, 12);
      const identity = {
        email: `s6-${label}-${unique}@example.test`,
        password: `S6-password-${unique}-!`,
        username: `s6_${label}_${unique}`,
        displayName: `S6 ${label} ${unique}`,
        userId: "",
      };
      await page.goto("/register");
      await page.getByLabel("Email").fill(identity.email);
      await page.getByLabel("Username").fill(identity.username);
      await page.getByLabel("Name", { exact: true }).fill(identity.displayName);
      await page
        .getByLabel("Password", { exact: true })
        .fill(identity.password);
      await page.getByLabel("Repeat password").fill(identity.password);
      const registration = page.waitForResponse(
        (r) =>
          r.url() === api + "/auth/register" && r.request().method() === "POST",
      );
      // Registration signs the user in through the existing login endpoint.
      const autoLogin = page.waitForResponse(
        (r) =>
          r.url() === api + "/auth/login" && r.request().method() === "POST",
      );
      await page
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      const registered = await registration;
      expect(registered.status()).toBe(201);
      const body = await registered.json();
      expect(body.status).toBe("ACTIVE");
      identity.userId = body.userId;
      expect(identity.userId).toMatch(/^[0-9a-f-]{36}$/i);
      userIds.push(identity.userId);
      const loggedIn = await autoLogin;
      expect(loggedIn.status()).toBe(201);
      const { accessToken } = await loggedIn.json();
      await expect(page).toHaveURL(/\/$/);
      await expect(
        page.getByRole("heading", { name: "Tonight" }),
      ).toBeVisible();
      return { ...identity, token: accessToken };
    }
    async function createDraft(title: string) {
      // R3: the admin films page links to the editor, which also hosts the upload.
      await ownerPage.goto("/admin/movies");
      await ownerPage.getByRole("link", { name: "New film" }).click();
      await expect(ownerPage).toHaveURL(/\/admin\/movies\/new$/);
      await ownerPage.getByLabel("Title", { exact: true }).fill(title);
      await ownerPage
        .getByLabel("Description", { exact: true })
        .fill("Disposable Sprint 6 video fixture");
      await ownerPage.getByLabel("Genres", { exact: true }).fill("Test");
      const response = ownerPage.waitForResponse(
        (r) =>
          r.url() === api + "/admin/movies" && r.request().method() === "POST",
      );
      await ownerPage
        .getByRole("button", { name: "Create draft", exact: true })
        .click();
      const created = await response;
      expect(created.status()).toBe(201);
      const body = await created.json();
      const id = body.movieId ?? body.id;
      movieIds.push(id);
      await expect(ownerPage.getByText("Draft created")).toBeVisible();
      return id as string;
    }
    const fault = (args: string[]) => {
      const result = composeFault(args);
      expect(
        result.status,
        `Disposable fault injection command failed: ${result.stderr}`,
      ).toBe(0);
    };
    const filmSearch = (page: Page) => page.getByLabel("Search films");
    try {
      owner = await register(ownerPage, "owner");
      const friend = await register(friendPage, "friend");
      grantFixtureAdmin(owner.userId);
      await ownerPage.getByRole("button", { name: "Account" }).first().click();
      await ownerPage.getByRole("menuitem", { name: "Sign out" }).click();
      await expect(
        ownerPage.getByRole("link", { name: "Sign in", exact: true }).first(),
      ).toBeVisible();
      owner = await signIn(ownerPage, owner);
      const ownerUserId = owner.userId;
      const ownerName = `Updated ${owner.username}`;
      await test.step("KIN-253: profile changes survive reload", async () => {
        await ownerPage.goto("/profile");
        await ownerPage.getByLabel("Name", { exact: true }).fill(ownerName);
        // R3 edits genres as tokens instead of a comma-separated text field.
        const genreInput = ownerPage.getByLabel("Add a genre");
        for (const genre of ["Drama", "Sci-Fi"]) {
          await genreInput.fill(genre);
          await genreInput.press("Enter");
        }
        await ownerPage.getByLabel("Languages", { exact: true }).fill("uk, en");
        await ownerPage.getByLabel("Autoplay", { exact: true }).check();
        await ownerPage.getByRole("button", { name: "Save", exact: true }).click();
        await expect(
          ownerPage.getByText("Profile saved", { exact: true }),
        ).toBeVisible();
        await ownerPage.reload();
        await expect(ownerPage.getByLabel("Name", { exact: true })).toHaveValue(
          ownerName,
        );
        const genres = ownerPage.getByRole("group", { name: "Genres you like" });
        await expect(
          genres.getByRole("button", { name: /^Remove / }),
        ).toHaveCount(2);
        await expect(
          genres.getByRole("button", { name: "Remove Drama" }),
        ).toBeVisible();
        await expect(
          genres.getByRole("button", { name: "Remove Sci-Fi" }),
        ).toBeVisible();
        await expect(
          ownerPage.getByLabel("Languages", { exact: true }),
        ).toHaveValue("uk, en");
        await expect(ownerPage.getByLabel("Autoplay", { exact: true })).toBeChecked();
        const persisted = await ownerPage.request.get(`${api}/users/me`, {
          headers: { authorization: `Bearer ${owner!.token}` },
        });
        expect(persisted.ok()).toBe(true);
        expect(await persisted.json()).toMatchObject({
          displayName: ownerName,
          preferences: {
            genres: ["Drama", "Sci-Fi"],
            languages: ["uk", "en"],
            autoplay: true,
          },
        });
      });
      await test.step("KIN-254/KIN-256: minimum search and mutual friendship", async () => {
        await ownerPage.goto("/users/search");
        const input = ownerPage.getByPlaceholder("Name or username");
        const queries: string[] = [];
        ownerPage.on("request", (r) => {
          if (r.url().includes("/api/users/search")) queries.push(r.url());
        });
        await input.fill("s");
        await ownerPage.getByRole("button", { name: "Search people" }).click();
        await expect(ownerPage.getByText("At least 2 characters")).toBeVisible();
        expect(queries).toHaveLength(0);
        await input.fill(friend.username);
        await ownerPage.getByRole("button", { name: "Search people" }).click();
        const row = ownerPage
          .locator("li")
          .filter({ hasText: `@${friend.username}` });
        await expect(row).toBeVisible();
        await row
          .getByRole("button", { name: `Add ${friend.displayName}` })
          .click();
        await expect(row.getByText("Sent", { exact: true })).toBeVisible();
        await waitForFriendRequest(friendPage, friend.token, ownerUserId);
        // R3 has no PENDING badge; the pending state is asserted on the API.
        const pending = await friendPage.request.get(
          `${api}/friend-requests/incoming`,
          { headers: { authorization: `Bearer ${friend.token}` } },
        );
        expect(pending.ok()).toBe(true);
        expect(
          (
            (await pending.json()) as {
              items: { fromUserId: string; status: string }[];
            }
          ).items.find((r) => r.fromUserId === ownerUserId)?.status,
        ).toBe("PENDING");
        await friendPage.goto("/friends?tab=requests");
        const incoming = friendPage
          .getByRole("region", { name: "Received" })
          .locator("li")
          .filter({ hasText: owner!.username });
        await expect(incoming).toBeVisible({ timeout: 30_000 });
        await incoming
          .getByRole("button", { name: "Accept", exact: true })
          .click();
        await expect(incoming).toHaveCount(0);
        await friendPage.goto("/friends");
        await expect(
          friendPage.locator("li").filter({ hasText: ownerName }),
        ).toBeVisible();
        await ownerPage.goto("/friends");
        await expect(
          ownerPage.locator("li").filter({ hasText: `@${friend.username}` }),
        ).toBeVisible();
      });
      const title = `S6 published ${randomUUID()}`,
        draftTitle = `S6 hidden ${randomUUID()}`;
      const draftId = await createDraft(draftTitle);
      expect(draftId).toBeTruthy();
      const movieId = await createDraft(title);
      await test.step("KIN-229/KIN-129: direct multipart retry and actual container FFmpeg", async () => {
        let failed = false;
        const puts = new Map<string, number>();
        await ownerPage.route(
          (url) =>
            storageBase
              ? isStorage(url)
              : url.href.startsWith("http://localhost:9000/"),
          async (route) => {
            const request = route.request(),
              url = new URL(request.url());
            if (
              request.method() !== "PUT" ||
              !url.searchParams.has("partNumber")
            )
              return route.continue();
            const part = url.searchParams.get("partNumber")!;
            puts.set(part, (puts.get(part) ?? 0) + 1);
            if (part === "2" && !failed) {
              failed = true;
              return route.abort("failed");
            }
            return route.continue();
          },
        );
        // R3: the editor that created the draft shows the Video section in place
        // (the old separate "Upload video" page link is gone).
        const video = ownerPage.getByRole("region", { name: "Video" });
        await video
          .getByLabel("Video file")
          .setInputFiles(resolve(process.env.E2E_MEDIA_FIXTURE!));
        await video
          .getByRole("button", { name: "Start upload", exact: true })
          .click();
        await expect(
          video.getByText(
            "Upload complete. You can leave this page; transcoding continues on the server.",
          ),
        ).toBeVisible({ timeout: 90_000 });
        await expect(video.getByText("Transcoding", { exact: true })).toBeVisible();
        expect(failed).toBe(true);
        expect(puts.get("1")).toBe(1);
        expect(puts.get("2")).toBe(2);
        await expect
          .poll(
            async () => {
              const r = await ownerPage.request.get(
                `${api}/admin/movies/${movieId}`,
                { headers: { authorization: `Bearer ${owner!.token}` } },
              );
              expect(r.ok()).toBe(true);
              return (await r.json()).mediaStatus;
            },
            { timeout: 180_000, intervals: [1000, 2000, 5000] },
          )
          .toBe("READY");
      });
      await test.step("KIN-258/KIN-259: scheduled publication and published-only indexed search", async () => {
        const scheduleAt = new Date(Date.now() + 10_000).toISOString();
        const scheduled = await ownerPage.request.post(
          `${api}/admin/movies/${movieId}/schedule`,
          {
            headers: { authorization: `Bearer ${owner!.token}` },
            data: { publishAt: scheduleAt },
          },
        );
        expect(scheduled.status()).toBe(200);
        expect(await scheduled.json()).toMatchObject({
          publicationStatus: "SCHEDULED",
          mediaStatus: "READY",
        });
        await ownerPage.goto("/movies/search");
        await filmSearch(ownerPage).fill(title);
        const unpublished = await ownerPage.request.get(
          `${api}/movies/search?q=${encodeURIComponent(title)}`,
        );
        expect(unpublished.ok()).toBe(true);
        expect(JSON.stringify(await unpublished.json())).not.toContain(movieId);
        await expect
          .poll(
            async () => {
              const response = await ownerPage.request.get(
                `${api}/admin/movies/${movieId}`,
                { headers: { authorization: `Bearer ${owner!.token}` } },
              );
              expect(response.ok()).toBe(true);
              return (await response.json()).publicationStatus;
            },
            { timeout: 90_000, intervals: [1000, 2000, 5000] },
          )
          .toBe("PUBLISHED");
        await expect
          .poll(
            async () => {
              const response = await ownerPage.request.get(
                `${api}/movies/search?q=${encodeURIComponent(title)}`,
              );
              expect(response.ok()).toBe(true);
              const result = await response.json();
              return result.hits.some(
                (hit: { movieId?: string; id?: string }) =>
                  hit.movieId === movieId || hit.id === movieId,
              );
            },
            { timeout: 30_000, intervals: [1000, 2000, 5000] },
          )
          .toBe(true);
        await ownerPage.goto("/movies/search");
        await filmSearch(ownerPage).fill(title);
        await expect(
          ownerPage.getByRole("link", { name: title, exact: true }).first(),
        ).toBeVisible({ timeout: 30_000 });
        await filmSearch(ownerPage).fill(draftTitle);
        await expect(
          ownerPage.getByRole("link", { name: draftTitle, exact: true }),
        ).toHaveCount(0);
        const r = await ownerPage.request.get(
          `${api}/movies/search?q=${encodeURIComponent(draftTitle)}`,
        );
        expect(r.ok()).toBe(true);
        expect(JSON.stringify(await r.json())).not.toContain(draftId);
      });
      await test.step("KIN-129/KIN-261: decode signed HLS and toggle watchlist", async () => {
        await ownerPage.goto(`/movies/${movieId}`);
        // R3 mounts the solo player only after "Watch alone".
        await ownerPage.getByRole("button", { name: "Watch alone" }).click();
        const video = ownerPage.locator("video");
        await expect
          .poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState), {
            timeout: 45_000,
          })
          .toBeGreaterThanOrEqual(2);
        await video.evaluate(async (el: HTMLVideoElement) => {
          el.muted = true;
          await el.play();
        });
        await expect
          .poll(
            () => video.evaluate((el: HTMLVideoElement) => el.currentTime),
            { timeout: 15_000 },
          )
          .toBeGreaterThan(0.3);
        expect(storageRequests.some((path) => path.endsWith(".ts"))).toBe(true);
        await ownerPage
          .getByRole("button", { name: "Save to library", exact: true })
          .click();
        await expect(
          ownerPage.getByRole("button", { name: "Saved to library", exact: true }),
        ).toBeVisible();
        await ownerPage.goto("/watchlist");
        const row = ownerPage.locator("li").filter({ hasText: title });
        await expect(row).toBeVisible();
        await row
          .getByRole("button", { name: `Remove ${title}`, exact: true })
          .click();
        await expect(row).toHaveCount(0);
      });
      await ownerPage.goto(`/movies/${movieId}`);
      await ownerPage
        .getByRole("button", { name: "Watch together", exact: true })
        .click();
      const startSheet = ownerPage.getByRole("dialog", {
        name: "Watch together",
      });
      await startSheet.getByRole("radio", { name: "Public", exact: true }).check();
      await startSheet
        .getByRole("button", { name: "Open the room", exact: true })
        .click();
      await expect(ownerPage).toHaveURL(/\/rooms\/[0-9a-f-]+$/i);
      const roomId = new URL(ownerPage.url()).pathname.split("/").at(-1)!;
      roomIds.push(roomId);
      await expectRole(ownerPage, owner.token, roomId, "OWNER");
      await friendPage.goto(`/rooms/${roomId}`);
      await expectRole(friendPage, friend.token, roomId, "VIEWER");
      // Viewer: no playback control exists at all (hidden or not), only the lock pill.
      await expect(friendPage.getByLabel("Host controls playback")).toBeAttached();
      await expect(
        friendPage.getByRole("button", {
          name: /for everyone$/,
          includeHidden: true,
        }),
      ).toHaveCount(0);
      // Friends by now, so the role select names the friend.
      await ownerPage
        .getByRole("button", { name: /^People, \d+ of 20$/ })
        .click();
      const peopleSheet = ownerPage.getByRole("dialog");
      // The friend's seat arrives through the members refresh on the owner's
      // socket: wait for it like rooms.live does, then pick it by name.
      // getByLabel(exact) would also see the <option> texts inside the label;
      // the accessible name of the select is exactly "Role for <name>".
      const friendRole = peopleSheet.getByRole("combobox", {
        name: `Role for ${friend.displayName}`,
        exact: true,
      });
      await expect(
        friendRole,
        `people sheet: ${await peopleSheet.innerText().catch(() => "(none)")}`,
      ).toHaveValue("VIEWER", { timeout: 30_000 });
      await friendRole.selectOption("CONTROLLER");
      await expectRole(friendPage, friend.token, roomId, "CONTROLLER");
      await peopleSheet.getByRole("button", { name: "Close", exact: true }).click();
      await expect(peopleSheet).toBeHidden();
      await test.step("KIN-288/KIN-292/KIN-293: bidirectional playback, chat and reactions", async () => {
        for (const page of [ownerPage, friendPage])
          await expect
            .poll(
              () =>
                page
                  .locator("video")
                  .evaluate((el: HTMLVideoElement) => el.readyState),
              { timeout: 45_000 },
            )
            .toBeGreaterThanOrEqual(2);
        // Before the film starts, R3 shows the host a single "Start" action.
        await ownerPage
          .getByRole("button", { name: "Start", exact: true })
          .click();
        await expectPlayback(friendPage, "PLAYING");
        await expect
          .poll(async () => {
            const enable = friendPage.getByRole("button", {
              name: "Join",
              exact: true,
            });
            if (await enable.isVisible()) await enable.click();
            return friendPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.paused);
          })
          .toBe(false);
        await ownerPage
          .getByRole("button", { name: "Pause for everyone", exact: true })
          .click();
        await expectPlayback(friendPage, "PAUSED");
        await expect
          .poll(() =>
            friendPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.paused),
          )
          .toBe(true);
        await friendPage
          .getByRole("button", { name: "Play for everyone", exact: true })
          .click();
        await expectPlayback(ownerPage, "PLAYING");
        await expect
          .poll(() =>
            ownerPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.paused),
          )
          .toBe(false);
        await friendPage
          .getByRole("button", { name: "Pause for everyone", exact: true })
          .click();
        await expectPlayback(ownerPage, "PAUSED");
        await expect
          .poll(() =>
            ownerPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.paused),
          )
          .toBe(true);
        await seekTo(friendPage, 6);
        await expectPlayback(ownerPage, "PAUSED", 6);
        await expect
          .poll(() =>
            ownerPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.currentTime),
          )
          .toBeCloseTo(6, 0);
        await seekTo(ownerPage, 4);
        await expectPlayback(friendPage, "PAUSED", 4);
        await expect
          .poll(() =>
            friendPage
              .locator("video")
              .evaluate((el: HTMLVideoElement) => el.currentTime),
          )
          .toBeCloseTo(4, 0);
        await ownerPage
          .getByLabel("Message", { exact: true })
          .fill("hello from owner");
        await ownerPage
          .getByRole("button", { name: "Send", exact: true })
          .click();
        await expect(
          friendPage.getByLabel("Messages", { exact: true }),
        ).toContainText("hello from owner");
        await friendPage
          .getByLabel("Message", { exact: true })
          .fill("hello from friend");
        await friendPage
          .getByRole("button", { name: "Send", exact: true })
          .click();
        await expect(
          ownerPage.getByLabel("Messages", { exact: true }),
        ).toContainText("hello from friend");
        // R3 floats the emoji over the sender's seat and announces "<name> reacted <emoji>".
        await friendPage.getByRole("button", { name: "React fire" }).click();
        await expect(
          ownerPage.getByRole("region", { name: "The row" }),
        ).toContainText("🔥");
        await expect(ownerPage.getByLabel("Recent reactions")).toContainText(
          `${friend.displayName} reacted fire`,
        );
        await ownerPage.getByRole("button", { name: "React laugh" }).click();
        await expect(
          friendPage.getByRole("region", { name: "The row" }),
        ).toContainText("😂");
        await expect(friendPage.getByLabel("Recent reactions")).toContainText(
          `${ownerName} reacted laugh`,
        );
      });
      await test.step("KIN-205/KIN-294: interrupted Pub/Sub reconnects with snapshot, not replay", async () => {
        const before = sockets.length;
        fault([
          "exec",
          "-T",
          "rooms-redis",
          "redis-cli",
          "CLIENT",
          "KILL",
          "TYPE",
          "pubsub",
        ]);
        await expect
          .poll(() => sockets.length, { timeout: 30_000 })
          .toBeGreaterThanOrEqual(before + 2);
        await expect(timeline(ownerPage)).toHaveAttribute("aria-valuenow", "4", {
          timeout: 30_000,
        });
        await expect(timeline(friendPage)).toHaveAttribute(
          "aria-valuenow",
          "4",
        );
        for (const frames of sockets.slice(before)) {
          await expect.poll(() => frames.length).toBeGreaterThan(0);
          expect(frames[0].type).toBe("room.state_sync");
          expect(Number(frames[0].positionSeconds)).toBeCloseTo(4, 0);
          expect(
            frames.filter((f) => f.type === "room.playback_state_changed"),
          ).toHaveLength(0);
        }
      });
      await test.step("KIN-182: restarted Rooms process resynchronizes both browsers", async () => {
        const before = sockets.length;
        fault(["restart", "rooms"]);
        await expect
          .poll(() => sockets.length, { timeout: 60_000 })
          .toBeGreaterThanOrEqual(before + 2);
        await expect(timeline(ownerPage)).toHaveAttribute("aria-valuenow", "4", {
          timeout: 60_000,
        });
        await expect(timeline(friendPage)).toHaveAttribute(
          "aria-valuenow",
          "4",
        );
        await expect
          .poll(
            () =>
              sockets
                .slice(before)
                .filter((frames) => frames[0]?.type === "room.state_sync")
                .length,
          )
          .toBeGreaterThanOrEqual(2);
      });
      expect(forbidden).toEqual([]);
    } finally {
      if (owner)
        for (const id of roomIds) {
          const r = await ownerPage.request.delete(`${api}/rooms/${id}`, {
            headers: { authorization: `Bearer ${owner.token}` },
          });
          expect(r.ok()).toBe(true);
        }
      await Promise.all(contexts.map((context) => context.close()));
      await cleanFixtures(userIds, movieIds, sessions);
    }
  });
});
