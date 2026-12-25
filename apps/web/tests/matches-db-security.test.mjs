import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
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

test(
  "Phase 07A competitive match domain: migrations, constraints, initialization, lifecycle, room sync, submission boundaries, worker finalization, and HTTP/realtime security",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to an isolated test database." },
  async (t) => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));
    assert.equal(parsedUrl.pathname, "/outcode_test");

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const {
      closeRoom,
      createRoom,
      getRoomSnapshot,
      joinRoom,
      leaveRoom,
      returnToLobby,
      toggleReady,
      updateRoomSettings,
    } = await import("../src/lib/rooms/service.ts");
    const {
      cancelCompetitiveMatch,
      failCompetitiveMatch,
      getAuthorizedMatchSnapshot,
      startCompetitiveMatch,
    } = await import("../src/lib/matches/service.ts");
    const { createSubmissionAndEnqueueJob } = await import("../src/lib/execution/service.ts");
    const { listAuthorizedDrafts, saveAuthorizedDraft } =
      await import("../src/lib/execution/drafts.ts");
    const {
      claimNextExecutionJob,
      completeExecutionJob,
      reconcileExpiredMatches,
      runRetentionCleanup,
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
      const email = `p07a-${label}-${id.slice(0, 8)}@example.com`;
      const username = `p07a_${label}_${id.slice(0, 5)}`.toLowerCase();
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

    async function setupReadyRoom(hostId, guestId, code, now) {
      const created = await createRoom(
        prisma,
        hostId,
        { mode: "rush", maxPlayers: 4 },
        { generateCode: () => code, now: () => now },
      );
      assert.equal(created.status, "created");
      const joined = await joinRoom(prisma, guestId, { code }, { now: () => now });
      assert.equal(joined.status, "joined");
      const ready = await toggleReady(prisma, guestId, { code, isReady: true }, { now: () => now });
      assert.equal(ready.status, "updated");
      return created.snapshot;
    }

    try {
      const alice = await createUser("alice");
      const bob = await createUser("bob");
      const outsider = await createUser("outsider");

      await t.test(
        "1. Fails closed on disabled/mock execution, unsupported modes, unready players, non-hosts, and insufficient pools",
        async () => {
          const t0 = new Date("2026-12-25T10:00:00.000Z");
          const room = await setupReadyRoom(alice.id, bob.id, "M7A222", t0);

          // Disabled execution fails closed
          const disabledRes = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            { now: () => t0, env: { EXECUTION_ENGINE: "disabled" } },
          );
          assert.equal(disabledRes.status, "execution_unavailable");

          // Mock execution NEVER produces genuine competitive matches
          const mockRes = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            {
              now: () => t0,
              env: {
                NODE_ENV: "development",
                EXECUTION_ENGINE: "mock",
                EXECUTION_PUBLIC_ENABLED: "false",
                OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
                BETTER_AUTH_URL: "http://127.0.0.1:3000",
              },
            },
          );
          assert.equal(mockRes.status, "execution_unavailable");

          // Non-host cannot start
          const nonHostRes = await startCompetitiveMatch(
            prisma,
            bob.id,
            { roomCode: room.code },
            { now: () => t0, env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(nonHostRes.status, "forbidden");

          // Insufficient eligible problems fails cleanly without mutating room status
          const publishedHardIds = (
            await prisma.problem.findMany({
              where: { difficulty: "hard", isPublished: true },
              select: { id: true },
            })
          ).map((row) => row.id);
          await prisma.problem.updateMany({
            where: { id: { in: publishedHardIds } },
            data: { isPublished: false },
          });
          let insufRes;
          try {
            insufRes = await startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              {
                now: () => t0,
                env: VALID_COMPETITIVE_ENV,
              },
            );
          } finally {
            await prisma.problem.updateMany({
              where: { id: { in: publishedHardIds } },
              data: { isPublished: true },
            });
          }
          assert.equal(insufRes.status, "insufficient_problems");
          assert.equal(insufRes.missingDifficulty, "hard");
          const roomAfterInsuf = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
          assert.equal(roomAfterInsuf.status, "waiting");

          // Unsupported mode (`hunt`) fails cleanly
          await updateRoomSettings(
            prisma,
            alice.id,
            { code: room.code, name: room.name, mode: "hunt", maxPlayers: 4 },
            { now: () => t0 },
          );
          await toggleReady(prisma, bob.id, { code: room.code, isReady: true }, { now: () => t0 });
          const huntRes = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            { now: () => t0, env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(huntRes.status, "mode_not_supported");

          // Switch back to rush (readiness resets -> players_not_ready)
          await updateRoomSettings(
            prisma,
            alice.id,
            { code: room.code, name: room.name, mode: "rush", maxPlayers: 4 },
            { now: () => t0 },
          );
          const notReadyRes = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            { now: () => t0, env: VALID_COMPETITIVE_ENV },
          );
          assert.equal(notReadyRes.status, "players_not_ready");

          await closeRoom(prisma, alice.id, { code: room.code }, { now: () => t0 });
        },
      );

      await t.test(
        "2. Concurrent starts prevent duplicates, countdown hides problems, and persisted timestamps reconcile without in-memory timers",
        async () => {
          const t0 = new Date("2026-12-25T11:00:00.000Z");
          const room = await setupReadyRoom(alice.id, bob.id, "M7A333", t0);

          const [r1, r2] = await Promise.all([
            startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { now: () => t0, env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            ),
            startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { now: () => t0, env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            ),
          ]);

          const statuses = [r1.status, r2.status].sort();
          assert.equal(statuses.includes("started"), true);
          const other = statuses.find((s) => s !== "started");
          assert.ok(other === "match_already_active" || other === "not_waiting");

          const started = r1.status === "started" ? r1 : r2;
          assert.equal(started.status, "started");
          const match = started.match;
          createdMatchIds.push(match.id);

          // Countdown hides problem content and blocks competitive submissions.
          assert.equal(match.status, "countdown");
          assert.equal(match.problems.length, 3);
          assert.deepEqual(
            match.problems.map((p) => ({
              label: p.label,
              difficulty: p.difficulty,
              locked: p.locked,
            })),
            [
              { label: "A", difficulty: "easy", locked: true },
              { label: "B", difficulty: "medium", locked: true },
              { label: "C", difficulty: "hard", locked: true },
            ],
          );

          // Outsider cannot read match snapshot.
          const outSnap = await getAuthorizedMatchSnapshot(prisma, outsider.id, match.id, {
            now: () => t0,
          });
          assert.equal(outSnap.status, "forbidden");

          // Partial unique index enforces at most one active match per room at the DB level.
          await assert.rejects(
            prisma.match.create({
              data: {
                roomId: room.id,
                mode: "rush",
                status: "countdown",
                rulesSnapshot: {},
                startedAt: t0,
                countdownEndsAt: new Date(t0.getTime() + 5_000),
                endsAt: new Date(t0.getTime() + 905_000),
                finalizationGraceEndsAt: new Date(t0.getTime() + 965_000),
              },
            }),
          );

          // Host cannot returnToLobby while match is still non-terminal.
          const blockedReturn = await returnToLobby(
            prisma,
            alice.id,
            { code: room.code },
            { now: () => t0 },
          );
          assert.equal(blockedReturn.status, "match_in_progress");

          // Competitive submission during countdown is rejected.
          const assignedRows = await prisma.matchProblem.findMany({
            where: { matchId: match.id },
            orderBy: { slotIndex: "asc" },
            include: { problem: { select: { slug: true } } },
          });
          const probASlug = assignedRows[0].problem.slug;

          const subDuringCountdown = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: probASlug,
              matchId: match.id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => new Date(t0.getTime() + 2_000) },
          );
          assert.equal(subDuringCountdown.status, "match_not_active");

          // Advance server time past 5s countdown -> both participants recover `active` with identical pinned revisions.
          const tActive = new Date(t0.getTime() + 6_000);
          const aliceActive = await getAuthorizedMatchSnapshot(prisma, alice.id, match.id, {
            now: () => tActive,
          });
          const bobActive = await getAuthorizedMatchSnapshot(prisma, bob.id, match.id, {
            now: () => tActive,
          });
          assert.equal(aliceActive.status, "ok");
          assert.equal(bobActive.status, "ok");
          assert.equal(aliceActive.match.status, "active");
          assert.deepEqual(
            aliceActive.match.problems.map((p) => (p.locked ? null : p.problemRevisionId)),
            bobActive.match.problems.map((p) => (p.locked ? null : p.problemRevisionId)),
          );
          for (const p of aliceActive.match.problems) {
            assert.equal(p.locked, false);
            assert.ok(p.publicTestCases.length > 0);
            assert.ok(p.hiddenTestCount > 0);
          }

          // Match-scoped drafts authorized for assigned problem for participants, rejected for outsiders.
          const savedDraft = await saveAuthorizedDraft(prisma, alice.id, {
            problemSlug: probASlug,
            matchId: match.id,
            language: "cpp",
            sourceCode: "// match draft\nint main(){return 0;}",
          });
          // Note: saveAuthorizedDraft uses wall-clock Date() so match with future endsAt / past countdownEndsAt is tested with live-clock match below.
          assert.ok(savedDraft.status === "saved" || savedDraft.status === "forbidden_scope");

          // Unassigned problem rejected for competitive submission.
          const allProblems = await prisma.problem.findMany({
            where: { isPublished: true },
            select: { id: true, slug: true },
          });
          const assignedIds = new Set(assignedRows.map((r) => r.problemId));
          const unassigned = allProblems.find((p) => !assignedIds.has(p.id));
          assert.ok(unassigned);

          const wrongProbSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: unassigned.slug,
              matchId: match.id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => tActive },
          );
          assert.equal(wrongProbSub.status, "problem_not_in_match");

          // Outsider rejected from competitive submission.
          const outsiderSub = await createSubmissionAndEnqueueJob(
            prisma,
            outsider.id,
            {
              problemSlug: probASlug,
              matchId: match.id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => tActive },
          );
          assert.equal(outsiderSub.status, "match_forbidden");

          // Pre-deadline submission accepted, pinned to MatchProblem.problemRevisionId.
          const preDeadlineSub = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: probASlug,
              matchId: match.id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => new Date(t0.getTime() + 904_000) },
          );
          assert.equal(preDeadlineSub.status, "created");

          // Post-deadline submission rejected (`match_deadline_passed`), and match transitions to `finalizing`.
          const tAfterDeadline = new Date(t0.getTime() + 905_500);
          const lateSub = await createSubmissionAndEnqueueJob(
            prisma,
            bob.id,
            {
              problemSlug: probASlug,
              matchId: match.id,
              language: "cpp",
              kind: "submit",
              sourceCode: "int main(){return 0;}",
            },
            { env: VALID_COMPETITIVE_ENV, now: () => tAfterDeadline },
          );
          assert.equal(lateSub.status, "match_deadline_passed");

          const finalizingSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, match.id, {
            now: () => tAfterDeadline,
          });
          assert.equal(finalizingSnap.status, "ok");
          assert.equal(finalizingSnap.match.status, "finalizing");
          assert.equal(finalizingSnap.match.pendingGradingCount, 1);

          // Worker claims & completes the pre-deadline submission afterward -> automatically completes match!
          const claimed = await claimNextExecutionJob(pool, {
            workerId: "worker-07a-test",
            leaseDurationMs: 30_000,
          });
          assert.ok(claimed && claimed.submissionId === preDeadlineSub.submission.id);
          const done = await completeExecutionJob(pool, {
            job: claimed,
            outcome: {
              ok: true,
              verdict: "accepted",
              passedCount: claimed.testCases.length,
              totalCount: claimed.testCases.length,
              hiddenPassedCount: claimed.testCases.filter((c) => c.isHidden).length,
              hiddenTotalCount: claimed.testCases.filter((c) => c.isHidden).length,
              runtimeMs: null,
              memoryKb: null,
              compileOutput: null,
              caseResults: claimed.testCases.map((tc) => ({
                testCaseId: tc.id,
                orderIndex: tc.orderIndex,
                isHidden: tc.isHidden,
                status: "accepted",
                runtimeMs: tc.isHidden ? null : 5,
                memoryKb: tc.isHidden ? null : 1024,
                stdout: tc.isHidden ? null : tc.expectedOutput,
                stderr: tc.isHidden ? null : "",
              })),
            },
          });
          assert.equal(done.committed, true);

          const completedSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, match.id, {
            now: () => new Date(t0.getTime() + 908_000),
          });
          assert.equal(completedSnap.status, "ok");
          assert.equal(completedSnap.match.status, "completed");
          assert.ok(completedSnap.match.endedAt);

          // Now returnToLobby succeeds cleanly!
          const returned = await returnToLobby(
            prisma,
            alice.id,
            { code: room.code },
            { now: () => new Date(t0.getTime() + 910_000) },
          );
          assert.equal(returned.status, "returned");
          assert.equal(returned.snapshot.status, "waiting");

          await closeRoom(
            prisma,
            alice.id,
            { code: room.code },
            { now: () => new Date(t0.getTime() + 911_000) },
          );
        },
      );

      await t.test(
        "3. Host cancel, participant leave forfeit/cancel, failure transition, and match draft scope work consistently",
        async () => {
          // Use wall-clock timestamps so authorizeDraftScope (which checks wall-clock Date()) is verified live too!
          const tNow = new Date(Date.now() - 10_000); // started 10s ago -> already active (countdown 5s passed!)
          const roomA = await setupReadyRoom(alice.id, bob.id, "M7A444", tNow);
          const startedA = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: roomA.code },
            { now: () => tNow, env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
          );
          assert.equal(startedA.status, "started");
          createdMatchIds.push(startedA.match.id);

          const activeSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, startedA.match.id);
          assert.equal(activeSnap.status, "ok");
          assert.equal(activeSnap.match.status, "active");
          const slugA = activeSnap.match.problems[0].locked
            ? ""
            : activeSnap.match.problems[0].slug;
          assert.ok(slugA);

          // Active match draft authorized for participant, rejected for outsider and roomId fallback.
          const aliceDraft = await saveAuthorizedDraft(prisma, alice.id, {
            problemSlug: slugA,
            matchId: startedA.match.id,
            language: "cpp",
            sourceCode: "int main(){ /* match A */ return 0; }",
          });
          assert.equal(aliceDraft.status, "saved");
          const outDraft = await listAuthorizedDrafts(prisma, outsider.id, {
            problemSlug: slugA,
            matchId: startedA.match.id,
          });
          assert.equal(outDraft.status, "forbidden_scope");
          const roomFallbackDraft = await saveAuthorizedDraft(prisma, alice.id, {
            problemSlug: slugA,
            matchId: roomA.id,
            language: "cpp",
            sourceCode: "int main(){ /* bypass attempt */ return 0; }",
          });
          assert.equal(roomFallbackDraft.status, "forbidden_scope");

          // Anti-abuse: neither non-host nor host may cancel or close room once match is `active`.
          assert.equal(
            (await cancelCompetitiveMatch(prisma, bob.id, startedA.match.id)).status,
            "forbidden",
          );
          assert.equal(
            (await cancelCompetitiveMatch(prisma, alice.id, startedA.match.id)).status,
            "cannot_cancel_after_start",
          );
          assert.equal(
            (await closeRoom(prisma, alice.id, { code: roomA.code })).status,
            "match_in_progress",
          );

          // Explicit leave during `active` in 2-player match forfeits leaver and completes via `opponent_forfeited` (never cancels!).
          const leftActive = await leaveRoom(prisma, bob.id, { code: roomA.code });
          assert.equal(leftActive.status, "left");
          const matchAAfterLeave = await prisma.match.findUniqueOrThrow({
            where: { id: startedA.match.id },
            include: { participants: true },
          });
          assert.equal(matchAAfterLeave.status, "completed");
          assert.equal(matchAAfterLeave.endReason, "opponent_forfeited");
          assert.equal(
            matchAAfterLeave.participants.find((p) => p.userId === bob.id)?.status,
            "forfeited",
          );
          assert.equal(
            (await prisma.room.findUniqueOrThrow({ where: { id: roomA.id } })).status,
            "waiting",
          );

          // Re-join Bob, start match B (in `countdown`) -> host cancel succeeds cleanly during countdown.
          await joinRoom(prisma, bob.id, { code: roomA.code });
          await toggleReady(prisma, bob.id, { code: roomA.code, isReady: true });
          const startedB = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: roomA.code },
            { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
          );
          assert.equal(startedB.status, "started");
          createdMatchIds.push(startedB.match.id);

          const cancelledCountdown = await cancelCompetitiveMatch(
            prisma,
            alice.id,
            startedB.match.id,
          );
          assert.equal(cancelledCountdown.status, "cancelled");
          assert.equal(cancelledCountdown.match.status, "cancelled");
          assert.equal(
            (await cancelCompetitiveMatch(prisma, alice.id, startedB.match.id)).status,
            "already_ended",
          );
          assert.equal(
            (await prisma.room.findUniqueOrThrow({ where: { id: roomA.id } })).status,
            "waiting",
          );

          // Start match B2 (in `countdown`) -> explicit leave during countdown cancels cleanly (`insufficient_participants`).
          await toggleReady(prisma, bob.id, { code: roomA.code, isReady: true });
          const startedB2 = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: roomA.code },
            { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
          );
          assert.equal(startedB2.status, "started");
          createdMatchIds.push(startedB2.match.id);

          const leftCountdown = await leaveRoom(prisma, bob.id, { code: roomA.code });
          assert.equal(leftCountdown.status, "left");
          const matchB2AfterLeave = await prisma.match.findUniqueOrThrow({
            where: { id: startedB2.match.id },
            include: { participants: true },
          });
          assert.equal(matchB2AfterLeave.status, "cancelled");
          assert.equal(matchB2AfterLeave.endReason, "insufficient_participants");
          const bobPart = matchB2AfterLeave.participants.find((p) => p.userId === bob.id);
          assert.equal(bobPart?.status, "forfeited");
          assert.ok(bobPart?.leftAt);

          // Re-join bob, start match C -> test server failCompetitiveMatch -> `failed` + room waiting.
          await joinRoom(prisma, bob.id, { code: roomA.code });
          await toggleReady(prisma, bob.id, { code: roomA.code, isReady: true });
          const startedC = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: roomA.code },
            { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
          );
          assert.equal(startedC.status, "started");
          createdMatchIds.push(startedC.match.id);

          const failed = await failCompetitiveMatch(prisma, startedC.match.id, "sandbox_fault");
          assert.equal(failed.status, "failed");
          const matchC = await prisma.match.findUniqueOrThrow({ where: { id: startedC.match.id } });
          assert.equal(matchC.status, "failed");
          assert.equal(matchC.endReason, "sandbox_fault");
          assert.equal(
            (await prisma.room.findUniqueOrThrow({ where: { id: roomA.id } })).status,
            "waiting",
          );

          await closeRoom(prisma, alice.id, { code: roomA.code });
        },
      );

      await t.test(
        "4. HTTP APIs (/api/matches, /api/matches/[id], /api/matches/[id]/cancel) and Socket.IO match:changed isolation",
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
                // wait for Next.js production server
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

            const aliceCookie = await login(alice);
            const bobCookie = await login(bob);
            const outsiderCookie = await login(outsider);

            // Unauthenticated & bad-origin requests rejected.
            assert.equal(
              (
                await fetch(`${base}/api/matches`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ roomCode: "M7A555" }),
                })
              ).status,
              403,
            );
            assert.equal(
              (
                await fetch(`${base}/api/matches`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Origin: base },
                  body: JSON.stringify({ roomCode: "M7A555" }),
                })
              ).status,
              401,
            );

            // Forged timer field rejected with 400 (even before execution check).
            const forgedRes = await fetch(`${base}/api/matches`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base, Cookie: aliceCookie },
              body: JSON.stringify({ roomCode: "M7A555", durationSeconds: 9999 }),
            });
            assert.equal(forgedRes.status, 400);

            // Default disabled execution fails closed with 503.
            const disabledHttp = await fetch(`${base}/api/matches`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base, Cookie: aliceCookie },
              body: JSON.stringify({ roomCode: "M7A555" }),
            });
            assert.equal(disabledHttp.status, 503);

            // Create room + connect Bob's room socket + connect Outsider to a separate room for cross-room isolation.
            const room = await setupReadyRoom(alice.id, bob.id, "M7A555", new Date());
            const outsiderRoom = await createRoom(
              prisma,
              outsider.id,
              { mode: "rush", maxPlayers: 4 },
              { generateCode: () => "M7A666", now: () => new Date() },
            );
            assert.equal(outsiderRoom.status, "created");

            const ticketRes = await fetch(`${base}/api/realtime/token`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base, Cookie: bobCookie },
              body: JSON.stringify({ code: room.code }),
            });
            assert.equal(ticketRes.status, 200);
            const ticket = await ticketRes.json();

            const outTicketRes = await fetch(`${base}/api/realtime/token`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base, Cookie: outsiderCookie },
              body: JSON.stringify({ code: outsiderRoom.snapshot.code }),
            });
            assert.equal(outTicketRes.status, 200);
            const outTicket = await outTicketRes.json();

            const bobSocket = createSocketClient(ticket.url, {
              auth: { token: ticket.token },
              extraHeaders: { origin: base },
              transports: ["websocket"],
              reconnection: false,
            });
            const outsiderSocket = createSocketClient(outTicket.url, {
              auth: { token: outTicket.token },
              extraHeaders: { origin: base },
              transports: ["websocket"],
              reconnection: false,
            });
            const matchEvents = [];
            const outsiderMatchEvents = [];
            bobSocket.on("match:changed", (ev) => matchEvents.push(ev));
            outsiderSocket.on("match:changed", (ev) => outsiderMatchEvents.push(ev));
            await Promise.all([
              new Promise((resolve, reject) => {
                bobSocket.once("connect", resolve);
                bobSocket.once("connect_error", reject);
              }),
              new Promise((resolve, reject) => {
                outsiderSocket.once("connect", resolve);
                outsiderSocket.once("connect_error", reject);
              }),
            ]);
            const [subAck, outSubAck] = await Promise.all([
              new Promise((resolve) => bobSocket.emit("room:subscribe", resolve)),
              new Promise((resolve) => outsiderSocket.emit("room:subscribe", resolve)),
            ]);
            assert.equal(subAck.ok, true);
            assert.equal(outSubAck.ok, true);

            const started = await startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            );
            assert.equal(started.status, "started");
            createdMatchIds.push(started.match.id);

            assert.equal(
              await waitFor(
                () =>
                  matchEvents.some(
                    (e) => e.matchId === started.match.id && e.type === "match_created",
                  ),
                5_000,
              ),
              true,
            );
            assert.equal(outsiderMatchEvents.length, 0);

            // HTTP GET /api/matches/[id]: participant gets 200 + private no-store, outsider gets 403.
            const bobGet = await fetch(`${base}/api/matches/${started.match.id}`, {
              headers: { Cookie: bobCookie },
            });
            assert.equal(bobGet.status, 200);
            assert.equal(bobGet.headers.get("cache-control"), "private, no-store");
            const bobPayload = await bobGet.json();
            assert.equal(bobPayload.match.id, started.match.id);
            assert.equal(bobPayload.match.problems[0].locked, true);

            const outGet = await fetch(`${base}/api/matches/${started.match.id}`, {
              headers: { Cookie: outsiderCookie },
            });
            assert.equal(outGet.status, 403);

            // HTTP POST /api/matches/[id]/cancel: non-host 403, host 200 + realtime `match_cancelled`.
            const bobCancel = await fetch(`${base}/api/matches/${started.match.id}/cancel`, {
              method: "POST",
              headers: { Origin: base, Cookie: bobCookie },
            });
            assert.equal(bobCancel.status, 403);

            const aliceCancel = await fetch(`${base}/api/matches/${started.match.id}/cancel`, {
              method: "POST",
              headers: { Origin: base, Cookie: aliceCookie },
            });
            assert.equal(aliceCancel.status, 200);

            assert.equal(
              await waitFor(
                () =>
                  matchEvents.some(
                    (e) => e.matchId === started.match.id && e.type === "match_cancelled",
                  ),
                5_000,
              ),
              true,
            );
            await delay(150);
            assert.equal(outsiderMatchEvents.length, 0);

            bobSocket.disconnect();
            outsiderSocket.disconnect();
            await closeRoom(prisma, alice.id, { code: room.code });
            await closeRoom(prisma, outsider.id, { code: outsiderRoom.snapshot.code });
          } finally {
            webServer.kill();
            await rtServer.stop().catch(() => {});
          }
        },
      );

      await t.test(
        "5. Closure audit regressions: finalizing leave/grace expiry, room TTL safety, match draft rules, worker cleanup, and pinned revisions",
        async () => {
          // 5A. Room TTL safety + match-allowed language draft check + worker retention draft protection + pinned revision immutability.
          const tNow = new Date(Date.now() - 10_000);
          const room = await setupReadyRoom(alice.id, bob.id, "M7A777", tNow);
          const started = await startCompetitiveMatch(
            prisma,
            alice.id,
            { roomCode: room.code },
            {
              now: () => tNow,
              env: VALID_COMPETITIVE_ENV,
              rulesOverrides: {
                allowedLanguages: ["cpp", "python"],
                requiredProblemLanguages: ["cpp", "python"],
              },
              randomIndex: () => 0,
            },
          );
          assert.equal(started.status, "started");
          createdMatchIds.push(started.match.id);

          const activeSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, started.match.id);
          assert.equal(activeSnap.status, "ok");
          assert.equal(activeSnap.match.status, "active");
          const probA = activeSnap.match.problems[0];
          assert.equal(probA.locked, false);

          // Match draft rejects language disallowed by match rules (`javascript` not in `["cpp", "python"]`).
          const disallowedLangDraft = await saveAuthorizedDraft(prisma, alice.id, {
            problemSlug: probA.slug,
            matchId: started.match.id,
            language: "javascript",
            sourceCode: "console.log(1);",
          });
          assert.equal(disallowedLangDraft.status, "unsupported_language");

          // Valid match draft is preserved by worker retention cleanup while match is non-terminal.
          const savedDraft = await saveAuthorizedDraft(prisma, alice.id, {
            problemSlug: probA.slug,
            matchId: started.match.id,
            language: "cpp",
            sourceCode: "int main(){ return 0; }",
          });
          assert.equal(savedDraft.status, "saved");
          // Backdate draft updatedAt to 60 days ago and run retention cleanup: active match draft MUST survive!
          await db.query(
            `UPDATE "code_draft" SET "updatedAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '60 days' WHERE "id" = $1`,
            [savedDraft.draft.id],
          );
          await runRetentionCleanup(pool, {
            practiceRunHours: 24,
            completedJobDays: 7,
            inactivePracticeDraftDays: 90,
            matchArtifactDays: 30,
            batchLimit: 100,
          });
          const draftStillThere = await prisma.codeDraft.findUnique({
            where: { id: savedDraft.draft.id },
          });
          assert.ok(draftStillThere, "Active competitive match draft must not be purged");

          // Room expiry safety: even if room.expiresAt is forced into the past while match is active,
          // getRoomSnapshot extends room TTL instead of closing the room or killing the match!
          await prisma.room.update({
            where: { id: room.id },
            data: { expiresAt: new Date(Date.now() - 1_000) },
          });
          const roomSnap = await getRoomSnapshot(prisma, alice.id, room.code);
          assert.equal(roomSnap.status, "ok");
          assert.equal(roomSnap.snapshot.status, "in_progress");
          assert.equal(
            (await prisma.match.findUniqueOrThrow({ where: { id: started.match.id } })).status,
            "active",
          );

          // Pinned revision immutability: updating Problem.activeRevisionId mid-match MUST NOT change
          // the revision evaluated for a competitive submission!
          const origProblem = await prisma.problem.findUniqueOrThrow({
            where: { id: probA.problemId },
            include: { activeRevision: true },
          });
          const tempRev = await prisma.problemRevision.create({
            data: {
              problemId: probA.problemId,
              version: (origProblem.activeRevision?.version ?? 1) + 99,
              statementMd: "Updated mid-match revision",
              constraintsMd: "None",
              starterCode: origProblem.activeRevision?.starterCode ?? {},
              baseTimeLimitMs: 1000,
              baseMemoryLimitKb: 131072,
            },
          });
          try {
            await prisma.problem.update({
              where: { id: probA.problemId },
              data: { activeRevisionId: tempRev.id },
            });

            const pinnedSub = await createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId: started.match.id,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){ return 0; }",
              },
              { env: VALID_COMPETITIVE_ENV },
            );
            assert.equal(pinnedSub.status, "created");
            const subRow = await prisma.submission.findUniqueOrThrow({
              where: { id: pinnedSub.submission.id },
              select: { problemRevisionId: true },
            });
            assert.equal(subRow.problemRevisionId, probA.problemRevisionId);
            assert.notEqual(subRow.problemRevisionId, tempRev.id);

            // 5B. Enter `finalizing`: verify post-deadline draft writes blocked, host cancel & closeRoom blocked,
            // leaving during finalizing does NOT forfeit or cancel, and worker reconcileExpiredMatches completes after grace!
            const pastEndsAt = new Date(Date.now() - 2_000);
            const futureGrace = new Date(Date.now() + 60_000);
            await prisma.match.update({
              where: { id: started.match.id },
              data: {
                startedAt: new Date(pastEndsAt.getTime() - 905_000),
                countdownEndsAt: new Date(pastEndsAt.getTime() - 900_000),
                endsAt: pastEndsAt,
                finalizationGraceEndsAt: futureGrace,
                status: "finalizing",
                finalizingAt: pastEndsAt,
              },
            });
            await prisma.submission.update({
              where: { id: pinnedSub.submission.id },
              data: { createdAt: new Date(pastEndsAt.getTime() - 5_000) },
            });

            // Post-deadline draft write rejected; host cancel & closeRoom rejected during `finalizing`.
            assert.equal(
              (
                await saveAuthorizedDraft(prisma, alice.id, {
                  problemSlug: probA.slug,
                  matchId: started.match.id,
                  language: "cpp",
                  sourceCode: "int main(){ return 42; }",
                })
              ).status,
              "forbidden_scope",
            );
            assert.equal(
              (await cancelCompetitiveMatch(prisma, alice.id, started.match.id)).status,
              "cannot_cancel_after_start",
            );
            assert.equal(
              (await closeRoom(prisma, alice.id, { code: room.code })).status,
              "match_in_progress",
            );

            // Bob leaving during `finalizing` must NOT forfeit him, must NOT cancel the match, and must NOT reset room to `waiting`!
            const bobLeftFinalizing = await leaveRoom(prisma, bob.id, { code: room.code });
            assert.equal(bobLeftFinalizing.status, "left");
            const finalizingCheck = await prisma.match.findUniqueOrThrow({
              where: { id: started.match.id },
              include: { participants: true },
            });
            assert.equal(finalizingCheck.status, "finalizing");
            assert.equal(
              finalizingCheck.participants.find((p) => p.userId === bob.id)?.status,
              "active",
            );
            assert.equal(
              (await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).status,
              "in_progress",
            );

            // Push finalizationGraceEndsAt into the past with submission still queued -> worker proactively finalizes with `finalization_grace_expired`!
            await prisma.match.update({
              where: { id: started.match.id },
              data: { finalizationGraceEndsAt: new Date(Date.now() - 1_000) },
            });
            const reconciledCount = await reconcileExpiredMatches(pool);
            assert.ok(reconciledCount >= 1);
            const graceExpiredMatch = await prisma.match.findUniqueOrThrow({
              where: { id: started.match.id },
            });
            assert.equal(graceExpiredMatch.status, "completed");
            assert.equal(graceExpiredMatch.endReason, "finalization_grace_expired");

            // Now room can be closed cleanly by host.
            const closedNow = await closeRoom(prisma, alice.id, { code: room.code });
            assert.equal(closedNow.status, "closed");
          } finally {
            await prisma.problem.update({
              where: { id: probA.problemId },
              data: { activeRevisionId: origProblem.activeRevisionId },
            });
            await prisma.problemRevision.delete({ where: { id: tempRev.id } }).catch(() => {});
          }
        },
      );

      await t.test(
        "6. Post-lock clock_timestamp() rejects transactions that start before a deadline and unblock after it",
        async () => {
          const blocker = new pg.Client({ connectionString: databaseUrl });
          await blocker.connect();
          try {
            // 6A. Submission transaction starts BEFORE endsAt, blocks on match row lock, unblocks AFTER endsAt -> MUST be rejected!
            const room = await setupReadyRoom(alice.id, bob.id, "M7A888", new Date());
            const started = await startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            );
            assert.equal(started.status, "started");
            createdMatchIds.push(started.match.id);

            const endsAt = new Date(Date.now() + 500);
            await prisma.match.update({
              where: { id: started.match.id },
              data: {
                status: "active",
                startedAt: new Date(endsAt.getTime() - 905_000),
                countdownEndsAt: new Date(endsAt.getTime() - 900_000),
                endsAt,
                finalizationGraceEndsAt: new Date(endsAt.getTime() + 60_000),
              },
            });

            const activeSnap = await getAuthorizedMatchSnapshot(prisma, alice.id, started.match.id);
            assert.equal(activeSnap.status, "ok");
            const probA = activeSnap.match.problems[0];
            assert.equal(probA.locked, false);

            // Acquire match row lock BEFORE endsAt.
            await blocker.query("BEGIN");
            await blocker.query('SELECT "id" FROM "match" WHERE "id" = $1 FOR NO KEY UPDATE', [
              started.match.id,
            ]);
            assert.ok(Date.now() < endsAt.getTime(), "Setup must acquire lock before endsAt");

            // Start submission transaction BEFORE endsAt (NO fake clock override!).
            // Its BEGIN + user lock happen before endsAt, then it waits on the match row lock.
            const submissionPromise = createSubmissionAndEnqueueJob(
              prisma,
              alice.id,
              {
                problemSlug: probA.slug,
                matchId: started.match.id,
                language: "cpp",
                kind: "submit",
                sourceCode: "int main(){ return 0; }",
              },
              { env: VALID_COMPETITIVE_ENV },
            );

            // Hold the lock until strictly past endsAt, then release.
            const waitMs = Math.max(200, endsAt.getTime() - Date.now() + 200);
            await delay(waitMs);
            assert.ok(Date.now() > endsAt.getTime(), "Lock must be released after endsAt");
            await blocker.query("COMMIT");

            const subResult = await submissionPromise;
            assert.equal(subResult.status, "match_deadline_passed");
            assert.equal(
              await prisma.submission.count({ where: { matchId: started.match.id } }),
              0,
            );
            const postMatch = await prisma.match.findUniqueOrThrow({
              where: { id: started.match.id },
            });
            assert.equal(postMatch.status, "completed");

            // 6B. Host cancel transaction starts BEFORE countdownEndsAt, blocks on room lock, unblocks AFTER countdownEndsAt -> MUST be rejected!
            await returnToLobby(prisma, alice.id, { code: room.code });
            await toggleReady(prisma, bob.id, { code: room.code, isReady: true });
            const started2 = await startCompetitiveMatch(
              prisma,
              alice.id,
              { roomCode: room.code },
              { env: VALID_COMPETITIVE_ENV, randomIndex: () => 0 },
            );
            assert.equal(started2.status, "started");
            createdMatchIds.push(started2.match.id);

            const countdownEndsAt = new Date(Date.now() + 500);
            await prisma.match.update({
              where: { id: started2.match.id },
              data: {
                status: "countdown",
                startedAt: new Date(countdownEndsAt.getTime() - 5_000),
                countdownEndsAt,
                endsAt: new Date(countdownEndsAt.getTime() + 900_000),
                finalizationGraceEndsAt: new Date(countdownEndsAt.getTime() + 960_000),
              },
            });

            await blocker.query("BEGIN");
            await blocker.query('SELECT "id" FROM "room" WHERE "id" = $1 FOR NO KEY UPDATE', [
              room.id,
            ]);
            assert.ok(Date.now() < countdownEndsAt.getTime());

            const cancelPromise = cancelCompetitiveMatch(prisma, alice.id, started2.match.id);
            await delay(Math.max(200, countdownEndsAt.getTime() - Date.now() + 200));
            assert.ok(Date.now() > countdownEndsAt.getTime());
            await blocker.query("COMMIT");

            const cancelResult = await cancelPromise;
            assert.equal(cancelResult.status, "cannot_cancel_after_start");
            assert.equal(cancelResult.currentStatus, "active");

            // Clean up match2 via failCompetitiveMatch + closeRoom.
            await failCompetitiveMatch(prisma, started2.match.id, "test_cleanup");
            await closeRoom(prisma, alice.id, { code: room.code });
          } finally {
            await blocker.query("ROLLBACK").catch(() => {});
            await blocker.end().catch(() => {});
          }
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
