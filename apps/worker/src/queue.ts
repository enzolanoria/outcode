import { randomUUID } from "node:crypto";
import type pg from "pg";
import {
  pgMatchNotificationSchema,
  pgSubmissionNotificationSchema,
  REALTIME_MATCH_PG_CHANNEL,
  REALTIME_SUBMISSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import {
  computeCodeRushStandings,
  resolveMatchScoringRules,
  type PersistedFinalStandings,
  type ScoringDifficulty,
} from "@outcode/realtime-contracts/scoring";
import type { RetentionPolicyConfig } from "./config.ts";
import type { EvaluationTestCase, SubmissionEvaluationOutcome } from "./evaluator.ts";
import type { WorkerEffectiveLimits, WorkerLanguage, WorkerVerdict } from "./execution-engine.ts";

export type ClaimedExecutionJob = {
  jobId: string;
  submissionId: string;
  userId: string;
  problemId: string;
  problemRevisionId: string;
  kind: "run" | "submit";
  language: WorkerLanguage;
  sourceCode: string;
  customInput: string | null;
  attemptCount: number;
  maxAttempts: number;
  leaseOwner: string;
  leaseToken: string;
  isSimulated: boolean;
  effectiveLimits: WorkerEffectiveLimits;
  testCases: EvaluationTestCase[];
};

export function computeSubmissionStatusSeq(
  status: "queued" | "running" | "completed" | "failed",
  attemptCount: number,
): number {
  const safeAttempt = Math.max(0, Math.floor(attemptCount));
  switch (status) {
    case "queued":
      return safeAttempt * 2 + 1;
    case "running":
      return Math.max(1, safeAttempt) * 2;
    case "completed":
    case "failed":
      return 1_000 + safeAttempt;
  }
}

function extractEffectiveLimits(
  evaluationConfig: unknown,
  language: WorkerLanguage,
): { limits: WorkerEffectiveLimits; isSimulated: boolean } {
  const defaults: WorkerEffectiveLimits = {
    language,
    cpuTimeLimitMs: language === "python" ? 5_000 : language === "javascript" ? 4_000 : 2_000,
    wallTimeLimitMs: language === "python" ? 10_000 : language === "javascript" ? 8_000 : 5_000,
    memoryLimitKb: language === "javascript" ? 393_216 : 262_144,
    compileTimeoutMs: language === "cpp" ? 10_000 : null,
  };

  if (
    !evaluationConfig ||
    typeof evaluationConfig !== "object" ||
    Array.isArray(evaluationConfig)
  ) {
    return { limits: defaults, isSimulated: false };
  }

  const obj = evaluationConfig as Record<string, unknown>;
  const isSimulated = obj.isSimulated === true || obj.engineMode === "mock";
  const rawLimits = obj.effectiveLimits;
  if (rawLimits && typeof rawLimits === "object" && !Array.isArray(rawLimits)) {
    const l = rawLimits as Record<string, unknown>;
    return {
      isSimulated,
      limits: {
        language,
        cpuTimeLimitMs:
          typeof l.cpuTimeLimitMs === "number" ? l.cpuTimeLimitMs : defaults.cpuTimeLimitMs,
        wallTimeLimitMs:
          typeof l.wallTimeLimitMs === "number" ? l.wallTimeLimitMs : defaults.wallTimeLimitMs,
        memoryLimitKb:
          typeof l.memoryLimitKb === "number" ? l.memoryLimitKb : defaults.memoryLimitKb,
        compileTimeoutMs:
          typeof l.compileTimeoutMs === "number" || l.compileTimeoutMs === null
            ? (l.compileTimeoutMs as number | null)
            : defaults.compileTimeoutMs,
      },
    };
  }

  return { limits: defaults, isSimulated };
}

type WorkerMatchScoringMeta = {
  id: string;
  rulesSnapshot: unknown;
  countdownEndsAtMs: number;
  endsAtMs: number;
  nowMs: number;
};

async function computeMatchStandingsInWorkerTx(
  client: pg.PoolClient,
  matchMeta: WorkerMatchScoringMeta,
): Promise<{
  persisted: PersistedFinalStandings;
  allRemainingParticipantsSolvedAll: boolean;
}> {
  const [partRes, probRes, subRes] = await Promise.all([
    client.query<{
      userId: string;
      username: string;
      displayName: string;
      avatar: "robot" | "fox" | "initials" | "custom";
      avatarFile: string | null;
      isHost: boolean;
      joinedOrder: number;
      status: "active" | "forfeited";
    }>(
      `SELECT
         mp."userId",
         pp."username",
         pp."displayName",
         pp."avatar",
         pp."avatarFile",
         mp."isHost",
         mp."joinedOrder",
         mp."status"
       FROM "match_participant" mp
       JOIN "player_profile" pp ON pp."userId" = mp."userId"
       WHERE mp."matchId" = $1
       ORDER BY mp."joinedOrder" ASC`,
      [matchMeta.id],
    ),
    client.query<{
      slotIndex: number;
      label: string;
      difficulty: ScoringDifficulty;
      problemId: string;
      problemRevisionId: string;
    }>(
      `SELECT
         "slotIndex",
         "label",
         "difficulty",
         "problemId",
         "problemRevisionId"
       FROM "match_problem"
       WHERE "matchId" = $1
       ORDER BY "slotIndex" ASC`,
      [matchMeta.id],
    ),
    client.query<{
      id: string;
      userId: string;
      matchId: string | null;
      problemId: string;
      problemRevisionId: string;
      kind: string;
      status: string;
      verdict: string | null;
      createdAtMs: number;
      evaluationConfig: unknown;
    }>(
      `SELECT
         s."id",
         s."userId",
         s."matchId",
         s."problemId",
         s."problemRevisionId",
         s."kind",
         s."status",
         s."verdict",
         (EXTRACT(EPOCH FROM (s."createdAt" AT TIME ZONE 'UTC')) * 1000)::double precision AS "createdAtMs",
         s."evaluationConfig"
       FROM "submission" s
       JOIN "match" m ON m."id" = s."matchId"
       WHERE s."matchId" = $1
         AND s."kind" = 'submit'
         AND s."status" = 'completed'
         AND s."createdAt" >= m."countdownEndsAt"
         AND s."createdAt" < m."endsAt"
       ORDER BY s."createdAt" ASC, s."id" ASC`,
      [matchMeta.id],
    ),
  ]);

  const computed = computeCodeRushStandings({
    matchId: matchMeta.id,
    countdownEndsAt: new Date(Math.trunc(matchMeta.countdownEndsAtMs)),
    endsAt: new Date(Math.trunc(matchMeta.endsAtMs)),
    scoringRules: resolveMatchScoringRules(matchMeta.rulesSnapshot),
    participants: partRes.rows.map((p) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatar: p.avatar,
      hasCustomAvatar: p.avatar === "custom" && Boolean(p.avatarFile),
      isHost: p.isHost,
      joinedOrder: p.joinedOrder,
      status: p.status,
    })),
    problems: probRes.rows,
    submissions: subRes.rows.map((s) => ({
      id: s.id,
      userId: s.userId,
      matchId: s.matchId,
      problemId: s.problemId,
      problemRevisionId: s.problemRevisionId,
      kind: s.kind,
      status: s.status,
      verdict: s.verdict,
      createdAt: new Date(Math.trunc(s.createdAtMs)),
      evaluationConfig: s.evaluationConfig,
    })),
    computedAt: new Date(Math.trunc(matchMeta.nowMs)),
  });

  return {
    persisted: computed.persisted,
    allRemainingParticipantsSolvedAll: computed.allRemainingParticipantsSolvedAll,
  };
}

