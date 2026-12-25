import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import { io as createSocketClient } from "socket.io-client";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;
const appRoot = fileURLToPath(new URL("../", import.meta.url));

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForCondition(check, timeoutMs = 5_000, stepMs = 40) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await delay(stepMs);
  }
  return false;
}

test(
  "Phase 06B submission APIs, concurrency/queue caps, idempotency conflicts, hidden redaction, user-scoped realtime, and sign-out eviction",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL." },
  async (t) => {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const { CURATED_PROBLEMS } = await import("../src/lib/execution/problem-bank.ts");
    const { createSubmissionAndEnqueueJob } = await import("../src/lib/execution/service.ts");
    const { createRealtimeServer } = await import("../../realtime/src/server.ts");
    const { createExecutionWorker } = await import("../../worker/src/worker.ts");

    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));

    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    await seedCuratedProblems(prisma);

    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const webPort = await freePort();
    const realtimePort = await freePort();
    const base = "http://127.0.0.1:" + webPort;
    const realtimeSecret = randomBytes(32).toString("hex");
    const players = [];
    let webServer;

    const realtimeServer = createRealtimeServer({
      host: "127.0.0.1",
      port: realtimePort,
      databaseUrl,
      realtimeTokenSecret: realtimeSecret,
      allowedOrigins: [base],
      maxSocketsPerUser: 5,
      maxSocketsPerIp: 40,
      handshakeRateWindowMs: 60_000,
      handshakeRateMaxPerIp: 100,
      idleRevalidateMs: 60_000,
      reconnectGraceMs: 200,
      replayGuardMaxEntries: 1_000,
    });

    const worker = createExecutionWorker({
      config: {
        databaseUrl,
        workerId: "worker-e2e-06b",
        engineMode: "mock",
        publicExecutionEnabled: false,
        mockAllowed: true,
        maxConcurrency: 2,
        leaseDurationMs: 10_000,
        heartbeatIntervalMs: 2_000,
        sweepIntervalMs: 100,
        cleanupIntervalMs: 600_000,
        retryBackoffMs: [50, 100],
        shutdownTimeoutMs: 5_000,
        retention: {
          practiceRunHours: 24,
          completedJobDays: 7,
          inactivePracticeDraftDays: 90,
          matchArtifactDays: 30,
          batchLimit: 200,
        },
      },
    });

    try {
      const boundRt = await realtimeServer.start();
      const rtUrl = `http://${boundRt.host}:${boundRt.port}`;

      webServer = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(webPort)],
        {
          cwd: appRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: base,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
            REALTIME_TOKEN_SECRET: realtimeSecret,
            NEXT_PUBLIC_REALTIME_URL: rtUrl,
            EXECUTION_ENGINE: "mock",
            EXECUTION_PUBLIC_ENABLED: "false",
            OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
            EXECUTION_MAX_GLOBAL_QUEUED: "3",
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
          // Wait for Next.js production server.
        }
        assert.ok(i < 100 && webServer.exitCode === null, "Next.js server failed to start.");
        await delay(150);
      }

      async function createPlayer(label, withProfile = true) {
        const id = randomUUID();
        const email = `sub06b-${label}-${id.slice(0, 8)}@example.com`;
        const username = `s06b_${label}_${id.slice(0, 5)}`.toLowerCase();
        const password = `Outcode-Test-Pass-${id.slice(0, 8)}!`;
        const passwordHash = await hashPassword(password);
        const now = new Date();
        players.push(id);

        await db.query(
          'INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,false,$4,$4)',
          [id, label, email, now],
        );
        await db.query(
          'INSERT INTO "account" ("id","accountId","providerId","userId","password","createdAt","updatedAt") VALUES ($1,$2,\'credential\',$2,$3,$4,$4)',
          [randomUUID(), id, passwordHash, now],
        );
        if (withProfile) {
          await db.query(
            'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","createdAt","updatedAt") VALUES ($1,$2,$3,\'initials\',\'python\',$4,$4)',
            [id, username, label, now],
          );
        }

        const loginRes = await globalThis.fetch(base + "/api/auth/sign-in/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(loginRes.status, 200);
        const cookie = (loginRes.headers.getSetCookie?.() ?? [])
          .map((c) => c.split(";")[0])
          .join("; ");
        return { id, cookie };
      }

      const alice = await createPlayer("alice");
      const bob = await createPlayer("bob");
      const carol = await createPlayer("carol");
      const dave = await createPlayer("dave");
      const noProfile = await createPlayer("noprof", false);

      async function postSubmission(player, body, origin = base) {
        const headers = {
          "Content-Type": "application/json",
          ...(player ? { Cookie: player.cookie } : {}),
          ...(origin ? { Origin: origin } : {}),
        };
        const res = await globalThis.fetch(base + "/api/submissions", {
          method: "POST",
          headers,
          body: typeof body === "string" ? body : JSON.stringify(body),
        });
        const json = await res.json();
        return { status: res.status, headers: res.headers, json };
      }

      await t.test("disabled execution safeguard rejects before enqueueing any rows", async () => {
        const beforeCount = (
          await db.query('SELECT count(*)::int AS c FROM "submission" WHERE "userId" = $1', [
            alice.id,
          ])
        ).rows[0].c;

        const disabledRes = await createSubmissionAndEnqueueJob(
          prisma,
          alice.id,
          {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "# MOCK_FIXTURE:ACCEPT",
          },
          { env: { EXECUTION_ENGINE: "disabled", EXECUTION_PUBLIC_ENABLED: "false" } },
        );
        assert.equal(disabledRes.status, "execution_disabled");

        const afterCount = (
          await db.query('SELECT count(*)::int AS c FROM "submission" WHERE "userId" = $1', [
            alice.id,
          ])
        ).rows[0].c;
        assert.equal(afterCount, beforeCount);
      });

      await t.test(
        "enforces origin, auth, profile, body size, and strict input validation",
        async () => {
          // Cross-origin & missing origin blocked.
          assert.equal(
            (
              await postSubmission(
                alice,
                {
                  problemSlug: "pair-signal",
                  language: "python",
                  kind: "run",
                  sourceCode: "print(1)",
                },
                "https://evil.example",
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await postSubmission(
                alice,
                {
                  problemSlug: "pair-signal",
                  language: "python",
                  kind: "run",
                  sourceCode: "print(1)",
                },
                null,
              )
            ).status,
            403,
          );

          // Signed-out & incomplete profile blocked.
          assert.equal(
            (
              await postSubmission(null, {
                problemSlug: "pair-signal",
                language: "python",
                kind: "run",
                sourceCode: "print(1)",
              })
            ).status,
            401,
          );
          assert.equal(
            (
              await postSubmission(noProfile, {
                problemSlug: "pair-signal",
                language: "python",
                kind: "run",
                sourceCode: "print(1)",
              })
            ).status,
            403,
          );

          // Oversized body (> 96 KiB) rejected with 413.
          const huge = await postSubmission(
            alice,
            JSON.stringify({
              problemSlug: "pair-signal",
              language: "python",
              kind: "run",
              sourceCode: "x".repeat(100_000),
            }),
          );
          assert.equal(huge.status, 413);

          // customInput on kind='submit' rejected with 400.
          const badCustom = await postSubmission(alice, {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "print(1)",
            customInput: "nope",
          });
          assert.equal(badCustom.status, 400);

          // Forged extra field rejected with 400.
          const forged = await postSubmission(alice, {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "print(1)",
            verdict: "accepted",
          });
          assert.equal(forged.status, 400);
        },
      );

      await t.test(
        "enforces concurrent idempotency, conflicting payload rejection, per-user concurrency, and global queue capacity",
        async () => {
          // Worker is NOT started yet so jobs stay queued deterministically!
          const reqId = `idem-${randomUUID().slice(0, 8)}`;
          const payload = {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "# MOCK_FIXTURE:ACCEPT",
            clientRequestId: reqId,
          };

          const [r1, r2] = await Promise.all([
            postSubmission(alice, payload),
            postSubmission(alice, payload),
          ]);
          const statuses = [r1.status, r2.status].sort((a, b) => a - b);
          assert.deepEqual(statuses, [200, 201]);
          assert.equal(r1.json.submission.id, r2.json.submission.id);
          assert.equal(r1.json.submission.isSimulated, true);

          // Same clientRequestId with modified sourceCode -> 409 idempotency_conflict.
          const conflict = await postSubmission(alice, {
            ...payload,
            sourceCode: "# MOCK_FIXTURE:WRONG_ANSWER",
          });
          assert.equal(conflict.status, 409);
          assert.equal(conflict.json.status, "idempotency_conflict");

          // Same user attempting a second concurrent submit -> 429 concurrency_limit.
          const secondSubmit = await postSubmission(alice, {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "# MOCK_FIXTURE:ACCEPT",
          });
          assert.equal(secondSubmit.status, 429);
          assert.equal(secondSubmit.json.status, "concurrency_limit");

          // Same user CAN still enqueue 1 concurrent run (separate slot).
          const aliceRun = await postSubmission(alice, {
            problemSlug: "pair-signal",
            language: "python",
            kind: "run",
            sourceCode: "# MOCK_FIXTURE:ACCEPT",
            customInput: "custom-1",
          });
          assert.equal(aliceRun.status, 201);

          // Global queue cap is 3 (alice submit + alice run = 2 active jobs).
          // Bob and Carol submit concurrently -> exactly 1 succeeds (201) and 1 hits 503 queue_full!
          const [bobSub, carolSub] = await Promise.all([
            postSubmission(bob, {
              problemSlug: "pair-signal",
              language: "python",
              kind: "submit",
              sourceCode: "# MOCK_FIXTURE:ACCEPT",
            }),
            postSubmission(carol, {
              problemSlug: "pair-signal",
              language: "python",
              kind: "submit",
              sourceCode: "# MOCK_FIXTURE:ACCEPT",
            }),
          ]);
          const globalStatuses = [bobSub.status, carolSub.status].sort((a, b) => a - b);
          assert.deepEqual(globalStatuses, [201, 503]);
          const fullRes = bobSub.status === 503 ? bobSub : carolSub;
          assert.equal(fullRes.json.status, "queue_full");
          assert.equal(fullRes.headers.get("retry-after"), "5");

          // Start worker now to drain the 3 queued jobs!
          await worker.start();
          const drained = await waitForCondition(async () => {
            const c = (
              await db.query(
                "SELECT count(*)::int AS c FROM \"execution_job\" WHERE \"status\" IN ('queued', 'leased', 'running')",
              )
            ).rows[0].c;
            return c === 0;
          }, 8_000);
          assert.equal(drained, true);
        },
      );

      await t.test(
        "enforces cross-player ownership, hidden-test confidentiality, user-scoped realtime isolation, and sign-out eviction",
        async () => {
          // Mint user-scoped realtime tickets for Alice and Bob.
          async function mintUserTicket(player) {
            const res = await globalThis.fetch(base + "/api/realtime/token", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Origin: base,
                Cookie: player.cookie,
              },
              body: JSON.stringify({ scope: "user" }),
            });
            assert.equal(res.status, 200);
            return res.json();
          }

          const aliceTicket = await mintUserTicket(alice);
          const bobTicket = await mintUserTicket(bob);
          assert.equal(aliceTicket.scope, "user");
          assert.equal(bobTicket.scope, "user");

          const aliceSocket = createSocketClient(aliceTicket.url, {
            auth: { token: aliceTicket.token },
            extraHeaders: { origin: base },
            transports: ["websocket"],
            reconnection: false,
          });
          const bobSocket = createSocketClient(bobTicket.url, {
            auth: { token: bobTicket.token },
            extraHeaders: { origin: base },
            transports: ["websocket"],
            reconnection: false,
          });

          const aliceEvents = [];
          const bobEvents = [];
          aliceSocket.on("submission:updated", (ev) => aliceEvents.push(ev));
          bobSocket.on("submission:updated", (ev) => bobEvents.push(ev));

          await Promise.all([
            new Promise((resolve, reject) => {
              aliceSocket.once("connect", resolve);
              aliceSocket.once("connect_error", reject);
            }),
            new Promise((resolve, reject) => {
              bobSocket.once("connect", resolve);
              bobSocket.once("connect_error", reject);
            }),
          ]);

          // Replay of Alice's user ticket is rejected cleanly.
          const replaySocket = createSocketClient(aliceTicket.url, {
            auth: { token: aliceTicket.token },
            extraHeaders: { origin: base },
            transports: ["websocket"],
            reconnection: false,
          });
          const replayErr = await new Promise((resolve) => {
            replaySocket.once("connect_error", (err) => resolve(err.message));
          });
          assert.equal(replayErr, "ticket_replayed");
          replaySocket.disconnect();

          // User-scoped socket rejects room:subscribe with wrong_scope, accepts user:subscribe.
          const wrongScopeAck = await new Promise((resolve) => {
            aliceSocket.emit("room:subscribe", resolve);
          });
          assert.deepEqual(wrongScopeAck, { ok: false, reason: "wrong_scope" });

          const aliceSubAck = await new Promise((resolve) => {
            aliceSocket.emit("user:subscribe", resolve);
          });
          assert.equal(aliceSubAck.ok, true);
          assert.equal(aliceSubAck.data.userId, alice.id);

          const bobSubAck = await new Promise((resolve) => {
            bobSocket.emit("user:subscribe", resolve);
          });
          assert.equal(bobSubAck.ok, true);

          // Alice submits MOCK_FIXTURE:FAIL_HIDDEN (public pass, hidden fail with mock secrets).
          const hiddenTestSub = await postSubmission(alice, {
            problemSlug: "pair-signal",
            language: "python",
            kind: "submit",
            sourceCode: "# MOCK_FIXTURE:FAIL_HIDDEN",
          });
          assert.equal(hiddenTestSub.status, 201);
          const subId = hiddenTestSub.json.submission.id;

          const gotCompletion = await waitForCondition(
            () => aliceEvents.some((ev) => ev.submissionId === subId && ev.status === "completed"),
            8_000,
          );
          assert.equal(gotCompletion, true);

          // Verify monotonic statusSeq and zero events leaked to Bob!
          const subEvents = aliceEvents.filter((ev) => ev.submissionId === subId);
          for (let i = 1; i < subEvents.length; i++) {
            assert.ok(subEvents[i].statusSeq > subEvents[i - 1].statusSeq);
          }
          assert.equal(subEvents.at(-1).verdict, "wrong_answer");
          assert.equal(subEvents.at(-1).isSimulated, true);
          assert.equal(bobEvents.length, 0);

          // Retrieve Alice's submission via HTTP and verify ZERO hidden test leakage.
          const aliceGetRes = await globalThis.fetch(`${base}/api/submissions/${subId}`, {
            headers: { Cookie: alice.cookie },
          });
          assert.equal(aliceGetRes.status, 200);
          assert.equal(aliceGetRes.headers.get("cache-control"), "private, no-store");
          const aliceGetJson = await aliceGetRes.json();
          const snap = aliceGetJson.submission;
          assert.equal(snap.verdict, "wrong_answer");
          assert.equal(snap.isSimulated, true);
          assert.equal(snap.executionMode, "mock");
          assert.equal(snap.passedCount, 3);
          assert.equal(snap.totalCount, 8);
          assert.deepEqual(snap.hiddenSummary, { total: 5, passed: 0 });
          assert.equal(snap.publicCaseResults.length, 3);
          assert.equal(snap.runtimeMs, null);
          assert.equal(snap.memoryKb, null);

          const serialized = JSON.stringify(aliceGetJson);
          assert.equal(serialized.includes("SECRET_HIDDEN_"), false);
          const pairHiddenCases = CURATED_PROBLEMS.find(
            (p) => p.slug === "pair-signal",
          ).testCases.filter((tc) => tc.isHidden);
          for (const hc of pairHiddenCases) {
            assert.equal(serialized.includes(hc.input.trim()), false);
          }

          // Cross-player authorization: Bob gets 404 on Alice's submission and cannot see it in list.
          const bobGetRes = await globalThis.fetch(`${base}/api/submissions/${subId}`, {
            headers: { Cookie: bob.cookie },
          });
          assert.equal(bobGetRes.status, 404);

          const bobListRes = await globalThis.fetch(`${base}/api/submissions`, {
            headers: { Cookie: bob.cookie },
          });
          assert.equal(bobListRes.status, 200);
          const bobListJson = await bobListRes.json();
          assert.equal(
            bobListJson.submissions.some((item) => item.id === subId),
            false,
          );

          // Missed notification recovery via HTTP fallback while PG bridge is disconnected:
          await realtimeServer.pgBridge.forceDisconnectForTest();
          const daveSub = await postSubmission(dave, {
            problemSlug: "bracket-audit",
            language: "javascript",
            kind: "submit",
            sourceCode: "// MOCK_FIXTURE:ACCEPT",
          });
          assert.equal(daveSub.status, 201);
          const daveDone = await waitForCondition(async () => {
            const res = await globalThis.fetch(
              `${base}/api/submissions/${daveSub.json.submission.id}`,
              { headers: { Cookie: dave.cookie } },
            );
            const data = await res.json();
            return data.submission?.status === "completed";
          }, 8_000);
          assert.equal(daveDone, true);

          // Accepted hidden-bearing submission must also suppress hidden-derived runtime/memory metrics.
          const daveCompletedRes = await globalThis.fetch(
            `${base}/api/submissions/${daveSub.json.submission.id}`,
            { headers: { Cookie: dave.cookie } },
          );
          assert.equal(daveCompletedRes.status, 200);
          const daveCompleted = (await daveCompletedRes.json()).submission;
          assert.equal(daveCompleted.verdict, "accepted");
          assert.equal(daveCompleted.runtimeMs, null);
          assert.equal(daveCompleted.memoryKb, null);

          // Wait for PG bridge to auto-reconnect, then verify sign-out evicts Alice's user socket!
          const bridgeBack = await waitForCondition(
            () => realtimeServer.pgBridge.isHealthy(),
            5_000,
          );
          assert.equal(bridgeBack, true);

          const aliceDisconnected = new Promise((resolve) => {
            aliceSocket.once("disconnect", () => resolve(true));
          });
          const signOutRes = await globalThis.fetch(`${base}/api/auth/sign-out`, {
            method: "POST",
            headers: { Origin: base, Cookie: alice.cookie },
          });
          assert.equal(signOutRes.status, 200);
          assert.equal(
            await Promise.race([aliceDisconnected, delay(3_000).then(() => false)]),
            true,
          );

          bobSocket.disconnect();
        },
      );
    } finally {
      await worker.stop().catch(() => {});
      await realtimeServer.stop().catch(() => {});
      if (webServer) webServer.kill();
      if (players.length > 0) {
        await db
          .query('DELETE FROM "user" WHERE "id" = ANY($1::text[])', [players])
          .catch(() => {});
      }
      await db.end().catch(() => {});
      await prisma.$disconnect().catch(() => {});
    }
  },
);
