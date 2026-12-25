BEGIN;

-- CreateEnum
CREATE TYPE "ProblemDifficulty" AS ENUM ('easy', 'medium', 'hard');

-- CreateEnum
CREATE TYPE "SubmissionKind" AS ENUM ('run', 'submit');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('queued', 'running', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "SubmissionVerdict" AS ENUM (
    'accepted',
    'wrong_answer',
    'compilation_error',
    'runtime_error',
    'time_limit_exceeded',
    'memory_limit_exceeded',
    'internal_error'
);

-- CreateEnum
CREATE TYPE "ExecutionJobStatus" AS ENUM ('queued', 'leased', 'running', 'completed', 'failed', 'dead_letter');

-- CreateTable: problem
CREATE TABLE "problem" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "difficulty" "ProblemDifficulty" NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "activeRevisionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "problem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "problem_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length("slug") <= 80),
    CONSTRAINT "problem_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 120)
);

-- CreateTable: problem_revision
CREATE TABLE "problem_revision" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "statementMd" TEXT NOT NULL,
    "constraintsMd" TEXT NOT NULL,
    "starterCode" JSONB NOT NULL,
    "baseTimeLimitMs" INTEGER NOT NULL DEFAULT 2000,
    "baseMemoryLimitKb" INTEGER NOT NULL DEFAULT 262144,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problem_revision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "problem_revision_version_check" CHECK ("version" >= 1),
    CONSTRAINT "problem_revision_limits_check" CHECK (
        "baseTimeLimitMs" BETWEEN 500 AND 10000
        AND "baseMemoryLimitKb" BETWEEN 32768 AND 1048576
    )
);

-- CreateTable: problem_test_case
CREATE TABLE "problem_test_case" (
    "id" TEXT NOT NULL,
    "problemRevisionId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "input" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problem_test_case_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "problem_test_case_order_check" CHECK ("orderIndex" >= 0)
);

-- CreateTable: code_draft
CREATE TABLE "code_draft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "matchId" TEXT,
    "scopeKey" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "code_draft_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "code_draft_scope_check" CHECK (
        ("matchId" IS NULL AND "scopeKey" = 'practice')
        OR ("matchId" IS NOT NULL AND char_length(btrim("matchId")) > 0 AND "scopeKey" = 'match:' || "matchId")
    ),
    CONSTRAINT "code_draft_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "code_draft_size_check" CHECK (octet_length("sourceCode") <= 65536)
);

-- CreateTable: submission
CREATE TABLE "submission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "problemRevisionId" TEXT NOT NULL,
    "matchId" TEXT,
    "kind" "SubmissionKind" NOT NULL,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "customInput" TEXT,
    "clientRequestId" TEXT,
    "evaluationConfig" JSONB NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'queued',
    "verdict" "SubmissionVerdict",
    "passedCount" INTEGER NOT NULL DEFAULT 0,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "hiddenPassedCount" INTEGER NOT NULL DEFAULT 0,
    "hiddenTotalCount" INTEGER NOT NULL DEFAULT 0,
    "runtimeMs" INTEGER,
    "memoryKb" INTEGER,
    "compileOutput" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "submission_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "submission_source_size_check" CHECK (octet_length("sourceCode") <= 65536),
    CONSTRAINT "submission_custom_input_check" CHECK (
        "customInput" IS NULL
        OR ("kind" = 'run' AND octet_length("customInput") <= 16384)
    ),
    CONSTRAINT "submission_client_request_id_check" CHECK (
        "clientRequestId" IS NULL
        OR char_length("clientRequestId") BETWEEN 1 AND 64
    ),
    CONSTRAINT "submission_compile_output_size_check" CHECK (
        "compileOutput" IS NULL OR octet_length("compileOutput") <= 32768
    ),
    CONSTRAINT "submission_counts_check" CHECK (
        "passedCount" >= 0
        AND "totalCount" >= 0
        AND "passedCount" <= "totalCount"
        AND "hiddenPassedCount" >= 0
        AND "hiddenTotalCount" >= 0
        AND "hiddenPassedCount" <= "hiddenTotalCount"
        AND "hiddenTotalCount" <= "totalCount"
    ),
    CONSTRAINT "submission_metrics_check" CHECK (
        ("runtimeMs" IS NULL OR "runtimeMs" >= 0)
        AND ("memoryKb" IS NULL OR "memoryKb" >= 0)
    ),
    CONSTRAINT "submission_lifecycle_check" CHECK (
        ("status" IN ('queued', 'running') AND "completedAt" IS NULL AND "verdict" IS NULL)
        OR ("status" IN ('completed', 'failed') AND "completedAt" IS NOT NULL AND "verdict" IS NOT NULL)
    )
);

-- CreateTable: submission_case_result
CREATE TABLE "submission_case_result" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "testCaseId" TEXT,
    "orderIndex" INTEGER NOT NULL,
    "isHidden" BOOLEAN NOT NULL,
    "status" "SubmissionVerdict" NOT NULL,
    "runtimeMs" INTEGER,
    "memoryKb" INTEGER,
    "stdout" TEXT,
    "stderr" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_case_result_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "submission_case_order_check" CHECK ("orderIndex" >= 0),
    CONSTRAINT "submission_case_metrics_check" CHECK (
        ("runtimeMs" IS NULL OR "runtimeMs" >= 0)
        AND ("memoryKb" IS NULL OR "memoryKb" >= 0)
    ),
    CONSTRAINT "submission_case_hidden_redaction_check" CHECK (
        "isHidden" = false OR ("stdout" IS NULL AND "stderr" IS NULL)
    ),
    CONSTRAINT "submission_case_output_size_check" CHECK (
        ("stdout" IS NULL OR octet_length("stdout") <= 16384)
        AND ("stderr" IS NULL OR octet_length("stderr") <= 16384)
    )
);