async function emitMatchNotify(
  client: pg.PoolClient,
  event: {
    matchId: string;
    roomCode: string;
    version: number;
    status: "countdown" | "active" | "finalizing" | "completed" | "cancelled" | "failed";
    type:
      | "match_created"
      | "match_activated"
      | "match_finalizing"
      | "match_completed"
      | "match_cancelled"
      | "match_failed"
      | "participant_forfeited"
      | "standings_updated";
  },
): Promise<void> {
  const payload = JSON.stringify(
    pgMatchNotificationSchema.parse({
      ...event,
      emittedAtMs: Date.now(),
    }),
  );
  await client.query("SELECT pg_notify($1, $2)", [REALTIME_MATCH_PG_CHANNEL, payload]);
}

async function maybeFinalizeMatchAfterSubmission(
  client: pg.PoolClient,
  submissionId: string,
): Promise<void> {
  const subMeta = await client.query<{ matchId: string | null; kind: string }>(
    'SELECT "matchId", "kind" FROM "submission" WHERE "id" = $1',
    [submissionId],
  );
  const subRow = subMeta.rows[0];
  // Run Code (`kind !== 'submit'`) never impacts competitive standings, early completion, or match version.
  if (!subRow?.matchId || subRow.kind !== "submit") return;
  const matchId = subRow.matchId;

  // Lock the match row FIRST in its own statement, then evaluate `clock_timestamp()`
  // in a subsequent statement so lock waits can never backdate deadline/grace checks.
  const lockedRow = await client.query<{ id: string }>(
    `SELECT "id" FROM "match" WHERE "id" = $1 FOR NO KEY UPDATE`,
    [matchId],
  );
  if (lockedRow.rowCount === 0) return;

  const locked = await client.query<{
    id: string;
    status: string;
    roomCode: string;
    rulesSnapshot: unknown;
    countdownEndsAtMs: number;
    endsAtMs: number;
    nowMs: number;
    pastDeadline: boolean;
    graceExpired: boolean;
  }>(
    `SELECT
       m."id",
       m."status",
       r."code" AS "roomCode",
       m."rulesSnapshot",
       (EXTRACT(EPOCH FROM (m."countdownEndsAt" AT TIME ZONE 'UTC')) * 1000)::double precision AS "countdownEndsAtMs",
       (EXTRACT(EPOCH FROM (m."endsAt" AT TIME ZONE 'UTC')) * 1000)::double precision AS "endsAtMs",
       (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::double precision AS "nowMs",
       ((clock_timestamp() AT TIME ZONE 'UTC') >= m."endsAt") AS "pastDeadline",
       (
         (clock_timestamp() AT TIME ZONE 'UTC') >= LEAST(
           m."finalizationGraceEndsAt",
           COALESCE(m."finalizingAt", m."endsAt") + (
             GREATEST(
               5,
               LEAST(
                 300,
                 CASE
                   WHEN (m."rulesSnapshot"->>'finalizationGraceSeconds') ~ '^[0-9]+$'
                   THEN (m."rulesSnapshot"->>'finalizationGraceSeconds')::int
                   ELSE 60
                 END
               )
             ) * INTERVAL '1 second'
           )
         )
       ) AS "graceExpired"
     FROM "match" m
     JOIN "room" r ON r."id" = m."roomId"
     WHERE m."id" = $1`,
    [matchId],
  );
  const matchRow = locked.rows[0];
  if (!matchRow) return;
  // Terminal matches (`completed`, `cancelled`, `failed`) are strictly immutable: late worker
  // results must never alter match status, version, or persisted `finalStandings`.
  if (matchRow.status !== "active" && matchRow.status !== "finalizing") {
    return;
  }

  const remaining = await client.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM "submission" s
     JOIN "match" m ON m."id" = s."matchId"
     WHERE s."matchId" = $1
       AND s."kind" = 'submit'
       AND s."createdAt" < m."endsAt"
       AND s."status" IN ('queued', 'running')`,
    [matchRow.id],
  );
  const pendingCount = remaining.rows[0]?.cnt ?? 0;

  // 1. Deadline / finalizing completion (either all pre-deadline submissions finished or grace expired).
  if (
    (matchRow.status === "finalizing" || (matchRow.status === "active" && matchRow.pastDeadline)) &&
    (pendingCount === 0 || matchRow.graceExpired)
  ) {
    const expiredWithPending = pendingCount > 0 && matchRow.graceExpired;
    const { persisted } = await computeMatchStandingsInWorkerTx(client, matchRow);
    const completed = await client.query<{ version: number }>(
      `UPDATE "match"
       SET "status" = 'completed',
           "finalizingAt" = COALESCE("finalizingAt", "endsAt"),
           "endedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
           "endReason" = CASE
             WHEN $2::boolean THEN 'finalization_grace_expired'
             ELSE COALESCE("endReason", 'time_expired')
           END,
           "finalStandings" = COALESCE("finalStandings", $3::jsonb),
           "version" = "version" + 1,
           "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
       WHERE "id" = $1
       RETURNING "version"`,
      [matchRow.id, expiredWithPending, JSON.stringify(persisted)],
    );
    const nextVersion = completed.rows[0]?.version;
    if (nextVersion) {
      await emitMatchNotify(client, {
        matchId: matchRow.id,
        roomCode: matchRow.roomCode,
        version: nextVersion,
        status: "completed",
        type: "match_completed",
      });
    }
    return;
  }

  // 2. Deadline reached while pre-deadline submissions are still grading -> enter `finalizing`.
  if (matchRow.status === "active" && matchRow.pastDeadline && pendingCount > 0) {
    const finalizing = await client.query<{ version: number }>(
      `UPDATE "match"
       SET "status" = 'finalizing',
           "finalizingAt" = COALESCE("finalizingAt", "endsAt"),
           "version" = "version" + 1,
           "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
       WHERE "id" = $1
       RETURNING "version"`,
      [matchRow.id],
    );
    const nextVersion = finalizing.rows[0]?.version;
    if (nextVersion) {
      await emitMatchNotify(client, {
        matchId: matchRow.id,
        roomCode: matchRow.roomCode,
        version: nextVersion,
        status: "finalizing",
        type: "match_finalizing",
      });
    }
    return;
  }

  // 3. Active match early-completion check: end early when all remaining non-forfeited participants
  // have genuinely solved every assigned problem.
  if (matchRow.status === "active" && !matchRow.pastDeadline) {
    const { persisted, allRemainingParticipantsSolvedAll } = await computeMatchStandingsInWorkerTx(
      client,
      matchRow,
    );
    if (allRemainingParticipantsSolvedAll) {
      if (pendingCount === 0) {
        const completed = await client.query<{ version: number }>(
          `UPDATE "match"
           SET "status" = 'completed',
               "finalizingAt" = COALESCE("finalizingAt", (clock_timestamp() AT TIME ZONE 'UTC')),
               "endedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
               "endReason" = 'all_solved',
               "finalStandings" = COALESCE("finalStandings", $2::jsonb),
               "version" = "version" + 1,
               "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
           WHERE "id" = $1
           RETURNING "version"`,
          [matchRow.id, JSON.stringify(persisted)],
        );
        const nextVersion = completed.rows[0]?.version;
        if (nextVersion) {
          await emitMatchNotify(client, {
            matchId: matchRow.id,
            roomCode: matchRow.roomCode,
            version: nextVersion,
            status: "completed",
            type: "match_completed",
          });
        }
        return;
      }

      // Wait for any out-of-order earlier pending submission before locking final penalties.
      const finalizing = await client.query<{ version: number }>(
        `UPDATE "match"
         SET "status" = 'finalizing',
             "finalizingAt" = COALESCE("finalizingAt", (clock_timestamp() AT TIME ZONE 'UTC')),
             "endReason" = 'all_solved',
             "version" = "version" + 1,
             "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
         WHERE "id" = $1
         RETURNING "version"`,
        [matchRow.id],
      );
      const nextVersion = finalizing.rows[0]?.version;
      if (nextVersion) {
        await emitMatchNotify(client, {
          matchId: matchRow.id,
          roomCode: matchRow.roomCode,
          version: nextVersion,
          status: "finalizing",
          type: "match_finalizing",
        });
      }
      return;
    }
  }

  // 4. Match continues (`active` or `finalizing`): bump version and emit live standings invalidation.
  const bumped = await client.query<{ version: number }>(
    `UPDATE "match"
     SET "version" = "version" + 1,
         "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
     WHERE "id" = $1
     RETURNING "version"`,
    [matchRow.id],
  );
  const nextVersion = bumped.rows[0]?.version;
  if (nextVersion) {
    await emitMatchNotify(client, {
      matchId: matchRow.id,
      roomCode: matchRow.roomCode,
      version: nextVersion,
      status: matchRow.status as "active" | "finalizing",
      type: "standings_updated",
    });
  }
}

/**
 * Proactively reconciles matches whose persisted deadline or finalization grace window has
 * elapsed, persisting immutable `finalStandings` transactionally even when no client is polling.
 */
export async function reconcileExpiredMatches(pool: pg.Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const candidates = await client.query<{
      id: string;
      status: string;
      roomCode: string;
      rulesSnapshot: unknown;
      countdownEndsAtMs: number;
      endsAtMs: number;
      nowMs: number;
      pastDeadline: boolean;
      graceExpired: boolean;
    }>(
      `SELECT
         m."id",
         m."status",
         r."code" AS "roomCode",
         m."rulesSnapshot",
         (EXTRACT(EPOCH FROM (m."countdownEndsAt" AT TIME ZONE 'UTC')) * 1000)::double precision AS "countdownEndsAtMs",
         (EXTRACT(EPOCH FROM (m."endsAt" AT TIME ZONE 'UTC')) * 1000)::double precision AS "endsAtMs",
         (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::double precision AS "nowMs",
         ((clock_timestamp() AT TIME ZONE 'UTC') >= m."endsAt") AS "pastDeadline",
         (
           (clock_timestamp() AT TIME ZONE 'UTC') >= LEAST(
             m."finalizationGraceEndsAt",
             COALESCE(m."finalizingAt", m."endsAt") + (
               GREATEST(
                 5,
                 LEAST(
                   300,
                   CASE
                     WHEN (m."rulesSnapshot"->>'finalizationGraceSeconds') ~ '^[0-9]+$'
                     THEN (m."rulesSnapshot"->>'finalizationGraceSeconds')::int
                     ELSE 60
                   END
                 )
               ) * INTERVAL '1 second'
             )
           )
         ) AS "graceExpired"
       FROM "match" m
       JOIN "room" r ON r."id" = m."roomId"
       WHERE (m."status" = 'finalizing')
          OR (m."status" = 'active' AND (clock_timestamp() AT TIME ZONE 'UTC') >= m."endsAt")
       ORDER BY m."endsAt" ASC
       FOR NO KEY UPDATE OF m SKIP LOCKED
       LIMIT 25`,
    );

    let transitioned = 0;

    for (const row of candidates.rows) {
      const remaining = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM "submission" s
         JOIN "match" m ON m."id" = s."matchId"
         WHERE s."matchId" = $1
           AND s."kind" = 'submit'
           AND s."createdAt" < m."endsAt"
           AND s."status" IN ('queued', 'running')`,
        [row.id],
      );
      const pendingCount = remaining.rows[0]?.cnt ?? 0;

      if (pendingCount === 0 || row.graceExpired) {
        const expiredWithPending = pendingCount > 0 && row.graceExpired;
        const { persisted } = await computeMatchStandingsInWorkerTx(client, row);
        const completed = await client.query<{ version: number }>(
          `UPDATE "match"
           SET "status" = 'completed',
               "finalizingAt" = COALESCE("finalizingAt", "endsAt"),
               "endedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
               "endReason" = CASE
                 WHEN $2::boolean THEN 'finalization_grace_expired'
                 ELSE COALESCE("endReason", 'time_expired')
               END,
               "finalStandings" = COALESCE("finalStandings", $3::jsonb),
               "version" = "version" + 1,
               "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
           WHERE "id" = $1
           RETURNING "version"`,
          [row.id, expiredWithPending, JSON.stringify(persisted)],
        );
        const nextVersion = completed.rows[0]?.version;
        if (nextVersion) {
          transitioned++;
          await emitMatchNotify(client, {
            matchId: row.id,
            roomCode: row.roomCode,
            version: nextVersion,
            status: "completed",
            type: "match_completed",
          });
        }
      } else if (row.status === "active" && row.pastDeadline) {
        const finalizing = await client.query<{ version: number }>(
          `UPDATE "match"
           SET "status" = 'finalizing',
               "finalizingAt" = COALESCE("finalizingAt", "endsAt"),
               "version" = "version" + 1,
               "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
           WHERE "id" = $1
           RETURNING "version"`,
          [row.id],
        );
        const nextVersion = finalizing.rows[0]?.version;
        if (nextVersion) {
          transitioned++;
          await emitMatchNotify(client, {
            matchId: row.id,
            roomCode: row.roomCode,
            version: nextVersion,
            status: "finalizing",
            type: "match_finalizing",
          });
        }
      }
    }

    await client.query("COMMIT");
    return transitioned;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function emitSubmissionNotify(
  client: pg.PoolClient,
  payload: {
    submissionId: string;
    userId: string;
    problemId: string;
    kind: "run" | "submit";
    status: "queued" | "running" | "completed" | "failed";
    verdict: WorkerVerdict | null;
    statusSeq: number;
    isSimulated: boolean;
  },
) {
  const envelope = pgSubmissionNotificationSchema.parse({
    ...payload,
    emittedAtMs: Date.now(),
  });
  await client.query("SELECT pg_notify($1, $2)", [
    REALTIME_SUBMISSION_PG_CHANNEL,
    JSON.stringify(envelope),
  ]);
}

