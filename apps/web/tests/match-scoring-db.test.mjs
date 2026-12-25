import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import { io as createSocketClient } from "socket.io-client";

const { fetch } = globalThis;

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

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL?.trim();
const webRoot = fileURLToPath(new URL("../", import.meta.url));

const VALID_COMPETITIVE_ENV = {
  EXECUTION_ENGINE: "piston",
  EXECUTION_PUBLIC_ENABLED: "false",
  PISTON_URL: "http://127.0.0.1:2359",
  PISTON_AUTH_TOKEN: "a".repeat(64),
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
};

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(check, timeoutMs = 10_000, stepMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await delay(stepMs);
  }
  return false;
}

function buildOutcome(claimed, verdict) {
  const isAccepted = verdict === "accepted";
  return {
    ok: true,
    verdict,
    passedCount: isAccepted ? claimed.testCases.length : 0,
    totalCount: claimed.testCases.length,
    hiddenPassedCount: isAccepted ? claimed.testCases.filter((c) => c.isHidden).length : 0,
    hiddenTotalCount: claimed.testCases.filter((c) => c.isHidden).length,
    runtimeMs: null,
    memoryKb: null,
    compileOutput: null,
    caseResults: claimed.testCases.map((tc) => ({
      testCaseId: tc.id,
      orderIndex: tc.orderIndex,
      isHidden: tc.isHidden,
      status: verdict,
      runtimeMs: tc.isHidden ? null : 5,
      memoryKb: tc.isHidden ? null : 1024,
      stdout: tc.isHidden ? null : isAccepted ? tc.expectedOutput : "wrong",
      stderr: tc.isHidden ? null : "",
    })),
  };
}