-- CreateTable: execution_job
CREATE TABLE "execution_job" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "status" "ExecutionJobStatus" NOT NULL DEFAULT 'queued',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "leaseOwner" TEXT,
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "execution_job_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "execution_job_attempts_check" CHECK (
        "attemptCount" >= 0
        AND "maxAttempts" >= 1
        AND "attemptCount" <= "maxAttempts"
    ),
    CONSTRAINT "execution_job_lease_check" CHECK (
        "status" NOT IN ('leased', 'running')
        OR ("leaseOwner" IS NOT NULL AND "leaseToken" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
    )
);

-- CreateTable: integrity_event
CREATE TABLE "integrity_event" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "matchId" TEXT,
    "eventType" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integrity_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "integrity_event_type_check" CHECK (char_length(btrim("eventType")) BETWEEN 1 AND 64)
);

-- CreateIndex
CREATE UNIQUE INDEX "problem_slug_key" ON "problem"("slug");
CREATE UNIQUE INDEX "problem_activeRevisionId_key" ON "problem"("activeRevisionId");
CREATE INDEX "problem_isPublished_difficulty_idx" ON "problem"("isPublished", "difficulty");

CREATE UNIQUE INDEX "problem_revision_problemId_version_key" ON "problem_revision"("problemId", "version");
CREATE UNIQUE INDEX "problem_revision_id_problemId_key" ON "problem_revision"("id", "problemId");

CREATE UNIQUE INDEX "problem_test_case_problemRevisionId_orderIndex_key" ON "problem_test_case"("problemRevisionId", "orderIndex");
CREATE INDEX "problem_test_case_problemRevisionId_isHidden_orderIndex_idx" ON "problem_test_case"("problemRevisionId", "isHidden", "orderIndex");

CREATE UNIQUE INDEX "code_draft_userId_problemId_scopeKey_language_key" ON "code_draft"("userId", "problemId", "scopeKey", "language");
CREATE INDEX "code_draft_userId_updatedAt_idx" ON "code_draft"("userId", "updatedAt");

CREATE UNIQUE INDEX "submission_user_client_request_uidx" ON "submission"("userId", "clientRequestId") WHERE "clientRequestId" IS NOT NULL;
CREATE INDEX "submission_userId_status_kind_idx" ON "submission"("userId", "status", "kind");
CREATE INDEX "submission_userId_problemId_createdAt_idx" ON "submission"("userId", "problemId", "createdAt");
CREATE INDEX "submission_kind_createdAt_idx" ON "submission"("kind", "createdAt");

CREATE UNIQUE INDEX "submission_case_result_submissionId_orderIndex_key" ON "submission_case_result"("submissionId", "orderIndex");

CREATE UNIQUE INDEX "execution_job_submissionId_key" ON "execution_job"("submissionId");
CREATE UNIQUE INDEX "execution_job_leaseToken_key" ON "execution_job"("leaseToken");
CREATE INDEX "execution_job_status_nextRunAt_leaseExpiresAt_idx" ON "execution_job"("status", "nextRunAt", "leaseExpiresAt");

CREATE INDEX "integrity_event_userId_problemId_createdAt_idx" ON "integrity_event"("userId", "problemId", "createdAt");
CREATE INDEX "integrity_event_matchId_createdAt_idx" ON "integrity_event"("matchId", "createdAt");

-- AddForeignKey
ALTER TABLE "problem_revision"
    ADD CONSTRAINT "problem_revision_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Composite FK ensures activeRevisionId can only reference a revision owned by the same problem.
ALTER TABLE "problem"
    ADD CONSTRAINT "problem_activeRevisionId_id_fkey"
    FOREIGN KEY ("activeRevisionId", "id") REFERENCES "problem_revision"("id", "problemId")
    ON DELETE SET NULL ("activeRevisionId") ON UPDATE CASCADE;

ALTER TABLE "problem_test_case"
    ADD CONSTRAINT "problem_test_case_problemRevisionId_fkey"
    FOREIGN KEY ("problemRevisionId") REFERENCES "problem_revision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "code_draft"
    ADD CONSTRAINT "code_draft_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "code_draft"
    ADD CONSTRAINT "code_draft_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "submission"
    ADD CONSTRAINT "submission_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "submission"
    ADD CONSTRAINT "submission_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Composite FK guarantees a submission's problemRevisionId belongs to its problemId.
ALTER TABLE "submission"
    ADD CONSTRAINT "submission_problemRevisionId_problemId_fkey"
    FOREIGN KEY ("problemRevisionId", "problemId") REFERENCES "problem_revision"("id", "problemId")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "submission_case_result"
    ADD CONSTRAINT "submission_case_result_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "submission_case_result"
    ADD CONSTRAINT "submission_case_result_testCaseId_fkey"
    FOREIGN KEY ("testCaseId") REFERENCES "problem_test_case"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "execution_job"
    ADD CONSTRAINT "execution_job_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "integrity_event"
    ADD CONSTRAINT "integrity_event_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "integrity_event"
    ADD CONSTRAINT "integrity_event_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
