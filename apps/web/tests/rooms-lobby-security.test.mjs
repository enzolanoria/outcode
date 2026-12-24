import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import sharp from "sharp";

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
  "Phase 04C interactive lobby controls, staged match flow, concurrency, and room-scoped avatars",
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
    let avatarDirectory;

    try {
      avatarDirectory = await mkdtemp(join(tmpdir(), "outcode-phase04c-avatars-"));
      const sampleWebp = await sharp({
        create: { width: 256, height: 256, channels: 3, background: "#ff5277" },
      })
        .webp({ quality: 80 })
        .toBuffer();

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
            OUTCODE_AVATAR_DIR: avatarDirectory,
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

      async function createPlayer({ withProfile = true, withCustomAvatar = false } = {}) {
        const suffix = randomUUID().replaceAll("-", "");
        const id = "phase04c_security_" + suffix;
        const username = "lb_" + suffix.slice(0, 12);
        const email = id + "@example.com";
        const password = randomBytes(25).toString("hex");
        let avatarFile = null;
        if (withCustomAvatar) {
          avatarFile = `${randomUUID()}.webp`;
          await writeFile(join(avatarDirectory, avatarFile), sampleWebp);
        }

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
              "Lobby " + suffix.slice(0, 5),
              avatarFile ? "custom" : "robot",
              avatarFile,
            ],
          );
        }
        return {
          id,
          username,
          email,
          password,
          avatarFile,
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

      const host = await createPlayer({ withCustomAvatar: true });
      const guest = await createPlayer({ withCustomAvatar: true });
      const third = await createPlayer();
      const onboarding = await createPlayer({ withProfile: false });

      await t.test(
        "signed-out and incomplete-profile requests are blocked on Phase 04C endpoints",
        async () => {
          for (const [actor, redirect, avatarStatus] of [
            [null, "/login", 401],
            [onboarding, "/onboarding", 403],
          ]) {
            const avatarRes = await globalThis.fetch(
              `${base}/api/rooms/K7M9P2/members/${host.id}/avatar`,
              { headers: { Cookie: actor?.cookie ?? "" } },
            );
            assert.equal(avatarRes.status, avatarStatus);
            assert.equal(avatarRes.headers.get("cache-control"), "private, no-store");

            for (const [name, args] of [
              ["toggleReadyAction", [{ code: "K7M9P2", isReady: true }]],
              [
                "updateRoomSettingsAction",
                [{ code: "K7M9P2", name: "Hacked", mode: "rush", maxPlayers: 4 }],
              ],
              ["kickMemberAction", [{ code: "K7M9P2", targetUserId: guest.id }]],
              ["transferHostAction", [{ code: "K7M9P2", targetUserId: guest.id }]],
              ["startRoomAction", [{ code: "K7M9P2" }]],
              ["returnToLobbyAction", [{ code: "K7M9P2" }]],
              ["closeRoomAction", [{ code: "K7M9P2" }]],
            ]) {
              const res = await action(actor, "/rooms/K7M9P2", name, args);
              assert.ok(res.redirect?.startsWith(redirect));
            }
          }
        },
      );

      // Create room and join guest so both are active members.
      const created = await action(host, "/rooms", "createRoomAction", [
        { name: "Phase 04C Lobby", mode: "rush", maxPlayers: 3 },
      ]);
      assert.match(created.content, /"status":"created"/);
      const roomCode = created.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
      assert.ok(roomCode);

      const guestJoin = await action(guest, "/rooms", "joinRoomAction", [{ code: roomCode }]);
      assert.match(guestJoin.content, /"status":"joined"/);

      await t.test(
        "room-scoped custom avatar delivery enforces active co-membership and never leaks avatarFile",
        async () => {
          const hostAvatarUrl = `${base}/api/rooms/${roomCode}/members/${host.id}/avatar`;
          const guestAvatarUrl = `${base}/api/rooms/${roomCode}/members/${guest.id}/avatar`;

          // Active co-member receives 200 WebP with private, no-store headers.
          const coMemberRes = await globalThis.fetch(hostAvatarUrl, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(coMemberRes.status, 200);
          assert.equal(coMemberRes.headers.get("content-type"), "image/webp");
          assert.equal(coMemberRes.headers.get("cache-control"), "private, no-store");
          assert.equal(coMemberRes.headers.get("x-content-type-options"), "nosniff");
          const meta = await sharp(Buffer.from(await coMemberRes.arrayBuffer())).metadata();
          assert.equal(meta.width, 256);
          assert.equal(meta.height, 256);

          // Active host can also read guest's room-scoped avatar.
          assert.equal(
            (await globalThis.fetch(guestAvatarUrl, { headers: { Cookie: host.cookie } })).status,
            200,
          );

          // Non-member receives 404.
          const outsiderRes = await globalThis.fetch(hostAvatarUrl, {
            headers: { Cookie: third.cookie },
          });
          assert.equal(outsiderRes.status, 404);
          assert.equal(outsiderRes.headers.get("cache-control"), "private, no-store");

          // Owner-only /api/avatar/[filename] remains blocked for co-members.
          assert.equal(
            (
              await globalThis.fetch(`${base}/api/avatar/${host.avatarFile}`, {
                headers: { Cookie: guest.cookie },
              })
            ).status,
            404,
          );

          // Neither API snapshot nor lobby HTML ever leaks raw avatarFile names.
          const snapRes = await globalThis.fetch(`${base}/api/rooms/${roomCode}`, {
            headers: { Cookie: guest.cookie },
          });
          const snapText = await snapRes.text();
          assert.equal(snapText.includes(host.avatarFile), false);
          assert.equal(snapText.includes(guest.avatarFile), false);

          const pageHtml = await (
            await globalThis.fetch(`${base}/rooms/${roomCode}`, {
              headers: { Cookie: guest.cookie },
            })
          ).text();
          assert.equal(pageHtml.includes(host.avatarFile), false);
          assert.equal(pageHtml.includes(guest.avatarFile), false);
          assert.match(pageHtml, new RegExp(`/api/rooms/${roomCode}/members/${host.id}/avatar`));
        },
      );

      await t.test(
        "authorization and strict validation enforce host vs non-host vs outsider boundaries",
        async () => {
          // Non-host cannot invoke host-only actions.
          for (const [name, args] of [
            [
              "updateRoomSettingsAction",
              [{ code: roomCode, name: "Hijacked", mode: "hunt", maxPlayers: 4 }],
            ],
            ["kickMemberAction", [{ code: roomCode, targetUserId: host.id }]],
            ["transferHostAction", [{ code: roomCode, targetUserId: host.id }]],
            ["startRoomAction", [{ code: roomCode }]],
            ["returnToLobbyAction", [{ code: roomCode }]],
            ["closeRoomAction", [{ code: roomCode }]],
          ]) {
            const res = await action(guest, "/rooms/" + roomCode, name, args);
            assert.match(res.content, /"status":"forbidden"/);
          }

          // Host cannot toggle ready.
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: true },
              ])
            ).content,
            /"status":"forbidden"/,
          );

          // Non-member receives not_member on lobby mutations.
          assert.match(
            (
              await action(third, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: true },
              ])
            ).content,
            /"status":"not_member"/,
          );

          // Validation rejects self-kick, self-transfer, blank name, forged fields, and invalid capacity.
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "kickMemberAction", [
                { code: roomCode, targetUserId: host.id },
              ])
            ).content,
            /"status":"invalid"/,
          );
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "transferHostAction", [
                { code: roomCode, targetUserId: host.id },
              ])
            ).content,
            /"status":"invalid"/,
          );
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "updateRoomSettingsAction", [
                { code: roomCode, name: "   ", mode: "rush", maxPlayers: 3 },
              ])
            ).content,
            /"status":"invalid"/,
          );
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "updateRoomSettingsAction", [
                {
                  code: roomCode,
                  name: "Valid",
                  mode: "rush",
                  maxPlayers: 3,
                  hostUserId: third.id,
                },
              ])
            ).content,
            /"status":"invalid"/,
          );
        },
      );

      await t.test(
        "readiness, mode-change reset, Match staged view, and Return to lobby work end-to-end",
        async () => {
          // Cannot start while guest is not ready.
          assert.match(
            (await action(host, "/rooms/" + roomCode, "startRoomAction", [{ code: roomCode }]))
              .content,
            /"status":"players_not_ready"/,
          );

          // Guest marks ready -> canStart becomes true.
          const ready = await action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
            { code: roomCode, isReady: true },
          ]);
          assert.match(ready.content, /"status":"updated"/);
          assert.match(ready.content, /"canStart":true/);

          // Host changes mode -> readiness resets automatically.
          const settingsUpdated = await action(
            host,
            "/rooms/" + roomCode,
            "updateRoomSettingsAction",
            [{ code: roomCode, name: "Relay Arena", mode: "relay", maxPlayers: 4 }],
          );
          assert.match(settingsUpdated.content, /"status":"updated"/);
          assert.match(settingsUpdated.content, /"canStart":false/);
          assert.match(settingsUpdated.content, /"startBlocker":"players_not_ready"/);

          // Guest readies up again -> host stages match.
          assert.match(
            (
              await action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: true },
              ])
            ).content,
            /"canStart":true/,
          );

          const started = await action(host, "/rooms/" + roomCode, "startRoomAction", [
            { code: roomCode },
          ]);
          assert.match(started.content, /"status":"started"/);
          assert.match(started.content, /"status":"in_progress"/);

          // GET /rooms/[code] renders "Match staged" with live gameplay notice and private, no-store header.
          const stagedRes = await globalThis.fetch(`${base}/rooms/${roomCode}`, {
            headers: { Cookie: guest.cookie },
          });
          assert.equal(stagedRes.status, 200);
          assert.equal(stagedRes.headers.get("cache-control"), "private, no-store");
          const stagedHtml = await stagedRes.text();
          assert.match(stagedHtml, /Match staged/);
          assert.match(stagedHtml, /Live gameplay and code execution are not yet available/);

          // Waiting-only mutations rejected while staged.
          assert.match(
            (
              await action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: false },
              ])
            ).content,
            /"status":"not_waiting"/,
          );
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "updateRoomSettingsAction", [
                { code: roomCode, name: "Blocked", mode: "rush", maxPlayers: 4 },
              ])
            ).content,
            /"status":"not_waiting"/,
          );

          // Host returns to lobby -> status waiting, readiness reset.
          const returned = await action(host, "/rooms/" + roomCode, "returnToLobbyAction", [
            { code: roomCode },
          ]);
          assert.match(returned.content, /"status":"returned"/);
          assert.match(returned.content, /"status":"waiting"/);
          assert.match(returned.content, /"canStart":false/);
        },
      );

      await t.test(
        "concurrent startRoomAction and unready toggle preserve consistent DB state",
        async () => {
          assert.match(
            (
              await action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: true },
              ])
            ).content,
            /"canStart":true/,
          );

          const [startRes, unreadyRes] = await Promise.all([
            action(host, "/rooms/" + roomCode, "startRoomAction", [{ code: roomCode }]),
            action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
              { code: roomCode, isReady: false },
            ]),
          ]);

          const roomRow = (
            await db.query('SELECT "status" FROM "room" WHERE "code"=$1', [roomCode])
          ).rows[0];
          if (roomRow.status === "in_progress") {
            assert.match(startRes.content, /"status":"started"/);
            assert.match(unreadyRes.content, /"status":"not_waiting"/);
            // Return to waiting for subsequent tests.
            assert.match(
              (
                await action(host, "/rooms/" + roomCode, "returnToLobbyAction", [
                  { code: roomCode },
                ])
              ).content,
              /"status":"returned"/,
            );
          } else {
            assert.equal(roomRow.status, "waiting");
            assert.match(unreadyRes.content, /"status":"updated"/);
            assert.match(startRes.content, /"status":"players_not_ready"/);
          }
        },
      );

      await t.test(
        "kick, host transfer, leave, expiry, and host close revoke room-scoped avatar access",
        async () => {
          // Third joins -> capacity_too_small check at 2 while 3 are active -> third gets avatar access.
          assert.match(
            (await action(third, "/rooms", "joinRoomAction", [{ code: roomCode }])).content,
            /"status":"joined"/,
          );
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "updateRoomSettingsAction", [
                { code: roomCode, name: "Relay Arena", mode: "relay", maxPlayers: 2 },
              ])
            ).content,
            /"status":"capacity_too_small"/,
          );
          const hostAvatarUrl = `${base}/api/rooms/${roomCode}/members/${host.id}/avatar`;
          const guestAvatarUrl = `${base}/api/rooms/${roomCode}/members/${guest.id}/avatar`;
          assert.equal(
            (await globalThis.fetch(hostAvatarUrl, { headers: { Cookie: third.cookie } })).status,
            200,
          );

          // Kick third -> avatar access revoked immediately; cannot rejoin or mutate.
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "kickMemberAction", [
                { code: roomCode, targetUserId: third.id },
              ])
            ).content,
            /"status":"kicked"/,
          );
          assert.equal(
            (await globalThis.fetch(hostAvatarUrl, { headers: { Cookie: third.cookie } })).status,
            404,
          );
          assert.match(
            (await action(third, "/rooms", "joinRoomAction", [{ code: roomCode }])).content,
            /"status":"kicked"/,
          );

          // Transfer host from host -> guest: host loses host privileges, guest gains them.
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "transferHostAction", [
                { code: roomCode, targetUserId: guest.id },
              ])
            ).content,
            /"status":"transferred"/,
          );
          assert.match(
            (await action(host, "/rooms/" + roomCode, "closeRoomAction", [{ code: roomCode }]))
              .content,
            /"status":"forbidden"/,
          );
          assert.match(
            (
              await action(guest, "/rooms/" + roomCode, "updateRoomSettingsAction", [
                { code: roomCode, name: "Guest Hosted", mode: "hunt", maxPlayers: 4 },
              ])
            ).content,
            /"status":"updated"/,
          );

          // Host leaves -> avatar access for guest immediately revoked.
          assert.match(
            (await action(host, "/rooms/" + roomCode, "leaveRoomAction", [{ code: roomCode }]))
              .content,
            /"status":"left"/,
          );
          assert.equal(
            (await globalThis.fetch(guestAvatarUrl, { headers: { Cookie: host.cookie } })).status,
            404,
          );

          // New host (guest) closes room -> avatar access revoked and DB room closed.
          assert.match(
            (await action(guest, "/rooms/" + roomCode, "closeRoomAction", [{ code: roomCode }]))
              .content,
            /"status":"closed"/,
          );
          assert.equal(
            (await globalThis.fetch(guestAvatarUrl, { headers: { Cookie: guest.cookie } })).status,
            404,
          );
          const closedRow = (
            await db.query('SELECT "status" FROM "room" WHERE "code"=$1', [roomCode])
          ).rows[0];
          assert.equal(closedRow.status, "closed");

          // Expired room revokes avatar access and closes room lazily via loadRoomWithExpiry.
          const secondCreated = await action(host, "/rooms", "createRoomAction", [
            { name: "Expiring Room", mode: "rush", maxPlayers: 2 },
          ]);
          const expiringCode = secondCreated.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
          assert.ok(expiringCode);
          assert.match(
            (await action(guest, "/rooms", "joinRoomAction", [{ code: expiringCode }])).content,
            /"status":"joined"/,
          );
          const expiringAvatarUrl = `${base}/api/rooms/${expiringCode}/members/${host.id}/avatar`;
          assert.equal(
            (await globalThis.fetch(expiringAvatarUrl, { headers: { Cookie: guest.cookie } }))
              .status,
            200,
          );

          // Expire the room in PostgreSQL and verify avatar endpoint closes it and returns 404.
          await db.query(
            'UPDATE "room" SET "expiresAt" = CURRENT_TIMESTAMP - INTERVAL \'5 minutes\' WHERE "code"=$1',
            [expiringCode],
          );
          assert.equal(
            (await globalThis.fetch(expiringAvatarUrl, { headers: { Cookie: guest.cookie } }))
              .status,
            404,
          );
          const expiredRow = (
            await db.query('SELECT "status" FROM "room" WHERE "code"=$1', [expiringCode])
          ).rows[0];
          assert.equal(expiredRow.status, "closed");
        },
      );

      await t.test(
        "active-member snapshot polling is unthrottled and returns 401 immediately after sign-out",
        async () => {
          const pollRoom = await action(host, "/rooms", "createRoomAction", [
            { name: "Polling Room", mode: "rush", maxPlayers: 2 },
          ]);
          const pollCode = pollRoom.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
          assert.ok(pollCode);

          // 35 consecutive active-member polls succeed without hitting the non-member lookup limiter.
          for (let i = 0; i < 35; i++) {
            const pollRes = await globalThis.fetch(`${base}/api/rooms/${pollCode}`, {
              headers: { Cookie: host.cookie },
            });
            assert.equal(pollRes.status, 200);
            assert.equal(pollRes.headers.get("cache-control"), "private, no-store");
            const body = await pollRes.json();
            assert.equal(body.status, "ok");
            assert.equal(body.snapshot.code, pollCode);
          }

          // Signing out invalidates session so the next poll immediately returns 401.
          const signout = await globalThis.fetch(`${base}/api/auth/sign-out`, {
            method: "POST",
            headers: { Origin: base, Cookie: host.cookie, "Content-Type": "application/json" },
            body: "{}",
          });
          assert.equal(signout.status, 200);

          const afterSignout = await globalThis.fetch(`${base}/api/rooms/${pollCode}`, {
            headers: { Cookie: host.cookie },
          });
          assert.equal(afterSignout.status, 401);
          assert.equal(afterSignout.headers.get("cache-control"), "private, no-store");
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
      if (avatarDirectory) {
        for (const filename of await readdir(avatarDirectory))
          await unlink(join(avatarDirectory, filename));
        await rmdir(avatarDirectory);
      }
    }
  },
);
