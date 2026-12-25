import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL } from "node:url";
import pg from "pg";
import { createDeterministicMockWorkerEngine } from "../src/execution-engine.ts";
import { evaluateSubmissionWithEngine } from "../src/evaluator.ts";
import {
  claimNextExecutionJob,
  completeExecutionJob,
  failExecutionJobAttempt,
  reclaimExhaustedExpiredJobs,
  renewExecutionJobLease,
  runRetentionCleanup,
} from "../src/queue.ts";
import { createExecutionWorker } from "../src/worker.ts";

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;

function schemaUrl(baseUrl, schema) {
  const url = new URL(baseUrl);
  url.searchParams.set("options", `-c search_path=${schema}`);
  return url.toString();
}

async function createSeededIsolatedSchema(baseUrl) {
  const schema = "test_worker_" + randomUUID().replace(/-/g, "").slice(0, 12);
  const admin = new pg.Client({ connectionString: baseUrl });
  await admin.connect();
  await admin.query(`CREATE SCHEMA "${schema}"`);

  const pool = new pg.Pool({ connectionString: schemaUrl(baseUrl, schema), max: 6 });

  try {
    const migrationsDir = new URL("../../web/prisma/migrations/", import.meta.url);
    const folders = (await readdir(migrationsDir)).sort();
    for (const folder of folders) {
      if (folder === "migration_lock.toml") continue;
      const sql = await readFile(new URL(folder + "/migration.sql", migrationsDir), "utf8");
      await pool.query(sql);
    }

    // Create alice + bob users/profiles and one problem with 2 public + 2 hidden cases.
    const now = new Date();
    for (const userId of ["alice", "bob"]) {
      await pool.query(
        'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, true, $4, $4)',
        [userId, userId, `${userId}@example.com`, now],
      );
      await pool.query(
        'INSERT INTO "player_profile" ("userId", "username", "displayName", "avatar", "language", "createdAt", "updatedAt") VALUES ($1, $1, $1, \'initials\', \'python\', $2, $2)',
        [userId, now],
      );
    }

    const problemId = randomUUID();
    const revisionId = randomUUID();
    await pool.query(
      'INSERT INTO "problem" ("id", "slug", "title", "difficulty", "isPublished", "createdAt", "updatedAt") VALUES ($1, \'pair-signal\', \'Pair Signal\', \'easy\', true, $2, $2)',
      [problemId, now],
    );
    await pool.query(
      'INSERT INTO "problem_revision" ("id", "problemId", "version", "statementMd", "constraintsMd", "starterCode", "baseTimeLimitMs", "baseMemoryLimitKb", "createdAt") VALUES ($1, $2, 1, \'Find pair.\', \'n<=10\', $3::jsonb, 2000, 262144, $4)',
      [
        revisionId,
        problemId,
        JSON.stringify({ python: "pass", cpp: "int main(){}", javascript: "" }),
        now,
      ],
    );
    await pool.query('UPDATE "problem" SET "activeRevisionId" = $1 WHERE "id" = $2', [
      revisionId,
      problemId,
    ]);

    const cases = [
      { orderIndex: 0, input: "4 9\n2 7 11 15\n", expectedOutput: "0 1\n", isHidden: false },
      { orderIndex: 1, input: "3 6\n3 2 4\n", expectedOutput: "1 2\n", isHidden: false },
      {
        orderIndex: 2,
        input: "HIDDEN_INPUT_A\n",
        expectedOutput: "HIDDEN_OUT_A\n",
        isHidden: true,
      },
      {
        orderIndex: 3,
        input: "HIDDEN_INPUT_B\n",
        expectedOutput: "HIDDEN_OUT_B\n",
        isHidden: true,
      },
    ];
    for (const tc of cases) {
      await pool.query(
        'INSERT INTO "problem_test_case" ("id", "problemRevisionId", "orderIndex", "input", "expectedOutput", "isHidden", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [randomUUID(), revisionId, tc.orderIndex, tc.input, tc.expectedOutput, tc.isHidden, now],
      );
    }

    return {
      schema,
      admin,
      pool,
      connectionString: schemaUrl(baseUrl, schema),
      problemId,
      revisionId,
      async cleanup() {
        await pool.end().catch(() => {});
        await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
        await admin.end().catch(() => {});
      },
    };
  } catch (error) {
    await pool.end().catch(() => {});
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await admin.end().catch(() => {});
    throw error;
  }
}

