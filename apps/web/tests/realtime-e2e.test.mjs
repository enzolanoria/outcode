import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire, registerHooks } from "node:module";
import { createServer } from "node:net";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import { io as createSocketIoClient } from "socket.io-client";
import { createRealtimeServer } from "../../realtime/dist/server.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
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

const { createRoomRealtimeController, resolveMemberPresence } =
  await import("../src/lib/rooms/realtime-client.ts");

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-turbopack/client.node");
const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;
const appRoot = fileURLToPath(new URL("../", import.meta.url));

async function freePort() {
  const srv = createServer();
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

async function waitForCondition(predicate, timeoutMs = 6_000, stepMs = 20) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(stepMs);
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

test(
  "Phase 05D end-to-end realtime sync, latency measurement, sign-out eviction, restart & bridge recovery",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local test PostgreSQL URL." },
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

    const webPort = await freePort();
    const realtimePort = await freePort();
    const webBase = `http://127.0.0.1:${webPort}`;
    const realtimeUrl = `http://127.0.0.1:${realtimePort}`;
    const realtimeSecret = randomBytes(32).toString("hex");
    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const players = [];
    const controllers = [];
    let webServer;
    let realtimeServer = createRealtimeServer({
      host: "127.0.0.1",
      port: realtimePort,
      databaseUrl,
      realtimeTokenSecret: realtimeSecret,
      allowedOrigins: [webBase],
      maxSocketsPerUser: 6,
      maxSocketsPerIp: 40,
      handshakeRateWindowMs: 60_000,
      handshakeRateMaxPerIp: 200,
      idleRevalidateMs: 60_000,
      reconnectGraceMs: 250,
      replayGuardMaxEntries: 1_000,
    });

    try {
      await realtimeServer.start();

      webServer = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(webPort)],
        {
          cwd: appRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: webBase,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
            REALTIME_TOKEN_SECRET: realtimeSecret,
            NEXT_PUBLIC_REALTIME_URL: realtimeUrl,
            NEXT_TELEMETRY_DISABLED: "1",
          },
          windowsHide: true,
          stdio: "ignore",
        },
      );

      for (let i = 0; ; i++) {
        try {
          if ((await globalThis.fetch(`${webBase}/login`)).ok) break;
        } catch {
          // Wait for Next.js production server startup.
        }
        assert.ok(i < 100 && webServer.exitCode === null, "Web server failed to start.");
        await delay(150);
      }

      async function login(email, password) {
        const res = await globalThis.fetch(`${webBase}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { Origin: webBase, "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(res.status, 200);
        return res.headers
          .getSetCookie()
          .map((v) => v.split(";")[0])
          .join("; ");
      }

      async function createPlayer(tag) {
        const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
        const id = `rt05d_${tag}_${suffix}`;
        const username = `e2e_${tag}_${suffix}`.slice(0, 20);
        const email = `${id}@example.com`;
        const password = randomBytes(24).toString("hex");
        await db.query(
          'INSERT INTO "user" ("id","name","email","emailVerified","updatedAt") VALUES ($1,$2,$3,true,CURRENT_TIMESTAMP)',
          [id, username, email],
        );
        players.push({ id, email });
        await db.query(
          'INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,$3,$4,$5,CURRENT_TIMESTAMP)',
          [randomUUID(), id, "credential", id, await hashPassword(password)],
        );
        await db.query(
          'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","updatedAt") VALUES ($1,$2,$3,\'robot\',\'typescript\',CURRENT_TIMESTAMP)',
          [id, username, `E2E ${tag}`],
        );
        return { id, username, email, password, cookie: await login(email, password) };
      }

      async function runAction(player, route, name, args) {
        const body = await encodeReply(args);
        const headers = {
          Origin: webBase,
          Cookie: player.cookie,
          "Next-Action": actionId(name),
          Accept: "text/x-component",
        };
        if (typeof body === "string") headers["Content-Type"] = "text/plain;charset=UTF-8";
        const response = await globalThis.fetch(`${webBase}${route}`, {
          method: "POST",
          headers,
          body,
          redirect: "manual",
        });
        const content = await response.text();
        assert.ok([200, 303].includes(response.status));
        return content;
      }

      function attachRealtimeController(player, roomCode, initialVersion, opts = {}) {
        let latestSnapshot = { version: initialVersion };
        let uiState = null;
        const terminals = [];
        let online = true;

        const controller = createRoomRealtimeController({
          code: roomCode,
          pollIntervalMs: opts.pollIntervalMs ?? 400,
          heartbeatIntervalMs: 30_000,
          reconnectBaseMs: 250,
          reconnectMaxMs: 1_000,
          isOnline: () => online,
          isMutating: () => false,
          getSeq: () => 0,
          getLatestVersion: () => latestSnapshot.version,
          fetchImpl(path, init = {}) {
            const url = path.startsWith("http") ? path : `${webBase}${path}`;
            return globalThis.fetch(url, {
              ...init,
              headers: {
                ...(init.headers || {}),
                Origin: webBase,
                Cookie: player.cookie,
              },
            });
          },
          createSocketImpl(url, token) {
            const targetUrl = opts.overrideSocketUrl ?? url;
            return createSocketIoClient(targetUrl, {
              transports: ["websocket"],
              reconnection: false,
              auth: { token },
              extraHeaders: { Origin: webBase },
              timeout: 4_000,
            });
          },
          onSnapshot(snap) {
            if (snap.version >= latestSnapshot.version) {
              latestSnapshot = snap;
            }
          },
          onTerminal(outcome) {
            terminals.push(outcome);
          },
          onSyncIssueChange() {},
          onStateChange(next) {
            uiState = next;
          },
        });

        controllers.push(controller);
        controller.start();

        return {
          controller,
          getSnapshot: () => latestSnapshot,
          getState: () => uiState ?? controller.getState(),
          getTerminals: () => terminals,
          setOnline(value) {
            online = value;
            if (value) controller.handleOnline();
            else controller.handleOffline();
          },
        };
      }

      const host = await createPlayer("host");
      const guest = await createPlayer("guest");
      const third = await createPlayer("third");

      const createdContent = await runAction(host, "/rooms", "createRoomAction", [
        { name: "E2E Arena", mode: "rush", maxPlayers: 4 },
      ]);
      const roomCode = createdContent.match(/"code":"([A-Z2-9]{6})"/)?.[1];
      assert.ok(roomCode);

      assert.match(
        await runAction(guest, "/rooms", "joinRoomAction", [{ code: roomCode }]),
        /"status":"joined"/,
      );

      const hostClient = attachRealtimeController(host, roomCode, 2);
      const guestClient = attachRealtimeController(guest, roomCode, 2);

      await waitForCondition(
        () =>
          hostClient.getState().connectionState === "live" &&
          guestClient.getState().connectionState === "live" &&
          resolveMemberPresence(hostClient.getState(), guest.id) === "online",
      );

      await t.test(
        "measures real end-to-end synchronization latency across 8 live room mutations",
        async () => {
          const samplesMs = [];

          async function measureMutation(expectedVersion, mutate) {
            const start = performance.now();
            await mutate();
            await waitForCondition(() => hostClient.getSnapshot().version >= expectedVersion);
            const elapsed = Math.round((performance.now() - start) * 10) / 10;
            samplesMs.push(elapsed);
          }

          await measureMutation(3, () =>
            runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
          );
          await measureMutation(4, () =>
            runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: false },
            ]),
          );
          await measureMutation(5, () =>
            runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
          );
          await measureMutation(6, () =>
            runAction(host, `/rooms/${roomCode}`, "updateRoomSettingsAction", [
              { code: roomCode, name: "Latency Run 1", mode: "rush", maxPlayers: 4 },
            ]),
          );
          await measureMutation(7, () =>
            runAction(host, `/rooms/${roomCode}`, "startRoomAction", [{ code: roomCode }]),
          );
          await measureMutation(8, () =>
            runAction(host, `/rooms/${roomCode}`, "returnToLobbyAction", [{ code: roomCode }]),
          );
          await measureMutation(9, () =>
            runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
          );
          await measureMutation(10, () =>
            runAction(host, `/rooms/${roomCode}`, "updateRoomSettingsAction", [
              { code: roomCode, name: "Latency Run 2", mode: "hunt", maxPlayers: 4 },
            ]),
          );

          const sorted = [...samplesMs].sort((a, b) => a - b);
          const min = sorted[0];
          const median = sorted[Math.floor(sorted.length / 2)];
          const max = sorted[sorted.length - 1];
          globalThis.console.log(
            `[Phase 05D E2E Sync Latency] n=${samplesMs.length} min=${min}ms median=${median}ms max=${max}ms samples=${JSON.stringify(samplesMs)}`,
          );
          assert.ok(median < 500, `Expected median end-to-end sync < 500ms, got ${median}ms`);
          assert.equal(hostClient.getSnapshot().mode, "hunt");
          assert.equal(hostClient.getSnapshot().version, 10);
        },
      );

      await t.test(
        "PG listener disconnect degrades to HTTP polling + unknown presence and recovers missed events",
        async () => {
          await realtimeServer.pgBridge.forceDisconnectForTest();
          await waitForCondition(
            () =>
              hostClient.getState().connectionState === "reconnecting" &&
              resolveMemberPresence(hostClient.getState(), guest.id) === "unknown",
          );

          // Mutate while PG listener is disconnected -> HTTP fallback / resync recovers version 11.
          assert.match(
            await runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
            /"status":"updated"/,
          );

          await waitForCondition(
            () =>
              hostClient.getState().connectionState === "live" &&
              resolveMemberPresence(hostClient.getState(), guest.id) === "online" &&
              hostClient.getSnapshot().version >= 11,
          );
        },
      );

      await t.test(
        "realtime server stop & restart falls back to HTTP sync and reconnects with a fresh ticket",
        async () => {
          await realtimeServer.stop();
          await waitForCondition(
            () =>
              hostClient.getState().connectionState === "reconnecting" &&
              resolveMemberPresence(hostClient.getState(), guest.id) === "unknown",
          );

          // Mutation while realtime server is completely stopped still syncs over HTTP fallback!
          assert.match(
            await runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: false },
            ]),
            /"status":"updated"/,
          );
          await waitForCondition(() => hostClient.getSnapshot().version >= 12);

          // Restart realtime server on the same port -> client auto-mints fresh ticket and returns live!
          realtimeServer = createRealtimeServer({
            host: "127.0.0.1",
            port: realtimePort,
            databaseUrl,
            realtimeTokenSecret: realtimeSecret,
            allowedOrigins: [webBase],
            maxSocketsPerUser: 6,
            maxSocketsPerIp: 40,
            handshakeRateWindowMs: 60_000,
            handshakeRateMaxPerIp: 200,
            idleRevalidateMs: 60_000,
            reconnectGraceMs: 250,
            replayGuardMaxEntries: 1_000,
          });
          await realtimeServer.start();

          await waitForCondition(
            () =>
              hostClient.getState().connectionState === "live" &&
              guestClient.getState().connectionState === "live" &&
              resolveMemberPresence(hostClient.getState(), guest.id) === "online",
          );
        },
      );

      await t.test(
        "network offline/online interruption reconciles missed mutations cleanly",
        async () => {
          hostClient.setOnline(false);
          assert.equal(hostClient.getState().connectionState, "offline");
          assert.equal(resolveMemberPresence(hostClient.getState(), guest.id), "unknown");

          // Mutation occurs while host is offline.
          assert.match(
            await runAction(guest, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
            /"status":"updated"/,
          );

          // Host comes back online -> immediately reconciles version 13 and reconnects live.
          hostClient.setOnline(true);
          await waitForCondition(
            () =>
              hostClient.getSnapshot().version >= 13 &&
              hostClient.getState().connectionState === "live",
          );
        },
      );

      await t.test(
        "unavailable realtime server at initial load falls back cleanly to HTTP sync with unknown presence",
        async () => {
          const closedPort = await freePort();
          assert.match(
            await runAction(third, "/rooms", "joinRoomAction", [{ code: roomCode }]),
            /"status":"joined"/,
          );
          const fallbackClient = attachRealtimeController(third, roomCode, 14, {
            overrideSocketUrl: `http://127.0.0.1:${closedPort}`,
            pollIntervalMs: 300,
          });
          await waitForCondition(
            () =>
              fallbackClient.getState().connectionState === "fallback" &&
              resolveMemberPresence(fallbackClient.getState(), host.id) === "unknown",
          );
          // Even in fallback mode, mutations still synchronize over HTTP polling.
          assert.match(
            await runAction(third, `/rooms/${roomCode}`, "toggleReadyAction", [
              { code: roomCode, isReady: true },
            ]),
            /"status":"updated"/,
          );
          await waitForCondition(() => fallbackClient.getSnapshot().version >= 15);
          fallbackClient.controller.stop();
        },
      );

      await t.test(
        "POST /api/auth/sign-out immediately evicts live realtime sockets via session_revoked NOTIFY",
        async () => {
          // Verify guest currently has an active socket on realtimeServer.
          assert.equal(guestClient.getState().connectionState, "live");
          const socketsBefore = realtimeServer.io.sockets.sockets.size;
          assert.ok(socketsBefore >= 2);

          // Guest signs out via real Better Auth endpoint -> triggers databaseHooks.session.delete.after -> pg_notify!
          const signOutRes = await globalThis.fetch(`${webBase}/api/auth/sign-out`, {
            method: "POST",
            headers: {
              Origin: webBase,
              Cookie: guest.cookie,
              "Content-Type": "application/json",
            },
            body: "{}",
          });
          assert.equal(signOutRes.status, 200);

          // Guest's realtime controller receives immediate disconnect + terminal unauthorized outcome (far faster than 60s revalidation!).
          await waitForCondition(
            () =>
              guestClient.controller.isStopped() &&
              guestClient.getTerminals().some((o) => o.kind === "unauthorized"),
            3_000,
          );
        },
      );
    } finally {
      for (const c of controllers) c.stop();
      await realtimeServer.stop();
      if (webServer) webServer.kill();
      for (const p of players) {
        await db.query('DELETE FROM "user" WHERE "id"=$1 AND "email"=$2', [p.id, p.email]);
      }
      await db.end();
    }
  },
);
