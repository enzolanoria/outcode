import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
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

test(
  "Phase 06A migrations, idempotent seeding, hidden-test isolation, and PostgreSQL constraints",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local test PostgreSQL URL." },
  async () => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const { getPracticeLibraryForUser, getPublishedProblemBySlug, listPublishedProblems } =
      await import("../src/lib/execution/problems.ts");
    const { CURATED_PROBLEMS } = await import("../src/lib/execution/problem-bank.ts");
    const { CURRICULUM_TOPICS, LEARNING_TRACKS, PROBLEM_CURRICULUM_MAPPINGS } =
      await import("../src/lib/execution/problems-data/curriculum.ts");

    const schema = "outcode_test_06a_" + randomUUID().replaceAll("-", "");
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();

    let prisma;
    try {
      await admin.query(`CREATE SCHEMA "${schema}"`);
      await admin.query(`SET search_path TO "${schema}"`);

      // Apply all checked-in Prisma SQL migrations sequentially into the isolated schema.
      const migrationsRoot = new URL("../prisma/migrations/", import.meta.url);
      const dirs = (await readdir(migrationsRoot, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();
      assert.ok(dirs.length >= 7, `Expected >= 7 migrations, found ${dirs.length}`);

      for (const dir of dirs) {
        const sql = await readFile(new URL(`${dir}/migration.sql`, migrationsRoot), "utf8");
        await admin.query(sql);
      }

      const adapter = new PrismaPg({ connectionString: databaseUrl }, { schema });
      prisma = new PrismaClient({ adapter });

      // Seed two players to verify ownership, draft isolation, and submission constraints.
      for (const uid of ["alice", "bob"]) {
        await prisma.user.create({
          data: {
            id: uid,
            name: uid,
            email: `${uid}@example.com`,
            emailVerified: true,
            playerProfile: {
              create: {
                username: uid,
                displayName: uid.toUpperCase(),
                avatar: "robot",
                language: "python",
              },
            },
          },
        });
      }

      // 1. Idempotent problem + curriculum seeding: first run inserts all 44 problems; second run skips all.
      const expectedCases = CURATED_PROBLEMS.reduce((sum, p) => sum + p.testCases.length, 0);
      const expectedModules = LEARNING_TRACKS.reduce((sum, t) => sum + t.modules.length, 0);
      const expectedPlacements = PROBLEM_CURRICULUM_MAPPINGS.reduce(
        (sum, m) => sum + m.placements.length,
        0,
      );
      const expectedPrereqs = PROBLEM_CURRICULUM_MAPPINGS.reduce(
        (sum, m) => sum + m.prerequisiteSlugs.length,
        0,
      );
      const firstSeed = await seedCuratedProblems(prisma);
      assert.deepEqual(firstSeed, {
        tracksSynced: LEARNING_TRACKS.length,
        modulesSynced: expectedModules,
        topicsSynced: CURRICULUM_TOPICS.length,
        problemsCreated: CURATED_PROBLEMS.length,
        revisionsCreated: CURATED_PROBLEMS.length,
        testCasesCreated: expectedCases,
        problemsSkipped: 0,
        placementsSynced: expectedPlacements,
        prerequisitesSynced: expectedPrereqs,
      });

      const secondSeed = await seedCuratedProblems(prisma);
      assert.deepEqual(secondSeed, {
        tracksSynced: LEARNING_TRACKS.length,
        modulesSynced: expectedModules,
        topicsSynced: CURRICULUM_TOPICS.length,
        problemsCreated: 0,
        revisionsCreated: 0,
        testCasesCreated: 0,
        problemsSkipped: CURATED_PROBLEMS.length,
        placementsSynced: expectedPlacements,
        prerequisitesSynced: expectedPrereqs,
      });

      // Verify curriculum tables, cross-track placements, and new SQL integrity constraints.
      assert.equal(await prisma.learningTrack.count(), 5);
      assert.equal(await prisma.curriculumModule.count(), expectedModules);
      assert.equal(await prisma.topic.count(), CURRICULUM_TOPICS.length);
      assert.equal(await prisma.problem.count(), 119);
      assert.equal(await prisma.problemTrackPlacement.count(), expectedPlacements);

      const practiceLib = await getPracticeLibraryForUser(prisma, "alice");
      assert.equal(practiceLib.problems.length, 119);
      assert.equal(practiceLib.tracks.length, 5);
      const cc100Track = practiceLib.tracks.find((t) => t.slug === "cc100");
      assert.equal(cc100Track?.status, "upcoming");
      assert.equal(cc100Track?.totalProblems, 0);
      const cc101Track = practiceLib.tracks.find((t) => t.slug === "cc101");
      assert.equal(cc101Track?.totalProblems, 73);
      assert.equal(cc101Track?.modules.length, 8);
      assert.deepEqual(
        cc101Track?.modules.map((m) => m.totalProblems),
        [8, 9, 6, 5, 9, 12, 12, 12],
      );
      const cc102Track = practiceLib.tracks.find((t) => t.slug === "cc102");
      assert.equal(cc102Track?.totalProblems, 14); // 12 primary + 2 cross-placed
      const cc103Track = practiceLib.tracks.find((t) => t.slug === "cc103");
      assert.equal(cc103Track?.totalProblems, 23); // 16 prior + 7 Phase 07D Hard
      const exploreTrack = practiceLib.tracks.find((t) => t.slug === "explore");
      assert.equal(exploreTrack?.totalProblems, 16); // 11 primary + 5 cross-placed
      assert.ok(practiceLib.recommendedSlugs.length >= 1);

      // Verify SQL CHECK constraints added in 20261224230000_phase_06c_curriculum_library:
      // a) Self-prerequisite rejected.
      const sampleProblem = await prisma.problem.findUniqueOrThrow({
        where: { slug: "pair-signal" },
        select: { id: true },
      });
      await assert.rejects(
        prisma.problemPrerequisite.create({
          data: { problemId: sampleProblem.id, prerequisiteProblemId: sampleProblem.id },
        }),
      );
      // b) Empty supportedLanguages rejected.
      await assert.rejects(
        admin.query(
          'UPDATE "problem" SET "supportedLanguages" = ARRAY[]::"Language"[] WHERE "id" = $1',
          [sampleProblem.id],
        ),
      );
      // c) Mismatched (moduleId, trackId) placement rejected by composite FK.
      const cc101TrackRow = await prisma.learningTrack.findUniqueOrThrow({
        where: { slug: "cc101" },
        select: { id: true },
      });
      const cc102ModRow = await prisma.curriculumModule.findFirstOrThrow({
        where: { track: { slug: "cc102" } },
        select: { id: true },
      });
      await assert.rejects(
        prisma.problemTrackPlacement.create({
          data: {
            problemId: sampleProblem.id,
            trackId: cc101TrackRow.id,
            moduleId: cc102ModRow.id,
            orderIndex: 99,
            isPrimary: false,
          },
        }),
      );

      // 2. Public problem queries filter out hidden test cases at SQL level and expose counts only.
      const summaries = await listPublishedProblems(prisma);
      assert.equal(summaries.length, CURATED_PROBLEMS.length);
      const pairSummary = summaries.find((s) => s.slug === "pair-signal");
      assert.ok(pairSummary);
      assert.equal(pairSummary.publicTestCount, 3);
      assert.equal(pairSummary.hiddenTestCount, 5);

      const pairDetail = await getPublishedProblemBySlug(prisma, "pair-signal");
      assert.ok(pairDetail);
      assert.equal(pairDetail.publicTestCases.length, 3);
      assert.equal(pairDetail.hiddenTestCount, 5);
      const serializedDetail = JSON.stringify(pairDetail);
      const hiddenInputs = CURATED_PROBLEMS[0].testCases
        .filter((tc) => tc.isHidden)
        .map((tc) => tc.input);
      for (const hiddenInput of hiddenInputs) {
        assert.equal(serializedDetail.includes(hiddenInput.trim()), false);
      }

      const [problemA, problemB] = await prisma.problem.findMany({
        where: { slug: { in: ["pair-signal", "bracket-audit"] } },
        orderBy: { slug: "asc" },
      });
      assert.ok(problemA?.activeRevisionId && problemB?.activeRevisionId);

      // 3. Problem <-> ActiveRevision consistency enforced by unique + composite FK.
      await assert.rejects(
        admin.query('UPDATE "problem" SET "activeRevisionId" = $1 WHERE "id" = $2', [
          problemB.activeRevisionId,
          problemA.id,
        ]),
        (err) => err.code === "23505",
      );

      const inactiveRevB = await prisma.problemRevision.create({
        data: {
          problemId: problemB.id,
          version: 2,
          statementMd: "Inactive revision used to verify composite FK.",
          constraintsMd: "1 <= n <= 10",
          starterCode: { python: "pass", cpp: "int main(){}", javascript: "" },
          baseTimeLimitMs: 2000,
          baseMemoryLimitKb: 262144,
        },
      });
      await assert.rejects(
        admin.query('UPDATE "problem" SET "activeRevisionId" = $1 WHERE "id" = $2', [
          inactiveRevB.id,
          problemA.id,
        ]),
        (err) => err.code === "23503",
      );

      // 4. Submission <-> ProblemRevision consistency enforced by composite FK.
      await assert.rejects(
        prisma.submission.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            problemRevisionId: problemB.activeRevisionId,
            kind: "submit",
            language: "python",
            sourceCode: "print('YES')",
            evaluationConfig: { language: "python", version: 1 },
          },
        }),
      );

      // 5. CodeDraft nullable matchId / scopeKey CHECK, uniqueness, and 64 KiB cap.
      await assert.rejects(
        prisma.codeDraft.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            matchId: null,
            scopeKey: "match:bogus",
            language: "python",
            sourceCode: "print(1)",
          },
        }),
      );
      await assert.rejects(
        prisma.codeDraft.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            matchId: "m-1",
            scopeKey: "practice",
            language: "python",
            sourceCode: "print(1)",
          },
        }),
      );

      const practiceDraft = await prisma.codeDraft.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          matchId: null,
          scopeKey: "practice",
          language: "python",
          sourceCode: "print('draft')",
        },
      });
      assert.equal(practiceDraft.revision, 1);

      // Duplicate practice draft for same user/problem/language rejected cleanly.
      await assert.rejects(
        prisma.codeDraft.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            matchId: null,
            scopeKey: "practice",
            language: "python",
            sourceCode: "print('dup')",
          },
        }),
      );

      // Separate match draft and separate language draft are allowed.
      await prisma.codeDraft.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          matchId: "match-1",
          scopeKey: "match:match-1",
          language: "python",
          sourceCode: "print('match')",
        },
      });
      await prisma.codeDraft.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          matchId: null,
          scopeKey: "practice",
          language: "cpp",
          sourceCode: "int main(){}",
        },
      });

      // Oversized draft (> 64 KiB) rejected by SQL CHECK.
      await assert.rejects(
        prisma.codeDraft.create({
          data: {
            userId: "bob",
            problemId: problemA.id,
            matchId: null,
            scopeKey: "practice",
            language: "python",
            sourceCode: "x".repeat(65_537),
          },
        }),
      );

      // 6. Submission idempotency partial unique index, customInput guard, and lifecycle CHECK.
      const sub1 = await prisma.submission.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          problemRevisionId: problemA.activeRevisionId,
          kind: "submit",
          language: "python",
          sourceCode: "print('YES')",
          clientRequestId: "req-idem-1",
          evaluationConfig: { language: "python", version: 1 },
        },
      });

      // Duplicate (userId, clientRequestId) rejected by partial unique index.
      await assert.rejects(
        prisma.submission.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            problemRevisionId: problemA.activeRevisionId,
            kind: "submit",
            language: "python",
            sourceCode: "print('YES')",
            clientRequestId: "req-idem-1",
            evaluationConfig: { language: "python", version: 1 },
          },
        }),
      );

      // Another user CAN use the same clientRequestId, and null clientRequestId allows multiple rows.
      await prisma.submission.create({
        data: {
          userId: "bob",
          problemId: problemA.id,
          problemRevisionId: problemA.activeRevisionId,
          kind: "submit",
          language: "python",
          sourceCode: "print('YES')",
          clientRequestId: "req-idem-1",
          evaluationConfig: { language: "python", version: 1 },
        },
      });
      await prisma.submission.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          problemRevisionId: problemA.activeRevisionId,
          kind: "run",
          language: "python",
          sourceCode: "print('YES')",
          customInput: "()[]\n",
          clientRequestId: null,
          evaluationConfig: { language: "python", version: 1 },
        },
      });
      await prisma.submission.create({
        data: {
          userId: "alice",
          problemId: problemA.id,
          problemRevisionId: problemA.activeRevisionId,
          kind: "run",
          language: "python",
          sourceCode: "print('NO')",
          clientRequestId: null,
          evaluationConfig: { language: "python", version: 1 },
        },
      });

      // customInput on kind='submit' rejected by SQL CHECK.
      await assert.rejects(
        prisma.submission.create({
          data: {
            userId: "alice",
            problemId: problemA.id,
            problemRevisionId: problemA.activeRevisionId,
            kind: "submit",
            language: "python",
            sourceCode: "print('YES')",
            customInput: "disallowed",
            evaluationConfig: { language: "python", version: 1 },
          },
        }),
      );

      // Completed submission without verdict rejected by lifecycle CHECK.
      await assert.rejects(
        prisma.submission.update({
          where: { id: sub1.id },
          data: { status: "completed", completedAt: new Date(), verdict: null },
        }),
      );

      // 7. SubmissionCaseResult hidden-test redaction enforced at DB level.
      await assert.rejects(
        prisma.submissionCaseResult.create({
          data: {
            submissionId: sub1.id,
            orderIndex: 0,
            isHidden: true,
            status: "wrong_answer",
            stdout: "secret-leaked-output",
            stderr: null,
          },
        }),
      );
      await assert.rejects(
        prisma.submissionCaseResult.create({
          data: {
            submissionId: sub1.id,
            orderIndex: 0,
            isHidden: true,
            status: "runtime_error",
            stdout: null,
            stderr: "secret-leaked-stderr",
          },
        }),
      );
      await prisma.submissionCaseResult.create({
        data: {
          submissionId: sub1.id,
          orderIndex: 0,
          isHidden: true,
          status: "accepted",
          runtimeMs: 14,
          memoryKb: 4096,
          stdout: null,
          stderr: null,
        },
      });

      // 8. ExecutionJob lease fencing CHECK and unique leaseToken.
      const job1 = await prisma.executionJob.create({
        data: {
          submissionId: sub1.id,
          status: "queued",
        },
      });
      await assert.rejects(
        prisma.executionJob.update({
          where: { id: job1.id },
          data: { status: "running", leaseOwner: "worker-1", leaseToken: null },
        }),
      );
      await prisma.executionJob.update({
        where: { id: job1.id },
        data: {
          status: "running",
          attemptCount: 1,
          leaseOwner: "worker-1",
          leaseToken: "lease-fence-token-1",
          leaseExpiresAt: new Date(Date.now() + 30_000),
          startedAt: new Date(),
        },
      });
      await assert.rejects(
        prisma.executionJob.update({
          where: { id: job1.id },
          data: { attemptCount: 4 },
        }),
      );

      // 9. Historical submission integrity & revision immutability:
      // Deleting a Problem or ProblemRevision referenced by submissions is restricted,
      // and re-seeding with modified content never overwrites an existing revision.
      await assert.rejects(prisma.problem.delete({ where: { id: problemA.id } }));
      await assert.rejects(
        prisma.problemRevision.delete({ where: { id: problemA.activeRevisionId } }),
      );
      const originalRev = await prisma.problemRevision.findUniqueOrThrow({
        where: { id: problemA.activeRevisionId },
        select: { statementMd: true },
      });
      const alteredBank = CURATED_PROBLEMS.map((p) =>
        p.slug === problemA.slug ? { ...p, statementMd: "OVERWRITTEN STATEMENT" } : p,
      );
      const immutabilitySeed = await seedCuratedProblems(prisma, alteredBank);
      assert.equal(immutabilitySeed.revisionsCreated, 0);
      assert.equal(immutabilitySeed.problemsSkipped, CURATED_PROBLEMS.length);
      const afterSeedRev = await prisma.problemRevision.findUniqueOrThrow({
        where: { id: problemA.activeRevisionId },
        select: { statementMd: true },
      });
      assert.equal(afterSeedRev.statementMd, originalRev.statementMd);

      // Deleting a User cascades drafts, submissions, jobs, and integrity events cleanly.
      await prisma.integrityEvent.create({
        data: {
          userId: "bob",
          problemId: problemA.id,
          matchId: "match-1",
          eventType: "tab_hidden",
          metadata: { count: 1 },
        },
      });
      await prisma.user.delete({ where: { id: "bob" } });
      assert.equal(await prisma.submission.count({ where: { userId: "bob" } }), 0);
      assert.equal(await prisma.integrityEvent.count({ where: { userId: "bob" } }), 0);

      // Re-running seed after user mutations still preserves alice's draft & submission untouched.
      const thirdSeed = await seedCuratedProblems(prisma);
      assert.equal(thirdSeed.problemsSkipped, CURATED_PROBLEMS.length);
      assert.equal(await prisma.codeDraft.count({ where: { userId: "alice" } }), 3);
      assert.equal(await prisma.submission.count({ where: { userId: "alice" } }), 3);

      // 10. Non-destructive curriculum reclassification & revision upgrade (v1 -> v2) preserves
      // historical v1 revisions, submissions, and drafts while reconciling obsolete modules.
      const tempProblem = await prisma.problem.findUniqueOrThrow({
        where: { slug: "temperature-band-converter" },
        select: { id: true, activeRevisionId: true },
      });
      const legacyV1Rev = await prisma.problemRevision.create({
        data: {
          problemId: tempProblem.id,
          version: 1,
          statementMd: "Legacy v1 statement",
          constraintsMd: "-50 <= C <= 60",
          starterCode: { cpp: "#include <iostream>\nint main(){return 0;}" },
          baseTimeLimitMs: 1500,
          baseMemoryLimitKb: 262144,
        },
      });
      const legacySub = await prisma.submission.create({
        data: {
          userId: "alice",
          problemId: tempProblem.id,
          problemRevisionId: legacyV1Rev.id,
          kind: "submit",
          language: "cpp",
          sourceCode: "int main(){return 0;}",
          evaluationConfig: { engineMode: "mock", isSimulated: true },
        },
      });
      const legacyDraft = await prisma.codeDraft.create({
        data: {
          userId: "alice",
          problemId: tempProblem.id,
          matchId: null,
          scopeKey: "practice",
          language: "cpp",
          sourceCode: "// keep my draft",
        },
      });
      // Inject an obsolete old CC101 module and verify re-seeding removes it cleanly without
      // touching the v1 revision, v1 submission, or draft.
      await prisma.curriculumModule.create({
        data: {
          trackId: cc101TrackRow.id,
          slug: "syntax-io-operators",
          title: "Legacy Module",
          description: "Old estimated module",
          orderIndex: 99,
        },
      });
      await seedCuratedProblems(prisma);
      assert.equal(
        await prisma.curriculumModule.count({
          where: { trackId: cc101TrackRow.id, slug: "syntax-io-operators" },
        }),
        0,
      );
      assert.equal(
        await prisma.curriculumModule.count({ where: { trackId: cc101TrackRow.id } }),
        8,
      );
      assert.ok(await prisma.problemRevision.findUnique({ where: { id: legacyV1Rev.id } }));
      assert.ok(await prisma.submission.findUnique({ where: { id: legacySub.id } }));
      assert.ok(await prisma.codeDraft.findUnique({ where: { id: legacyDraft.id } }));
    } finally {
      if (prisma) await prisma.$disconnect();
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.end();
    }
  },
);