async function enqueueRawSubmission(
  pool,
  { userId = "alice", problemId, revisionId, kind = "submit", sourceCode, maxAttempts = 3 },
) {
  const submissionId = randomUUID();
  const jobId = randomUUID();
  await pool.query(
    `INSERT INTO "submission" (
       "id", "userId", "problemId", "problemRevisionId", "kind", "language",
       "sourceCode", "evaluationConfig", "status", "createdAt"
     ) VALUES ($1, $2, $3, $4, $5::"SubmissionKind", 'python', $6, $7::jsonb, 'queued', (NOW() AT TIME ZONE 'UTC'))`,
    [
      submissionId,
      userId,
      problemId,
      revisionId,
      kind,
      sourceCode,
      JSON.stringify({ engineMode: "mock", isSimulated: true }),
    ],
  );
  await pool.query(
    `INSERT INTO "execution_job" (
       "id", "submissionId", "status", "attemptCount", "maxAttempts", "nextRunAt", "createdAt", "updatedAt"
     ) VALUES ($1, $2, 'queued', 0, $3, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'))`,
    [jobId, submissionId, maxAttempts],
  );
  return { submissionId, jobId };
}

test(
  "Phase 06B worker lease fencing, stale-worker rejection, retries, dead-letter, concurrency, disabled mode, and retention cleanup",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL." },
  async () => {
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));
    const ctx = await createSeededIsolatedSchema(databaseUrl);

    try {
      const mockEngine = createDeterministicMockWorkerEngine({ env: { NODE_ENV: "test" } });

      // 1. Stale worker fencing + abandoned expired lease recovery:
      const { submissionId: sub1, jobId: job1 } = await enqueueRawSubmission(ctx.pool, {
        problemId: ctx.problemId,
        revisionId: ctx.revisionId,
        sourceCode: "# MOCK_FIXTURE:ACCEPT",
      });

      const workerAClaim = await claimNextExecutionJob(ctx.pool, {
        workerId: "worker-A",
        leaseDurationMs: 10_000,
      });
      assert.ok(workerAClaim);
      assert.equal(workerAClaim.attemptCount, 1);

      // Heartbeat renewal succeeds for active holder and fails for wrong token.
      assert.equal(
        await renewExecutionJobLease(ctx.pool, {
          jobId: workerAClaim.jobId,
          workerId: "worker-A",
          leaseToken: workerAClaim.leaseToken,
          leaseDurationMs: 10_000,
        }),
        true,
      );
      assert.equal(
        await renewExecutionJobLease(ctx.pool, {
          jobId: workerAClaim.jobId,
          workerId: "worker-A",
          leaseToken: "wrong-token",
          leaseDurationMs: 10_000,
        }),
        false,
      );

      // Simulate worker-A crash/stall: expire lease into the past.
      await ctx.pool.query(
        'UPDATE "execution_job" SET "leaseExpiresAt" = (NOW() AT TIME ZONE \'UTC\') - INTERVAL \'5 seconds\' WHERE "id" = $1',
        [job1],
      );

      // Even BEFORE another worker reclaims the job, expired lease cannot be renewed or committed!
      assert.equal(
        await renewExecutionJobLease(ctx.pool, {
          jobId: workerAClaim.jobId,
          workerId: "worker-A",
          leaseToken: workerAClaim.leaseToken,
          leaseDurationMs: 10_000,
        }),
        false,
      );
      assert.deepEqual(
        await completeExecutionJob(ctx.pool, {
          job: workerAClaim,
          outcome: {
            ok: true,
            verdict: "wrong_answer",
            passedCount: 0,
            totalCount: 4,
            hiddenPassedCount: 0,
            hiddenTotalCount: 2,
            runtimeMs: 10,
            memoryKb: 1024,
            compileOutput: null,
            caseResults: [],
          },
        }),
        { committed: false, reason: "stale_lease" },
      );

      // Worker-B reclaims the abandoned job with a brand-new unique leaseToken and attemptCount = 2.
      const workerBClaim = await claimNextExecutionJob(ctx.pool, {
        workerId: "worker-B",
        leaseDurationMs: 10_000,
      });
      assert.ok(workerBClaim);
      assert.equal(workerBClaim.jobId, job1);
      assert.equal(workerBClaim.attemptCount, 2);
      assert.notEqual(workerBClaim.leaseToken, workerAClaim.leaseToken);

      // Worker-B completes the job with accepted verdict.
      const outcomeB = await evaluateSubmissionWithEngine({
        engine: mockEngine,
        kind: workerBClaim.kind,
        language: workerBClaim.language,
        sourceCode: workerBClaim.sourceCode,
        customInput: workerBClaim.customInput,
        testCases: workerBClaim.testCases,
        limits: workerBClaim.effectiveLimits,
      });
      assert.equal(outcomeB.ok, true);
      const commitB = await completeExecutionJob(ctx.pool, {
        job: workerBClaim,
        outcome: outcomeB,
      });
      assert.deepEqual(commitB, { committed: true });

      // Stale worker-A wakes up late and tries to overwrite with wrong_answer -> rejected cleanly!
      const staleResult = await completeExecutionJob(ctx.pool, {
        job: workerAClaim,
        outcome: {
          ok: true,
          verdict: "wrong_answer",
          passedCount: 0,
          totalCount: 4,
          hiddenPassedCount: 0,
          hiddenTotalCount: 2,
          runtimeMs: 99,
          memoryKb: 1024,
          compileOutput: null,
          caseResults: [],
        },
      });
      assert.deepEqual(staleResult, { committed: false, reason: "stale_lease" });

      const sub1Row = (
        await ctx.pool.query(
          'SELECT "status", "verdict", "passedCount" FROM "submission" WHERE "id" = $1',
          [sub1],
        )
      ).rows[0];
      assert.equal(sub1Row.status, "completed");
      assert.equal(sub1Row.verdict, "accepted");
      assert.equal(sub1Row.passedCount, 4);

      // 2. Bounded retries -> dead_letter + failed/internal_error after maxAttempts:
      const { submissionId: subRetry, jobId: jobRetry } = await enqueueRawSubmission(ctx.pool, {
        problemId: ctx.problemId,
        revisionId: ctx.revisionId,
        sourceCode: "# MOCK_FIXTURE:ENGINE_ERROR",
        maxAttempts: 2,
      });

      const attempt1 = await claimNextExecutionJob(ctx.pool, {
        workerId: "worker-R",
        leaseDurationMs: 10_000,
      });
      assert.equal(attempt1?.attemptCount, 1);
      const fail1 = await failExecutionJobAttempt(ctx.pool, {
        job: attempt1,
        retryable: true,
        errorCode: "mock_engine_unavailable",
        retryBackoffMs: [0, 0],
      });
      assert.deepEqual(fail1, { status: "requeued" });

      const attempt2 = await claimNextExecutionJob(ctx.pool, {
        workerId: "worker-R",
        leaseDurationMs: 10_000,
      });
      assert.equal(attempt2?.attemptCount, 2);
      const fail2 = await failExecutionJobAttempt(ctx.pool, {
        job: attempt2,
        retryable: true,
        errorCode: "mock_engine_unavailable",
        retryBackoffMs: [0, 0],
      });
      assert.deepEqual(fail2, { status: "dead_letter" });

      const retrySubRow = (
        await ctx.pool.query('SELECT "status", "verdict" FROM "submission" WHERE "id" = $1', [
          subRetry,
        ])
      ).rows[0];
      const retryJobRow = (
        await ctx.pool.query(
          'SELECT "status", "lastError", "leaseToken" FROM "execution_job" WHERE "id" = $1',
          [jobRetry],
        )
      ).rows[0];
      assert.equal(retrySubRow.status, "failed");
      assert.equal(retrySubRow.verdict, "internal_error");
      assert.equal(retryJobRow.status, "dead_letter");
      assert.equal(retryJobRow.leaseToken, null);
      assert.equal(retryJobRow.lastError, "mock_engine_unavailable");

      // 3. Exhausted expired lease reclamation (crashed on final attempt):
      const { submissionId: subExhausted, jobId: jobExhausted } = await enqueueRawSubmission(
        ctx.pool,
        {
          problemId: ctx.problemId,
          revisionId: ctx.revisionId,
          sourceCode: "# MOCK_FIXTURE:ACCEPT",
          maxAttempts: 1,
        },
      );
      const finalClaim = await claimNextExecutionJob(ctx.pool, {
        workerId: "worker-crash",
        leaseDurationMs: 10_000,
      });
      assert.equal(finalClaim?.attemptCount, 1);
      await ctx.pool.query(
        'UPDATE "execution_job" SET "leaseExpiresAt" = (NOW() AT TIME ZONE \'UTC\') - INTERVAL \'5 seconds\' WHERE "id" = $1',
        [jobExhausted],
      );
      const reclaimedCount = await reclaimExhaustedExpiredJobs(ctx.pool);
      assert.equal(reclaimedCount, 1);
      const exhaustedSub = (
        await ctx.pool.query('SELECT "status", "verdict" FROM "submission" WHERE "id" = $1', [
          subExhausted,
        ])
      ).rows[0];
      assert.equal(exhaustedSub.status, "failed");
      assert.equal(exhaustedSub.verdict, "internal_error");

      // 4. Disabled worker claims ZERO jobs:
      const { jobId: disabledJobId } = await enqueueRawSubmission(ctx.pool, {
        problemId: ctx.problemId,
        revisionId: ctx.revisionId,
        sourceCode: "# MOCK_FIXTURE:ACCEPT",
      });
      const disabledWorker = createExecutionWorker({
        config: {
          databaseUrl: ctx.connectionString,
          workerId: "worker-disabled",
          engineMode: "disabled",
          publicExecutionEnabled: false,
          mockAllowed: true,
          maxConcurrency: 2,
          leaseDurationMs: 5_000,
          heartbeatIntervalMs: 1_000,
          sweepIntervalMs: 100,
          cleanupIntervalMs: 60_000,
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
      await disabledWorker.start();
      await disabledWorker.triggerSweep();
      const stillQueued = (
        await ctx.pool.query('SELECT "status" FROM "execution_job" WHERE "id" = $1', [
          disabledJobId,
        ])
      ).rows[0];
      assert.equal(stillQueued.status, "queued");
      await disabledWorker.stop();

      // 5. Bounded worker concurrency + graceful shutdown:
      let inFlight = 0;
      let peakInFlight = 0;
      const slowEngine = createDeterministicMockWorkerEngine({
        env: { NODE_ENV: "test" },
        customHandler: async (req) => {
          inFlight += 1;
          peakInFlight = Math.max(peakInFlight, inFlight);
          await delay(40);
          inFlight -= 1;
          return {
            ok: true,
            status: "ok",
            stdout: req.expectedOutput ?? "ok\n",
            stderr: "",
            compileOutput: null,
            runtimeMs: 10,
            memoryKb: 1024,
          };
        },
      });

      const batchSubs = [];
      for (let i = 0; i < 3; i++) {
        const created = await enqueueRawSubmission(ctx.pool, {
          problemId: ctx.problemId,
          revisionId: ctx.revisionId,
          sourceCode: "# MOCK_FIXTURE:ACCEPT",
        });
        batchSubs.push(created.submissionId);
      }

      const activeWorker = createExecutionWorker({
        config: {
          databaseUrl: ctx.connectionString,
          workerId: "worker-bounded",
          engineMode: "mock",
          publicExecutionEnabled: false,
          mockAllowed: true,
          maxConcurrency: 2,
          leaseDurationMs: 5_000,
          heartbeatIntervalMs: 1_000,
          sweepIntervalMs: 50,
          cleanupIntervalMs: 60_000,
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
        engine: slowEngine,
      });

      await activeWorker.start();
      for (let i = 0; i < 60; i++) {
        const pending = (
          await ctx.pool.query(
            "SELECT count(*)::int AS cnt FROM \"execution_job\" WHERE \"status\" IN ('queued', 'leased', 'running')",
          )
        ).rows[0].cnt;
        if (pending === 0) break;
        await delay(50);
      }
      await activeWorker.stop();

      assert.ok(peakInFlight >= 1 && peakInFlight <= 2, `Peak concurrency was ${peakInFlight}`);
      for (const sid of batchSubs) {
        const row = (
          await ctx.pool.query('SELECT "status", "verdict" FROM "submission" WHERE "id" = $1', [
            sid,
          ])
        ).rows[0];
        assert.equal(row.status, "completed");
        assert.equal(row.verdict, "accepted");
      }

      // 6. Retention cleanup preserves active jobs and ALL graded submit history:
      const oldIso = new Date(Date.now() - 40 * 86_400_000).toISOString(); // 40 days ago
      const veryOldIso = new Date(Date.now() - 100 * 86_400_000).toISOString(); // 100 days ago
      const freshIso = new Date(Date.now() - 3_600_000).toISOString(); // 1 hour ago
      const futureIso = new Date(Date.now() + 60_000).toISOString();

      const oldRunId = randomUUID();
      const activeRunId = randomUUID();
      const oldGradedSubmitId = randomUUID();
      const oldCompletedJobId = randomUUID();
      const activeJobId = randomUUID();

      // Old completed practice run (should be deleted)
      await ctx.pool.query(
        `INSERT INTO "submission" ("id","userId","problemId","problemRevisionId","kind","language","sourceCode","evaluationConfig","status","verdict","createdAt","completedAt")
         VALUES ($1,'alice',$2,$3,'run','python','x','{"engineMode":"mock","isSimulated":true}'::jsonb,'completed','accepted',($4::timestamptz AT TIME ZONE 'UTC'),($4::timestamptz AT TIME ZONE 'UTC'))`,
        [oldRunId, ctx.problemId, ctx.revisionId, oldIso],
      );
      // Active run with old createdAt (must NEVER be deleted)
      await ctx.pool.query(
        `INSERT INTO "submission" ("id","userId","problemId","problemRevisionId","kind","language","sourceCode","evaluationConfig","status","createdAt")
         VALUES ($1,'alice',$2,$3,'run','python','x','{"engineMode":"mock","isSimulated":true}'::jsonb,'running',($4::timestamptz AT TIME ZONE 'UTC'))`,
        [activeRunId, ctx.problemId, ctx.revisionId, oldIso],
      );
      await ctx.pool.query(
        `INSERT INTO "execution_job" ("id","submissionId","status","attemptCount","maxAttempts","leaseOwner","leaseToken","leaseExpiresAt","nextRunAt","createdAt","updatedAt")
         VALUES ($1,$2,'running',1,3,'w-keep','tok-keep',($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'),($4::timestamptz AT TIME ZONE 'UTC'),($4::timestamptz AT TIME ZONE 'UTC'))`,
        [activeJobId, activeRunId, futureIso, oldIso],
      );
      // Old graded submit + old completed execution_job (job deleted, graded submit MUST be preserved!)
      await ctx.pool.query(
        `INSERT INTO "submission" ("id","userId","problemId","problemRevisionId","kind","language","sourceCode","evaluationConfig","status","verdict","createdAt","completedAt")
         VALUES ($1,'alice',$2,$3,'submit','python','x','{"engineMode":"mock","isSimulated":true}'::jsonb,'completed','accepted',($4::timestamptz AT TIME ZONE 'UTC'),($4::timestamptz AT TIME ZONE 'UTC'))`,
        [oldGradedSubmitId, ctx.problemId, ctx.revisionId, oldIso],
      );
      await ctx.pool.query(
        `INSERT INTO "execution_job" ("id","submissionId","status","attemptCount","maxAttempts","nextRunAt","createdAt","updatedAt","completedAt")
         VALUES ($1,$2,'completed',1,3,($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'))`,
        [oldCompletedJobId, oldGradedSubmitId, oldIso],
      );

      // Drafts & integrity events (including an active open room whose match draft MUST be preserved)
      const openRoomId = randomUUID();
      await ctx.pool.query(
        `INSERT INTO "room" ("id","code","name","mode","status","maxPlayers","hostUserId","startedAt","version","expiresAt","createdAt","updatedAt")
         VALUES ($1,'K7M9P2','Active Match','rush','in_progress',2,'alice',($3::timestamptz AT TIME ZONE 'UTC'),1,($2::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC'))`,
        [openRoomId, futureIso, oldIso],
      );
      const activeMatchDraftId = randomUUID();
      await ctx.pool.query(
        `INSERT INTO "code_draft" ("id","userId","problemId","matchId","scopeKey","language","sourceCode","revision","createdAt","updatedAt")
         VALUES ($1,'alice',$2,NULL,'practice','python','old',1,($3::timestamptz AT TIME ZONE 'UTC'),($3::timestamptz AT TIME ZONE 'UTC')),
                ($4,'alice',$2,NULL,'practice','cpp','fresh',1,($5::timestamptz AT TIME ZONE 'UTC'),($5::timestamptz AT TIME ZONE 'UTC')),
                ($6,'alice',$2,'match-old','match:match-old','python','old-m',1,($7::timestamptz AT TIME ZONE 'UTC'),($7::timestamptz AT TIME ZONE 'UTC')),
                ($8,'alice',$2,$9,$10,'python','active-match-draft',1,($7::timestamptz AT TIME ZONE 'UTC'),($7::timestamptz AT TIME ZONE 'UTC'))`,
        [
          randomUUID(),
          ctx.problemId,
          veryOldIso,
          randomUUID(),
          freshIso,
          randomUUID(),
          oldIso,
          activeMatchDraftId,
          openRoomId,
          `match:${openRoomId}`,
        ],
      );
      await ctx.pool.query(
        `INSERT INTO "integrity_event" ("id","userId","problemId","matchId","eventType","metadata","createdAt")
         VALUES ($1,'alice',$2,'match-old','tab_hidden','{}'::jsonb,($3::timestamptz AT TIME ZONE 'UTC'))`,
        [randomUUID(), ctx.problemId, oldIso],
      );

      const cleanupSummary = await runRetentionCleanup(ctx.pool, {
        practiceRunHours: 24,
        completedJobDays: 7,
        inactivePracticeDraftDays: 90,
        matchArtifactDays: 30,
        batchLimit: 200,
      });

      assert.equal(cleanupSummary.deletedPracticeRuns, 1);
      assert.equal(cleanupSummary.deletedCompletedJobs, 1);
      assert.equal(cleanupSummary.deletedPracticeDrafts, 1);
      assert.equal(cleanupSummary.deletedMatchDrafts, 1);
      assert.equal(cleanupSummary.deletedIntegrityEvents, 1);

      // Verify preserved records (including active match draft for open room):
      assert.equal(
        (
          await ctx.pool.query('SELECT count(*)::int AS c FROM "submission" WHERE "id" = $1', [
            oldRunId,
          ])
        ).rows[0].c,
        0,
      );
      assert.equal(
        (
          await ctx.pool.query('SELECT count(*)::int AS c FROM "submission" WHERE "id" = $1', [
            activeRunId,
          ])
        ).rows[0].c,
        1,
      );
      assert.equal(
        (
          await ctx.pool.query('SELECT count(*)::int AS c FROM "submission" WHERE "id" = $1', [
            oldGradedSubmitId,
          ])
        ).rows[0].c,
        1,
      );
      assert.equal(
        (
          await ctx.pool.query('SELECT count(*)::int AS c FROM "execution_job" WHERE "id" = $1', [
            activeJobId,
          ])
        ).rows[0].c,
        1,
      );
      assert.equal(
        (
          await ctx.pool.query('SELECT count(*)::int AS c FROM "code_draft" WHERE "id" = $1', [
            activeMatchDraftId,
          ])
        ).rows[0].c,
        1,
      );
      assert.equal(
        (
          await ctx.pool.query(
            'SELECT count(*)::int AS c FROM "code_draft" WHERE "userId" = \'alice\'',
          )
        ).rows[0].c,
        2,
      );
    } finally {
      await ctx.cleanup();
    }
  },
);
