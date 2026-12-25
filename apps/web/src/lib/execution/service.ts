import "server-only";
import { createHash } from "node:crypto";
import {
  EXECUTION_JOBS_PG_CHANNEL,
  pgSubmissionNotificationSchema,
  REALTIME_SUBMISSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  computeEffectiveExecutionLimits,
  computeSubmissionStatusSeq,
  EXECUTION_LIMITS,
  type ExecutionLanguage,
  type SubmissionKind,
  type SubmissionListItem,
  type SubmissionPublicCaseResult,
  type SubmissionSnapshot,
  type SubmissionStatus,
  type SubmissionVerdict,
} from "@/config/execution";
import {
  resolveCompetitiveExecutionAvailability,
  resolveSubmissionExecutionAvailability,
} from "./engine";
import { authorizeCompetitiveSubmissionInTx, resolveAuthoritativeTxNow } from "../matches/service";
import type { CreateSubmissionInput } from "./validation";

const GLOBAL_QUEUE_ADVISORY_LOCK_KEY = 706_001;

type EvaluationConfigRecord = {
  engineMode: "mock" | "piston" | "judge0" | "disabled";
  isSimulated: boolean;
  problemVersion: number;
  baseTimeLimitMs: number;
  baseMemoryLimitKb: number;
  effectiveLimits: ReturnType<typeof computeEffectiveExecutionLimits>;
  normalization: "crlf_trim_trailing_ws_eof";
  payloadHash: string;
};

function computeSubmissionPayloadHash(input: {
  problemId: string;
  matchId: string | null;
  kind: SubmissionKind;
  language: ExecutionLanguage;
  sourceCode: string;
  customInput: string | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        problemId: input.problemId,
        matchId: input.matchId,
        kind: input.kind,
        language: input.language,
        sourceCode: input.sourceCode,
        customInput: input.customInput,
      }),
    )
    .digest("hex");
}

function resolveMaxGlobalQueued(env: Record<string, string | undefined> = process.env): number {
  const raw = env.EXECUTION_MAX_GLOBAL_QUEUED?.trim();
  if (!raw) return EXECUTION_LIMITS.DEFAULT_GLOBAL_QUEUE_CAPACITY;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return EXECUTION_LIMITS.DEFAULT_GLOBAL_QUEUE_CAPACITY;
  }
  return Math.min(parsed, 10_000);
}

function readExecutionMeta(evaluationConfig: Prisma.JsonValue): {
  executionMode: "mock" | "piston" | "judge0" | "disabled";
  isSimulated: boolean;
  payloadHash: string | null;
} {
  if (
    evaluationConfig &&
    typeof evaluationConfig === "object" &&
    !Array.isArray(evaluationConfig)
  ) {
    const obj = evaluationConfig as Record<string, unknown>;
    const rawMode = obj.engineMode;
    const executionMode: "mock" | "piston" | "judge0" | "disabled" =
      rawMode === "mock" || rawMode === "piston" || rawMode === "judge0" || rawMode === "disabled"
        ? rawMode
        : "disabled";
    const isSimulated = obj.isSimulated === true || executionMode === "mock";
    const payloadHash = typeof obj.payloadHash === "string" ? obj.payloadHash : null;
    return { executionMode, isSimulated, payloadHash };
  }
  return { executionMode: "disabled", isSimulated: false, payloadHash: null };
}

type SubmissionDetailRow = Prisma.SubmissionGetPayload<{
  select: {
    id: true;
    userId: true;
    problemId: true;
    matchId: true;
    kind: true;
    language: true;
    sourceCode: true;
    customInput: true;
    evaluationConfig: true;
    status: true;
    verdict: true;
    passedCount: true;
    totalCount: true;
    hiddenPassedCount: true;
    hiddenTotalCount: true;
    runtimeMs: true;
    memoryKb: true;
    compileOutput: true;
    createdAt: true;
    completedAt: true;
    problem: { select: { slug: true; title: true } };
    problemRevision: { select: { version: true } };
    executionJob: { select: { attemptCount: true } };
    caseResults: {
      where: { isHidden: false };
      orderBy: { orderIndex: "asc" };
      select: {
        orderIndex: true;
        status: true;
        runtimeMs: true;
        memoryKb: true;
        stdout: true;
        stderr: true;
        testCase: {
          select: {
            isHidden: true;
            input: true;
            expectedOutput: true;
          };
        };
      };
    };
  };
}>;