test(
  "Phase 07B competitive scoring, live/final standings, out-of-order grading, early completion, immutability, and HTTP/realtime security",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to an isolated test database." },
  async (t) => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));
    assert.equal(parsedUrl.pathname, "/outcode_test");

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const { closeRoom, createRoom, joinRoom, leaveRoom, toggleReady } =
      await import("../src/lib/rooms/service.ts");
    const { getAuthorizedMatchSnapshot, getAuthorizedMatchStandings, startCompetitiveMatch } =
      await import("../src/lib/matches/service.ts");
    const { createSubmissionAndEnqueueJob } = await import("../src/lib/execution/service.ts");
    const {
      claimNextExecutionJob,
      completeExecutionJob,
      failExecutionJobAttempt,
      reconcileExpiredMatches,
    } = await import("../../worker/src/queue.ts");
    const { createRealtimeServer } = await import("../../realtime/src/server.ts");

    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    await seedCuratedProblems(prisma);

    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });

    const createdUserIds = [];
    const createdMatchIds = [];

    async function createUser(label) {
      const id = randomUUID();
      const email = `p07b-${label}-${id.slice(0, 8)}@example.com`;
      const username = `p07b_${label}_${id.slice(0, 5)}`.toLowerCase();
      const password = `Outcode-Test-Pass-${id.slice(0, 8)}!`;
      const passwordHash = await hashPassword(password);
      const now = new Date();
      createdUserIds.push(id);

      await db.query(
        'INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,false,$4,$4)',
        [id, label, email, now],
      );
      await db.query(
        'INSERT INTO "account" ("id","accountId","providerId","userId","password","createdAt","updatedAt") VALUES ($1,$2,\'credential\',$2,$3,$4,$4)',
        [randomUUID(), id, passwordHash, now],
      );
      await db.query(
        'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","createdAt","updatedAt") VALUES ($1,$2,$3,\'initials\',\'cpp\',$4,$4)',
        [id, username, label, now],
      );
      return { id, email, password, username };
    }

    async function setupReadyRoom(hostId, guestIds, code, now) {
      const created = await createRoom(
        prisma,
        hostId,
        { mode: "rush", maxPlayers: Math.max(4, guestIds.length + 1) },
        { generateCode: () => code, now: () => now },
      );
      assert.equal(created.status, "created");
      for (const guestId of guestIds) {
        const joined = await joinRoom(prisma, guestId, { code }, { now: () => now });
        assert.equal(joined.status, "joined");
        const ready = await toggleReady(
          prisma,
          guestId,
          { code, isReady: true },
          { now: () => now },
        );
        assert.equal(ready.status, "updated");
      }
      return created.snapshot;
    }

    async function claimSpecificSubmission(submissionId, workerId = "worker-07b-test") {
      // Claim queued jobs until we get the requested submissionId (used to test out-of-order grading).
      const claimed = await claimNextExecutionJob(pool, { workerId, leaseDurationMs: 30_000 });
      assert.ok(claimed, `Expected queued job for submission ${submissionId}`);
      assert.equal(claimed.submissionId, submissionId);
      return claimed;
    }

    try {
      const alice = await createUser("alice");
      const bob = await createUser("bob");
      const carol = await createUser("carol");
      const outsider = await createUser("outsider");

      await t.test(
        "1. Live scoring, penalties, duplicate acceptance, out-of-order grading, exclusions, HTTP /standings privacy, and Socket.IO standings_updated isolation",
        async () => {
          const webPort = await freePort();
          const rtPort = await freePort();
          const base = `http://127.0.0.1:${webPort}`;
          const realtimeSecret = randomBytes(32).toString("hex");

          const rtServer = createRealtimeServer({
            host: "127.0.0.1",
            port: rtPort,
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
          const boundRt = await rtServer.start();
          const rtUrl = `http://${boundRt.host}:${boundRt.port}`;

          const webServer = spawn(
            process.execPath,
            ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(webPort)],
            {
              cwd: webRoot,
              env: {
                ...process.env,
                DATABASE_URL: databaseUrl,
                BETTER_AUTH_URL: base,
                BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
                REALTIME_TOKEN_SECRET: realtimeSecret,
                NEXT_PUBLIC_REALTIME_URL: rtUrl,
                EXECUTION_ENGINE: "disabled",
                EXECUTION_PUBLIC_ENABLED: "false",
                NEXT_TELEMETRY_DISABLED: "1",
              },
              windowsHide: true,
              stdio: "ignore",
            },
          );

          try {
            for (let i = 0; ; i++) {
              try {
                if ((await fetch(`${base}/login`)).ok) break;
              } catch {
                // wait for server
              }
              assert.ok(i < 100 && webServer.exitCode === null, "Next.js server failed to start");
              await delay(150);
            }

            async function login(user) {
              const res = await fetch(`${base}/api/auth/sign-in/email`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Origin: base },
                body: JSON.stringify({ email: user.email, password: user.password }),
              });
              assert.equal(res.status, 200);
              return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
            }

            const bobCookie = await login(bob);
            const outsiderCookie = await login(outsider);

            // Start match 200s ago so countdownEndsAt is 195s in the past and endsAt is ~705s in the future.
            const t0 = new Date(Date.now() - 200_000);
            const countdownEndMs = t0.getTime() + 5_000;
            const atElapsed = (sec) => new Date(countdownEndMs + sec * 1_000);

            const room = await setupReadyRoom(alice.id, [bob.id, carol.id], "M7B222", t0);
            const outsiderRoom = await createRoom(
              prisma,
              outsider.id,
              { mode: "rush", maxPlayers: 4 },
              { generateCode: () => "M7B333", now: () => new Date() },
            );
            assert.equal(outsiderRoom.status, "created");

            // Connect Bob to room M7B222 and Outsider to M7B333.
            const bobTicket = await (
              await fetch(`${base}/api/realtime/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Origin: base, Cookie: bobCookie },
                body: JSON.stringify({ code: room.code }),
              })
            ).json();
            const outTicket = await (
              await fetch(`${base}/api/realtime/token`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Origin: base,
                  Cookie: outsiderCookie,
                },
                body: JSON.stringify({ code: outsiderRoom.snapshot.code }),
              })
            ).json();

            const bobSocket = createSocketClient(bobTicket.url, {
              auth: { token: bobTicket.token },
              extraHeaders: { origin: base },
              transports: ["websocket"],
              reconnection: false,
            });
            const outSocket = createSocketClient(outTicket.url, {
              auth: { token: outTicket.token },
              extraHeaders: { origin: base },
              transports: ["websocket"],
              reconnection: false,
            });
            const bobEvents = [];
            const outEvents = [];
            bobSocket.on("match:changed", (ev) => bobEvents.push(ev));
            outSocket.on("match:changed", (ev) => outEvents.push(ev));
            await Promise.all([
              new Promise((r, j) => {
                bobSocket.once("connect", r);
                bobSocket.once("connect_error", j);
              }),
              new Promise((r, j) => {
                outSocket.once("connect", r);
                outSocket.once("connect_error", j);
              }),
            ]);
            assert.equal((await new Promise((r) => bobSocket.emit("room:subscribe", r))).ok, true);
            assert.equal((await new Promise((r) => outSocket.emit("room:subscribe", r))).ok, true);

            const started = await startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { now: () => t0, env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            );
            assert.equal(started.status, "started");
            createdMatchIds.push(started.match.id);
            const matchId = started.match.id;

            // Transition to active via read.
            const activeSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, matchId);
            assert.equal(activeSnap.status, "ok");
            assert.equal(activeSnap.match.status, "active");
            const [probA, probB, probC] = activeSnap.match.problems;
            assert.equal(probA.locked, false);
            assert.equal(probB.locked, false);
            assert.equal(probC.locked, false);
            assert.equal(probA.pointsPossible, 100);
            assert.equal(probB.pointsPossible, 200);
            assert.equal(probC.pointsPossible, 300);

            // 1A. Alice: Run Code on A -> MUST NOT award points, add penalty, or trigger standings_updated.
            const aliceRun = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "run",
                sourceCode: "/* SECRET_ALICE_CODE */ int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(10) },
            );
            assert.equal(aliceRun.status, "created");
            const claimedRun = await claimSpecificSubmission(aliceRun.submission.id);
            await completeExecutionJob(pool, {
              job: claimedRun,
              outcome: buildOutcome(claimedRun, "accepted"),
            });

            // 1B. Alice: wrong_answer on A at 30s, then accepted on A at 90s -> 100 pts, 150s penalty.
            const aWrong = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "/* SECRET_ALICE_WRONG */ int main(){return 1;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(30) },
            );
            assert.equal(aWrong.status, "created");
            const cAWrong = await claimSpecificSubmission(aWrong.submission.id);
            await completeExecutionJob(pool, {
              job: cAWrong,
              outcome: buildOutcome(cAWrong, "wrong_answer"),
            });

            const aAcc1 = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "/* SECRET_ALICE_SOL */ int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(90) },
            );
            assert.equal(aAcc1.status, "created");
            const cAAcc1 = await claimSpecificSubmission(aAcc1.submission.id);
            await completeExecutionJob(pool, {
              job: cAAcc1,
              outcome: buildOutcome(cAAcc1, "accepted"),
            });

            // Verify Socket.IO `standings_updated` delivered to Bob and NEVER to Outsider!
            assert.equal(
              await waitFor(
                () =>
                  bobEvents.some((e) => e.matchId === matchId && e.type === "standings_updated"),
                5_000,
              ),
              true,
            );
            assert.equal(outEvents.length, 0);

            // 1C. Alice duplicate accept on A at 110s -> zero duplicate points, penalty unchanged!
            const aAcc2 = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "/* SECRET_ALICE_DUP */ int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(110) },
            );
            assert.equal(aAcc2.status, "created");
            const cAAcc2 = await claimSpecificSubmission(aAcc2.submission.id);
            await completeExecutionJob(pool, {
              job: cAAcc2,
              outcome: buildOutcome(cAAcc2, "accepted"),
            });

            // 1D. Alice dead-letter infrastructure failure on B at 120s -> MUST NOT add +60s penalty when B solves!
            const aInfra = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probB.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(120) },
            );
            assert.equal(aInfra.status, "created");
            const cAInfra = await claimSpecificSubmission(aInfra.submission.id);
            await failExecutionJobAttempt(pool, {
              job: cAInfra,
              retryable: false,
              errorCode: "sandbox_fault",
              retryBackoffMs: [1000],
            });

            // 1E. Alice practice submission (`matchId: null`) on C -> excluded from competitive scoring!
            const aPractice = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probC.slug,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(125) },
            );
            assert.equal(aPractice.status, "created");
            const cAPractice = await claimSpecificSubmission(aPractice.submission.id);
            await completeExecutionJob(pool, {
              job: cAPractice,
              outcome: buildOutcome(cAPractice, "accepted"),
            });

            // 1F. Out-of-order grading for Bob on A:
            // Bob submits S2 (at 90s, accepted) FIRST, and we simulate an earlier S1 (at 60s, wrong_answer) finishing AFTER S2!
            const bAcc = await createSubmissionAndEnqueueJob(
              prisma,
              bob.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(90) },
            );
            assert.equal(bAcc.status, "created");
            const cBAcc = await claimSpecificSubmission(bAcc.submission.id);
            await completeExecutionJob(pool, {
              job: cBAcc,
              outcome: buildOutcome(cBAcc, "accepted"),
            });

            // Now an earlier submission from Bob (at 60s) finishes grading AFTER bAcc!
            const bEarlierWrong = await createSubmissionAndEnqueueJob(
              prisma,
              bob.id,
              {
                problemSlug: probA.slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 1;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(60) },
            );
            assert.equal(bEarlierWrong.status, "created");
            const cBEarlier = await claimSpecificSubmission(bEarlierWrong.submission.id);
            await completeExecutionJob(pool, {
              job: cBEarlier,
              outcome: buildOutcome(cBEarlier, "wrong_answer"),
            });

            // Check authorized HTTP GET /api/matches/[id]/standings:
            assert.equal((await fetch(`${base}/api/matches/${matchId}/standings`)).status, 401);
            assert.equal(
              (
                await fetch(`${base}/api/matches/${matchId}/standings`, {
                  headers: { Cookie: outsiderCookie },
                })
              ).status,
              403,
            );

            const bobStandingsRes = await fetch(`${base}/api/matches/${matchId}/standings`, {
              headers: { Cookie: bobCookie },
            });
            assert.equal(bobStandingsRes.status, 200);
            assert.equal(bobStandingsRes.headers.get("cache-control"), "private, no-store");
            const rawStandingsText = await bobStandingsRes.text();
            // Privacy check: NEVER leak opponent source code, hidden tests, or private fields!
            assert.equal(rawStandingsText.includes("SECRET_ALICE"), false);
            assert.equal(rawStandingsText.includes("sourceCode"), false);
            assert.equal(rawStandingsText.includes("avatarFile"), false);

            const standingsBody = JSON.parse(rawStandingsText);
            assert.equal(standingsBody.standings.isFinal, false);
            assert.equal(standingsBody.standings.maxPossibleScore, 600);
            // Alice & Bob BOTH have 100 pts, 150s penalty -> tied Rank 1! Carol -> Rank 3!
            assert.deepEqual(
              standingsBody.standings.entries.map((e) => ({
                rank: e.rank,
                userId: e.userId,
                score: e.totalScore,
                penalty: e.totalPenaltySeconds,
                solvedSlots: e.solvedSlots,
              })),
              [
                { rank: 1, userId: alice.id, score: 100, penalty: 150, solvedSlots: ["A"] },
                { rank: 1, userId: bob.id, score: 100, penalty: 150, solvedSlots: ["A"] },
                { rank: 3, userId: carol.id, score: 0, penalty: 0, solvedSlots: [] },
              ],
            );

            // Clean up active match via leaves so room can close.
            bobSocket.disconnect();
            outSocket.disconnect();
            await leaveRoom(prisma, carol.id, { code: room.code });
            await leaveRoom(prisma, bob.id, { code: room.code });
            await closeRoom(prisma, alice.id, { code: room.code });
            await closeRoom(prisma, outsider.id, { code: outsiderRoom.snapshot.code });
            // Clean up practice submission created in 1E.
            await db.query('DELETE FROM "submission" WHERE "id" = $1', [aPractice.submission.id]);
          } finally {
            webServer.kill();
            await rtServer.stop().catch(() => {});
          }
        },
      );

      await t.test(
        "2. Early completion (all_solved) handles out-of-order pending submissions and 3-player forfeit completion",
        async () => {
          // 2A. 2-player match with 2 problems (A=easy, B=medium, max 300):
          // Alice solves A & B. Bob solves A, has B1 pending (`wrong_answer` at 100s), and B2 (`accepted` at 120s) grades FIRST!
          const t0 = new Date(Date.now() - 200_000);
          const countdownEndMs = t0.getTime() + 5_000;
          const atElapsed = (sec) => new Date(countdownEndMs + sec * 1_000);

          const room = await setupReadyRoom(alice.id, [bob.id], "M7B444", t0);
          const started = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            {
              now: () => t0,
              env: VALID_COMPETITIVE_ENV,
              rulesOverrides: { problemSlots: ["easy", "medium"] },
              randomIndex: () => 0,
            },
          );
          assert.equal(started.status, "started");
          createdMatchIds.push(started.match.id);
          const matchId = started.match.id;

          const snap = await getAuthorizedMatchSnapshot(prisma, alice.id, matchId);
          assert.equal(snap.status, "ok");
          const [probA, probB] = snap.match.problems;
          assert.equal(probA.locked, false);
          assert.equal(probB.locked, false);

          // Alice solves A (30s) and B (60s) -> 300 pts, 90s penalty.
          for (const [slug, sec] of [
            [probA.slug, 30],
            [probB.slug, 60],
          ]) {
            const s = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: slug,
                matchId,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(sec) },
            );
            assert.equal(s.status, "created");
            const c = await claimSpecificSubmission(s.submission.id);
            await completeExecutionJob(pool, { job: c, outcome: buildOutcome(c, "accepted") });
          }

          // Bob solves A (40s).
          const bA = await createSubmissionAndEnqueueJob(
            prisma,
            bob.id,
            {
              problemSlug: probA.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(40) },
          );
          assert.equal(bA.status, "created");
          const cBA = await claimSpecificSubmission(bA.submission.id);
          await completeExecutionJob(pool, { job: cBA, outcome: buildOutcome(cBA, "accepted") });

          // Bob submits B1 (100s) and worker claims it (in-flight). Meanwhile suppose an out-of-order B2 (120s) completes FIRST!
          const bB1 = await createSubmissionAndEnqueueJob(
            prisma,
            bob.id,
            {
              problemSlug: probB.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 1;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(100) },
          );
          assert.equal(bB1.status, "created");
          const cBB1 = await claimSpecificSubmission(bB1.submission.id, "worker-slot-1");

          // Simulate a second concurrent submission B2 (inserted directly via Prisma as a queued pre-deadline job to test out-of-order completion).
          const bB2Id = randomUUID();
          await prisma.submission.create({
            data: {
              id: bB2Id,
              userId: bob.id,
              problemId: probB.problemId,
              problemRevisionId: probB.problemRevisionId,
              matchId,
              kind: "submit",
              language: "cpp",
              sourceCode: "int main(){return 0;}",
              evaluationConfig: { engineMode: "piston", isSimulated: false },
              status: "queued",
              createdAt: atElapsed(120),
            },
          });
          await prisma.executionJob.create({
            data: { submissionId: bB2Id, status: "queued", maxAttempts: 3 },
          });
          const cBB2 = await claimSpecificSubmission(bB2Id, "worker-slot-2");

          // Complete B2 FIRST (accepted) while B1 is still running -> match MUST enter `finalizing` (`all_solved`)!
          await completeExecutionJob(pool, { job: cBB2, outcome: buildOutcome(cBB2, "accepted") });
          const midMatch = await prisma.match.findUniqueOrThrow({ where: { id: matchId } });
          assert.equal(midMatch.status, "finalizing");
          assert.equal(midMatch.endReason, "all_solved");
          assert.equal(midMatch.finalStandings, null);

          // Now complete B1 (`wrong_answer`) -> match immediately transitions to `completed` (`all_solved`) with Bob's +60s penalty included!
          await completeExecutionJob(pool, {
            job: cBB1,
            outcome: buildOutcome(cBB1, "wrong_answer"),
          });
          const doneMatch = await prisma.match.findUniqueOrThrow({ where: { id: matchId } });
          assert.equal(doneMatch.status, "completed");
          assert.equal(doneMatch.endReason, "all_solved");
          assert.ok(doneMatch.finalStandings);

          const finalStandings = await getAuthorizedMatchStandings(prisma, alice.id, matchId);
          assert.equal(finalStandings.status, "ok");
          assert.equal(finalStandings.standings.isFinal, true);
          assert.deepEqual(
            finalStandings.standings.entries.map((e) => ({
              rank: e.rank,
              userId: e.userId,
              score: e.totalScore,
              penalty: e.totalPenaltySeconds,
            })),
            [
              { rank: 1, userId: alice.id, score: 300, penalty: 90 },
              { rank: 2, userId: bob.id, score: 300, penalty: 220 }, // 40 + (120 + 60) = 220s!
            ],
          );

          await closeRoom(prisma, alice.id, { code: room.code });

          // 2B. 3-player match (1 problem): Alice & Bob solve A, Carol leaves -> immediate early completion (`all_solved`), Carol ranked 3rd!
          const room3 = await setupReadyRoom(alice.id, [bob.id, carol.id], "M7B555", t0);
          const started3 = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room3.code },
            {
              now: () => t0,
              env: VALID_COMPETITIVE_ENV,
              rulesOverrides: { problemSlots: ["easy"] },
              randomIndex: () => 0,
            },
          );
          assert.equal(started3.status, "started");
          createdMatchIds.push(started3.match.id);
          const m3Id = started3.match.id;
          const s3 = await getAuthorizedMatchSnapshot(prisma, alice.id, m3Id);
          assert.equal(s3.status, "ok");
          const probOnly = s3.match.problems[0];
          assert.equal(probOnly.locked, false);

          for (const [uid, sec] of [
            [alice.id, 20],
            [bob.id, 50],
          ]) {
            const sub = await createSubmissionAndEnqueueJob(
              prisma,
              uid,
              {
                problemSlug: probOnly.slug,
                matchId: m3Id,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){return 0;}",
              },
              { env: VALID_COMPETITIVE_ENV, now: () => atElapsed(sec) },
            );
            assert.equal(sub.status, "created");
            const cl = await claimSpecificSubmission(sub.submission.id);
            await completeExecutionJob(pool, { job: cl, outcome: buildOutcome(cl, "accepted") });
          }

          // Still active because Carol hasn't solved A yet.
          assert.equal(
            (await prisma.match.findUniqueOrThrow({ where: { id: m3Id } })).status,
            "active",
          );

          // Carol forfeits via leaveRoom -> all remaining active players solved all problems -> immediate `completed` (`all_solved`)!
          const carolLeft = await leaveRoom(prisma, carol.id, { code: room3.code });
          assert.equal(carolLeft.status, "left");
          const m3Done = await prisma.match.findUniqueOrThrow({ where: { id: m3Id } });
          assert.equal(m3Done.status, "completed");
          assert.equal(m3Done.endReason, "all_solved");
          const m3Standings = await getAuthorizedMatchStandings(prisma, alice.id, m3Id);
          assert.equal(m3Standings.status, "ok");
          assert.equal(m3Standings.standings.isFinal, true);
          assert.deepEqual(
            m3Standings.standings.entries.map((e) => ({
              rank: e.rank,
              userId: e.userId,
              status: e.status,
              score: e.totalScore,
            })),
            [
              { rank: 1, userId: alice.id, status: "active", score: 100 },
              { rank: 2, userId: bob.id, status: "active", score: 100 },
              { rank: 3, userId: carol.id, status: "forfeited", score: 0 },
            ],
          );

          await closeRoom(prisma, alice.id, { code: room3.code });
        },
      );

      await t.test(
        "3. Immutable final standings: late worker results after finalization_grace_expired and direct SQL mutations cannot alter completed results",
        async () => {
          const t0 = new Date(Date.now() - 200_000);
          const room = await setupReadyRoom(alice.id, [bob.id], "M7B666", t0);
          const started = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            { now: () => t0, env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
          );
          assert.equal(started.status, "started");
          createdMatchIds.push(started.match.id);
          const matchId = started.match.id;

          const snap = await getAuthorizedMatchSnapshot(prisma, alice.id, matchId);
          assert.equal(snap.status, "ok");
          const probA = snap.match.problems[0];
          assert.equal(probA.locked, false);

          // Alice queues a pre-deadline submission that will remain unfinished past grace expiry.
          const pendingSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: probA.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(pendingSub.status, "created");

          // Force match past finalizationGraceEndsAt while submission is still queued.
          const pastEndsAt = new Date(Date.now() - 10_000);
          await prisma.match.update({
            where: { id: matchId },
            data: {
              startedAt: new Date(pastEndsAt.getTime() - 905_000),
              countdownEndsAt: new Date(pastEndsAt.getTime() - 900_000),
              endsAt: pastEndsAt,
              finalizationGraceEndsAt: new Date(Date.now() - 1_000),
              status: "finalizing",
              finalizingAt: pastEndsAt,
            },
          });
          await prisma.submission.update({
            where: { id: pendingSub.submission.id },
            data: { createdAt: new Date(pastEndsAt.getTime() - 5_000) },
          });

          // Worker reconciles grace expiry -> persists immutable finalStandings with Alice at 0 pts!
          assert.ok((await reconcileExpiredMatches(pool)) >= 1);
          const completedBeforeLate = await prisma.match.findUniqueOrThrow({
            where: { id: matchId },
          });
          assert.equal(completedBeforeLate.status, "completed");
          assert.equal(completedBeforeLate.endReason, "finalization_grace_expired");
          assert.ok(completedBeforeLate.finalStandings);

          const versionBeforeLate = completedBeforeLate.version;
          const standingsBeforeLate = await getAuthorizedMatchStandings(prisma, alice.id, matchId);
          assert.equal(standingsBeforeLate.status, "ok");
          assert.equal(standingsBeforeLate.standings.isFinal, true);
          assert.equal(
            standingsBeforeLate.standings.entries.find((e) => e.userId === alice.id)?.totalScore,
            0,
          );

          // Late worker finishes grading Alice's submission as `accepted` AFTER match completed!
          const lateClaim = await claimSpecificSubmission(pendingSub.submission.id);
          const lateDone = await completeExecutionJob(pool, {
            job: lateClaim,
            outcome: buildOutcome(lateClaim, "accepted"),
          });
          assert.equal(lateDone.committed, true);

          // Match version and persisted immutable finalStandings MUST remain 100% unchanged!
          const completedAfterLate = await prisma.match.findUniqueOrThrow({
            where: { id: matchId },
          });
          assert.equal(completedAfterLate.version, versionBeforeLate);
          const standingsAfterLate = await getAuthorizedMatchStandings(prisma, alice.id, matchId);
          assert.equal(standingsAfterLate.status, "ok");
          assert.deepEqual(standingsAfterLate.standings, standingsBeforeLate.standings);

          // PostgreSQL immutability trigger rejects direct SQL overwrite of finalStandings!
          await assert.rejects(
            db.query('UPDATE "match" SET "finalStandings" = \'{}\'::jsonb WHERE "id" = $1', [
              matchId,
            ]),
            /immutable/i,
          );

          // PostgreSQL CHECK constraint rejects setting completed match without finalStandings!
          await assert.rejects(
            db.query(`UPDATE "match" SET "finalStandings" = NULL WHERE "id" = $1`, [matchId]),
          );

          await closeRoom(prisma, alice.id, { code: room.code });
        },
      );

      await t.test(
        "4. Closure audit regressions: legacy completed migration compatibility, concurrent web/worker finalization, early grace expiry, post-all_solved rejection, and corrupted finalStandings fail-closed",
        async () => {
          // 4A. Migration compatibility with pre-existing Phase 07A `completed` match rows (NULL finalStandings).
          const tempSchema = "p07b_mig_" + randomUUID().replaceAll("-", "");
          const migClient = new pg.Client({ connectionString: databaseUrl });
          await migClient.connect();
          try {
            await migClient.query(`CREATE SCHEMA "${tempSchema}"`);
            await migClient.query(`SET search_path TO "${tempSchema}"`);
            for (const migration of [
              "20261222000000_init",
              "20261223000000_avatar_and_skill",
              "20261224000000_first_commit",
              "20261224120000_multiplayer_rooms",
              "20261224160000_room_version",
              "20261224203000_phase_06a_execution_domain",
              "20261224230000_phase_06c_curriculum_library",
              "20261225100000_phase_07a_match_foundation",
            ]) {
              const sql = await readFile(
                new URL(`../prisma/migrations/${migration}/migration.sql`, import.meta.url),
                "utf8",
              );
              await migClient.query(sql);
            }
            const uId = randomUUID();
            const rId = randomUUID();
            const legacyMatchId = randomUUID();
            const newMatchId = randomUUID();
            await migClient.query(
              `INSERT INTO "user" ("id","name","email","updatedAt") VALUES ($1,'Legacy','legacy@example.invalid',CURRENT_TIMESTAMP)`,
              [uId],
            );
            await migClient.query(
              `INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","updatedAt") VALUES ($1,'legacy_u','Legacy','initials','cpp',CURRENT_TIMESTAMP)`,
              [uId],
            );
            await migClient.query(
              `INSERT INTO "room" ("id","code","name","mode","status","maxPlayers","hostUserId","expiresAt","updatedAt")
               VALUES ($1,'M7B999','Legacy Room','rush','waiting',4,$2,CURRENT_TIMESTAMP + INTERVAL '1 hour',CURRENT_TIMESTAMP)`,
              [rId, uId],
            );
            await migClient.query(
              `INSERT INTO "match" ("id","roomId","mode","status","rulesSnapshot","startedAt","countdownEndsAt","endsAt","finalizationGraceEndsAt","endedAt","endReason","updatedAt")
               VALUES ($1,$2,'rush','completed','{}'::jsonb,
                 CURRENT_TIMESTAMP - INTERVAL '20 minutes',
                 CURRENT_TIMESTAMP - INTERVAL '19 minutes',
                 CURRENT_TIMESTAMP - INTERVAL '4 minutes',
                 CURRENT_TIMESTAMP - INTERVAL '3 minutes',
                 CURRENT_TIMESTAMP - INTERVAL '4 minutes',
                 'time_expired', CURRENT_TIMESTAMP)`,
              [legacyMatchId, rId],
            );

            // Apply Phase 07B migration on top of pre-existing Phase 07A completed row -> MUST succeed!
            const p07bSql = await readFile(
              new URL(
                "../prisma/migrations/20261225140000_phase_07b_match_scoring/migration.sql",
                import.meta.url,
              ),
              "utf8",
            );
            await migClient.query(p07bSql);

            // Any new completed row without finalStandings MUST still be rejected by the NOT VALID check!
            await assert.rejects(
              migClient.query(
                `INSERT INTO "match" ("id","roomId","mode","status","rulesSnapshot","startedAt","countdownEndsAt","endsAt","finalizationGraceEndsAt","endedAt","endReason","updatedAt")
                 VALUES ($1,$2,'rush','completed','{}'::jsonb,
                   CURRENT_TIMESTAMP - INTERVAL '20 minutes',
                   CURRENT_TIMESTAMP - INTERVAL '19 minutes',
                   CURRENT_TIMESTAMP - INTERVAL '4 minutes',
                   CURRENT_TIMESTAMP - INTERVAL '3 minutes',
                   CURRENT_TIMESTAMP - INTERVAL '4 minutes',
                   'time_expired', CURRENT_TIMESTAMP)`,
                [newMatchId, rId],
              ),
            );
          } finally {
            await migClient.query(`DROP SCHEMA IF EXISTS "${tempSchema}" CASCADE`).catch(() => {});
            await migClient.end().catch(() => {});
          }

          // 4B. Concurrent web + worker finalization race AND post-all_solved submission rejection.
          const t0 = new Date(Date.now() - 200_000);
          const room = await setupReadyRoom(alice.id, [bob.id], "M7B777", t0);
          const started = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            {
              now: () => t0,
              env: VALID_COMPETITIVE_ENV,
              rulesOverrides: { problemSlots: ["easy"] },
              randomIndex: () => 0,
            },
          );
          assert.equal(started.status, "started");
          createdMatchIds.push(started.match.id);
          const matchId = started.match.id;
          const snap = await getAuthorizedMatchSnapshot(prisma, alice.id, matchId);
          assert.equal(snap.status, "ok");
          const probA = snap.match.problems[0];
          assert.equal(probA.locked, false);

          const aSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: probA.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(aSub.status, "created");
          const cA = await claimSpecificSubmission(aSub.submission.id);
          await completeExecutionJob(pool, { job: cA, outcome: buildOutcome(cA, "accepted") });

          const bSub = await createSubmissionAndEnqueueJob(
            prisma,
            bob.id,
            {
              problemSlug: probA.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(bSub.status, "created");
          const cB = await claimSpecificSubmission(bSub.submission.id);

          // Race concurrent web read-reconcile and worker completion (`all_solved`) at the exact same time.
          const [workerDone, webSnap] = await Promise.all([
            completeExecutionJob(pool, { job: cB, outcome: buildOutcome(cB, "accepted") }),
            getAuthorizedMatchSnapshot(prisma, alice.id, matchId),
          ]);
          assert.equal(workerDone.committed, true);
          assert.equal(webSnap.status, "ok");

          const postRaceMatch = await prisma.match.findUniqueOrThrow({ where: { id: matchId } });
          assert.equal(postRaceMatch.status, "completed");
          assert.equal(postRaceMatch.endReason, "all_solved");
          assert.ok(postRaceMatch.finalStandings);

          // Submissions after early completion (`all_solved`) MUST be rejected with `match_ended`!
          const afterSolvedSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: probA.slug,
              matchId,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(afterSolvedSub.status, "match_ended");

          await closeRoom(prisma, alice.id, { code: room.code });

          // 4C. Early-finalizing grace expiry (`finalizingAt + finalizationGraceSeconds` < `endsAt`) completes via worker without waiting 15 minutes!
          const room2 = await setupReadyRoom(alice.id, [bob.id], "M7B888", t0);
          const started2 = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room2.code },
            {
              now: () => t0,
              env: VALID_COMPETITIVE_ENV,
              rulesOverrides: { problemSlots: ["easy"], finalizationGraceSeconds: 10 },
              randomIndex: () => 0,
            },
          );
          assert.equal(started2.status, "started");
          createdMatchIds.push(started2.match.id);
          const m2Id = started2.match.id;
          const s2 = await getAuthorizedMatchSnapshot(prisma, alice.id, m2Id);
          assert.equal(s2.status, "ok");
          const p2A = s2.match.problems[0];
          assert.equal(p2A.locked, false);

          const stuckSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: p2A.slug,
              matchId: m2Id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(stuckSub.status, "created");
          await prisma.match.update({
            where: { id: m2Id },
            data: {
              status: "finalizing",
              finalizingAt: new Date(Date.now() - 15_000),
              endReason: "all_solved",
            },
          });

          assert.ok((await reconcileExpiredMatches(pool)) >= 1);
          const m2Done = await prisma.match.findUniqueOrThrow({ where: { id: m2Id } });
          assert.equal(m2Done.status, "completed");
          assert.equal(m2Done.endReason, "finalization_grace_expired");

          // 4D. Corrupted non-null `finalStandings` fails closed instead of silently recomputing mutable live scores!
          const corruptId = randomUUID();
          createdMatchIds.push(corruptId);
          await db.query(
            `INSERT INTO "match" ("id","roomId","mode","status","rulesSnapshot","startedAt","countdownEndsAt","endsAt","finalizationGraceEndsAt","endedAt","endReason","finalStandings","updatedAt")
             VALUES ($1,$2,'rush','completed','{}'::jsonb,
               (NOW() AT TIME ZONE 'UTC') - INTERVAL '20 minutes',
               (NOW() AT TIME ZONE 'UTC') - INTERVAL '19 minutes',
               (NOW() AT TIME ZONE 'UTC') - INTERVAL '4 minutes',
               (NOW() AT TIME ZONE 'UTC') - INTERVAL '3 minutes',
               (NOW() AT TIME ZONE 'UTC') - INTERVAL '4 minutes',
               'time_expired', '{"broken":true}'::jsonb, (NOW() AT TIME ZONE 'UTC'))`,
            [corruptId, room2.id],
          );
          await db.query(
            `INSERT INTO "match_participant" ("id","matchId","userId","isHost","joinedOrder","status","joinedAt")
             VALUES ($1,$2,$3,true,0,'active',(NOW() AT TIME ZONE 'UTC'))`,
            [randomUUID(), corruptId, alice.id],
          );
          await assert.rejects(
            getAuthorizedMatchStandings(prisma, alice.id, corruptId),
            /Corrupted persisted finalStandings/i,
          );

          await closeRoom(prisma, alice.id, { code: room2.code });
        },
      );
    } finally {
      if (createdMatchIds.length > 0) {
        await db
          .query('DELETE FROM "submission" WHERE "matchId" = ANY($1::text[])', [createdMatchIds])
          .catch(() => {});
        await db
          .query('DELETE FROM "match" WHERE "id" = ANY($1::text[])', [createdMatchIds])
          .catch(() => {});
      }
      if (createdUserIds.length > 0) {
        await db
          .query('DELETE FROM "user" WHERE "id" = ANY($1::text[])', [createdUserIds])
          .catch(() => {});
      }
      await pool.end().catch(() => {});
      await db.end().catch(() => {});
      await prisma.$disconnect().catch(() => {});
    }
  },
);
