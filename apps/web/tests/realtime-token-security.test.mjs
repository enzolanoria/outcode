import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire, registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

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
  "Phase 05A realtime ticket endpoint security, origin checks, rate limits, and versioned snapshots",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL." },
  async (t) => {
    const { verifyRealtimeTicket } =
      await import("../../../packages/realtime-contracts/src/tickets.ts");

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
    const realtimeSecret = randomBytes(32).toString("hex");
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
            REALTIME_TOKEN_SECRET: realtimeSecret,
            NEXT_PUBLIC_REALTIME_URL: "http://127.0.0.1:4001",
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

      async function createPlayer({ withProfile = true } = {}) {
        const suffix = randomUUID().replaceAll("-", "");
        const id = "phase05a_security_" + suffix;
        const username = "rt_" + suffix.slice(0, 12);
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
            'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","updatedAt") VALUES ($1,$2,$3,\'robot\',\'typescript\',CURRENT_TIMESTAMP)',
            [id, username, "RT " + suffix.slice(0, 5)],
          );
        }
        return { id, username, email, password, cookie: await login(email, password) };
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

      async function requestTicket(player, body, origin = base) {
        const headers = { "Content-Type": "application/json" };
        if (origin !== null) headers.Origin = origin;
        if (player?.cookie) headers.Cookie = player.cookie;
        return globalThis.fetch(base + "/api/realtime/token", {
          method: "POST",
          headers,
          body: typeof body === "string" ? body : JSON.stringify(body),
        });
      }

      const host = await createPlayer();
      const guest = await createPlayer();
      const outsider = await createPlayer();
      const onboarding = await createPlayer({ withProfile: false });

      const created = await action(host, "/rooms", "createRoomAction", [
        { name: "Realtime Room", mode: "rush", maxPlayers: 3 },
      ]);
      assert.match(created.content, /"status":"created"/);
      const roomCode = created.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
      assert.ok(roomCode);

      assert.match(
        (await action(guest, "/rooms", "joinRoomAction", [{ code: roomCode }])).content,
        /"status":"joined"/,
      );

      await t.test(
        "rejects missing/cross-origin headers, unauthenticated, incomplete profile, and invalid payloads",
        async () => {
          // Missing Origin and cross-origin rejected with 403.
          const noOrigin = await requestTicket(host, { code: roomCode }, null);
          assert.equal(noOrigin.status, 403);
          assert.equal(noOrigin.headers.get("cache-control"), "private, no-store");

          const evilOrigin = await requestTicket(host, { code: roomCode }, "https://evil.example");
          assert.equal(evilOrigin.status, 403);

          // Signed-out -> 401; incomplete profile -> 403.
          assert.equal((await requestTicket(null, { code: roomCode })).status, 401);
          const onboardingRes = await requestTicket(onboarding, { code: roomCode });
          assert.equal(onboardingRes.status, 403);
          assert.deepEqual(await onboardingRes.json(), { status: "profile_required" });

          // Malformed JSON and invalid room code -> 400.
          assert.equal((await requestTicket(host, "{bad-json")).status, 400);
          assert.equal((await requestTicket(host, { code: "O0I1L2" })).status, 400);
          assert.equal(
            (await requestTicket(host, { code: roomCode, userId: outsider.id })).status,
            400,
          );

          // Non-member -> 403 not_member; nonexistent room -> 404.
          const nonMemberRes = await requestTicket(outsider, { code: roomCode });
          assert.equal(nonMemberRes.status, 403);
          assert.deepEqual(await nonMemberRes.json(), { status: "not_member" });
          assert.equal((await requestTicket(outsider, { code: "Z9Y8X7" })).status, 404);
        },
      );

      await t.test(
        "mints unique short-lived verified HMAC tickets and serves monotonic snapshot versions",
        async () => {
          const res1 = await requestTicket(host, { code: roomCode });
          assert.equal(res1.status, 200);
          assert.equal(res1.headers.get("cache-control"), "private, no-store");
          assert.equal(res1.headers.get("x-content-type-options"), "nosniff");
          const body1 = await res1.json();
          assert.equal(body1.status, "ok");
          assert.equal(body1.roomCode, roomCode);
          assert.equal(body1.version, 2);
          assert.equal(body1.url, "http://127.0.0.1:4001");

          const verified1 = verifyRealtimeTicket(body1.token, realtimeSecret);
          assert.equal(verified1.ok, true);
          assert.equal(verified1.payload.sub, host.id);
          assert.equal(verified1.payload.roomCode, roomCode);
          assert.ok(verified1.payload.sid.length > 0);

          // Confirm ticket sid is the non-credential Session.id, never the secret Session.token.
          const sessionRows = (
            await db.query('SELECT "id", "token" FROM "session" WHERE "userId"=$1', [host.id])
          ).rows;
          assert.equal(sessionRows.length, 1);
          assert.equal(verified1.payload.sid, sessionRows[0].id);
          assert.notEqual(verified1.payload.sid, sessionRows[0].token);

          // Fresh ticket on second call has a distinct single-use JTI.
          const res2 = await requestTicket(host, { code: roomCode });
          assert.equal(res2.status, 200);
          const body2 = await res2.json();
          const verified2 = verifyRealtimeTicket(body2.token, realtimeSecret);
          assert.equal(verified2.ok, true);
          assert.notEqual(verified1.payload.jti, verified2.payload.jti);

          // GET /api/rooms/[code] reflects monotonic version increments on mutations.
          assert.match(
            (
              await action(guest, "/rooms/" + roomCode, "toggleReadyAction", [
                { code: roomCode, isReady: true },
              ])
            ).content,
            /"status":"updated"/,
          );
          const snapRes = await globalThis.fetch(`${base}/api/rooms/${roomCode}`, {
            headers: { Cookie: host.cookie },
          });
          assert.equal(snapRes.status, 200);
          const snapBody = await snapRes.json();
          assert.equal(snapBody.snapshot.version, 3);
        },
      );

      await t.test(
        "revokes ticket minting for kicked players, closed rooms, expired rooms, and enforces rate limit",
        async () => {
          // Kick guest -> guest receives 403 kicked.
          assert.match(
            (
              await action(host, "/rooms/" + roomCode, "kickMemberAction", [
                { code: roomCode, targetUserId: guest.id },
              ])
            ).content,
            /"status":"kicked"/,
          );
          const kickedRes = await requestTicket(guest, { code: roomCode });
          assert.equal(kickedRes.status, 403);
          assert.deepEqual(await kickedRes.json(), { status: "kicked" });

          // Close room -> host receives 409 closed.
          assert.match(
            (await action(host, "/rooms/" + roomCode, "closeRoomAction", [{ code: roomCode }]))
              .content,
            /"status":"closed"/,
          );
          const closedRes = await requestTicket(host, { code: roomCode });
          assert.equal(closedRes.status, 409);
          assert.deepEqual(await closedRes.json(), { status: "closed" });

          // Expired room -> 409 closed and room transitions to closed in DB.
          const expCreated = await action(host, "/rooms", "createRoomAction", [
            { name: "Expiring RT", mode: "rush", maxPlayers: 2 },
          ]);
          const expCode = expCreated.content.match(/"code":"([A-Z2-9]{6})"/)?.[1];
          assert.ok(expCode);
          await db.query(
            'UPDATE "room" SET "expiresAt" = CURRENT_TIMESTAMP - INTERVAL \'5 minutes\' WHERE "code"=$1',
            [expCode],
          );
          const expRes = await requestTicket(host, { code: expCode });
          assert.equal(expRes.status, 409);
          assert.equal(
            (await db.query('SELECT "status" FROM "room" WHERE "code"=$1', [expCode])).rows[0]
              .status,
            "closed",
          );

          // Rate limit: 20 token requests per 60s for outsider (used 2 earlier -> 18 more allowed, 21st -> 429).
          let got429 = false;
          for (let i = 0; i < 22; i++) {
            const r = await requestTicket(outsider, { code: "Z9Y8X7" });
            if (r.status === 429) {
              got429 = true;
              assert.ok(Number(r.headers.get("retry-after")) >= 1);
              break;
            }
          }
          assert.equal(got429, true);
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