/**
 * Transitions abandoned expired jobs that have already exhausted maxAttempts to dead_letter
 * and marks their Submission as failed/internal_error so players are never stuck on "Running...".
 */
export async function reclaimExhaustedExpiredJobs(pool: pg.Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const expired = await client.query<{
      jobId: string;
      submissionId: string;
      attemptCount: number;
      userId: string;
      problemId: string;
      kind: "run" | "submit";
      evaluationConfig: unknown;
    }>(
      `SELECT
         j."id" AS "jobId",
         j."submissionId",
         j."attemptCount",
         s."userId",
         s."problemId",
         s."kind",
         s."evaluationConfig"
       FROM "execution_job" j
       INNER JOIN "submission" s ON s."id" = j."submissionId"
       WHERE j."status" IN ('leased', 'running')
         AND j."leaseExpiresAt" <= (NOW() AT TIME ZONE 'UTC')
         AND j."attemptCount" >= j."maxAttempts"
       ORDER BY j."leaseExpiresAt" ASC
       FOR UPDATE OF j SKIP LOCKED
       LIMIT 25`,
    );

    for (const row of expired.rows) {
      await client.query(
        `UPDATE "execution_job"
         SET "status" = 'dead_letter',
             "leaseOwner" = NULL,
             "leaseToken" = NULL,
             "leaseExpiresAt" = NULL,
             "lastError" = 'lease_expired_max_attempts',
             "completedAt" = (NOW() AT TIME ZONE 'UTC'),
             "updatedAt" = (NOW() AT TIME ZONE 'UTC')
         WHERE "id" = $1`,
        [row.jobId],
      );

      await client.query(
        `UPDATE "submission"
         SET "status" = 'failed',
             "verdict" = 'internal_error',
             "completedAt" = (NOW() AT TIME ZONE 'UTC')
         WHERE "id" = $1 AND "status" IN ('queued', 'running')`,
        [row.submissionId],
      );

      const { isSimulated } = extractEffectiveLimits(row.evaluationConfig, "python");
      await emitSubmissionNotify(client, {
        submissionId: row.submissionId,
        userId: row.userId,
        problemId: row.problemId,
        kind: row.kind,
        status: "failed",
        verdict: "internal_error",
        statusSeq: computeSubmissionStatusSeq("failed", row.attemptCount),
        isSimulated,
      });

      await maybeFinalizeMatchAfterSubmission(client, row.submissionId);
    }

    await client.query("COMMIT");
    return expired.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Atomically claims the next runnable queued or abandoned-expired job using
 * SELECT ... FOR UPDATE SKIP LOCKED with a unique lease fencing token.
 */
export async function claimNextExecutionJob(
  pool: pg.Pool,
  params: { workerId: string; leaseDurationMs: number },
): Promise<ClaimedExecutionJob | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const leaseToken = randomUUID();

    const claimed = await client.query<{
      jobId: string;
      submissionId: string;
      attemptCount: number;
      maxAttempts: number;
      leaseOwner: string;
      leaseToken: string;
    }>(
      `WITH candidate AS (
         SELECT j."id"
         FROM "execution_job" j
         WHERE (
           (j."status" = 'queued' AND j."nextRunAt" <= (NOW() AT TIME ZONE 'UTC'))
           OR (
             j."status" IN ('leased', 'running')
             AND j."leaseExpiresAt" <= (NOW() AT TIME ZONE 'UTC')
           )
         )
           AND j."attemptCount" < j."maxAttempts"
         ORDER BY j."nextRunAt" ASC, j."createdAt" ASC
         FOR UPDATE OF j SKIP LOCKED
         LIMIT 1
       )
       UPDATE "execution_job" j
       SET "status" = 'running',
           "attemptCount" = j."attemptCount" + 1,
           "leaseOwner" = $1,
           "leaseToken" = $2,
           "leaseExpiresAt" = (NOW() AT TIME ZONE 'UTC') + ($3::int * INTERVAL '1 millisecond'),
           "startedAt" = COALESCE(j."startedAt", (NOW() AT TIME ZONE 'UTC')),
           "updatedAt" = (NOW() AT TIME ZONE 'UTC')
       FROM candidate
       WHERE j."id" = candidate."id"
       RETURNING
         j."id" AS "jobId",
         j."submissionId",
         j."attemptCount",
         j."maxAttempts",
         j."leaseOwner",
         j."leaseToken"`,
      [params.workerId, leaseToken, params.leaseDurationMs],
    );

    const jobRow = claimed.rows[0];
    if (!jobRow) {
      await client.query("COMMIT");
      return null;
    }

    const subRes = await client.query<{
      id: string;
      userId: string;
      problemId: string;
      problemRevisionId: string;
      kind: "run" | "submit";
      language: WorkerLanguage;
      sourceCode: string;
      customInput: string | null;
      evaluationConfig: unknown;
    }>(
      `UPDATE "submission"
       SET "status" = 'running'
       WHERE "id" = $1 AND "status" IN ('queued', 'running')
       RETURNING
         "id",
         "userId",
         "problemId",
         "problemRevisionId",
         "kind",
         "language",
         "sourceCode",
         "customInput",
         "evaluationConfig"`,
      [jobRow.submissionId],
    );

    const subRow = subRes.rows[0];
    if (!subRow) {
      await client.query("ROLLBACK");
      return null;
    }

    const casesRes = await client.query<{
      id: string;
      orderIndex: number;
      input: string;
      expectedOutput: string;
      isHidden: boolean;
    }>(
      `SELECT "id", "orderIndex", "input", "expectedOutput", "isHidden"
       FROM "problem_test_case"
       WHERE "problemRevisionId" = $1
       ORDER BY "isHidden" ASC, "orderIndex" ASC`,
      [subRow.problemRevisionId],
    );

    const { limits, isSimulated } = extractEffectiveLimits(
      subRow.evaluationConfig,
      subRow.language,
    );

    await emitSubmissionNotify(client, {
      submissionId: subRow.id,
      userId: subRow.userId,
      problemId: subRow.problemId,
      kind: subRow.kind,
      status: "running",
      verdict: null,
      statusSeq: computeSubmissionStatusSeq("running", jobRow.attemptCount),
      isSimulated,
    });

    await client.query("COMMIT");

    return {
      jobId: jobRow.jobId,
      submissionId: subRow.id,
      userId: subRow.userId,
      problemId: subRow.problemId,
      problemRevisionId: subRow.problemRevisionId,
      kind: subRow.kind,
      language: subRow.language,
      sourceCode: subRow.sourceCode,
      customInput: subRow.customInput,
      attemptCount: jobRow.attemptCount,
      maxAttempts: jobRow.maxAttempts,
      leaseOwner: jobRow.leaseOwner,
      leaseToken: jobRow.leaseToken,
      isSimulated,
      effectiveLimits: limits,
      testCases: casesRes.rows,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function renewExecutionJobLease(
  pool: pg.Pool,
  params: {
    jobId: string;
    workerId: string;
    leaseToken: string;
    leaseDurationMs: number;
  },
): Promise<boolean> {
  const res = await pool.query(
    `UPDATE "execution_job"
     SET "leaseExpiresAt" = (NOW() AT TIME ZONE 'UTC') + ($1::int * INTERVAL '1 millisecond'),
         "updatedAt" = (NOW() AT TIME ZONE 'UTC')
     WHERE "id" = $2
       AND "leaseOwner" = $3
       AND "leaseToken" = $4
       AND "status" = 'running'
       AND "leaseExpiresAt" > (NOW() AT TIME ZONE 'UTC')`,
    [params.leaseDurationMs, params.jobId, params.workerId, params.leaseToken],
  );
  return (res.rowCount ?? 0) === 1;
}

/**
 * Fenced, idempotent job completion.
 * Verifies `(id, leaseOwner, leaseToken, status = 'running')` inside a transaction before
 * replacing case results and committing the authoritative verdict, preventing stale workers
 * from overwriting reclaimed jobs.
 */
export async function completeExecutionJob(
  pool: pg.Pool,
  params: {
    job: ClaimedExecutionJob;
    outcome: Extract<SubmissionEvaluationOutcome, { ok: true }>;
  },
): Promise<{ committed: true } | { committed: false; reason: "stale_lease" }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const leaseCheck = await client.query<{ id: string; attemptCount: number }>(
      `SELECT "id", "attemptCount"
       FROM "execution_job"
       WHERE "id" = $1
         AND "leaseOwner" = $2
         AND "leaseToken" = $3
         AND "status" = 'running'
         AND "leaseExpiresAt" > (NOW() AT TIME ZONE 'UTC')
       FOR UPDATE`,
      [params.job.jobId, params.job.leaseOwner, params.job.leaseToken],
    );

    const fenced = leaseCheck.rows[0];
    if (!fenced) {
      await client.query("ROLLBACK");
      return { committed: false, reason: "stale_lease" };
    }

    // Idempotent cleanup of any partial case rows from a prior crashed attempt.
    await client.query('DELETE FROM "submission_case_result" WHERE "submissionId" = $1', [
      params.job.submissionId,
    ]);

    for (const tc of params.outcome.caseResults) {
      await client.query(
        `INSERT INTO "submission_case_result" (
           "id",
           "submissionId",
           "testCaseId",
           "orderIndex",
           "isHidden",
           "status",
           "runtimeMs",
           "memoryKb",
           "stdout",
           "stderr"
         ) VALUES ($1, $2, $3, $4, $5, $6::"SubmissionVerdict", $7, $8, $9, $10)`,
        [
          randomUUID(),
          params.job.submissionId,
          tc.testCaseId,
          tc.orderIndex,
          tc.isHidden,
          tc.status,
          tc.isHidden ? null : tc.runtimeMs,
          tc.isHidden ? null : tc.memoryKb,
          tc.isHidden ? null : tc.stdout,
          tc.isHidden ? null : tc.stderr,
        ],
      );
    }

    await client.query(
      `UPDATE "submission"
       SET "status" = 'completed',
           "verdict" = $2::"SubmissionVerdict",
           "passedCount" = $3,
           "totalCount" = $4,
           "hiddenPassedCount" = $5,
           "hiddenTotalCount" = $6,
           "runtimeMs" = $7,
           "memoryKb" = $8,
           "compileOutput" = $9,
           "completedAt" = (NOW() AT TIME ZONE 'UTC')
       WHERE "id" = $1`,
      [
        params.job.submissionId,
        params.outcome.verdict,
        params.outcome.passedCount,
        params.outcome.totalCount,
        params.outcome.hiddenPassedCount,
        params.outcome.hiddenTotalCount,
        params.outcome.runtimeMs,
        params.outcome.memoryKb,
        params.outcome.compileOutput,
      ],
    );

    await client.query(
      `UPDATE "execution_job"
       SET "status" = 'completed',
           "leaseOwner" = NULL,
           "leaseToken" = NULL,
           "leaseExpiresAt" = NULL,
           "lastError" = NULL,
           "completedAt" = (NOW() AT TIME ZONE 'UTC'),
           "updatedAt" = (NOW() AT TIME ZONE 'UTC')
       WHERE "id" = $1`,
      [params.job.jobId],
    );

    await emitSubmissionNotify(client, {
      submissionId: params.job.submissionId,
      userId: params.job.userId,
      problemId: params.job.problemId,
      kind: params.job.kind,
      status: "completed",
      verdict: params.outcome.verdict,
      statusSeq: computeSubmissionStatusSeq("completed", fenced.attemptCount),
      isSimulated: params.job.isSimulated,
    });

    await maybeFinalizeMatchAfterSubmission(client, params.job.submissionId);

    await client.query("COMMIT");
    return { committed: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Fenced failure handler: requeues with bounded backoff when attempts remain and failure is retryable,
 * or transitions the job to dead_letter and marks the submission failed/internal_error.
 */
export async function failExecutionJobAttempt(
  pool: pg.Pool,
  params: {
    job: ClaimedExecutionJob;
    retryable: boolean;
    errorCode: string;
    retryBackoffMs: readonly number[];
  },
): Promise<{ status: "requeued" | "dead_letter" } | { status: "stale_lease" }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const leaseCheck = await client.query<{
      id: string;
      attemptCount: number;
      maxAttempts: number;
    }>(
      `SELECT "id", "attemptCount", "maxAttempts"
       FROM "execution_job"
       WHERE "id" = $1
         AND "leaseOwner" = $2
         AND "leaseToken" = $3
         AND "status" = 'running'
         AND "leaseExpiresAt" > (NOW() AT TIME ZONE 'UTC')
       FOR UPDATE`,
      [params.job.jobId, params.job.leaseOwner, params.job.leaseToken],
    );

    const fenced = leaseCheck.rows[0];
    if (!fenced) {
      await client.query("ROLLBACK");
      return { status: "stale_lease" };
    }

    const safeErrorCode = params.errorCode.slice(0, 64);
    const shouldRetry = params.retryable && fenced.attemptCount < fenced.maxAttempts;

    if (shouldRetry) {
      const delayMs =
        params.retryBackoffMs[
          Math.min(fenced.attemptCount - 1, params.retryBackoffMs.length - 1)
        ] ?? 15_000;

      await client.query(
        `UPDATE "execution_job"
         SET "status" = 'queued',
             "leaseOwner" = NULL,
             "leaseToken" = NULL,
             "leaseExpiresAt" = NULL,
             "nextRunAt" = (NOW() AT TIME ZONE 'UTC') + ($2::int * INTERVAL '1 millisecond'),
             "lastError" = $3,
             "updatedAt" = (NOW() AT TIME ZONE 'UTC')
         WHERE "id" = $1`,
        [params.job.jobId, delayMs, safeErrorCode],
      );

      await client.query(
        `UPDATE "submission"
         SET "status" = 'queued'
         WHERE "id" = $1 AND "status" = 'running'`,
        [params.job.submissionId],
      );

      await emitSubmissionNotify(client, {
        submissionId: params.job.submissionId,
        userId: params.job.userId,
        problemId: params.job.problemId,
        kind: params.job.kind,
        status: "queued",
        verdict: null,
        statusSeq: computeSubmissionStatusSeq("queued", fenced.attemptCount),
        isSimulated: params.job.isSimulated,
      });

      await client.query("COMMIT");
      return { status: "requeued" };
    }

    await client.query(
      `UPDATE "execution_job"
       SET "status" = 'dead_letter',
           "leaseOwner" = NULL,
           "leaseToken" = NULL,
           "leaseExpiresAt" = NULL,
           "lastError" = $2,
           "completedAt" = (NOW() AT TIME ZONE 'UTC'),
           "updatedAt" = (NOW() AT TIME ZONE 'UTC')
       WHERE "id" = $1`,
      [params.job.jobId, safeErrorCode],
    );

    await client.query(
      `UPDATE "submission"
       SET "status" = 'failed',
           "verdict" = 'internal_error',
           "completedAt" = (NOW() AT TIME ZONE 'UTC')
       WHERE "id" = $1 AND "status" IN ('queued', 'running')`,
      [params.job.submissionId],
    );

    await emitSubmissionNotify(client, {
      submissionId: params.job.submissionId,
      userId: params.job.userId,
      problemId: params.job.problemId,
      kind: params.job.kind,
      status: "failed",
      verdict: "internal_error",
      statusSeq: computeSubmissionStatusSeq("failed", fenced.attemptCount),
      isSimulated: params.job.isSimulated,
    });

    await maybeFinalizeMatchAfterSubmission(client, params.job.submissionId);

    await client.query("COMMIT");
    return { status: "dead_letter" };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export type RetentionCleanupSummary = {
  deletedPracticeRuns: number;
  deletedCompletedJobs: number;
  deletedPracticeDrafts: number;
  deletedMatchDrafts: number;
  deletedIntegrityEvents: number;
};

/**
 * Bounded retention cleanup preserving all active jobs and graded submission history (`kind = 'submit'`).
 */
export async function runRetentionCleanup(
  pool: pg.Pool,
  policy: RetentionPolicyConfig,
  now: Date = new Date(),
): Promise<RetentionCleanupSummary> {
  const batchLimit = Math.max(1, Math.min(policy.batchLimit, 1_000));
  const practiceRunCutoff = new Date(now.getTime() - policy.practiceRunHours * 3_600_000);
  const completedJobCutoff = new Date(now.getTime() - policy.completedJobDays * 86_400_000);
  const practiceDraftCutoff = new Date(
    now.getTime() - policy.inactivePracticeDraftDays * 86_400_000,
  );
  const matchArtifactCutoff = new Date(now.getTime() - policy.matchArtifactDays * 86_400_000);

  // 1. Delete old terminal ephemeral `run` submissions ONLY (never active runs, never graded `submit`).
  const runsRes = await pool.query(
    `DELETE FROM "submission"
     WHERE "id" IN (
       SELECT "id"
       FROM "submission"
       WHERE "kind" = 'run'
         AND "status" IN ('completed', 'failed')
         AND "completedAt" IS NOT NULL
         AND "completedAt" < ($1::timestamptz AT TIME ZONE 'UTC')
       ORDER BY "completedAt" ASC
       LIMIT $2
     )`,
    [practiceRunCutoff.toISOString(), batchLimit],
  );

  // 2. Delete old terminal execution_job rows ONLY (never queued/leased/running jobs).
  // Submission rows remain intact because FK is execution_job.submissionId -> submission.id.
  const jobsRes = await pool.query(
    `DELETE FROM "execution_job"
     WHERE "id" IN (
       SELECT "id"
       FROM "execution_job"
       WHERE "status" IN ('completed', 'failed', 'dead_letter')
         AND "completedAt" IS NOT NULL
         AND "completedAt" < ($1::timestamptz AT TIME ZONE 'UTC')
       ORDER BY "completedAt" ASC
       LIMIT $2
     )`,
    [completedJobCutoff.toISOString(), batchLimit],
  );

  // 3. Delete inactive practice drafts older than retention window.
  const practiceDraftsRes = await pool.query(
    `DELETE FROM "code_draft"
     WHERE "id" IN (
       SELECT "id"
       FROM "code_draft"
       WHERE "matchId" IS NULL
         AND "updatedAt" < ($1::timestamptz AT TIME ZONE 'UTC')
       ORDER BY "updatedAt" ASC
       LIMIT $2
     )`,
    [practiceDraftCutoff.toISOString(), batchLimit],
  );

  // 4. Delete expired match drafts older than retention window, NEVER deleting drafts for active open rooms or non-terminal matches.
  const matchDraftsRes = await pool.query(
    `DELETE FROM "code_draft"
     WHERE "id" IN (
       SELECT d."id"
       FROM "code_draft" d
       WHERE d."matchId" IS NOT NULL
         AND d."updatedAt" < ($1::timestamptz AT TIME ZONE 'UTC')
         AND NOT EXISTS (
           SELECT 1
           FROM "room" r
           WHERE (r."id" = d."matchId" OR r."code" = d."matchId")
             AND r."status" <> 'closed'
             AND r."expiresAt" > (NOW() AT TIME ZONE 'UTC')
         )
         AND NOT EXISTS (
           SELECT 1
           FROM "match" m
           WHERE m."id" = d."matchId"
             AND m."status" IN ('countdown', 'active', 'finalizing')
         )
       ORDER BY d."updatedAt" ASC
       LIMIT $2
     )`,
    [matchArtifactCutoff.toISOString(), batchLimit],
  );

  // 5. Delete old integrity events.
  const integrityRes = await pool.query(
    `DELETE FROM "integrity_event"
     WHERE "id" IN (
       SELECT "id"
       FROM "integrity_event"
       WHERE "createdAt" < ($1::timestamptz AT TIME ZONE 'UTC')
       ORDER BY "createdAt" ASC
       LIMIT $2
     )`,
    [matchArtifactCutoff.toISOString(), batchLimit],
  );

  return {
    deletedPracticeRuns: runsRes.rowCount ?? 0,
    deletedCompletedJobs: jobsRes.rowCount ?? 0,
    deletedPracticeDrafts: practiceDraftsRes.rowCount ?? 0,
    deletedMatchDrafts: matchDraftsRes.rowCount ?? 0,
    deletedIntegrityEvents: integrityRes.rowCount ?? 0,
  };
}