const SUBMISSION_DETAIL_SELECT = {
  id: true,
  userId: true,
  problemId: true,
  matchId: true,
  kind: true,
  language: true,
  sourceCode: true,
  customInput: true,
  evaluationConfig: true,
  status: true,
  verdict: true,
  passedCount: true,
  totalCount: true,
  hiddenPassedCount: true,
  hiddenTotalCount: true,
  runtimeMs: true,
  memoryKb: true,
  compileOutput: true,
  createdAt: true,
  completedAt: true,
  problem: { select: { slug: true, title: true } },
  problemRevision: { select: { version: true } },
  executionJob: { select: { attemptCount: true } },
  caseResults: {
    // Hidden test cases are filtered at the SQL level and never returned individually.
    where: { isHidden: false },
    orderBy: { orderIndex: "asc" as const },
    select: {
      orderIndex: true,
      status: true,
      runtimeMs: true,
      memoryKb: true,
      stdout: true,
      stderr: true,
      testCase: {
        select: {
          isHidden: true,
          input: true,
          expectedOutput: true,
        },
      },
    },
  },
} satisfies Prisma.SubmissionSelect;

function sanitizeSubmissionMetrics(row: {
  kind: string;
  hiddenTotalCount: number;
  runtimeMs: number | null;
  memoryKb: number | null;
}): { runtimeMs: number | null; memoryKb: number | null } {
  // Suppress all hidden-derived aggregate runtime/memory metrics from client responses,
  // including accepted submissions. Public-only `run` executions retain exact metrics.
  if (row.kind === "submit" && row.hiddenTotalCount > 0) {
    return { runtimeMs: null, memoryKb: null };
  }
  return { runtimeMs: row.runtimeMs, memoryKb: row.memoryKb };
}

