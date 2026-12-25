import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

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

const VALID_COMPETITIVE_ENV = {
  EXECUTION_ENGINE: "piston",
  EXECUTION_PUBLIC_ENABLED: "false",
  PISTON_URL: "http://127.0.0.1:2359",
  PISTON_AUTH_TOKEN: "a".repeat(64),
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
};

test(
  "Phase 07C arena integration: room activeMatchId handoff, matchId submission filter, and independent per-problem drafts",
  { skip: !databaseUrl },
  async (t) => {
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { createRoom, getRoomSnapshot, joinRoom, toggleReady, returnToLobby } =
      await import("../src/lib/rooms/service.ts");
    const { startCompetitiveMatch, getAuthorizedMatchSnapshot } =
      await import("../src/lib/matches/service.ts");
    const { listAuthorizedDrafts, saveAuthorizedDraft } =
      await import("../src/lib/execution/drafts.ts");
    const { createSubmissionAndEnqueueJob, listAuthorizedSubmissions } =
      await import("../src/lib/execution/service.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");

    const pool = new pg.Pool({ connectionString: databaseUrl });
    const adapter = new PrismaPg(pool);
    const prisma = new PrismaClient({ adapter });

    const createdUserIds = [];
    const createdRoomIds = [];

    t.after(async () => {
      if (createdRoomIds.length > 0) {
        await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } }).catch(() => {});
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
      }
      await prisma.$disconnect();
      await pool.end();
    });

    await seedCuratedProblems(prisma);

    async function createTestPlayer(tag) {
      const id = `u_${tag}_${randomUUID().slice(0, 8)}`;
      const username = `p7c_${tag}_${randomUUID().slice(0, 6)}`.toLowerCase();
      await prisma.user.create({
        data: {
          id,
          name: `Player ${tag}`,
          email: `${username}@example.test`,
          emailVerified: true,
          playerProfile: {
            create: {
              username,
              displayName: `Player ${tag}`,
              avatar: "robot",
              language: "cpp",
            },
          },
        },
      });
      createdUserIds.push(id);
      return id;
    }

    const alice = await createTestPlayer("alice");
    const bob = await createTestPlayer("bob");
    const outsider = await createTestPlayer("outsider");

    const t0 = new Date(Date.now() - 10_000);
    const created = await createRoom(
      prisma,
      alice,
      { name: "Arena 07C", mode: "rush", maxPlayers: 4 },
      { now: () => t0 },
    );
    assert.equal(created.status, "created");
    createdRoomIds.push(created.snapshot.id);
    assert.equal(created.snapshot.activeMatchId, null);
    assert.equal(created.snapshot.activeMatchStatus, null);

    const joined = await joinRoom(prisma, bob, { code: created.snapshot.code }, { now: () => t0 });
    assert.equal(joined.status, "joined");
    const readyRes = await toggleReady(
      prisma,
      bob,
      { code: created.snapshot.code, isReady: true },
      { now: () => t0 },
    );
    assert.equal(readyRes.status, "updated");

    // Start match -> room snapshot exposes activeMatchId + activeMatchStatus for lobby handoff
    const started = await startCompetitiveMatch(
      prisma,
      alice,
      { roomCode: created.snapshot.code },
      { now: () => t0, env: VALID_COMPETITIVE_ENV },
    );
    assert.equal(started.status, "started");
    const matchId = started.match.id;

    const bobRoomSnap = await getRoomSnapshot(prisma, bob, created.snapshot.code, {
      now: () => t0,
    });
    assert.equal(bobRoomSnap.status, "ok");
    assert.equal(bobRoomSnap.snapshot.status, "in_progress");
    assert.equal(bobRoomSnap.snapshot.activeMatchId, matchId);
    assert.equal(bobRoomSnap.snapshot.activeMatchStatus, "countdown");

    // Outsider cannot inspect match snapshot
    const outsiderSnap = await getAuthorizedMatchSnapshot(prisma, outsider, matchId, {
      now: () => t0,
    });
    assert.equal(outsiderSnap.status, "forbidden");

    // During countdown, problems remain locked
    assert.equal(started.match.status, "countdown");
    assert.equal(
      started.match.problems.every((p) => p.locked === true),
      true,
    );

    // Advance past 5s countdown -> problems unlock (wall clock is already >= countdownEndsAt)
    const tActive = new Date();
    const activeSnap = await getAuthorizedMatchSnapshot(prisma, alice, matchId, {
      now: () => tActive,
    });
    assert.equal(activeSnap.status, "ok");
    assert.equal(activeSnap.match.status, "active");
    assert.equal(activeSnap.match.problems.length, 3);
    assert.equal(
      activeSnap.match.problems.every((p) => p.locked === false),
      true,
    );

    const [probA, probB] = activeSnap.match.problems;
    assert.equal(probA.locked, false);
    assert.equal(probB.locked, false);

    // Independent match drafts per (matchId, problemId, language)
    const draftACpp = await saveAuthorizedDraft(prisma, alice, {
      problemSlug: probA.slug,
      language: "cpp",
      matchId,
      sourceCode: "// problem A cpp draft\nint main() { return 0; }\n",
      expectedRevision: null,
    });
    assert.equal(draftACpp.status, "saved");

    const draftAPy = await saveAuthorizedDraft(prisma, alice, {
      problemSlug: probA.slug,
      language: "python",
      matchId,
      sourceCode: "# problem A python draft\nprint(1)\n",
      expectedRevision: null,
    });
    assert.equal(draftAPy.status, "saved");

    const draftBCpp = await saveAuthorizedDraft(prisma, alice, {
      problemSlug: probB.slug,
      language: "cpp",
      matchId,
      sourceCode: "// problem B cpp draft\nint main() { return 0; }\n",
      expectedRevision: null,
    });
    assert.equal(draftBCpp.status, "saved");

    const loadedA = await listAuthorizedDrafts(prisma, alice, {
      problemSlug: probA.slug,
      matchId,
    });
    assert.equal(loadedA.status, "ok");
    assert.equal(loadedA.drafts.length, 2);
    assert.equal(
      loadedA.drafts.find((d) => d.language === "cpp")?.sourceCode,
      "// problem A cpp draft\nint main() { return 0; }\n",
    );
    assert.equal(
      loadedA.drafts.find((d) => d.language === "python")?.sourceCode,
      "# problem A python draft\nprint(1)\n",
    );

    const loadedB = await listAuthorizedDrafts(prisma, alice, {
      problemSlug: probB.slug,
      matchId,
    });
    assert.equal(loadedB.status, "ok");
    assert.equal(loadedB.drafts.length, 1);
    assert.equal(
      loadedB.drafts[0].sourceCode,
      "// problem B cpp draft\nint main() { return 0; }\n",
    );

    // Practice submission vs match submission filtering via listAuthorizedSubmissions({ matchId })
    const practiceSub = await createSubmissionAndEnqueueJob(
      prisma,
      alice,
      {
        problemSlug: probA.slug,
        language: "cpp",
        kind: "run",
        sourceCode: "int main() { return 0; }",
        clientRequestId: randomUUID(),
      },
      { now: () => tActive, env: VALID_COMPETITIVE_ENV },
    );
    assert.equal(practiceSub.status, "created");

    // Mark practice run terminal so user concurrency slot is free for match run
    await prisma.submission.update({
      where: { id: practiceSub.submission.id },
      data: { status: "completed", verdict: "accepted", completedAt: tActive },
    });
    await prisma.executionJob.updateMany({
      where: { submissionId: practiceSub.submission.id },
      data: { status: "completed", completedAt: tActive },
    });

    const matchSub = await createSubmissionAndEnqueueJob(
      prisma,
      alice,
      {
        problemSlug: probA.slug,
        language: "cpp",
        kind: "submit",
        matchId,
        sourceCode: "int main() { return 0; }",
        clientRequestId: randomUUID(),
      },
      { now: () => tActive, env: VALID_COMPETITIVE_ENV },
    );
    assert.equal(matchSub.status, "created");

    const aliceMatchSubs = await listAuthorizedSubmissions(prisma, alice, { matchId, limit: 50 });
    assert.equal(aliceMatchSubs.length, 1);
    assert.equal(aliceMatchSubs[0].id, matchSub.submission.id);

    // Bob does not see Alice's submissions in his match submission history
    const bobMatchSubs = await listAuthorizedSubmissions(prisma, bob, { matchId, limit: 50 });
    assert.equal(bobMatchSubs.length, 0);

    // Finalizing state at deadline (tActive + 15min) while alice's submit is still queued:
    // standings.isFinal MUST be false (no premature winner)
    const tEnd = new Date(t0.getTime() + 5_000 + 15 * 60 * 1_000 + 1_000);
    const finalizingSnap = await getAuthorizedMatchSnapshot(prisma, alice, matchId, {
      now: () => tEnd,
    });
    assert.equal(finalizingSnap.status, "ok");
    assert.equal(finalizingSnap.match.status, "finalizing");
    assert.equal(finalizingSnap.match.standings.isFinal, false);
    assert.equal(finalizingSnap.match.pendingGradingCount, 1);

    // Grace expiry completes match with immutable finalStandings, and host can return room to lobby
    const tAfterGrace = new Date(tEnd.getTime() + 65_000);
    const completedSnap = await getAuthorizedMatchSnapshot(prisma, alice, matchId, {
      now: () => tAfterGrace,
    });
    assert.equal(completedSnap.status, "ok");
    assert.equal(completedSnap.match.status, "completed");
    assert.equal(completedSnap.match.standings.isFinal, true);

    const returned = await returnToLobby(
      prisma,
      alice,
      { code: created.snapshot.code },
      { now: () => tAfterGrace },
    );
    assert.equal(returned.status, "returned");
    assert.equal(returned.snapshot.status, "waiting");
    assert.equal(returned.snapshot.activeMatchId, null);
    assert.equal(returned.snapshot.activeMatchStatus, null);
  },
);
