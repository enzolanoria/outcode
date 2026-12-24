import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-turbopack/client.node");
const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;
const appRoot = fileURLToPath(new URL("../", import.meta.url));

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test(
  "Phase 04B room actions, invite previews, snapshot API, and rate limits",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL." },
  async (t) => {
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));
    const manifest = JSON.parse(
      await readFile(
        new URL("../.next/server/server-reference-manifest.json", import.meta.url),
        "utf8",
      ),
    );
    const actionId = (name) => {
      const entry = Object.entries(manifest.node).find(
        ([, action]) => action.exportedName === name,
      );
      assert.ok(entry, "Build does not contain " + name);
      return entry[0];
    };

    const port = await freePort();
    const base = "http://127.0.0.1:" + port;
    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();
    const players = [];
    let server;

    try {
      server = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
        {
          cwd: appRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: base,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
            NEXT_TELEMETRY_DISABLED: "1",
          },
          windowsHide: true,
          stdio: "ignore",
        },
      );

      for (let i = 0; ; i++) {
        try {
          if ((await globalThis.fetch(base + "/login")).ok) break;
        } catch {
          // Retry while temporary production server boots.
        }
        assert.ok(i < 100 && server.exitCode === null, "Local production server failed to start.");
        await delay(150);
      }

      async function login(email, password) {
        const response = await globalThis.fetch(base + "/api/auth/sign-in/email", {
          method: "POST",
          headers: { Origin: base, "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(response.status, 200, "Disposable player login failed.");
        const cookie = response.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; ");
        assert.ok(cookie);
        return cookie;
      }

      async function createPlayer({ withProfile = true, customAvatarFile = null } = {}) {
        const suffix = randomUUID().replaceAll("-", "");
        const id = "phase04b_security_" + suffix;
        const username = "rm_" + suffix.slice(0, 12);
        const email = id + "@example.com";
        const password = randomBytes(25).toString("hex");
        await db.query(
          'INSERT INTO "user" ("id","name","email","emailVerified","updatedAt") VALUES ($1,$2,$3,true,CURRENT_TIMESTAMP)',
          [id, username, email],
        );
        players.push({ id, email });
        await db.query(
          'INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,$3,$4,$5,CURRENT_TIMESTAMP)',
          [randomUUID(), id, "credential", id, await hashPassword(password)],
        );
        if (withProfile) {
          await db.query(
            'INSERT INTO "player_profile" ("userId","username","displayName","avatar","avatarFile","language","updatedAt") VALUES ($1,$2,$3,$4,$5,\'typescript\',CURRENT_TIMESTAMP)',
            [
              id,
              username,
              "Player " + suffix.slice(0, 6),
              customAvatarFile ? "custom" : "robot",
              customAvatarFile,
            ],
          );
        }
        return {
          id,
          username,
          email,
          password,
          customAvatarFile,
          cookie: await login(email, password),
        };
      }

      async function action(player, route, name, args) {
        const body = await encodeReply(args);
        const headers = {
          Origin: base,
          Cookie: player?.cookie ?? "",
          "Next-Action": actionId(name),
          Accept: "text/x-component",
        };
        if (typeof body === "string") headers["Content-Type"] = "text/plain;charset=UTF-8";
        const response = await globalThis.fetch(base + route, {
          method: "POST",
          headers,
          body,
          redirect: "manual",
        });
        const content = await response.text();
        assert.ok(
          [200, 303].includes(response.status),
          "Server Action returned " + response.status,
        );
        return { content, redirect: response.headers.get("x-action-redirect") };
      }

      const secretAvatarFile = `${randomUUID()}.webp`;
      const host = await createPlayer({ customAvatarFile: secretAvatarFile });
      const guest = await createPlayer();
      const outsider = await createPlayer();
      const onboarding = await createPlayer({ withProfile: false });

      await t.test("signed-out and incomplete-profile requests are blocked", async () => {
        for (const [actor, redirect, apiStatus] of [
          [null, "/login", 401],
          [onboarding, "/onboarding", 403],
        ]) {
          for (const route of ["/rooms", "/rooms/K7M9P2"]) {
            const response = await globalThis.fetch(base + route, {
              headers: { Cookie: actor?.cookie ?? "" },
              redirect: "manual",
            });
            assert.equal(response.status, 307);
            assert.equal(response.headers.get("location"), redirect);
          }

          const apiResponse = await globalThis.fetch(base + "/api/rooms/K7M9P2", {
            headers: { Cookie: actor?.cookie ?? "" },
          });
          assert.equal(apiResponse.status, apiStatus);
          assert.equal(apiResponse.headers.get("cache-control"), "private, no-store");

          for (const [name, args] of [
            ["createRoomAction", [{}]],
            ["lookupRoomAction", [{ code: "K7M9P2" }]],
            ["joinRoomAction", [{ code: "K7M9P2" }]],
            ["leaveRoomAction", [{ code: "K7M9P2" }]],
          ]) {
            const response = await action(actor, "/rooms", name, args);
            assert.ok(response.redirect?.startsWith(redirect));
          }
        }
      });

      await t.test("strict validation rejects forged fields and invalid codes", async () => {
        for (const payload of [
          { mode: "rush", maxPlayers: 1 },
          { mode: "rush", maxPlayers: 9 },
          { mode: "boss", maxPlayers: 4 },
          { mode: "rush", hostUserId: host.id },
          { mode: "rush", status: "in_progress" },
        ]) {
          const res = await action(outsider, "/rooms", "createRoomAction", [payload]);
          assert.match(res.content, /"status":"invalid"/);
        }

        const badLookup = await action(outsider, "/rooms", "lookupRoomAction", [
          { code: "O0I1L2" },
        ]);
        assert.match(badLookup.content, /"status":"invalid"/);

        const badJoin = await action(outsider, "/rooms", "joinRoomAction", [
          { code: "K7M9P2", userId: host.id },
        ]);
        assert.match(badJoin.content, /"status":"invalid"/);

        const badApi = await globalThis.fetch(base + "/api/rooms/O0I1L2", {
          headers: { Cookie: outsider.cookie },
        });
        assert.equal(badApi.status, 400);
        assert.equal(badApi.headers.get("cache-control"), "private, no-store");
      });

      let roomCode = "";
      let roomName = "";
      await t.test(
        "concurrent createRoomAction enforces one-active-room-per-player without duplicates",
        async () => {
          const [first, second] = await Promise.all([
            action(host, "/rooms", "createRoomAction", [
              { name: "Friday Rush", mode: "rush", maxPlayers: 2 },
            ]),
            action(host, "/rooms", "createRoomAction", [
              { name: "Duplicate Rush", mode: "hunt", maxPlayers: 2 },
            ]),
          ]);
          const combined = [first.content, second.content];
          assert.equal(combined.filter((c) => /"status":"created"/.test(c)).length, 1);
          assert.equal(combined.filter((c) => /"status":"already_in_room"/.test(c)).length, 1);

          const rooms = (
            await db.query('SELECT "id","code","name" FROM "room" WHERE "hostUserId"=$1', [host.id])
          ).rows;
          assert.equal(rooms.length, 1);
          roomCode = rooms[0].code;
          roomName = rooms[0].name;
          assert.match(roomCode, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
          assert.ok(["Friday Rush", "Duplicate Rush"].includes(roomName));

          // Dashboard and Rooms hub show active room and set private, no-store on /rooms.
          const hub = await globalThis.fetch(base + "/rooms", {
            headers: { Cookie: host.cookie },
          });
          assert.equal(hub.status, 200);
          assert.equal(hub.headers.get("cache-control"), "private, no-store");
          const hubHtml = await hub.text();
          assert.match(hubHtml, /Active room/);
          assert.match(hubHtml, new RegExp(roomName));

          const dash = await globalThis.fetch(base + "/dashboard", {
            headers: { Cookie: host.cookie },
          });
          assert.equal(dash.status, 200);
          assert.match(await dash.text(), /Return to room/);
        },
      );

      await t.test(
        "non-member invite URL and lookup never auto-join or expose player roster",
        async () => {
          const apiNonMember = await globalThis.fetch(base + "/api/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(apiNonMember.status, 403);
          assert.equal(apiNonMember.headers.get("cache-control"), "private, no-store");
          const apiBody = await apiNonMember.json();
          assert.deepEqual(apiBody, { status: "not_member" });

          const invitePage = await globalThis.fetch(base + "/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(invitePage.status, 200);
          assert.equal(invitePage.headers.get("cache-control"), "private, no-store");
          const inviteHtml = await invitePage.text();
          assert.match(inviteHtml, /Join private room/);
          assert.match(inviteHtml, new RegExp(roomName));
          assert.doesNotMatch(inviteHtml, new RegExp(host.username));
          assert.doesNotMatch(inviteHtml, new RegExp(secretAvatarFile));

          // GET request must NEVER auto-join the room.
          const memberCount = (
            await db.query(
              'SELECT count(*)::int AS count FROM "room_member" rm JOIN "room" r ON r.id = rm."roomId" WHERE r.code=$1 AND rm.status=\'active\'',
              [roomCode],
            )
          ).rows[0].count;
          assert.equal(memberCount, 1);

          const lookup = await action(guest, "/rooms", "lookupRoomAction", [{ code: roomCode }]);
          assert.match(lookup.content, /"status":"preview"/);
          assert.doesNotMatch(lookup.content, new RegExp(host.username));
          assert.doesNotMatch(lookup.content, new RegExp(secretAvatarFile));
        },
      );

      await t.test(
        "explicit POST join grants authorized snapshot without leaking private avatarFile",
        async () => {
          const joined = await action(guest, "/rooms", "joinRoomAction", [{ code: roomCode }]);
          assert.match(joined.content, /"status":"joined"/);
          assert.doesNotMatch(joined.content, new RegExp(secretAvatarFile));

          const apiGuest = await globalThis.fetch(base + "/api/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(apiGuest.status, 200);
          assert.equal(apiGuest.headers.get("cache-control"), "private, no-store");
          const payload = await apiGuest.json();
          assert.equal(payload.status, "ok");
          assert.equal(payload.snapshot.members.length, 2);
          const hostEntry = payload.snapshot.members.find((m) => m.userId === host.id);
          assert.equal(hostEntry.hasCustomAvatar, true);
          assert.equal("avatarFile" in hostEntry, false);
          assert.equal(JSON.stringify(payload).includes(secretAvatarFile), false);

          // Guest lobby HTML renders member usernames but never host's private avatarFile.
          const lobbyRes = await globalThis.fetch(base + "/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(lobbyRes.status, 200);
          assert.equal(lobbyRes.headers.get("cache-control"), "private, no-store");
          const lobbyHtml = await lobbyRes.text();
          assert.match(lobbyHtml, new RegExp(host.username));
          assert.doesNotMatch(lobbyHtml, new RegExp(secretAvatarFile));

          // Host normal refresh immediately sees the newly joined guest (no stale cache).
          const hostRefreshJoined = await globalThis.fetch(base + "/rooms/" + roomCode, {
            headers: { Cookie: host.cookie },
          });
          assert.equal(hostRefreshJoined.status, 200);
          assert.equal(hostRefreshJoined.headers.get("cache-control"), "private, no-store");
          const hostJoinedHtml = (await hostRefreshJoined.text()).replaceAll("<!-- -->", "");
          assert.match(hostJoinedHtml, new RegExp(guest.username));
          assert.match(hostJoinedHtml, /2 \/ 2 players/);

          // Room is now full (2/2): outsider cannot join.
          const fullJoin = await action(outsider, "/rooms", "joinRoomAction", [{ code: roomCode }]);
          assert.match(fullJoin.content, /"status":"full"/);
        },
      );

      await t.test(
        "leaving promotes host, updates on refresh, and restricts closed summary to prior members",
        async () => {
          const hostLeave = await action(host, "/rooms/" + roomCode, "leaveRoomAction", [
            { code: roomCode },
          ]);
          assert.match(hostLeave.content, /"status":"left"/);
          assert.match(hostLeave.content, /"roomClosed":false/);
          assert.match(hostLeave.content, new RegExp(`"promotedHostUserId":"${guest.id}"`));

          // Remaining player's normal refresh immediately drops the departed host and reflects promotion.
          const guestRefreshLeft = await globalThis.fetch(base + "/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(guestRefreshLeft.status, 200);
          assert.equal(guestRefreshLeft.headers.get("cache-control"), "private, no-store");
          const guestLeftHtml = (await guestRefreshLeft.text()).replaceAll("<!-- -->", "");
          assert.doesNotMatch(guestLeftHtml, new RegExp(host.username));
          assert.match(guestLeftHtml, /1 \/ 2 players/);

          // Former member who left an active room loses snapshot access.
          const hostSnap = await globalThis.fetch(base + "/api/rooms/" + roomCode, {
            headers: { Cookie: host.cookie },
          });
          assert.equal(hostSnap.status, 403);
          assert.deepEqual(await hostSnap.json(), { status: "not_member" });

          // Last member leaving closes the room.
          const guestLeave = await action(guest, "/rooms/" + roomCode, "leaveRoomAction", [
            { code: roomCode },
          ]);
          assert.match(guestLeave.content, /"status":"left"/);
          assert.match(guestLeave.content, /"roomClosed":true/);

          // Prior member gets closed summary; outsider gets not_member.
          const closedForMember = await globalThis.fetch(base + "/api/rooms/" + roomCode, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(closedForMember.status, 200);
          const closedJson = await closedForMember.json();
          assert.equal(closedJson.status, "closed");
          assert.equal(closedJson.room.code, roomCode);

          const closedForOutsider = await globalThis.fetch(base + "/api/rooms/" + roomCode, {
            headers: { Cookie: outsider.cookie },
          });
          assert.equal(closedForOutsider.status, 403);
          assert.deepEqual(await closedForOutsider.json(), { status: "not_member" });
        },
      );

      await t.test(
        "rate limits apply to direct invite URLs, lookup, create, and join",
        async () => {
          const prober = await createPlayer();
          // 30 lookups allowed per 60s across direct invite URL GETs and lookupRoomAction.
          for (let i = 0; i < 30; i++) {
            const res = await globalThis.fetch(base + "/rooms/K7M9P2", {
              headers: { Cookie: prober.cookie },
            });
            assert.equal(res.status, 200);
          }
          const limitedPage = await globalThis.fetch(base + "/rooms/K7M9P2", {
            headers: { Cookie: prober.cookie },
          });
          assert.equal(limitedPage.status, 200);
          assert.match(await limitedPage.text(), /Too many room lookups/);

          const limitedAction = await action(prober, "/rooms", "lookupRoomAction", [
            { code: "K7M9P2" },
          ]);
          assert.match(limitedAction.content, /"status":"rate_limited"/);

          const limitedApi = await globalThis.fetch(base + "/api/rooms/K7M9P2", {
            headers: { Cookie: prober.cookie },
          });
          assert.equal(limitedApi.status, 429);
          assert.ok(Number(limitedApi.headers.get("retry-after")) >= 1);

          // Create rate limit: 5 per minute (independent bucket from lookup).
          for (let i = 0; i < 5; i++) {
            const created = await action(prober, "/rooms", "createRoomAction", [{ mode: "rush" }]);
            assert.match(created.content, /"status":"created"/);
            const createdCode = created.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
            assert.ok(createdCode);
            await action(prober, "/rooms/" + createdCode, "leaveRoomAction", [
              { code: createdCode },
            ]);
          }
          const sixthCreate = await action(prober, "/rooms", "createRoomAction", [
            { mode: "rush" },
          ]);
          assert.match(sixthCreate.content, /"status":"rate_limited"/);

          // Join rate limit: 15 per minute (independent bucket from lookup and create).
          for (let i = 0; i < 15; i++) {
            const res = await action(prober, "/rooms", "joinRoomAction", [{ code: "K7M9P2" }]);
            assert.doesNotMatch(res.content, /"status":"rate_limited"/);
          }
          const sixteenthJoin = await action(prober, "/rooms", "joinRoomAction", [
            { code: "K7M9P2" },
          ]);
          assert.match(sixteenthJoin.content, /"status":"rate_limited"/);
        },
      );
    } finally {
      if (server) server.kill();
      for (const player of players) {
        await db.query('DELETE FROM "user" WHERE "id"=$1 AND "email"=$2', [
          player.id,
          player.email,
        ]);
      }
      await db.end();
    }
  },
);