function toSubmissionSnapshot(row: SubmissionDetailRow): SubmissionSnapshot {
  const meta = readExecutionMeta(row.evaluationConfig);
  const attemptCount = row.executionJob?.attemptCount ?? 0;

  const publicCaseResults: SubmissionPublicCaseResult[] = row.caseResults.map((tc) => {
    // Defense in depth: never emit testCase input/expectedOutput if marked hidden.
    const safeTestCase = tc.testCase && !tc.testCase.isHidden ? tc.testCase : null;
    return {
      orderIndex: tc.orderIndex,
      status: tc.status as SubmissionVerdict,
      runtimeMs: tc.runtimeMs,
      memoryKb: tc.memoryKb,
      input: safeTestCase ? safeTestCase.input : row.customInput,
      expectedOutput: safeTestCase ? safeTestCase.expectedOutput : null,
      stdout: tc.stdout,
      stderr: tc.stderr,
    };
  });

  const metrics = sanitizeSubmissionMetrics(row);

  return {
    id: row.id,
    problemId: row.problemId,
    problemSlug: row.problem.slug,
    problemTitle: row.problem.title,
    problemVersion: row.problemRevision.version,
    kind: row.kind as SubmissionKind,
    language: row.language as ExecutionLanguage,
    sourceCode: row.sourceCode,
    status: row.status as SubmissionStatus,
    verdict: (row.verdict as SubmissionVerdict | null) ?? null,
    statusSeq: computeSubmissionStatusSeq(row.status as SubmissionStatus, attemptCount),
    executionMode: meta.executionMode,
    isSimulated: meta.isSimulated,
    passedCount: row.passedCount,
    totalCount: row.totalCount,
    hiddenSummary: {
      total: row.hiddenTotalCount,
      passed: row.hiddenPassedCount,
    },
    runtimeMs: metrics.runtimeMs,
    memoryKb: metrics.memoryKb,
    compileOutput: row.compileOutput,
    customInput: row.kind === "run" ? row.customInput : null,
    publicCaseResults,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

export type CreateSubmissionResult =
  | { status: "created"; submission: SubmissionSnapshot }
  | { status: "idempotent_replay"; submission: SubmissionSnapshot }
  | { status: "idempotency_conflict" }
  | { status: "execution_disabled"; message: string }
  | { status: "not_found" }
  | { status: "match_not_found"; message: string }
  | { status: "match_forbidden"; message: string }
  | { status: "match_not_active"; message: string }
  | { status: "match_deadline_passed"; message: string }
  | { status: "match_ended"; message: string }
  | { status: "problem_not_in_match"; message: string }
  | { status: "unsupported_language"; supportedLanguages: ExecutionLanguage[] }
  | { status: "concurrency_limit"; kind: SubmissionKind }
  | { status: "queue_full" };

export async function createSubmissionAndEnqueueJob(
  prisma: PrismaClient,
  userId: string,
  input: CreateSubmissionInput,
  options?: {
    env?: Record<string, string | undefined>;
    maxGlobalQueued?: number;
    now?: () => Date;
  },
): Promise<CreateSubmissionResult> {
  const env = options?.env ?? process.env;
  const matchId = input.matchId?.trim() || null;

  const availability = matchId
    ? resolveCompetitiveExecutionAvailability(env)
    : resolveSubmissionExecutionAvailability(env);
  if (!availability.enabled) {
    return {
      status: "execution_disabled",
      message: availability.message,
    };
  }

  const maxGlobalQueued = options?.maxGlobalQueued ?? resolveMaxGlobalQueued(env);
  const customInput = input.kind === "run" ? (input.customInput ?? null) : null;
  const clientRequestId = input.clientRequestId?.trim() || null;

  return prisma.$transaction(async (tx) => {
    // Lock hierarchy: acting user row first, then match row (if competitive), then global queue lock.
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

    let problemId: string;
    let problemRevisionId: string;
    let problemVersion: number;
    let baseTimeLimitMs: number;
    let baseMemoryLimitKb: number;
    let now: Date;

    if (matchId) {
      const matchAuth = await authorizeCompetitiveSubmissionInTx(tx, {
        userId,
        matchId,
        problemSlug: input.problemSlug,
        language: input.language,
        now: options?.now,
      });
      if (!matchAuth.allowed) {
        if (matchAuth.reason === "unsupported_language") {
          return {
            status: "unsupported_language" as const,
            supportedLanguages: matchAuth.supportedLanguages ?? [],
          };
        }
        return {
          status: matchAuth.reason,
          message: matchAuth.message,
        };
      }
      problemId = matchAuth.problemId;
      problemRevisionId = matchAuth.problemRevisionId;
      problemVersion = matchAuth.problemVersion;
      baseTimeLimitMs = matchAuth.baseTimeLimitMs;
      baseMemoryLimitKb = matchAuth.baseMemoryLimitKb;
      now = matchAuth.authoritativeNow;
    } else {
      now = await resolveAuthoritativeTxNow(tx, { now: options?.now });
      const problem = await tx.problem.findFirst({
        where: {
          slug: input.problemSlug,
          isPublished: true,
          activeRevisionId: { not: null },
        },
        select: {
          id: true,
          slug: true,
          title: true,
          supportedLanguages: true,
          activeRevision: {
            select: {
              id: true,
              version: true,
              baseTimeLimitMs: true,
              baseMemoryLimitKb: true,
            },
          },
        },
      });

      if (!problem?.activeRevision) {
        return { status: "not_found" as const };
      }

      const supported = problem.supportedLanguages as ExecutionLanguage[];
      if (supported.length > 0 && !supported.includes(input.language)) {
        return {
          status: "unsupported_language" as const,
          supportedLanguages: supported,
        };
      }
      problemId = problem.id;
      problemRevisionId = problem.activeRevision.id;
      problemVersion = problem.activeRevision.version;
      baseTimeLimitMs = problem.activeRevision.baseTimeLimitMs;
      baseMemoryLimitKb = problem.activeRevision.baseMemoryLimitKb;
    }

    const payloadHash = computeSubmissionPayloadHash({
      problemId,
      matchId,
      kind: input.kind,
      language: input.language,
      sourceCode: input.sourceCode,
      customInput,
    });

    // Idempotency check under the user lock so concurrent retries serialize cleanly.
    if (clientRequestId) {
      const existing = await tx.submission.findFirst({
        where: { userId, clientRequestId },
        select: SUBMISSION_DETAIL_SELECT,
      });

      if (existing) {
        const existingHash =
          readExecutionMeta(existing.evaluationConfig).payloadHash ??
          computeSubmissionPayloadHash({
            problemId: existing.problemId,
            matchId: existing.matchId,
            kind: existing.kind as SubmissionKind,
            language: existing.language as ExecutionLanguage,
            sourceCode: existing.sourceCode,
            customInput: existing.customInput,
          });

        if (existingHash !== payloadHash) {
          return { status: "idempotency_conflict" as const };
        }
        return {
          status: "idempotent_replay" as const,
          submission: toSubmissionSnapshot(existing),
        };
      }
    }

    // Enforce atomic per-user concurrency: max 1 active submit and max 1 active run per user.
    const activeForKind = await tx.submission.count({
      where: {
        userId,
        kind: input.kind,
        status: { in: ["queued", "running"] },
      },
    });
    if (activeForKind >= 1) {
      return { status: "concurrency_limit" as const, kind: input.kind };
    }

    // Atomic global queue capacity check via transaction-scoped advisory lock.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${GLOBAL_QUEUE_ADVISORY_LOCK_KEY})`;
    const activeGlobalJobs = await tx.executionJob.count({
      where: { status: { in: ["queued", "leased", "running"] } },
    });
    if (activeGlobalJobs >= maxGlobalQueued) {
      return { status: "queue_full" as const };
    }

    const effectiveLimits = computeEffectiveExecutionLimits(
      input.language,
      baseTimeLimitMs,
      baseMemoryLimitKb,
    );

    const evaluationConfig: EvaluationConfigRecord = {
      engineMode: availability.mode,
      isSimulated: availability.isSimulated,
      problemVersion,
      baseTimeLimitMs,
      baseMemoryLimitKb,
      effectiveLimits,
      normalization: "crlf_trim_trailing_ws_eof",
      payloadHash,
    };

    const created = await tx.submission.create({
      data: {
        userId,
        problemId,
        problemRevisionId,
        matchId,
        kind: input.kind,
        language: input.language,
        sourceCode: input.sourceCode,
        customInput,
        clientRequestId,
        evaluationConfig,
        status: "queued",
        createdAt: now,
      },
      select: SUBMISSION_DETAIL_SELECT,
    });

    const job = await tx.executionJob.create({
      data: {
        submissionId: created.id,
        status: "queued",
        maxAttempts: EXECUTION_LIMITS.DEFAULT_JOB_MAX_ATTEMPTS,
      },
      select: { id: true },
    });

    const notification = pgSubmissionNotificationSchema.parse({
      submissionId: created.id,
      userId,
      problemId,
      kind: input.kind,
      status: "queued",
      verdict: null,
      statusSeq: computeSubmissionStatusSeq("queued", 0),
      isSimulated: availability.isSimulated,
      emittedAtMs: now.getTime(),
    });

    // Transactional PostgreSQL NOTIFY: delivered only after COMMIT, discarded on ROLLBACK.
    await tx.$executeRaw`SELECT pg_notify(${EXECUTION_JOBS_PG_CHANNEL}, ${job.id})`;
    await tx.$executeRaw`SELECT pg_notify(${REALTIME_SUBMISSION_PG_CHANNEL}, ${JSON.stringify(notification)})`;

    return {
      status: "created" as const,
      submission: toSubmissionSnapshot(created),
    };
  });
}

export async function getAuthorizedSubmissionById(
  prisma: PrismaClient,
  userId: string,
  submissionId: string,
): Promise<SubmissionSnapshot | null> {
  const row = await prisma.submission.findFirst({
    where: {
      id: submissionId,
      userId,
    },
    select: SUBMISSION_DETAIL_SELECT,
  });

  if (!row) return null;
  return toSubmissionSnapshot(row);
}

export async function listAuthorizedSubmissions(
  prisma: PrismaClient,
  userId: string,
  options: { problemSlug?: string; matchId?: string | null; limit?: number } = {},
): Promise<SubmissionListItem[]> {
  const take = Math.min(50, Math.max(1, options.limit ?? 20));
  const rows = await prisma.submission.findMany({
    where: {
      userId,
      ...(options.problemSlug ? { problem: { slug: options.problemSlug } } : {}),
      ...(options.matchId !== undefined ? { matchId: options.matchId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      problemId: true,
      kind: true,
      language: true,
      evaluationConfig: true,
      status: true,
      verdict: true,
      passedCount: true,
      totalCount: true,
      hiddenPassedCount: true,
      hiddenTotalCount: true,
      runtimeMs: true,
      memoryKb: true,
      createdAt: true,
      completedAt: true,
      problem: { select: { slug: true, title: true } },
      problemRevision: { select: { version: true } },
      executionJob: { select: { attemptCount: true } },
    },
  });

  return rows.map((row) => {
    const meta = readExecutionMeta(row.evaluationConfig);
    const metrics = sanitizeSubmissionMetrics(row);
    return {
      id: row.id,
      problemId: row.problemId,
      problemSlug: row.problem.slug,
      problemTitle: row.problem.title,
      problemVersion: row.problemRevision.version,
      kind: row.kind as SubmissionKind,
      language: row.language as ExecutionLanguage,
      status: row.status as SubmissionStatus,
      verdict: (row.verdict as SubmissionVerdict | null) ?? null,
      statusSeq: computeSubmissionStatusSeq(
        row.status as SubmissionStatus,
        row.executionJob?.attemptCount ?? 0,
      ),
      executionMode: meta.executionMode,
      isSimulated: meta.isSimulated,
      passedCount: row.passedCount,
      totalCount: row.totalCount,
      hiddenSummary: {
        total: row.hiddenTotalCount,
        passed: row.hiddenPassedCount,
      },
      runtimeMs: metrics.runtimeMs,
      memoryKb: metrics.memoryKb,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    };
  });
}
